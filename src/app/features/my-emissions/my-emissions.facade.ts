import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, Subscription, catchError, of, shareReplay, switchMap, tap } from 'rxjs';
import { toAppError } from '../../core/errors/http-error-mapper';
import { ToastService } from '../../core/notifications/toast.service';
import { ContextResetRegistry } from '../../core/org/context-reset';
import { OrganizationContext } from '../../core/org/organization-context';
import { ScopedResource } from '../../core/org/scoped-resource';
import { Footprint } from '../../domain/models/footprint';
import { AppliedFactors, IntensityReport } from '../../domain/models/my-emissions';
import { ImportPeriod } from '../../domain/models/imports';
import { PeriodRange, latestDataPeriod } from '../../domain/models/period';
import { FootprintRepository } from '../../domain/repositories/footprint.repositories';
import { ImportsRepository } from '../../domain/repositories/imports.repositories';
import { MyEmissionsRepository } from '../../domain/repositories/my-emissions.repositories';
import { saveFile } from '../imports/save-file';
import { DEFAULT_PERIOD_PRESET, REPORT_FILE_NAME } from './my-emissions.constants';
import { EmissionsPeriod, PeriodPreset, presetRange, validCustomRange } from './my-emissions.period';

export type EmissionsSection = 'footprint' | 'intensity' | 'factors';

/**
 * Datos de «Mis emisiones» de la empresa activa para un periodo común a toda la pantalla. Tres recursos independientes (huella, intensidad y factores aplicados):
 * si uno falla, los demás siguen visibles y cada sección reintenta el suyo. El periodo abre en el último periodo con datos (el mismo que el Resumen, de los periodos cargados) y,
 * si la empresa aún no tiene cargas o no se pudieron leer, en `DEFAULT_PERIOD_PRESET` (el año en curso); «Todo el historial» no envía `from`/`to`
 * y un rango a mano solo se pide con las dos fechas válidas. Cambiar de periodo cancela las peticiones en vuelo (`ScopedResource`). La metodología la carga `MethodologyFacade`.
 */
@Injectable({ providedIn: 'root' })
export class MyEmissionsFacade {
  private readonly footprints = inject(FootprintRepository);
  private readonly repository = inject(MyEmissionsRepository);
  private readonly imports = inject(ImportsRepository);
  private readonly context = inject(OrganizationContext);
  private readonly registry = inject(ContextResetRegistry);
  private readonly toast = inject(ToastService);
  private readonly document = inject(DOCUMENT);

  readonly footprint = this.registry.track(new ScopedResource<Footprint>());
  readonly intensity = this.registry.track(new ScopedResource<IntensityReport>());
  readonly factors = this.registry.track(new ScopedResource<AppliedFactors>());

  /** Abre en «Último periodo con datos»; si no hay cargas, pasa al año en curso al resolverse (ver `load`). */
  readonly preset = signal<PeriodPreset>('data');
  /** Último periodo con datos de la empresa (`null` si no hay cargas o aún no llegan). */
  readonly dataPeriod = signal<PeriodRange | null>(null);
  /** Se ofrece el atajo «Último periodo con datos»: hay cargas, o es lo que está elegido mientras se resuelve. */
  readonly dataPeriodOffered = computed(() => this.dataPeriod() !== null || this.preset() === 'data');
  /** Fechas escritas del rango a mano (vacías hasta que la persona las elige). */
  readonly customFrom = signal('');
  readonly customTo = signal('');
  /** Periodo pedido: el del atajo o, con rango a mano, el escrito (solo si es válido; si no, el último que se pidió). */
  readonly period = signal<EmissionsPeriod>(presetRange(DEFAULT_PERIOD_PRESET, new Date()));
  /** `true` con el rango a mano incompleto o inválido: no se pide nada y la pantalla lo explica. */
  readonly customInvalid = computed(() => this.preset() === 'custom' && !validCustomRange(this.customFrom(), this.customTo()));
  /** El servidor rechazó el periodo (`INVALID_PERIOD`): un solo mensaje para toda la pantalla en lugar de tres errores iguales. */
  readonly periodError = computed(() => [this.footprint, this.intensity, this.factors].map((r) => (r.error()?.code === 'INVALID_PERIOD' ? r.error() : null)).find((e) => e !== null) ?? null);

  /** Informe PDF: `generating` mientras se arma (una sola petición a la vez); `failed` tras un error, para ofrecer «Reintentar». */
  readonly reportStatus = signal<'idle' | 'generating' | 'failed'>('idle');
  /** Hay algo que informar: la huella llegó con viajes contabilizados en el periodo pedido y el periodo es válido (se usan los datos de la pantalla, no se pregunta de nuevo). */
  readonly canDownloadReport = computed(() => {
    const data = this.footprint.data();

    return this.footprint.status() === 'ready' && !!data && data.totals.tripsCalculated > 0 && !this.customInvalid() && !this.periodError();
  });
  private report$: Subscription | null = null;

  /** El periodo inicial aún no se resolvió con los periodos cargados; mientras tanto las tres secciones esperan por ellos. */
  private defaultPending = true;

