import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Observable, Subscription, catchError, debounceTime, distinctUntilChanged, map, of, shareReplay, switchMap, tap } from 'rxjs';
import { AccessPolicy } from '../../core/auth/access-policy';
import { SessionStore } from '../../core/auth/session.store';
import { AppError } from '../../core/errors/app-error';
import { toAppError } from '../../core/errors/http-error-mapper';
import { ContextResetRegistry } from '../../core/org/context-reset';
import { OrganizationContext } from '../../core/org/organization-context';
import { BatchItem, BatchPreviewRow, BatchPreviewSummary, BatchSaveSummary, BatchSavedRow, ManualPlace, ManualUnit } from '../../domain/models/manual-trips';
import { ManualTripsRepository } from '../../domain/repositories/manual-trips.repositories';
import { OperationsFacade } from './operations.facade';
import { fuelOf } from './registration.view';
import { batchDraftKey, fromDraft, readBatchDraft, toDraft, writeBatchDraft } from './trip-batch.draft';
import { normalizePlate, parsePaste } from './trip-batch.paste';
import { matchPlace } from './trip-batch.places';
import { BATCH_MAX, GridRow, PlaceCell, RowState, blankCell, blankRow, displayDate, isBlank, newClientRef, rowState, signatureOf, toTripInput } from './trip-batch.view';
import { TripLogbookFacade } from './trip-logbook.facade';

/** Espera tras el último cambio de la cuadrícula antes de pedir la vista previa del lote. */
export const BATCH_PREVIEW_DEBOUNCE_MS = 400;
const DRAFT_DEBOUNCE_MS = 500;
/** Cuántas sugerencias del catálogo se piden para emparejar un municipio escrito. */
const PLACE_LOOKUP = 8;
const VEHICLE_LOOKUP = 6;
/** Filas por página mientras la pantalla no mide el alto disponible. */
export const DEFAULT_PAGE_SIZE = 8;

export type BatchPreviewStatus = 'idle' | 'loading' | 'ready' | 'error';
export type PlaceField = 'origin' | 'destination';
export type TextField = 'plate' | 'dateText' | 'cargo' | 'km' | 'consumption' | 'consumptionUnit' | 'efficiency' | 'efficiencyUnit';

export interface BatchCounts {
  /** Filas con contenido (las ya guardadas incluidas). */
  readonly total: number;
  readonly ready: number;
  readonly repeated: number;
  /** Rechazadas por el servidor. */
  readonly rejected: number;
  /** Faltan datos o hay un valor que corregir. */
  readonly pending: number;
  readonly saved: number;
}

/**
 * «Varios»: cuadrícula de hasta 25 viajes con vista previa del lote y un solo guardado. Todo lo calcula el servidor; aquí solo viven lo escrito, la paginación y las decisiones de la persona.
 *
 * - Vista previa: cada cambio de una fila completa pide `POST /trips/batch/preview` tras 400 ms y cancela la anterior (`switchMap`).
 * - Guardar: `POST /trips/batch`; cada fila lleva su `client_ref` desde que nace y lo conserva si se reintenta; si la fila cambia después de un intento, recibe otro.
 * - Municipios: el catálogo los confirma; con varios parecidos la persona elige, nunca se adivina. Borrador local por persona y empresa.
 */
@Injectable({ providedIn: 'root' })
export class TripBatchFacade {
  private readonly repository = inject(ManualTripsRepository);
  private readonly operations = inject(OperationsFacade);
  private readonly logbook = inject(TripLogbookFacade);
  private readonly context = inject(OrganizationContext);
  private readonly access = inject(AccessPolicy);
  private readonly session = inject(SessionStore);
  private readonly registry = inject(ContextResetRegistry);
  private readonly destroyRef = inject(DestroyRef);

  readonly rows = signal<readonly GridRow[]>([blankRow()]);
  readonly page = signal(0);
  readonly pageSize = signal(DEFAULT_PAGE_SIZE);
  /** «Más columnas»: consumo y rendimiento declarado por fila. */
  readonly extras = signal(false);
  readonly fuelByPlate = signal<Readonly<Record<string, string | null>>>({});

