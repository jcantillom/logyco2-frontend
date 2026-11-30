import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, forkJoin, of, shareReplay, switchMap, tap } from 'rxjs';
import { ContextResetRegistry } from '../../core/org/context-reset';
import { OrganizationContext } from '../../core/org/organization-context';
import { ScopedResource } from '../../core/org/scoped-resource';
import { AnalysisOptions, CompareMode, ContributorDimension, EmissionsAnalysis, EmissionsAnalysisQuery } from '../../domain/models/emissions-analysis';
import { PeriodRange, latestDataPeriod } from '../../domain/models/period';
import { EmissionsAnalysisRepository } from '../../domain/repositories/emissions-analysis.repositories';
import { ImportsRepository } from '../../domain/repositories/imports.repositories';
import { DEFAULT_PERIOD_PRESET } from '../my-emissions/my-emissions.constants';
import { EmissionsPeriod, PeriodPreset, presetRange, validCustomRange } from '../my-emissions/my-emissions.period';
import { DEFAULT_DIMENSION, ParamSource, UrlPeriod, parseAnalysisUrl, toAnalysisUrl } from './emissions-analysis.filters';
import { DEFAULT_COMPARE } from './emissions-analysis.view';

/** Filas que se piden de cada bloque (el servidor agrupa el resto en «Otras»): cubre lo que la pantalla muestra en la ventana más alta. */
export const ANALYSIS_TOP = 10;

/**
 * «Análisis de emisiones» de la empresa activa: un solo recurso (el endpoint agregado entrega todos los bloques para los mismos filtros, así que los bloques no
 * fallan por separado) más las opciones de los desplegables, que fallan sin tumbar la pantalla. El periodo abre en el último periodo con datos (igual que Mis
 * emisiones); combustible, configuración, comparación y dimensión de «Top contribuyentes» viajan al servidor; la última petición manda (`ScopedResource`) y,
 * mientras llega otra, se conservan los datos anteriores. El estado se lee y se escribe en la dirección (`urlParams`/`restore`).
 */
@Injectable({ providedIn: 'root' })
export class EmissionsAnalysisFacade {
  private readonly repository = inject(EmissionsAnalysisRepository);
  private readonly imports = inject(ImportsRepository);
  private readonly context = inject(OrganizationContext);
  private readonly registry = inject(ContextResetRegistry);

  readonly analysis = this.registry.track(new ScopedResource<EmissionsAnalysis>());
  /** Opciones de los desplegables (`null` hasta que llegan o si fallaron). */
  readonly options = signal<AnalysisOptions | null>(null);

  readonly preset = signal<PeriodPreset>('data');
  readonly dataPeriod = signal<PeriodRange | null>(null);
  readonly dataPeriodOffered = computed(() => this.dataPeriod() !== null || this.preset() === 'data');
  readonly customFrom = signal('');
  readonly customTo = signal('');
  readonly period = signal<EmissionsPeriod>(presetRange(DEFAULT_PERIOD_PRESET, new Date()));
  readonly customInvalid = computed(() => this.preset() === 'custom' && !validCustomRange(this.customFrom(), this.customTo()));

  readonly fuel = signal<string | null>(null);
  readonly configuration = signal<string | null>(null);
  readonly compare = signal<CompareMode>(DEFAULT_COMPARE);
  readonly compareFrom = signal('');
  readonly compareTo = signal('');
  readonly compareInvalid = computed(() => this.compare() === 'custom' && !validCustomRange(this.compareFrom(), this.compareTo()));
  readonly by = signal<ContributorDimension>(DEFAULT_DIMENSION);

  /** Algo ya se eligió a mano o vino de la dirección: el periodo inicial por defecto no debe pisarlo. */
  private defaultPending = true;
  private boot$: Observable<unknown> | null = null;

  /** El estado de la pantalla como parámetros de la dirección: solo lo que se aparta de los valores por defecto. */
  readonly urlParams = computed(() => {
    const period = this.period();
    const preset = this.preset();
    const urlPeriod: UrlPeriod = preset === 'data' ? { kind: 'default' } : period === 'ALL' ? { kind: 'all' } : { kind: 'range', from: period.from, to: period.to };

    return toAnalysisUrl({ period: urlPeriod, fuel: this.fuel(), configuration: this.configuration(), compare: this.compare(), compareFrom: this.compareFrom(), compareTo: this.compareTo(), by: this.by() });
  });

  constructor() {
    this.registry.track({ reset: () => this.resetState() });
  }

