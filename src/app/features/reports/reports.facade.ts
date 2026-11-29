import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';
import { EMPTY, Observable, Subscription, catchError, map, of, switchMap, tap } from 'rxjs';
import { AccessPolicy } from '../../core/auth/access-policy';
import { AppError } from '../../core/errors/app-error';
import { toAppError } from '../../core/errors/http-error-mapper';
import { ContextResetRegistry } from '../../core/org/context-reset';
import { OrganizationContext } from '../../core/org/organization-context';
import { ScopedResource } from '../../core/org/scoped-resource';
import { ToastService } from '../../core/notifications/toast.service';
import { DEFAULT_GRANULARITY, Granularity } from '../../domain/models/granularity';
import { ImportPeriod, ImportSummary } from '../../domain/models/imports';
import { firstDataYear, latestDataPeriod } from '../../domain/models/period';
import { ReportFormat, ReportGroupBy, ReportPeriods, ReportQuery } from '../../domain/models/reports';
import { ImportsRepository } from '../../domain/repositories/imports.repositories';
import { ReportsRepository } from '../../domain/repositories/reports.repositories';
import { saveFile } from '../imports/save-file';
import { PeriodChoice, choiceForPeriod, defaultChoice, fallbackFileName, normalizePlate, rangeProblem, reportErrorText, resolvePeriod } from './reports.view';

/** Cuántas cargas se ofrecen en el filtro «Carga» (las más recientes ya completadas). */
const IMPORT_FILE_OPTIONS = 50;

/**
 * Estado de «Reportes» de la empresa activa: periodo, granularidad, desglose y filtros, el listado por periodo y la descarga.
 *
 * - Todo lo entrega el servidor; aquí no se calcula nada ambiental. Cualquier cambio de criterio vuelve a pedir y cancela la petición anterior (`ScopedResource`).
 * - Abre en el último periodo con datos (el mismo que el Resumen, de los periodos cargados) y no en el año en curso, que puede estar vacío; si ese dato no llega,
 *   abre en el año en curso. De los mismos periodos sale el primer año con datos para el selector de año.
 * - Un «Rango» incompleto o inválido no se pide: la persona ve qué le falta.
 * - La descarga usa los mismos parámetros que el listado en pantalla, solo con permiso `reports:download`, y se cancela al salir de la pantalla o cambiar de empresa.
 * - Cambiar de empresa descarta todo (`ContextResetRegistry`).
 */
@Injectable({ providedIn: 'root' })
export class ReportsFacade {
  private readonly repository = inject(ReportsRepository);
  private readonly imports = inject(ImportsRepository);
  private readonly context = inject(OrganizationContext);
  private readonly access = inject(AccessPolicy);
  private readonly toast = inject(ToastService);
  private readonly document = inject(DOCUMENT);
  private readonly registry = inject(ContextResetRegistry);

  readonly report = this.registry.track(new ScopedResource<ReportPeriods>());
  /** Cargas completadas para el filtro «Carga»; solo quien puede cargar archivos las ve. */
  readonly importFiles = this.registry.track(new ScopedResource<ImportSummary[]>());

  readonly granularity = signal<Granularity>(DEFAULT_GRANULARITY);
  readonly period = signal<PeriodChoice>(defaultChoice(new Date()));
  readonly groupBy = signal<ReportGroupBy | null>(null);
  readonly fuel = signal('');
  readonly vehicleConfiguration = signal('');
  readonly plate = signal('');
  readonly importFileId = signal('');
  /** Primer año con datos y si se pudo saber (`false` hasta que llegan los periodos cargados o si fallan): el selector de año lo usa. */
  readonly firstYear = signal<number | null>(null);
  readonly yearsKnown = signal(false);

  /** Formato que se está descargando (`null` si ninguno). */
  readonly downloading = signal<ReportFormat | null>(null);
  readonly downloadError = signal<AppError | null>(null);

  readonly canDownload = computed(() => this.access.can('reports:download'));
  readonly canFilterByImport = computed(() => this.access.can('imports:create'));
  /** Qué le falta al rango escrito; `null` si el periodo es válido. */
  readonly periodProblem = computed(() => rangeProblem(this.period()));
  /** Lo que se pide al servidor; `null` si el periodo no es válido todavía. */
  readonly query = computed<ReportQuery | null>(() => {
    const period = resolvePeriod(this.period());

    if (period === null) return null;

    return {
      granularity: this.granularity(),
      period: period === 'ALL' ? undefined : period,
      groupBy: this.groupBy() ?? undefined,
      fuel: this.fuel() || undefined,
      vehicleConfiguration: this.vehicleConfiguration() || undefined,
      plate: this.plate() || undefined,
      importFileId: this.importFileId() || undefined,
    };
  });
  /** Hay algún filtro puesto (sin contar periodo, granularidad ni desglose). */
  readonly hasFilters = computed(() => !!(this.fuel() || this.vehicleConfiguration() || this.plate() || this.importFileId()));
  /** El rango no tiene ningún viaje, de ningún estado (todas las cubetas vacías o ninguna cubeta). */
  readonly isEmpty = computed(() => (this.report.data()?.rows ?? []).every((row) => row.empty));

  /** El periodo inicial aún no se resolvió con los periodos cargados; mientras tanto la primera petición del listado espera por ellos. */
  private defaultPending = true;
  private download$: Subscription | null = null;
  /** Cambia al cambiar de empresa: una descarga de la empresa anterior no se guarda. */
  private epoch = 0;