  readonly previewRows = signal<ReadonlyMap<string, BatchPreviewRow>>(new Map());
  readonly previewSummary = signal<BatchPreviewSummary | null>(null);
  readonly previewStatus = signal<BatchPreviewStatus>('idle');
  readonly previewError = signal<AppError | null>(null);
  /** Firma de lo que mostró la última vista previa: si no coincide con lo escrito, la fila aún se está revisando. */
  private readonly previewedFor = signal('');
  private readonly retryTick = signal(0);

  readonly saving = signal(false);
  readonly saveError = signal<AppError | null>(null);
  readonly saveSummary = signal<BatchSaveSummary | null>(null);
  readonly announcement = signal('');
  readonly notice = signal<string | null>(null);
  readonly draftSaved = signal(false);
  /** Sube cada vez que la pantalla debe llevar el foco a una celda: `{ key, column }`. */
  readonly focusRequest = signal<{ readonly key: string; readonly column: string; readonly tick: number } | null>(null);

  readonly canRegister = computed(() => this.access.can('imports:create'));
  readonly options = this.logbook.options;

  private readonly items = computed<readonly BatchItem[]>(() =>
    this.rows()
      .filter((row) => !row.saved)
      .flatMap((row) => {
        const trip = toTripInput(row);

        return trip ? [{ clientRef: row.clientRef, trip }] : [];
      }),
  );
  private readonly currentSignature = computed(() => JSON.stringify(this.items()));
  private readonly checking = computed(() => this.items().length > 0 && (this.previewStatus() === 'loading' || this.previewedFor() !== this.currentSignature()) && this.previewStatus() !== 'error');

