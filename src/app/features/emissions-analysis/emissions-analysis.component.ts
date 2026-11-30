import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, convertToParamMap } from '@angular/router';
import { AccessPolicy } from '../../core/auth/access-policy';
import { reloadOnContextChange } from '../../core/org/organization-context';
import { ContributorDimension } from '../../domain/models/emissions-analysis';
import { OrgRequiredComponent } from '../../shared/ui/org-required.component';
import { PageHeroComponent } from '../../shared/ui/page-hero.component';
import { compactPeriodText } from '../my-emissions/my-emissions.view';
import { AnalysisBreakdownComponent } from './analysis-breakdown.component';
import { AnalysisContributorsComponent } from './analysis-contributors.component';
import { AnalysisFiltersComponent } from './analysis-filters.component';
import { AnalysisFindingsComponent } from './analysis-findings.component';
import { AnalysisInsightsComponent } from './analysis-insights.component';
import { AnalysisQualityComponent } from './analysis-quality.component';
import { AnalysisTrendComponent } from './analysis-trend.component';
import { EmissionsAnalysisFacade } from './emissions-analysis.facade';
import { canonicalParams, rawParams, sameParams } from './emissions-analysis.filters';
import { AnalysisFrame } from './emissions-analysis.frame';
import { comparisonView, methodologyLine } from './emissions-analysis.view';

export const ANALYSIS_SUBTITLE = 'Esta sección te ayuda a identificar de dónde provienen las emisiones y qué factores las están impulsando.';

/**
 * «Análisis de emisiones»: de dónde provienen las emisiones y qué las impulsa. Cabe en una pantalla SIN scroll (ruta `fit`): cabecera, barra de filtros, tres tarjetas,
 * dos filas de bloques que se reparten el alto que queda, hallazgos y la línea de metodología. Mide el alto del marco (`AnalysisFrame`) y cada bloque ajusta cuánto
 * muestra según el nivel. Un solo endpoint alimenta todos los bloques, así que el error es de pantalla completa con «Reintentar»; el vacío guía a «Cargar información».
 * Los filtros viven en la dirección (`?from&to&fuel&config&compare…`): se leen al entrar y al volver atrás/adelante, y se escriben al cambiarlos.
 */
