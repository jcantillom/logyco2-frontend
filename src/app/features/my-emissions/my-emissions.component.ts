import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { reloadOnContextChange } from '../../core/org/organization-context';
import { OrgRequiredComponent } from '../../shared/ui/org-required.component';
import { PageHeroComponent } from '../../shared/ui/page-hero.component';
import { TabItem, TabStripComponent } from '../../shared/ui/tabs/tab-strip.component';
import { MethodologyDialogComponent } from '../dashboard/methodology-dialog.component';
import { MethodologyFacade } from '../dashboard/methodology.facade';
import { AppliedFactorsSectionComponent } from './applied-factors-section.component';
import { DataQualitySectionComponent } from './data-quality-section.component';
import { FiguresSectionComponent } from './figures-section.component';
import { MethodologySectionComponent } from './methodology-section.component';
import { MyEmissionsFacade } from './my-emissions.facade';
import { PeriodFilterComponent } from './period-filter.component';
import { ScopeSectionComponent } from './scope-section.component';
import { BREAKDOWN_ROWS_SHORT, BREAKDOWN_ROWS_TALL, FACTORS_PAGE_SIZE, FACTORS_PAGE_SIZE_SHORT, FACTORS_PAGE_SIZE_TALL, SHORT_VIEWPORT_PX, TALL_VIEWPORT_PX, TOP_BREAKDOWN_ROWS } from './my-emissions.constants';
import { compactPeriodText } from './my-emissions.view';

export type EmissionsTab = 'figures' | 'scope' | 'factors' | 'method' | 'quality';

const TABS: readonly (TabItem & { readonly id: EmissionsTab; readonly needsTrips: boolean })[] = [
  { id: 'figures', label: 'Cifras', needsTrips: false },
  { id: 'scope', label: 'Alcance', needsTrips: true },
  { id: 'factors', label: 'Factores aplicados', needsTrips: true },
  { id: 'method', label: 'Metodología', needsTrips: false },
  { id: 'quality', label: 'Calidad del dato', needsTrips: false },
];

/**
 * «Mis emisiones»: la vista técnica de los datos vivos de la empresa. La vista cabe en una pantalla SIN scroll (ruta `fit`): un encabezado compacto con el periodo común
 * y una navegación por pestañas (Cifras, Alcance, Factores aplicados, Metodología y Calidad del dato) que muestra una sección a la vez. Cada sección carga, falla y
 * reintenta por su cuenta. Sin viajes contabilizados se oculta Factores. No repite las series ni las gráficas del Resumen. Contenedor: pide los datos a
 * `MyEmissionsFacade`; las secciones son presentacionales.
 */