  readonly states = computed<ReadonlyMap<string, RowState>>(() => {
    const [previews, checking] = [this.previewRows(), this.checking()];

    return new Map(this.rows().map((row) => [row.key, rowState(row, previews.get(row.clientRef), checking)]));
  });
  readonly counts = computed<BatchCounts>(() => {
    const states = [...this.states().values()];
    const count = (...wanted: RowState[]): number => states.filter((state) => wanted.includes(state)).length;

    return { total: states.filter((state) => state !== 'blank').length, ready: count('ready'), repeated: count('repeated'), rejected: count('rejected'), pending: count('invalid', 'incomplete', 'checking'), saved: count('saved') };
  });
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.rows().length / this.pageSize())));
  readonly pageRows = computed(() => {
    const start = Math.min(this.page(), this.pageCount() - 1) * this.pageSize();

    return this.rows().slice(start, start + this.pageSize());
  });
  /** Número de fila (desde 1) de cada fila que se parece a una anterior del mismo envío, para decir «Repite la fila 2». */
  readonly repeatNotes = computed<ReadonlyMap<string, number>>(() => {
    const [items, previews, rows] = [this.items(), this.previewRows(), this.rows()];
    const notes = new Map<string, number>();

    for (const [clientRef, preview] of previews) {
      const earlier = preview.repeatedInBatchWith === null ? undefined : items[preview.repeatedInBatchWith];
      const number = earlier ? rows.findIndex((row) => row.clientRef === earlier.clientRef) + 1 : 0;
      const row = rows.find((candidate) => candidate.clientRef === clientRef);

      if (row && number > 0) notes.set(row.key, number);
    }

    return notes;
  });
  readonly canAdd = computed(() => this.rows().length < BATCH_MAX);
  /** Hay algo escrito que se perdería al salir. */
  readonly hasContent = computed(() => this.rows().some((row) => !isBlank(row) && !row.saved));
  readonly hasSaved = computed(() => this.counts().saved > 0);

  private readonly placeRequests = new Map<string, Subscription>();
  private readonly placeLookups = new Map<string, Observable<readonly ManualPlace[] | null>>();
  private readonly fuelRequests = new Set<string>();
  private draftSerial = 0;

  constructor() {
    this.registry.track({ reset: () => this.reset() });

    toObservable(computed(() => ({ items: this.items(), tick: this.retryTick() })))
      .pipe(
        debounceTime(BATCH_PREVIEW_DEBOUNCE_MS),
        distinctUntilChanged((a, b) => a.tick === b.tick && JSON.stringify(a.items) === JSON.stringify(b.items)),
        switchMap(({ items }) => this.previewOf(items)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();

    toObservable(this.rows)
      .pipe(debounceTime(DRAFT_DEBOUNCE_MS), takeUntilDestroyed(this.destroyRef))
      .subscribe((rows) => this.persist(rows));
  }

  /** Al entrar al modo: si la cuadrícula está en blanco, recupera el borrador de esta persona y empresa. */
  enter(): void {
    if (this.rows().every(isBlank) && !this.hasSaved()) this.restore();
  }

  // ------------------------------------------------------------------ editar celdas

  setText(key: string, field: TextField, value: string): void {
    this.update(key, { [field]: value } as Partial<GridRow>);

    if (field === 'plate') this.ensureFuel(value);
  }

  /** Al salir de la fecha se muestra como `dd/mm/aaaa` si se entendió. */
  commitDate(key: string): void {
    const row = this.row(key);

    if (row && row.dateText !== displayDate(row.dateText)) this.update(key, { dateText: displayDate(row.dateText) });
  }

  typePlace(key: string, field: PlaceField, text: string): void {
    this.placeRequests.get(`${key}:${field}`)?.unsubscribe();
    this.update(key, { [field]: { ...blankCell(), text, state: text.trim() ? 'typed' : 'empty' } } as Partial<GridRow>);
  }

  /** Al salir de la celda (o con Enter): el catálogo confirma el municipio escrito. */
  commitPlace(key: string, field: PlaceField): void {
    const cell = this.row(key)?.[field];

    if (cell?.state === 'typed') this.resolvePlace(key, field);
  }

  pickPlace(key: string, field: PlaceField, code: string): void {
    const place = this.row(key)?.[field].options.find((option) => option.code === code);

    if (place) this.update(key, { [field]: { text: place.label, place, options: [], state: 'resolved' } } as Partial<GridRow>);
  }

  setUnit(key: string, field: 'consumptionUnit' | 'efficiencyUnit', unit: string): void {
    this.update(key, { [field]: unit } as Partial<GridRow>);
  }

  /** «Es otro viaje distinto»: la fila repetida se guarda confirmándolo. */
  setDistinct(key: string, distinct: boolean): void {
    this.update(key, { distinct });
  }

  setExtras(open: boolean): void {
    this.extras.set(open);

    if (open) this.rows().forEach((row) => this.ensureFuel(row.plate));
  }

  /** Las unidades que ofrece el combustible del vehículo de la fila (el servidor las define); vacías mientras no se conozca el vehículo. */
  unitsFor(row: GridRow, kind: 'consumption' | 'efficiency'): readonly ManualUnit[] {
    const fuel = fuelOf(this.options.data(), this.fuelByPlate()[normalizePlate(row.plate)] ?? null);

    return fuel ? (kind === 'consumption' ? fuel.consumptionUnits : fuel.efficiencyUnits) : [];
  }

  // ------------------------------------------------------------------ filas

  /** Agrega una fila al final y lleva el foco a su celda `column`. */
  addRow(column = 'plate'): void {
    if (!this.canAdd()) return;

    const row = blankRow();

    this.rows.update((rows) => [...rows, row]);
    this.showRow(row.key);
    this.focus(row.key, column);
  }

  removeRow(key: string): void {
    const rows = this.rows().filter((row) => row.key !== key);

    this.rows.set(rows.length > 0 ? rows : [blankRow()]);
    this.page.update((page) => Math.min(page, this.pageCount() - 1));
    this.announcement.set('Fila eliminada.');
  }

  /** Copia la fila (placa, ruta y datos, nunca su referencia ni su guardado) justo debajo. */
  duplicateRow(key: string): void {
    const source = this.row(key);

    if (!source) return;

    if (!this.canAdd()) {
      this.announcement.set(`Ya hay ${BATCH_MAX} filas: es el máximo de un envío.`);

      return;
    }

    const copy: GridRow = { ...source, key: crypto.randomUUID(), clientRef: newClientRef(), sentSignature: null, distinct: false, saveError: null, saved: null };

    this.rows.update((rows) => rows.flatMap((row) => (row.key === key ? [row, copy] : [row])));
    this.showRow(copy.key);
    this.focus(copy.key, 'date');
    this.announcement.set('Fila duplicada.');
  }

  goToPage(page: number): void {
    this.page.set(Math.max(0, Math.min(page, this.pageCount() - 1)));
  }

  setPageSize(size: number): void {
    if (size === this.pageSize()) return;

    this.pageSize.set(size);
    this.page.update((page) => Math.min(page, this.pageCount() - 1));
  }

  /** Deja la página que contiene la fila a la vista. */
  showRow(key: string): void {
    const index = this.rows().findIndex((row) => row.key === key);

    if (index >= 0) this.page.set(Math.floor(index / this.pageSize()));
  }

  focus(key: string, column: string): void {
    this.focusRequest.update((current) => ({ key, column, tick: (current?.tick ?? 0) + 1 }));
  }

  // ------------------------------------------------------------------ pegar

  /** Pega lo copiado de una hoja de cálculo: las filas en blanco se reemplazan y las demás se conservan; lo que pase de 25 se descarta y se avisa. */
  paste(text: string): void {
    const kept = this.rows().filter((row) => !isBlank(row));
    const parsed = parsePaste(text, Math.max(0, BATCH_MAX - kept.length));

    if (parsed.rows.length === 0) {
      this.notice.set(parsed.dropped > 0 ? `Ya hay ${BATCH_MAX} filas: no cupo nada más.` : 'No se encontraron filas en lo pegado.');

      return;
    }

    const pasted = parsed.rows.map((row): GridRow => ({
      ...blankRow(),
      plate: row.plate,
      dateText: displayDate(row.dateText),
      origin: row.origin ? { ...blankCell(), text: row.origin, state: 'typed' } : blankCell(),
      destination: row.destination ? { ...blankCell(), text: row.destination, state: 'typed' } : blankCell(),
      cargo: row.cargo,
      km: row.km,
      consumption: row.consumption,
      efficiency: row.efficiency,
    }));

    this.rows.set([...kept, ...pasted]);
    this.page.set(Math.floor(kept.length / this.pageSize()));

    if (parsed.usesExtraColumns) this.setExtras(true);

    pasted.forEach((row) => {
      this.resolvePlace(row.key, 'origin');
      this.resolvePlace(row.key, 'destination');
      this.ensureFuel(row.plate);
    });

    const dropped = parsed.dropped > 0 ? ` ${parsed.dropped} no ${parsed.dropped === 1 ? 'cupo' : 'cupieron'} (máximo ${BATCH_MAX}).` : '';
    const message = `Se ${pasted.length === 1 ? 'pegó 1 fila' : `pegaron ${pasted.length} filas`}.${dropped} Revisa los municipios y los datos marcados.`;

    this.notice.set(message);
    this.announcement.set(message);
  }

  // ------------------------------------------------------------------ guardar

  /** «Guardar N viajes»: guarda solo las filas listas; las repetidas sin confirmar, las rechazadas y las incompletas se quedan para corregir. */
  save(): void {
    const organizationId = this.context.activeOrganizationId();

    if (!organizationId || this.saving() || !this.canRegister()) return;

    const ready = this.rows().filter((row) => this.states().get(row.key) === 'ready');
    const items = ready.flatMap((row) => {
      const trip = toTripInput(row);

      return trip ? [{ clientRef: row.clientRef, trip }] : [];
    });

    if (items.length === 0) return;

    const sent = new Map(ready.map((row) => [row.clientRef, signatureOf(row)]));

    this.rows.update((rows) => rows.map((row) => (sent.has(row.clientRef) ? { ...row, sentSignature: sent.get(row.clientRef) ?? null } : row)));
    this.saving.set(true);
    this.saveError.set(null);
    this.repository.registerBatch(organizationId, items).subscribe({
      next: (outcome) => {
        this.saving.set(false);
        this.saveSummary.set(outcome.summary);
        this.applySaved(outcome.rows);
      },
      error: (error: unknown) => {
        // `COMPANY_BUSY`, red caída y demás: nada se guardó y lo escrito se conserva; reintentar con las mismas referencias es seguro.
        this.saving.set(false);
        this.saveError.set(toAppError(error));
      },
    });
  }

  /** «Reintentar» tras un fallo de la vista previa. */
  retryPreview(): void {
    this.retryTick.update((tick) => tick + 1);
  }

  /** Después de guardar: quita de la cuadrícula las filas guardadas para registrar otra tanda; las que no se guardaron se conservan. */
  startOver(): void {
    const rest = this.rows().filter((row) => !row.saved);

    this.rows.set(rest.length > 0 ? rest : [blankRow()]);
    this.page.set(0);
    this.saveSummary.set(null);
    this.notice.set(null);
    this.focus(this.rows()[0].key, 'plate');
  }

  /** «Descartar borrador»: deja la cuadrícula en blanco y borra lo guardado en el navegador. */
  discard(): void {
    this.blank();
    this.removeDraft();
    this.announcement.set('Borrador descartado.');
    this.focus(this.rows()[0].key, 'plate');
  }

  // ------------------------------------------------------------------ privado

  private row(key: string): GridRow | undefined {
    return this.rows().find((row) => row.key === key);
  }

  /** Cambia una fila: lo que cambia invalida el resultado del servidor, la confirmación de «es otro viaje» y, si ya se intentó guardar, la referencia (la clave de un intento solo vale para el mismo viaje). */
  private update(key: string, change: Partial<GridRow>): void {
    this.rows.update((rows) =>
      rows.map((row) => {
        if (row.key !== key) return row;

        const next: GridRow = { ...row, ...change, saveError: null };
        const changed = signatureOf(next) !== signatureOf(row);

        return {
          ...next,
          distinct: 'distinct' in change ? next.distinct : changed ? false : next.distinct,
          ...(changed && row.sentSignature ? { clientRef: newClientRef(), sentSignature: null } : {}),
        };
      }),
    );
    this.saveSummary.set(null);
  }

  private applySaved(results: readonly BatchSavedRow[]): void {
    const byRef = new Map(results.map((result) => [result.clientRef, result]));

    this.rows.update((rows) =>
      rows.map((row) => {
        const result = byRef.get(row.clientRef);

        if (!result) return row;

        if (result.status === 'CREATED')
          return { ...row, saved: { tripRef: result.tripRef, tripId: result.tripId, kgCo2: result.result?.kgCo2 ?? null, calculated: result.result?.status === 'CALCULATED', replayed: result.replayed }, saveError: null };

        return { ...row, saveError: result };
      }),
    );

    const summary = this.saveSummary();

    this.announcement.set(summary ? `Se guardaron ${summary.created} viajes. ${summary.rejected + summary.repeated > 0 ? `${summary.rejected + summary.repeated} quedaron por corregir.` : ''}` : '');
    this.operations.reload();
    this.afterSaveDraft();
  }

  private previewOf(items: readonly BatchItem[]): Observable<never> {
    const organizationId = this.context.activeOrganizationId();
    const signature = JSON.stringify(items);

    this.previewError.set(null);

    if (items.length === 0 || !organizationId) {
      this.previewRows.set(new Map());
      this.previewSummary.set(null);
      this.previewStatus.set('idle');
      this.previewedFor.set(signature);

      return of();
    }

    this.previewStatus.set('loading');

    return this.repository.previewBatch(organizationId, items).pipe(
      tap((outcome) => {
        this.previewRows.set(new Map(outcome.rows.flatMap((row) => (row.clientRef ? [[row.clientRef, row] as const] : []))));
        this.previewSummary.set(outcome.summary);
        this.previewStatus.set('ready');
        this.previewedFor.set(signature);
      }),
      catchError((error: unknown) => {
        this.previewError.set(toAppError(error));
        this.previewStatus.set('error');

        return of();
      }),
      switchMap(() => of()),
    );
  }

  private resolvePlace(key: string, field: PlaceField): void {
    const organizationId = this.context.activeOrganizationId();
    const text = this.row(key)?.[field].text.trim();

    if (!organizationId || !text) return;

    this.placeRequests.get(`${key}:${field}`)?.unsubscribe();
    this.setCell(key, field, text, { state: 'resolving' });
    this.placeRequests.set(
      `${key}:${field}`,
      this.lookup(organizationId, text).subscribe((results) => {
        // La persona pudo seguir escribiendo mientras tanto: solo cuenta si la celda sigue con el mismo texto.
        if (this.row(key)?.[field].text.trim() !== text) return;

        const match = results === null ? ({ kind: 'none' } as const) : matchPlace(text, results);

        this.setCell(key, field, text, match.kind === 'resolved' ? { state: 'resolved', place: match.place, text: match.place.label } : match.kind === 'ambiguous' ? { state: 'ambiguous', options: match.options } : { state: 'none' });
      }),
    );
  }

  /** Los municipios que el catálogo da para un texto: lo ya consultado (o en camino) no se vuelve a pedir; `null` si la consulta falló. */
  private lookup(organizationId: string, text: string): Observable<readonly ManualPlace[] | null> {
    const key = text.toLowerCase();
    const known = this.placeLookups.get(key);

    if (known) return known;

    const request = this.repository.places(organizationId, text, PLACE_LOOKUP).pipe(
      catchError(() => {
        // Un fallo no se recuerda: la próxima vez se vuelve a preguntar.
        this.placeLookups.delete(key);

        return of(null);
      }),
      shareReplay(1),
    );

    this.placeLookups.set(key, request);

    return request;
  }

  /** Cambia solo la celda (sin pasar por `update`: resolver un municipio no es una edición de la persona). */
  private setCell(key: string, field: PlaceField, text: string, change: Partial<PlaceCell>): void {
    this.rows.update((rows) => rows.map((row) => (row.key === key && row[field].text.trim() === text ? { ...row, [field]: { ...row[field], ...change } } : row)));
  }

  private ensureFuel(rawPlate: string): void {
    const organizationId = this.context.activeOrganizationId();
    const plate = normalizePlate(rawPlate);

    if (!this.extras() || !organizationId || plate.length < 5 || plate in this.fuelByPlate() || this.fuelRequests.has(plate)) return;

    this.fuelRequests.add(plate);
    this.repository
      .vehicles(organizationId, plate, VEHICLE_LOOKUP)
      .pipe(
        map((vehicles) => vehicles.find((vehicle) => normalizePlate(vehicle.plate) === plate)?.fuelType ?? null),
        catchError(() => of(null)),
      )
      .subscribe((fuel) => {
        this.fuelRequests.delete(plate);
        this.fuelByPlate.update((current) => ({ ...current, [plate]: fuel }));
      });
  }

  private storageKey(): string | null {
    const [organizationId, userId] = [this.context.activeOrganizationId(), this.session.user()?.id];

    return organizationId && userId ? batchDraftKey(organizationId, userId) : null;
  }

  private persist(rows: readonly GridRow[]): void {
    const key = this.storageKey();
    const serial = ++this.draftSerial;

    if (!key) return;

    // El borrador cambió después de pedir esta escritura: lo más nuevo manda.
    if (serial === this.draftSerial) this.draftSaved.set(writeBatchDraft(key, toDraft(rows)));
  }

  private afterSaveDraft(): void {
    this.persist(this.rows());
  }

  private removeDraft(): void {
    const key = this.storageKey();

    this.draftSerial++;

    if (key) writeBatchDraft(key, { version: 1, rows: [] });

    this.draftSaved.set(false);
  }

  private restore(): void {
    const key = this.storageKey();
    const draft = key ? readBatchDraft(key) : null;

    if (!draft) return;

    const rows = fromDraft(draft);

    this.rows.set(rows);
    this.draftSaved.set(true);
    this.notice.set('Se recuperó el borrador que tenía sin guardar.');
    rows.forEach((row) => {
      if (row.origin.state === 'typed') this.resolvePlace(row.key, 'origin');

      if (row.destination.state === 'typed') this.resolvePlace(row.key, 'destination');
    });
  }

  private blank(): void {
    this.placeRequests.forEach((request) => request.unsubscribe());
    this.placeRequests.clear();
    this.rows.set([blankRow()]);
    this.page.set(0);
    this.saveError.set(null);
    this.saveSummary.set(null);
    this.notice.set(null);
  }

  /** Cambio de empresa o cierre de sesión: nada de la anterior queda en pantalla ni en memoria. */
  private reset(): void {
    this.blank();
    this.placeLookups.clear();
    this.fuelRequests.clear();
    this.fuelByPlate.set({});
    this.previewRows.set(new Map());
    this.previewSummary.set(null);
    this.previewStatus.set('idle');
    this.previewError.set(null);
    this.previewedFor.set('');
    this.announcement.set('');
    this.draftSaved.set(false);
    this.extras.set(false);
  }
}