@Component({
  selector: 'app-emissions-analysis',
  imports: [RouterLink, OrgRequiredComponent, PageHeroComponent, AnalysisFiltersComponent, AnalysisInsightsComponent, AnalysisBreakdownComponent, AnalysisContributorsComponent, AnalysisTrendComponent, AnalysisQualityComponent, AnalysisFindingsComponent],
  providers: [AnalysisFrame],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.compact]': "frame.tier() === 'compact'", '[class.tall]': "frame.tier() === 'tall'", '(window:resize)': 'measure()' },
  styles: [
    `
      :host { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; container-type: inline-size; }
      app-org-required { display: contents; }
      .page { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; gap: 10px; }
      .page > * { flex: none; }
      app-page-hero { min-width: 0; }
      .rows { display: grid; flex: 1 1 0; min-height: 0; grid-template-rows: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; }
      .r1, .r2 { display: grid; min-height: 0; gap: 10px; }
      .r1 { grid-template-columns: minmax(0, 1.12fr) minmax(0, 1fr); }
      .r2 { grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); }
      .r1 > *, .r2 > * { min-height: 0; min-width: 0; }
      @container (max-width: 720px) { .rows { grid-template-rows: none; flex: none; } .r1, .r2 { grid-template-columns: 1fr; } }
      .meth { display: flex; align-items: flex-start; gap: 8px; margin: 0; padding: 5px 12px; border-radius: 12px; background: var(--c-s2); font-size: 0.76rem; line-height: 1.3; color: var(--c-text2); }
      .meth svg { flex: none; width: 15px; height: 15px; margin-top: 1px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }
      .meth span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
      .meth b { color: var(--c-head); }
      .state { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 16px 18px; border: 1px solid var(--c-bd); border-radius: 16px; background: var(--c-sf); box-shadow: var(--shadow); }
      .state h2 { margin: 0; font-size: 1.05rem; color: var(--c-head); }
      .state p { margin: 0; max-width: 60ch; color: var(--c-text2); font-size: 0.92rem; }
      .state .acts { display: flex; flex-wrap: wrap; gap: 8px; }
      .alert { align-items: center; flex-wrap: wrap; }
      :host(.compact) .page { gap: 6px; }
      :host(.compact) .meth { padding: 3px 10px; }
      :host(.compact) .meth span { -webkit-line-clamp: 1; line-clamp: 1; }
      :host(.compact) .rows, :host(.compact) .r1, :host(.compact) .r2 { gap: 6px; }
    `,
  ],
  template: `
    <div class="page">
      <app-org-required>
        <app-page-hero title="Análisis de emisiones" [subtitle]="subtitle" [dense]="true" [art]="false" />
        <app-analysis-filters
          [preset]="facade.preset()"
          [customFrom]="facade.customFrom()"
          [customTo]="facade.customTo()"
          [customInvalid]="facade.customInvalid()"
          [hasDataPeriod]="facade.dataPeriodOffered()"
          [periodText]="periodText()"
          [options]="facade.options()"
          [fuel]="facade.fuel()"
          [configuration]="facade.configuration()"
          [compare]="facade.compare()"
          [compareFrom]="facade.compareFrom()"
          [compareTo]="facade.compareTo()"
          [compareInvalid]="facade.compareInvalid()"
          [comparison]="comparison()"
          [busy]="busy()"
          (presetChange)="facade.selectPreset($event)"
          (rangeChange)="facade.setCustomRange($event.from, $event.to)"
          (fuelChange)="facade.selectFuel($event)"
          (configurationChange)="facade.selectConfiguration($event)"
          (compareChange)="facade.selectCompare($event)"
          (compareRangeChange)="facade.setCompareRange($event.from, $event.to)"
        />

        @if (facade.customInvalid() || facade.compareInvalid()) {
          <p class="state" data-testid="range-pending">Elige las fechas inicial y final para ver el análisis de ese rango.</p>
        } @else if (facade.analysis.status() === 'error') {
          <div class="alert alert-danger" role="alert" data-testid="analysis-error">
            <strong style="flex: 1 1 260px">{{ facade.analysis.error()?.message ?? 'No se pudo cargar el análisis.' }}</strong>
            <button type="button" class="btn btn-secondary btn-sm" data-testid="analysis-retry" (click)="facade.retry()">Reintentar</button>
          </div>
        } @else if (empty()) {
          <div class="state" data-testid="analysis-empty">
            <h2>No hay viajes contabilizados con estos filtros</h2>
            <p>Cuando cargues información de viajes, aquí verás de dónde provienen tus emisiones. Si ya cargaste, prueba con otro período o quita los filtros.</p>
            <div class="acts">
              @if (canImport()) { <a class="btn btn-primary btn-sm" routerLink="/cargas" data-testid="empty-loads">Cargar información</a> }
              @if (hasFilters()) { <button type="button" class="btn btn-secondary btn-sm" data-testid="empty-clear" (click)="facade.clearFilters()">Quitar filtros</button> }
            </div>
          </div>
        } @else {
          <app-analysis-insights [analysis]="data()" [tier]="frame.tier()" />
          <div class="rows">
            <div class="r1">
              <app-analysis-breakdown [analysis]="data()" [tier]="frame.tier()" [busy]="busy()" />
              <app-analysis-contributors [analysis]="data()" [by]="facade.by()" [tier]="frame.tier()" [busy]="busy()" (dimensionChange)="onDimension($event)" />
            </div>
            <div class="r2">
              <app-analysis-trend [analysis]="data()" [busy]="busy()" />
              <app-analysis-quality [analysis]="data()" [tier]="frame.tier()" [busy]="busy()" />
            </div>
          </div>
          <app-analysis-findings [analysis]="data()" [tier]="frame.tier()" [busy]="busy()" />
          @if (methodology(); as text) {
            <p class="meth" data-testid="methodology">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8v.1" /></svg>
              <span [attr.title]="text"><b>Metodología del análisis:</b> {{ text }}</span>
            </p>
          }
        }
      </app-org-required>
    </div>
  `,
})
export class EmissionsAnalysisComponent {
  protected readonly facade = inject(EmissionsAnalysisFacade);
  protected readonly frame = inject(AnalysisFrame);
  private readonly access = inject(AccessPolicy);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly subtitle = ANALYSIS_SUBTITLE;
  protected readonly data = this.facade.analysis.data;
  /** Hay datos en pantalla y llegan otros: se conservan los anteriores, atenuados. */
  protected readonly busy = computed(() => this.facade.analysis.status() === 'loading' && this.facade.analysis.data() !== null);
  protected readonly empty = computed(() => this.facade.analysis.status() === 'ready' && this.data() !== null && this.data()!.totals.trips === 0 && this.data()!.totals.kgCo2 === 0);
  protected readonly canImport = computed(() => this.access.can('imports:create'));
  protected readonly hasFilters = computed(() => !!this.facade.fuel() || !!this.facade.configuration());
  protected readonly periodText = computed(() => {
    const period = this.facade.period();

    return compactPeriodText(period === 'ALL' ? { from: null, to: null } : period);
  });
  protected readonly comparison = computed(() => comparisonView(this.data()));
  protected readonly methodology = computed(() => {
    const a = this.data();

    return a ? methodologyLine(a) : null;
  });