@Component({
  selector: 'app-my-emissions',
  imports: [OrgRequiredComponent, PageHeroComponent, TabStripComponent, PeriodFilterComponent, FiguresSectionComponent, AppliedFactorsSectionComponent, ScopeSectionComponent, MethodologySectionComponent, DataQualitySectionComponent, MethodologyDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:resize)': 'onResize()' },
  styles: [
    `
      :host { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }
      app-org-required { display: contents; }
      .page { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; gap: 10px; }
      .top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; }
      .top app-page-hero { flex: 1 1 360px; min-width: 0; }
      .period { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; padding: 6px 14px; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); box-shadow: var(--shadow); }
      .range { margin: 0; padding-left: 14px; border-left: 1px solid var(--c-bd); font-size: 0.9rem; font-weight: 600; color: var(--c-text2); font-variant-numeric: tabular-nums; white-space: nowrap; }
      @media (max-width: 1100px) { .range { border-left: 0; padding-left: 0; } }
      .panel { padding: 12px 16px; border-radius: 16px; min-width: 0; }
      .hint { margin: 0; padding: 14px 16px; }
      .tabs-row { display: flex; align-items: stretch; gap: 12px; }
      .tabs-row app-tab-strip { flex: 1 1 auto; min-width: 0; }
      .report { flex: none; display: flex; align-items: center; border-bottom: 1px solid var(--c-bd); padding-bottom: 2px; }
      .report .btn { gap: 8px; white-space: nowrap; }
      .report svg { flex: none; width: 16px; height: 16px; fill: none; stroke: currentcolor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
      .spin { flex: none; width: 14px; height: 14px; border: 2px solid color-mix(in srgb, currentcolor 30%, transparent); border-top-color: currentcolor; border-radius: 50%; animation: me-spin 0.8s linear infinite; }
      @keyframes me-spin { to { transform: rotate(360deg); } }
      @media (prefers-reduced-motion: reduce) { .spin { animation-duration: 2.4s; } }
      .alert { align-items: center; flex-wrap: wrap; }
      @media (max-height: 859px) { .page { gap: 6px; } .panel { padding: 8px 12px; } .period { padding: 3px 12px; } }
    `,
  ],
  template: `
    <div class="page">
      <app-org-required>
        <header class="top">
          <app-page-hero title="Mis emisiones" subtitle="Consulta la huella del periodo, su distribución y la calidad del dato." [dense]="true" [art]="false" />
          <div class="period">
            <app-emissions-period [preset]="facade.preset()" [customFrom]="facade.customFrom()" [customTo]="facade.customTo()" [invalid]="facade.customInvalid()" [hasDataPeriod]="facade.dataPeriodOffered()" (presetChange)="facade.selectPreset($event)" (rangeChange)="facade.setCustomRange($event.from, $event.to)" />
            @if (!facade.customInvalid()) { <p class="range" data-testid="period-text">{{ rangeText() }}</p> }
          </div>
        </header>

        @if (facade.customInvalid()) {
          <p class="card hint muted" data-testid="custom-pending">Elige una fecha inicial y una final para ver las cifras de ese rango.</p>
        } @else if (facade.periodError(); as problem) {
          <div class="alert alert-danger" role="alert" data-testid="period-error">
            <strong style="flex: 1 1 260px">{{ problem.message }}</strong>
            <button type="button" class="btn btn-secondary btn-sm" data-testid="period-retry" (click)="facade.load()">Reintentar</button>
          </div>
        } @else {
          <div class="tabs-row">
            <app-tab-strip [tabs]="tabs()" [selected]="active()" ariaLabel="Secciones de Mis emisiones" idBase="me" data-testid="tabs" (selectedChange)="onTab($event)" />
            <div class="report">
              <button type="button" class="btn btn-secondary btn-sm" data-testid="report-download" [disabled]="!facade.canDownloadReport() || generating()" [attr.aria-busy]="generating()" [attr.title]="facade.canDownloadReport() ? null : reportHint()" (click)="facade.downloadReport()">
                @if (generating()) { <span class="spin" aria-hidden="true"></span> } @else { <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7zM14 3v4h4M9 13h6M9 17h6" /></svg> }
                {{ reportLabel() }}
              </button>
              <span class="sr-only" role="status" aria-live="polite" data-testid="report-status">{{ generating() ? 'Generando informe…' : '' }}</span>
            </div>
          </div>
          <div class="card panel" id="me-panel" role="tabpanel" [attr.aria-labelledby]="'me-tab-' + active()" tabindex="0" data-testid="panel">
            @switch (active()) {
              @case ('figures') {
                <app-figures-section [topRows]="breakdownRows()" [factors]="facade.factors.data()" (openMethod)="tab.set('method')" [footprint]="facade.footprint.data()" [footprintStatus]="facade.footprint.status()" [footprintError]="facade.footprint.error()" [intensity]="facade.intensity.data()" [intensityStatus]="facade.intensity.status()" [intensityError]="facade.intensity.error()" (retryFootprint)="facade.retry('footprint')" (retryIntensity)="facade.retry('intensity')" />
              }
              @case ('scope') {
                <app-scope-section [report]="facade.intensity.data()" [status]="facade.intensity.status()" [error]="facade.intensity.error()" (retry)="facade.retry('intensity')" />
              }
              @case ('factors') {
                <app-applied-factors-section [data]="facade.factors.data()" [pageSize]="factorsPageSize()" [status]="facade.factors.status()" [error]="facade.factors.error()" (retry)="facade.retry('factors')" />
              }
              @case ('method') {
                <app-methodology-section [methodology]="methodology.methodology.data()" [ref]="facade.footprint.data()?.methodology ?? null" [status]="methodology.methodology.status()" [error]="methodology.methodology.error()" (retry)="methodology.load()" (open)="methodology.show()" />
              }
              @default {
                <app-data-quality-section [footprint]="facade.footprint.data()" [status]="facade.footprint.status()" [error]="facade.footprint.error()" (retry)="facade.retry('footprint')" />
              }
            }
          </div>
        }
      </app-org-required>
    </div>
    @if (methodology.open()) {
      <app-methodology-dialog [footprint]="facade.footprint.data()" (closed)="methodology.hide()" />
    }
  `,
})
export class MyEmissionsComponent {
  protected readonly facade = inject(MyEmissionsFacade);
  protected readonly methodology = inject(MethodologyFacade);