  /** Lee los filtros de la dirección (validados). No pide nada: sigue `load()`. */
  restore(params: ParamSource): void {
    const state = parseAnalysisUrl(params);

    this.fuel.set(state.fuel);
    this.configuration.set(state.configuration);
    this.compare.set(state.compare);
    this.compareFrom.set(state.compareFrom);
    this.compareTo.set(state.compareTo);
    this.by.set(state.by);

    if (state.period.kind === 'range') {
      this.defaultPending = false;
      this.preset.set('custom');
      this.customFrom.set(state.period.from);
      this.customTo.set(state.period.to);
      this.period.set({ from: state.period.from, to: state.period.to });
    } else if (state.period.kind === 'all') {
      this.defaultPending = false;
      this.preset.set('all');
      this.period.set('ALL');
    } else {
      // Sin periodo en la dirección: «Último periodo con datos» (o el año en curso si no hay cargas).
      this.defaultPending = true;
      this.preset.set('data');
      this.customFrom.set('');
      this.customTo.set('');
      const latest = this.dataPeriod();

      this.period.set(latest ?? presetRange(DEFAULT_PERIOD_PRESET, new Date()));
    }
  }

  /** Pide el análisis con los filtros vigentes. Un rango (del periodo o de la comparación) a medias no pide nada: la pantalla lo explica. */
  load(): void {
    const organizationId = this.context.activeOrganizationId();

    if (!organizationId) return this.analysis.reset();
    if (this.customInvalid() || this.compareInvalid()) return;

    const ready$ = (this.boot$ ??= this.bootstrap(organizationId));

    this.analysis.load(ready$.pipe(switchMap(() => this.repository.analysis(organizationId, this.query()))));
  }

  retry(): void {
    this.load();
  }

  selectPreset(preset: PeriodPreset): void {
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

    if (!this.customFrom() && !this.customTo() && current !== 'ALL') {
      this.customFrom.set(current.from);
      this.customTo.set(current.to);
    }
  }

  setCustomRange(from: string, to: string): void {
    this.defaultPending = false;
    this.customFrom.set(from);
    this.customTo.set(to);

    if (this.preset() === 'custom' && validCustomRange(from, to)) {
      this.period.set({ from, to });
      this.load();
    }
  }

  selectFuel(code: string | null): void {
    this.fuel.set(code);
    this.load();
  }

  selectConfiguration(code: string | null): void {
    this.configuration.set(code);
    this.load();
  }

  selectCompare(mode: CompareMode): void {
    this.compare.set(mode);
    this.load();
  }

  setCompareRange(from: string, to: string): void {
    this.compareFrom.set(from);
    this.compareTo.set(to);
    this.load();
  }

  selectDimension(by: ContributorDimension): void {
    if (by === this.by()) return;

    this.by.set(by);
    this.load();
  }

  /** Vuelve a los valores por defecto de combustible, configuración y comparación (el periodo se conserva). */
  clearFilters(): void {
    this.fuel.set(null);
    this.configuration.set(null);
    this.compare.set(DEFAULT_COMPARE);
    this.compareFrom.set('');
    this.compareTo.set('');
    this.load();
  }

  private range(): PeriodRange | undefined {
    const period = this.period();

    return period === 'ALL' ? undefined : period;
  }

  private query(): EmissionsAnalysisQuery {
    const compareRange: PeriodRange | undefined = this.compare() === 'custom' ? { from: this.compareFrom(), to: this.compareTo() } : undefined;
    const period = this.range();

    return { period, fuelCode: this.fuel(), configurationCode: this.configuration(), compare: period ? this.compare() : 'none', compareRange, by: this.by(), top: ANALYSIS_TOP };
  }

  /**
   * Una sola vez por empresa: periodos cargados (para abrir en el último con datos) y opciones de los desplegables. Si la dirección traía un combustible o una
   * configuración que la empresa no tiene, cae a «Todos» (así no se pide con un valor que el servidor rechazaría). Si alguna petición falla, se sigue sin ella.
   */
  private bootstrap(organizationId: string): Observable<unknown> {
    return forkJoin({
      periods: this.imports.periods(organizationId).pipe(catchError(() => of(null))),
      options: this.repository.options(organizationId).pipe(catchError(() => of(null))),
    }).pipe(
      tap(({ periods, options }) => {
        const latest = latestDataPeriod(periods ?? []);

        this.dataPeriod.set(latest);
        this.options.set(options);

        if (options) {
          if (this.fuel() && !options.fuels.some((f) => f.code === this.fuel())) this.fuel.set(null);
          if (this.configuration() && !options.configurations.some((c) => c.code === this.configuration())) this.configuration.set(null);
        }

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

  private resetState(): void {
    this.boot$ = null;
    this.defaultPending = true;
    this.options.set(null);
    this.dataPeriod.set(null);
    this.preset.set('data');
    this.customFrom.set('');
    this.customTo.set('');
    this.period.set(presetRange(DEFAULT_PERIOD_PRESET, new Date()));
    this.fuel.set(null);
    this.configuration.set(null);
    this.compare.set(DEFAULT_COMPARE);
    this.compareFrom.set('');
    this.compareTo.set('');
    this.by.set(DEFAULT_DIMENSION);
  }
}
