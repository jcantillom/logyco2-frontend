import { DestroyRef, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { EMPTY, Observable, catchError, concat, debounceTime, distinctUntilChanged, of, switchMap, tap, timer } from 'rxjs';
import { AppError } from '../../core/errors/app-error';
import { toAppError } from '../../core/errors/http-error-mapper';
import { ManualTripInput, RepeatedTrip, TripPreview } from '../../domain/models/manual-trips';
import { ManualTripsRepository } from '../../domain/repositories/manual-trips.repositories';
import { logbookFieldErrors } from './registration.view';

/** Espera tras el último cambio del formulario antes de pedir la vista previa. */
export const PREVIEW_DEBOUNCE_MS = 300;
/** Si la ruta aún se resuelve, se vuelve a pedir cada tanto, unas pocas veces. */
export const ROUTE_RETRY_MS = 2000;
export const ROUTE_MAX_RETRIES = 3;

export type PreviewStatus = 'idle' | 'loading' | 'routing' | 'ready' | 'error';

type PreviewState = { readonly preview: TripPreview } | { readonly error: AppError } | { readonly routing: TripPreview; readonly attempt: number };

/** Lo que la vista previa necesita de fuera. */
export interface LogbookPreviewSources {
  /** El cuerpo del formulario; `null` mientras falte lo mínimo. */
  readonly input: Signal<ManualTripInput | null>;
  readonly organizationId: () => string | null;
  /** El viaje que se corrige, si lo hay: no cuenta como «repetido» del corregido. */
  readonly originalId: () => string | null;
  /** Los errores por campo que el servidor marcó al pedir la vista previa. */
  readonly addFieldErrors: (fields: Readonly<Record<string, string>>) => void;
}

/**
 * La vista previa en vivo: cada cambio válido del formulario pide `POST /trips/preview` tras 300 ms y cancela la petición anterior (`switchMap`); si la ruta aún se resuelve se
 * vuelve a pedir unas pocas veces. Aquí viven también las decisiones sobre «viaje repetido», porque cada vista previa nueva las invalida.
 */
export class LogbookPreview {
  readonly preview = signal<TripPreview | null>(null);
  readonly status = signal<PreviewStatus>('idle');
  readonly error = signal<AppError | null>(null);
  readonly routeAttempt = signal(0);
  /** La persona confirmó que el posible repetido es otro viaje distinto. */
  readonly distinctConfirmed = signal(false);
  /** Candidatos de un 409 «viaje repetido» a la espera de la decisión de la persona. */
  readonly pendingRepeat = signal<readonly RepeatedTrip[]>([]);

  constructor(
    private readonly repository: ManualTripsRepository,
    private readonly sources: LogbookPreviewSources,
    destroyRef: DestroyRef,
  ) {
    toObservable(sources.input)
      .pipe(
        debounceTime(PREVIEW_DEBOUNCE_MS),
        distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
        switchMap((input) => this.previewOf(input)),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe();
  }

  /** Cambio de empresa o cierre de sesión: nada de la anterior queda. */
  reset(): void {
    this.preview.set(null);
    this.status.set('idle');
    this.error.set(null);
  }

  private previewOf(input: ManualTripInput | null): Observable<never> {
    const organizationId = this.sources.organizationId();

    this.pendingRepeat.set([]);
    this.distinctConfirmed.set(false);
    this.error.set(null);

    if (!input || !organizationId) {
      this.preview.set(null);
      this.status.set('idle');

      return EMPTY;
    }

    this.status.set('loading');
    this.routeAttempt.set(0);

    return this.request(organizationId, input, 0).pipe(
      tap((state) => this.apply(state)),
      switchMap(() => EMPTY),
    );
  }

  /** Pide la vista previa; con la ruta pendiente espera y vuelve a pedir (hasta `ROUTE_MAX_RETRIES`), todo cancelable porque vive dentro del `switchMap`. */
  private request(organizationId: string, input: ManualTripInput, retries: number): Observable<PreviewState> {
    return this.repository.preview(organizationId, input).pipe(
      switchMap((preview) =>
        preview.pendingRoute && retries < ROUTE_MAX_RETRIES
          ? concat(of({ routing: preview, attempt: retries + 1 }), timer(ROUTE_RETRY_MS).pipe(switchMap(() => this.request(organizationId, input, retries + 1))))
          : of({ preview }),
      ),
      catchError((error: unknown) => of({ error: toAppError(error) })),
    );
  }

  private apply(state: PreviewState): void {
    if ('error' in state) {
      const fields = logbookFieldErrors(state.error);

      this.preview.set(null);
      this.status.set('error');
      this.error.set(state.error);

      if (fields) this.sources.addFieldErrors(fields);

      return;
    }

    if ('routing' in state) {
      this.preview.set(this.withoutOriginal(state.routing));
      this.status.set('routing');
      this.routeAttempt.set(state.attempt);

      return;
    }

    this.preview.set(this.withoutOriginal(state.preview));
    this.status.set('ready');
    this.pendingRepeat.set([]);
  }

  /** Al corregir, el viaje original sigue vigente hasta guardar: no cuenta como «repetido» del corregido (el servidor tampoco lo cuenta al reemplazar). */
  private withoutOriginal(preview: TripPreview): TripPreview {
    const original = this.sources.originalId();

    return original ? { ...preview, repeatCandidates: preview.repeatCandidates.filter((candidate) => candidate.id !== original) } : preview;
  }
}