  private readonly destroyRef = inject(DestroyRef);

  protected readonly tab = signal<EmissionsTab>('figures');
  protected readonly generating = computed(() => this.facade.reportStatus() === 'generating');
  protected readonly reportLabel = computed(() => (this.generating() ? 'Generando informe…' : this.facade.reportStatus() === 'failed' ? 'Reintentar informe (PDF)' : 'Descargar informe (PDF)'));
  /** Por qué el botón está inactivo (sin viajes, cargando o con error): se dice en el `title`, no se esconde la acción. */
  protected readonly reportHint = computed(() => (this.facade.footprint.status() === 'ready' && !this.facade.canDownloadReport() ? 'No hay viajes contabilizados en este periodo.' : 'El informe estará disponible cuando carguen las cifras del periodo.'));
  protected readonly height = signal(viewportHeight());
  /** Menos factores por página en ventanas bajas: la vista no tiene scroll. */
  protected readonly factorsPageSize = computed(() => (this.height() < SHORT_VIEWPORT_PX ? FACTORS_PAGE_SIZE_SHORT : this.height() >= TALL_VIEWPORT_PX ? FACTORS_PAGE_SIZE_TALL : FACTORS_PAGE_SIZE));
  /** Filas por desglose según el alto: 4 en ventanas bajas (1280×800), 6 de forma normal y 10 en ventanas altas (el alto se usa con datos reales). */
  protected readonly breakdownRows = computed(() => (this.height() >= TALL_VIEWPORT_PX ? BREAKDOWN_ROWS_TALL : this.height() < SHORT_VIEWPORT_PX ? BREAKDOWN_ROWS_SHORT : TOP_BREAKDOWN_ROWS));

  /** Periodo pedido en palabras («1 ene 2026 – 31 dic 2026» o «Todo el historial»). */
  protected readonly rangeText = computed(() => {
    const period = this.facade.period();

    return compactPeriodText(period === 'ALL' ? { from: null, to: null } : period);
  });
  /** La huella llegó y no hay viajes contabilizados: Factores no tiene nada que decir. */
  protected readonly noTrips = computed(() => {
    const f = this.facade.footprint.data();

    return this.facade.footprint.status() === 'ready' && !!f && f.totals.tripsCalculated === 0;
  });
  /** Con la intensidad ya llegada sin `by_scope` (un servidor que no lo envía) la pestaña «Alcance» no se ofrece: no se inventa un reparto. */
  protected readonly noScope = computed(() => this.facade.intensity.status() === 'ready' && !this.facade.intensity.data()?.byScope);
  protected readonly tabs = computed(() => TABS.filter((t) => !(t.needsTrips && this.noTrips()) && !(t.id === 'scope' && this.noScope())));
  /** La pestaña elegida, o Cifras si ya no existe (periodo sin viajes). */
  protected readonly active = computed<EmissionsTab>(() => (this.tabs().some((t) => t.id === this.tab()) ? this.tab() : 'figures'));

  constructor() {
    this.destroyRef.onDestroy(() => this.facade.stopReport());
    // Al entrar y al cambiar de empresa se piden las tres secciones y la declaración metodológica (una sola vez por empresa).
    reloadOnContextChange(() => {
      this.facade.load();
      this.methodology.load();
    });
  }

  protected onResize(): void {
    this.height.set(viewportHeight());
  }

  protected onTab(id: string): void {
    this.tab.set(id as EmissionsTab);
  }
}

/** Alto de la ventana; si el navegador no lo da como número (p. ej. un documento sin ventana), el alto del documento, y 800 sin ninguno de los dos. */
function viewportHeight(): number {
  if (typeof window === 'undefined') return 800;

  return Number.isFinite(window.innerHeight) ? window.innerHeight : document.documentElement.clientHeight || 800;
}