  private firstUrlWrite = true;

  constructor() {
    const destroyRef = inject(DestroyRef);

    // Los filtros de la dirección mandan al entrar (recargar o abrir un enlace conserva la vista).
    this.facade.restore(this.route.snapshot.queryParamMap);
    reloadOnContextChange(() => this.facade.load());

    const base = this.currentPath();

    // Atrás/adelante (o un enlace a otra vista de esta pantalla) cambia solo la dirección: la vista la sigue. Si ya coincide, no se hace nada.
    this.router.events.pipe(takeUntilDestroyed(destroyRef)).subscribe((event) => {
      if (!(event instanceof NavigationEnd)) return;

      const tree = this.router.parseUrl(event.urlAfterRedirects);
      const path = tree.root.children['primary']?.segments.map((s) => s.path).join('/') ?? '';

      if (path !== base) return;

      const params = convertToParamMap(tree.queryParams);

      if (sameParams(canonicalParams(params), this.facade.urlParams())) return;

      this.facade.restore(params);
      this.facade.load();
    });

    // La dirección sigue al estado de los filtros: una entrada de historial por cambio (para poder volver) y la primera escritura, que solo normaliza, sin entrada.
    effect(() => {
      const params = this.facade.urlParams();

      untracked(() => {
        if (sameParams(rawParams(this.route.snapshot.queryParamMap), params)) return;

        const replaceUrl = this.firstUrlWrite;

        this.firstUrlWrite = false;
        void this.router.navigate([], { relativeTo: this.route, queryParams: params, queryParamsHandling: 'merge', replaceUrl });
      });
    });

    afterNextRender(() => this.observeFrame(destroyRef));
  }

  protected onDimension(by: ContributorDimension): void {
    this.facade.selectDimension(by);
  }

  protected measure(): void {
    const main = this.host.closest('main');
    const style = main ? getComputedStyle(main) : null;
    const scrolls = !!style && /auto|scroll/.test(style.overflowY);
    const inner = main && style && scrolls ? main.clientHeight - (parseFloat(style.paddingTop) || 0) - (parseFloat(style.paddingBottom) || 0) : null;

    this.frame.update(inner, typeof window === 'undefined' ? undefined : window.innerHeight);
  }

  private currentPath(): string {
    return this.router.parseUrl(this.router.url).root.children['primary']?.segments.map((s) => s.path).join('/') ?? '';
  }

  /** Mide el marco (el `main` del shell) al montar y cuando cambia de tamaño; sin `ResizeObserver` queda la medida inicial. */
  private observeFrame(destroyRef: DestroyRef): void {
    this.measure();

    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(() => this.measure());
    const main = this.host.closest('main');

    observer.observe(this.host);
    if (main) observer.observe(main);
    destroyRef.onDestroy(() => observer.disconnect());
  }
}