  constructor() {
    this.registry.track({
      reset: () => {
        this.stopReport();
        this.defaultPending = true;
        this.dataPeriod.set(null);
        this.preset.set('data');
        this.customFrom.set('');
        this.customTo.set('');
        this.period.set(presetRange(DEFAULT_PERIOD_PRESET, new Date()));
      },
    });
  }

  /** Pide las tres secciones para el periodo vigente. */
  load(): void {
    const organizationId = this.context.activeOrganizationId();

    if (!organizationId) return this.resetData();

    if (this.defaultPending) {
      // Una sola petición de periodos sirve a las tres secciones; cada una pide lo suyo con el periodo ya resuelto.
      const ready$ = this.resolveDefaultPeriod(organizationId);

      this.footprint.load(ready$.pipe(switchMap(() => this.footprints.footprint(organizationId, this.range()))));
      this.intensity.load(ready$.pipe(switchMap(() => this.repository.intensity(organizationId, this.range()))));
      this.factors.load(ready$.pipe(switchMap(() => this.repository.appliedFactors(organizationId, this.range()))));

      return;
    }

    const range = this.range();

    this.footprint.load(this.footprints.footprint(organizationId, range));
    this.intensity.load(this.repository.intensity(organizationId, range));
    this.factors.load(this.repository.appliedFactors(organizationId, range));
  }

  /**
   * Descarga el informe PDF del periodo en pantalla con el rango YA resuelto (también con «Último periodo con datos»: se envían sus fechas, nunca el atajo). Una sola petición a la vez;
   * al terminar guarda el archivo con el nombre del servidor y avisa; si falla, avisa con el mensaje del catálogo y deja reintentar.
   */
  downloadReport(): void {
    const organizationId = this.context.activeOrganizationId();

    if (!organizationId || !this.canDownloadReport() || this.reportStatus() === 'generating') return;

    this.reportStatus.set('generating');
    this.report$ = this.repository.report(organizationId, this.range()).subscribe({
      next: (file) => {
        const name = file.fileName ?? REPORT_FILE_NAME;

        saveFile(this.document, file.blob, name);
        this.reportStatus.set('idle');
        this.toast.success(`Informe descargado: ${name}`);
      },
      error: (error: unknown) => {
        this.reportStatus.set('failed');
        this.toast.error(toAppError(error));
      },
    });
  }

  /** Cancela una descarga en curso (al salir de la pantalla o al cambiar de empresa). */
  stopReport(): void {
    this.report$?.unsubscribe();
    this.report$ = null;
    this.reportStatus.set('idle');
  }

  /** Reintenta una sola sección con el periodo vigente. */
  retry(section: EmissionsSection): void {
    const organizationId = this.context.activeOrganizationId();

    if (!organizationId) return;

    const period = this.period();
    const range: PeriodRange | undefined = period === 'ALL' ? undefined : period;

    if (section === 'footprint') this.footprint.load(this.footprints.footprint(organizationId, range));
    else if (section === 'intensity') this.intensity.load(this.repository.intensity(organizationId, range));
    else this.factors.load(this.repository.appliedFactors(organizationId, range));
  }

  selectPreset(preset: PeriodPreset): void {
    // Una elección de la persona manda sobre el periodo inicial.
    this.defaultPending = false;

    if (preset === 'data') {
      const latest = this.dataPeriod();

      if (!latest) return;

      this.preset.set(preset);
      this.period.set(latest);

      return this.load();
    }

    this.preset.set(preset);

    if (preset !== 'custom') {
      this.period.set(presetRange(preset, new Date()));

      return this.load();
    }

    const current = this.period();

    // Al pasar a «Rango de fechas» se parte del periodo que ya se ve, para editarlo en lugar de empezar vacío.
    if (!this.customFrom() && !this.customTo() && current !== 'ALL') {
      this.customFrom.set(current.from);
      this.customTo.set(current.to);
    }
  }

  /** Fija las fechas del rango a mano; pide los datos cuando las dos son válidas. */
  setCustomRange(from: string, to: string): void {
    this.defaultPending = false;
    this.customFrom.set(from);
    this.customTo.set(to);

    if (this.preset() === 'custom' && validCustomRange(from, to)) {
      this.period.set({ from, to });
      this.load();
    }
  }

  private range(): PeriodRange | undefined {
    const period = this.period();

    return period === 'ALL' ? undefined : period;
  }

  /** Pide los periodos cargados y abre en el último con datos; sin cargas o si falla la petición, queda el año en curso. */
  private resolveDefaultPeriod(organizationId: string): Observable<readonly ImportPeriod[]> {
    return this.imports.periods(organizationId).pipe(
      catchError(() => of([] as ImportPeriod[])),
      tap((list) => {
        const latest = latestDataPeriod(list);

        this.dataPeriod.set(latest);

        // Si la persona ya eligió otro periodo mientras llegaba la lista, no se le cambia.
        if (!this.defaultPending) return;

        this.defaultPending = false;

        if (latest) {
          this.period.set(latest);
        } else {
          this.preset.set(DEFAULT_PERIOD_PRESET);
          this.period.set(presetRange(DEFAULT_PERIOD_PRESET, new Date()));
        }
      }),
      shareReplay(1),
    );
  }

  private resetData(): void {
    this.footprint.reset();
    this.intensity.reset();
    this.factors.reset();
  }
}