  constructor() {
    this.registry.track({ reset: () => this.resetState() });
  }

  /** Pide el listado y las opciones de los filtros de la empresa activa. */
  load(): void {
    this.loadReport();
    this.loadImportFiles();
  }

  /** Vuelve a pedir el listado con los criterios actuales. */
  reload(): void {
    this.loadReport();
  }

  setPeriod(change: Partial<PeriodChoice>): void {
    // Una elección de la persona manda sobre el periodo inicial.
    this.defaultPending = false;
    this.period.update((current) => {
      const next = { ...current, ...change };
      const previous = resolvePeriod(current);

      // Al pasar a «Rango» se parte del periodo que ya estaba elegido, para no empezar con campos vacíos.
      return change.kind === 'range' && !next.from && !next.to && previous && previous !== 'ALL' ? { ...next, from: previous.from, to: previous.to } : next;
    });
    this.loadReport();
  }

  setGranularity(granularity: Granularity): void {
    if (granularity === this.granularity()) return;

    this.granularity.set(granularity);
    this.loadReport();
  }

  setGroupBy(groupBy: ReportGroupBy | null): void {
    if (groupBy === this.groupBy()) return;

    this.groupBy.set(groupBy);
    this.loadReport();
  }

  setFuel(fuel: string): void {
    this.fuel.set(fuel);
    this.loadReport();
  }

  setVehicleConfiguration(code: string): void {
    this.vehicleConfiguration.set(code.trim().toUpperCase());
    this.loadReport();
  }

  setPlate(text: string): void {
    this.plate.set(normalizePlate(text));
    this.loadReport();
  }

  setImportFile(id: string): void {
    this.importFileId.set(id);
    this.loadReport();
  }

  /** Quita los filtros (conserva periodo, granularidad y desglose). */
  clearFilters(): void {
    this.fuel.set('');
    this.vehicleConfiguration.set('');
    this.plate.set('');
    this.importFileId.set('');
    this.loadReport();
  }

  /** Descarga el reporte con los criterios en pantalla; sin permiso o con otra descarga en curso no hace nada. */
  download(format: ReportFormat): void {
    const organizationId = this.context.activeOrganizationId();
    const query = this.query();

    if (!organizationId || !query || !this.canDownload() || this.downloading()) return;

    const epoch = this.epoch;

    this.downloading.set(format);
    this.downloadError.set(null);
    this.download$ = this.repository.download(organizationId, query, format).subscribe({
      next: (file) => {
        if (epoch !== this.epoch) return;

        // Sin `Content-Disposition` legible (otro origen) el nombre sale del mismo patrón del servidor.
        const period = query.period ?? this.report.data()?.period;
        const name = file.fileName ?? fallbackFileName(query.granularity, period, format) ?? `emisiones.${format}`;

        saveFile(this.document, file.blob, name);
        this.downloading.set(null);
        this.toast.success(`Descarga lista: ${name}`);
      },
      error: (error: unknown) => {
        if (epoch !== this.epoch) return;

        const app = toAppError(error);

        this.downloading.set(null);
        this.downloadError.set(app);
        this.toast.error(reportErrorText(app, 'No se pudo generar el archivo. Inténtalo de nuevo.'));
      },
    });
  }

  /** Al salir de la pantalla: una descarga a medias se cancela (si no, el archivo se guardaría en silencio después). */
  stop(): void {
    this.download$?.unsubscribe();
    this.download$ = null;
    this.downloading.set(null);
  }

  private loadReport(): void {
    const organizationId = this.context.activeOrganizationId();
    const query = this.query();

    if (!organizationId || !query) return this.report.reset();

    this.report.load(this.defaultPending ? this.resolveDefaultPeriod(organizationId).pipe(switchMap(() => this.requestReport(organizationId))) : this.requestReport(organizationId));
  }

  private requestReport(organizationId: string): Observable<ReportPeriods> {
    const query = this.query();

    return query ? this.repository.periods(organizationId, query) : EMPTY;
  }

  /** Pide los periodos cargados y deja como periodo el último con datos; si no hay cargas o la petición falla, queda el año en curso. */
  private resolveDefaultPeriod(organizationId: string): Observable<readonly ImportPeriod[] | null> {
    return this.imports.periods(organizationId).pipe(
      map((list): readonly ImportPeriod[] | null => list),
      catchError(() => of(null)),
      tap((list) => {
        this.defaultPending = false;
        this.yearsKnown.set(list !== null);
        this.firstYear.set(list ? firstDataYear(list) : null);

        const latest = list ? latestDataPeriod(list) : null;

        if (latest) this.period.set(choiceForPeriod(latest, new Date()));
      }),
    );
  }

  private loadImportFiles(): void {
    const organizationId = this.context.activeOrganizationId();

    if (!organizationId || !this.access.can('imports:create')) return this.importFiles.reset();

    this.importFiles.load(this.imports.list(organizationId, { page: 1, pageSize: IMPORT_FILE_OPTIONS }, 'COMPLETED').pipe(map((page) => [...page.items])), { keepData: true });
  }

  private resetState(): void {
    this.epoch++;
    this.defaultPending = true;
    this.firstYear.set(null);
    this.yearsKnown.set(false);
    this.stop();
    this.downloadError.set(null);
    this.granularity.set(DEFAULT_GRANULARITY);
    this.period.set(defaultChoice(new Date()));
    this.groupBy.set(null);
    this.fuel.set('');
    this.vehicleConfiguration.set('');
    this.plate.set('');
    this.importFileId.set('');
  }
}
