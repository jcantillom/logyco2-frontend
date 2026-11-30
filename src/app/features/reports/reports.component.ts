import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { reloadOnContextChange } from '../../core/org/organization-context';
import { GRANULARITIES, GRANULARITY_TEXT, Granularity } from '../../domain/models/granularity';
import { ReportFormat, ReportGroupBy } from '../../domain/models/reports';
import { ExcelIconComponent } from '../../shared/ui/excel-icon.component';
import { OrgRequiredComponent } from '../../shared/ui/org-required.component';
import { formatKgCo2 } from '../../shared/ui/footprint.format';
import { ScopeBarComponent } from '../../shared/ui/scope/scope-bar.component';
import { scopeSummary } from '../../shared/ui/scope/scope.view';
import { FUEL_OPTIONS } from '../vehicles/vehicles.labels';
import { CountUpComponent } from './count-up.component';
import { ReportPeriodsTableComponent, pageSizeFor } from './report-periods-table.component';
import { ReportsChartComponent } from './reports-chart.component';
import { ReportsFacade } from './reports.facade';
import {
  CONFIGURATION_DRILL_HINT, COVERAGE_HELP, CSV_NOTE, DERIVED_CHIP, DERIVED_NOTICE, EMPTY_TEXT, MONTH_NAMES, NO_DOWNLOAD_HINT, NO_TRIPS_DOWNLOAD_HINT, NONE, PERIOD_KINDS, SCOPE_FALLBACK,
  countText, coverageDetail, isRequestProblem, pctText, periodRangeText, reportErrorText, tonnesText, undatedText, yearOptions,
} from './reports.view';

const ICONS = {
  scope: 'M12 3a9 9 0 1 0 .01 0M9 12l2 2 4-4',
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6',
  filter: 'M3 5h18l-7 8v6l-4 2v-8z',
  help: 'M12 17v.01M12 13.5a2.5 2.5 0 1 0-2-4M12 3a9 9 0 1 0 .01 0',
} as const;

type Tab = 'table' | 'chart';

/**
 * «Reportes»: emisiones de la empresa por periodo (día, semana, mes, trimestre, semestre o año), con desglose opcional por combustible o configuración del vehículo,
 * tabla paginada con salto a «Viajes», gráfica y descarga en Excel o CSV. Solo muestra lo que el servidor calculó (kg CO₂ por combustión, alcance TTW; no CO₂e).
 *
 * Cabe en la ventana sin scroll (`fit` en la ruta): encabezado, periodo, granularidad y «Más filtros» en una franja; avisos como etiquetas de una línea; totales en una línea;
 * y tabla (con tamaño de página calculado del alto que queda) o gráfica en pestañas. Nada crece con los datos: lo que no cabe se pagina.
 * Permisos: `reports:read` para ver (guard de la ruta) y `reports:download` para descargar (sin él, los botones no aparecen y se explica por qué).
 */
@Component({
  selector: 'app-reports',
  imports: [OrgRequiredComponent, ReportsChartComponent, CountUpComponent, ReportPeriodsTableComponent, ExcelIconComponent, ScopeBarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:click)': 'onDocumentClick($event)', '(keydown.escape)': 'closePopovers()' },
  styles: [
    `
      :host { display: block; height: 100%; min-height: 0; }
      app-org-required { display: contents; }
      .page { display: flex; flex-direction: column; gap: 8px; height: 100%; min-height: 0; }
      .head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 16px; }
      .head h1 { margin: 0; font-size: 1.5rem; letter-spacing: -0.03em; color: var(--c-head); }
      .head p { margin: 0; font-size: 0.86rem; color: var(--c-mu); }
      .dl { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; }
      .dl .btn { min-height: 36px; padding: 0 12px; gap: 8px; white-space: nowrap; }
      .dl .none { font-size: 0.78rem; color: var(--c-text2); }
      .card { position: relative; min-width: 0; padding: 8px 12px; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); box-shadow: 0 6px 20px color-mix(in srgb, var(--c-head) 12%, transparent); }
      .controls { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
      .seg { display: inline-flex; gap: 2px; padding: 2px; border-radius: 10px; background: var(--c-s3); }
      .seg button { all: unset; box-sizing: border-box; display: inline-flex; align-items: center; min-height: 30px; padding: 0 10px; border-radius: 8px; font-size: 0.82rem; font-weight: 650; white-space: nowrap; color: var(--c-text2); cursor: pointer; transition: background-color 0.15s, color 0.15s; }
      .seg button:hover { background: color-mix(in srgb, var(--c-sf) 80%, transparent); }
      .seg button[aria-pressed='true'], .seg button[aria-selected='true'] { background: var(--c-sf); color: var(--c-accent); box-shadow: 0 1px 3px color-mix(in srgb, var(--c-head) 14%, transparent), inset 0 -2px 0 var(--c-primary); }
      .seg button:focus-visible, .chip-btn:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .sel { display: inline-flex; align-items: center; gap: 6px; font-size: 0.78rem; font-weight: 600; color: var(--c-text2); }
      .sel select, .sel input { min-height: 32px; padding-top: 0; padding-bottom: 0; width: auto; }
      .grow { margin-left: auto; }
      .chip-btn { position: relative; display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 10px; border: 1px solid var(--c-bd); border-radius: 9px; background: var(--c-sf); color: var(--c-head); font: inherit; font-size: 0.84rem; font-weight: 650; cursor: pointer; }
      .chip-btn[aria-expanded='true'] { border-color: var(--c-primary); background: var(--c-s2); }
      .chip-btn svg, .scope svg { width: 16px; height: 16px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
      .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--c-primary); }
      .more { position: absolute; z-index: 30; top: calc(100% + 4px); right: 0; box-sizing: border-box; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 12px; width: min(460px, 100%); padding: 12px; border: 1px solid var(--c-bd); border-radius: 12px; background: var(--c-sf); box-shadow: 0 14px 38px color-mix(in srgb, var(--c-head) 20%, transparent); }
      .more label { display: grid; gap: 2px; min-width: 0; font-size: max(var(--fs-floor, 0rem), 0.74rem); font-weight: 600; color: var(--c-text2); }
      .more select, .more input { width: 100%; min-height: 34px; }
      .more .full { grid-column: 1 / -1; }
      .more .btn { min-height: 34px; justify-self: start; }
      .status { display: flex; align-items: center; gap: 8px; min-width: 0; overflow: hidden; }
      .scope { display: flex; flex: 1 1 0; align-items: center; gap: 6px; min-width: 0; margin: 0; color: var(--c-primary-700); }
      .scope strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.92rem; color: var(--c-head); }
      .chip { flex: none; padding: 2px 10px; border-radius: 999px; background: var(--c-info-bg); color: var(--c-info); font-size: max(var(--fs-floor, 0rem), 0.74rem); font-weight: 700; white-space: nowrap; }
      .chip.warn { background: var(--c-warning-bg); color: var(--c-warning); }
      .alert { margin: 0; padding: 8px 12px; align-items: center; }
      .alert .btn { margin-left: auto; }
      .tot { display: grid; grid-template-columns: repeat(var(--tot-cols, 4), minmax(0, 1fr)); gap: 4px 16px; margin: 0; padding: 6px 12px; }
      .tot div { display: grid; min-width: 0; line-height: 1.2; }
      .tot dt { display: flex; align-items: center; gap: 4px; font-size: max(var(--fs-floor, 0rem), 0.72rem); font-weight: 600; color: var(--c-text2); white-space: nowrap; }
      .tot dd { margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 1.15rem; font-weight: 750; font-variant-numeric: tabular-nums; color: var(--c-head); }
      .tot dd.sc { overflow: visible; padding-top: 5px; --scope-bar-h: 10px; }
      .tot dd small { font-size: max(var(--fs-floor, 0rem), 0.72rem); font-weight: 500; color: var(--c-text2); }
      .help { display: grid; place-items: center; width: 20px; height: 20px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: var(--c-text2); cursor: pointer; }
      .help:hover, .help[aria-expanded='true'] { color: var(--c-primary); }
      .help:focus-visible { outline: 3px solid var(--c-focus); }
      .help svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }
      .tip { position: absolute; z-index: 30; top: calc(100% + 4px); right: 12px; box-sizing: border-box; width: min(420px, calc(100% - 24px)); margin: 0; padding: 10px 12px; border: 1px solid var(--c-bd); border-radius: 12px; background: var(--c-sf); box-shadow: 0 14px 38px color-mix(in srgb, var(--c-head) 20%, transparent); font-size: 0.82rem; color: var(--c-text2); }
      .body { display: flex; flex: 1 1 0; flex-direction: column; gap: 6px; min-height: 0; }
      .body .seg { align-self: flex-start; }
      .chart-panel { display: flex; flex: 1 1 0; flex-direction: column; min-height: 0; padding: 12px 16px 10px; }
      .chart-panel app-reports-chart { flex: 1 1 0; }
      .empty { padding: 14px 16px; }
      .empty p { margin: 0; color: var(--c-text2); }
      .empty strong { display: block; margin-bottom: 2px; font-size: 0.98rem; color: var(--c-head); }
      .note { margin: 0; font-size: 0.78rem; color: var(--c-text2); }
      .spin { width: 16px; height: 16px; border: 2px solid color-mix(in srgb, currentColor 40%, transparent); border-top-color: currentColor; border-radius: 50%; animation: spin 0.8s linear infinite; }
      @keyframes spin { to { transform: rotate(360deg); } }
      @media (max-width: 760px) { .tot { grid-template-columns: repeat(2, minmax(0, 1fr)); } .chip.opt { display: none; } }
      @media (prefers-reduced-motion: reduce) { .seg button { transition: none; } .spin { animation: none; } }
    `,
  ],
  template: `
    <div class="page">
      <header class="head">
        <div>
          <h1>Reportes</h1>
          <p>Emisiones por periodo: consulta y descarga tus resultados</p>
        </div>
        <div class="dl" data-testid="downloads">
          @if (facade.canDownload()) {
            <button type="button" class="btn btn-primary" data-testid="download-xlsx" [disabled]="downloadDisabled()" [attr.title]="noTrips() ? noTripsHint : null" [attr.aria-describedby]="noTrips() ? 'rp-empty-dl' : null" [attr.aria-busy]="facade.downloading() === 'xlsx'" (click)="download('xlsx')">
              @if (facade.downloading() === 'xlsx') { <span class="spin" aria-hidden="true"></span> Preparando… } @else { <app-excel-icon [size]="20" /> Descargar Excel }
            </button>
            <button type="button" class="btn btn-secondary" data-testid="download-csv" [disabled]="downloadDisabled()" [attr.aria-busy]="facade.downloading() === 'csv'" [attr.title]="noTrips() ? noTripsHint : csvNote" [attr.aria-describedby]="noTrips() ? 'rp-csv-note rp-empty-dl' : 'rp-csv-note'" (click)="download('csv')">
              @if (facade.downloading() === 'csv') { <span class="spin" aria-hidden="true"></span> Preparando… } @else { <svg class="ico" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path [attr.d]="icons.file" /></svg> Descargar CSV }
            </button>
            <span class="sr-only" id="rp-csv-note" data-testid="csv-note">{{ csvNote }}</span>
            @if (noTrips()) { <span class="none" id="rp-empty-dl" data-testid="download-empty-hint">{{ noTripsHint }}</span> }
          } @else {
            <span class="chip warn none" [attr.title]="noDownload" aria-describedby="rp-no-dl">Descarga no disponible para tu rol</span>
            <span class="sr-only" id="rp-no-dl" data-testid="no-download">{{ noDownload }}</span>
          }
        </div>
      </header>

      <app-org-required>
        <section class="card controls" aria-label="Periodo, granularidad y filtros" data-testid="controls">
          <div class="seg" role="group" aria-label="Tipo de periodo" data-testid="period-kind">
            @for (k of kinds; track k.value) {
              <button type="button" [attr.aria-pressed]="period().kind === k.value" [attr.data-testid]="'kind-' + k.value" (click)="facade.setPeriod({ kind: k.value })">{{ k.label }}</button>
            }
          </div>
          @if (period().kind === 'year' || period().kind === 'quarter' || period().kind === 'month') {
            <label class="sel"><span class="sr-only">Año</span>
              <select class="input" aria-label="Año" data-testid="year" (change)="facade.setPeriod({ year: num($event) })">
                @for (y of years(); track y) { <option [value]="y" [selected]="y === period().year">{{ y }}</option> }
              </select>
            </label>
          }
          @if (period().kind === 'quarter') {
            <select class="input sel" aria-label="Trimestre" data-testid="quarter" (change)="facade.setPeriod({ quarter: num($event) })">
              @for (q of quarters; track q) { <option [value]="q" [selected]="q === period().quarter">Trimestre {{ q }}</option> }
            </select>
          }
          @if (period().kind === 'month') {
            <select class="input sel" aria-label="Mes" data-testid="month" (change)="facade.setPeriod({ month: num($event) })">
              @for (m of months; track $index) { <option [value]="$index + 1" [selected]="$index + 1 === period().month">{{ m }}</option> }
            </select>
          }
          @if (period().kind === 'range') {
            <label class="sel">Desde <input class="input" type="date" min="2000-01-01" max="2100-12-31" [value]="period().from" data-testid="from" (change)="facade.setPeriod({ from: text($event) })" /></label>
            <label class="sel">Hasta <input class="input" type="date" min="2000-01-01" max="2100-12-31" [value]="period().to" data-testid="to" (change)="facade.setPeriod({ to: text($event) })" /></label>
          }
          <div class="seg" role="group" aria-label="Granularidad" data-testid="granularity">
            @for (g of granularities; track g.value) {
              <button type="button" [attr.aria-pressed]="facade.granularity() === g.value" [attr.data-testid]="'gran-' + g.value" (click)="facade.setGranularity(g.value)">{{ g.label }}</button>
            }
          </div>
          <button type="button" class="chip-btn grow" data-testid="more-toggle" aria-controls="rp-more" [attr.aria-expanded]="moreOpen()" (click)="moreOpen.set(!moreOpen())">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.filter" /></svg>Agrupar y filtrar@if (facade.hasFilters() || facade.groupBy()) { <span class="dot" data-testid="more-dot" aria-hidden="true"></span><span class="sr-only">(hay criterios activos)</span> }
          </button>
          @if (moreOpen()) {
            <div class="more" id="rp-more" role="group" aria-label="Agrupar y filtrar" data-testid="more">
              <label>Agrupar por
                <select class="input" data-testid="group-by" (change)="facade.setGroupBy(groupByOf($event))">
                  <option value="" [selected]="!facade.groupBy()">Ninguno</option>
                  <option value="fuel" [selected]="facade.groupBy() === 'fuel'">Combustible</option>
                  <option value="vehicle_configuration" [selected]="facade.groupBy() === 'vehicle_configuration'">Configuración del vehículo</option>
                </select>
              </label>
              <label>Combustible
                <select class="input" data-testid="fuel" (change)="facade.setFuel(text($event))">
                  <option value="" [selected]="!facade.fuel()">Todos</option>
                  @for (f of fuels; track f.value) { <option [value]="f.value" [selected]="facade.fuel() === f.value">{{ f.label }}</option> }
                </select>
              </label>
              <label>Configuración
                <input class="input" type="text" maxlength="20" autocomplete="off" placeholder="Código, p. ej. C2S3" [value]="facade.vehicleConfiguration()" data-testid="configuration" (change)="facade.setVehicleConfiguration(text($event))" />
              </label>
              <label>Placa
                <input class="input" type="text" maxlength="12" autocomplete="off" placeholder="ABC123" [value]="facade.plate()" data-testid="plate" (change)="facade.setPlate(text($event))" />
              </label>
              @if (facade.canFilterByImport()) {
                <label class="full">Carga
                  <select class="input" data-testid="import-file" (change)="facade.setImportFile(text($event))">
                    <option value="" [selected]="!facade.importFileId()">Todas las cargas</option>
                    @for (f of importOptions(); track f.id) { <option [value]="f.id" [selected]="facade.importFileId() === f.id">{{ f.fileName }}</option> }
                  </select>
                </label>
              }
              @if (facade.hasFilters()) { <button type="button" class="btn btn-ghost" data-testid="clear-filters" (click)="facade.clearFilters()">Quitar filtros</button> }
            </div>
          }
        </section>

        @if (facade.periodProblem(); as problem) {
          <p class="alert alert-warning" role="alert" data-testid="period-problem">{{ problem }}</p>
        } @else {
          <div class="status">
            <p class="scope" data-testid="scope" [attr.title]="scope()">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.scope" /></svg>
              <strong>{{ scope() }}</strong>
            </p>
            @if (data(); as d) {
              <span class="chip opt" data-testid="methodology" [attr.title]="methodologyText()">Metodología v{{ d.methodology.version }}<span class="sr-only">. {{ methodologyText() }}</span></span>
              @if (d.period.derived) { <span class="chip" data-testid="derived" [attr.title]="derived">{{ derivedChip }}<span class="sr-only">. {{ derived }}</span></span> }
              @if (d.undated; as u) { <span class="chip warn" data-testid="undated" [attr.title]="undated(u.trips)">{{ count(u.trips) }} sin fecha<span class="sr-only">. {{ undated(u.trips) }}</span></span> }
            }
          </div>

          @if (facade.report.status() === 'error') {
            <div class="alert alert-danger" role="alert" data-testid="report-error">
              <span>{{ errorText() }}</span>
              @if (retryable()) { <button type="button" class="btn btn-secondary btn-sm" data-testid="retry" (click)="facade.reload()">Reintentar</button> }
            </div>
          } @else if (facade.report.status() !== 'ready') {
            <div role="status" aria-busy="true" class="tot card"><span class="sr-only">Cargando…</span><span class="skeleton" style="height: 34px; grid-column: 1 / -1"></span></div>
            <span class="skeleton" style="flex: 1 1 0; min-height: 120px; border-radius: 14px" data-testid="loading"></span>
          } @else if (data(); as d) {
            @if (downloadError(); as message) { <p class="alert alert-danger" role="alert" data-testid="download-error">{{ message }}</p> }

            @if (facade.isEmpty()) {
              <section class="card empty" data-testid="empty">
                <strong>Sin viajes en este rango</strong>
                <p>{{ emptyText }}</p>
              </section>
            } @else {
              <dl class="card tot" aria-label="Totales del rango" data-testid="totals" [style.--tot-cols]="d.totals.byScope ? 5 : 4">
                <div data-testid="total-kg"><dt>Emisiones (kg CO₂)</dt><dd><app-count-up [value]="d.totals.kgCo2" [format]="kg" /></dd></div>
                <div data-testid="total-t"><dt>Emisiones (t CO₂)</dt><dd><app-count-up [value]="d.totals.tCo2" [format]="tonnes" /></dd></div>
                <div data-testid="total-trips"><dt>Viajes que suman</dt><dd><app-count-up [value]="d.totals.trips" [format]="count" /></dd></div>
                <div data-testid="total-coverage">
                  <dt>Cobertura
                    <button type="button" class="help" data-testid="coverage-toggle" aria-label="Cómo se lee la cobertura" aria-controls="rp-coverage" [attr.aria-expanded]="coverageOpen()" (click)="coverageOpen.set(!coverageOpen())"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.help" /></svg></button>
                  </dt>
                  <dd>{{ coverageValue() }} <small>{{ coverageCaption() }}</small></dd>
                </div>
                @if (d.totals.byScope; as sc) {
                  <div data-testid="total-scope">
                    <dt>Alcance</dt>
                    <dd class="sc" [attr.title]="scopeTitle()"><app-scope-bar [scope]="sc" /><span class="sr-only">{{ scopeTitle() }}</span></dd>
                  </div>
                }
                @if (coverageOpen()) {
                  <p class="tip" id="rp-coverage" role="note" data-testid="coverage-help">{{ coverageHelp }} {{ coverageExtra() }}</p>
                }
              </dl>

              <section class="body" #bodyEl data-testid="body">
                <div class="seg" role="tablist" aria-label="Vista" data-testid="tabs">
                  <button type="button" role="tab" id="rp-tab-table" aria-controls="rp-panel" [attr.aria-selected]="tab() === 'table'" data-testid="tab-table" (click)="tab.set('table')">Tabla</button>
                  <button type="button" role="tab" id="rp-tab-chart" aria-controls="rp-panel" [attr.aria-selected]="tab() === 'chart'" data-testid="tab-chart" (click)="tab.set('chart')">Gráfico</button>
                </div>
                <section class="card" [class.chart-panel]="tab() === 'chart'" id="rp-panel" role="tabpanel" [attr.aria-labelledby]="'rp-tab-' + tab()">
                  @if (configurationHint()) { <p class="note" data-testid="config-hint">{{ configurationHint() }}</p> }
                  @if (tab() === 'table') {
                    <app-report-periods-table [rows]="d.rows" [query]="facade.query()" [groupBy]="d.groupBy" [pageSize]="pageSize()" />
                  } @else {
                    <app-reports-chart [rows]="d.rows" [totalKg]="d.totals.kgCo2" [granularity]="d.granularity" [periodText]="periodText()" data-testid="chart" />
                  }
                </section>
              </section>
            }
          }
        }
      </app-org-required>
    </div>
  `,
})
export class ReportsComponent {
  protected readonly facade = inject(ReportsFacade);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly icons = ICONS;
  protected readonly kinds = PERIOD_KINDS;
  protected readonly months = MONTH_NAMES;
  protected readonly quarters = [1, 2, 3, 4] as const;
  protected readonly fuels = FUEL_OPTIONS;
  protected readonly granularities = GRANULARITIES.map((value) => ({ value, label: label(value) }));
  protected readonly csvNote = CSV_NOTE;
  protected readonly noDownload = NO_DOWNLOAD_HINT;
  protected readonly noTripsHint = NO_TRIPS_DOWNLOAD_HINT;
  protected readonly derived = DERIVED_NOTICE;
  protected readonly derivedChip = DERIVED_CHIP;
  protected readonly emptyText = EMPTY_TEXT;
  protected readonly coverageHelp = COVERAGE_HELP;
  protected readonly kg = formatKgCo2;
  protected readonly tonnes = tonnesText;
  protected readonly count = countText;
  protected readonly undated = undatedText;

  protected readonly period = this.facade.period;
  protected readonly tab = signal<Tab>('table');
  protected readonly moreOpen = signal(false);
  protected readonly coverageOpen = signal(false);
  /** Alto (px) del área de la tabla o la gráfica: de él sale cuántas filas caben sin scroll. */
  private readonly bodyHeight = signal(0);
  private readonly bodyEl = viewChild<ElementRef<HTMLElement>>('bodyEl');
  protected readonly pageSize = computed(() => pageSizeFor(this.bodyHeight() - TAB_BAR));
  protected readonly data = computed(() => this.facade.report.data());
  protected readonly years = computed(() => yearOptions(new Date().getFullYear(), this.facade.firstYear(), this.facade.yearsKnown()));
  protected readonly scope = computed(() => this.data()?.scope ?? SCOPE_FALLBACK);
  protected readonly methodologyText = computed(() => {
    const m = this.data()?.methodology;

    return m ? `Metodología ${m.id}, versión ${m.version}${m.hasEstimates ? '. Incluye valores estimados por referencia' : ''}` : '';
  });
  protected readonly periodText = computed(() => periodRangeText(this.data()?.period));
  protected readonly errorText = computed(() => reportErrorText(this.facade.report.error(), 'No se pudo cargar el reporte. Inténtalo de nuevo.'));
  protected readonly retryable = computed(() => !isRequestProblem(this.facade.report.error()));
  protected readonly downloadError = computed(() => (this.facade.downloadError() ? reportErrorText(this.facade.downloadError(), 'No se pudo generar el archivo.') : null));
  /** El listado cargó y el rango no tiene ningún viaje: no hay nada que descargar. */
  protected readonly noTrips = computed(() => this.facade.report.status() === 'ready' && this.facade.isEmpty());
  protected readonly downloadDisabled = computed(() => !this.facade.query() || this.facade.downloading() !== null || this.facade.report.status() === 'loading' || this.noTrips());
  /** La carga elegida se conserva en la lista aunque ya no esté entre las más recientes. */
  protected readonly importOptions = computed(() => {
    const files = (this.facade.importFiles.data() ?? []).map((f) => ({ id: f.id, fileName: f.fileName }));
    const chosen = this.facade.importFileId();

    return chosen && !files.some((f) => f.id === chosen) ? [{ id: chosen, fileName: 'Archivo seleccionado' }, ...files] : files;
  });
  /** Reparto por alcance del rango en palabras (título y lectura de pantalla de la barra de totales). */
  protected readonly scopeTitle = computed(() => {
    const b = this.data()?.totals.byScope;

    return b ? `Alcance GHG: ${scopeSummary(b)}` : '';
  });
  protected readonly coverageValue = computed(() => {
    const pct = this.data()?.totals.coverage.coveragePct ?? null;

    return pct === null ? NONE : `${pctText(pct)} %`;
  });
  protected readonly coverageCaption = computed(() => {
    const c = this.data()?.totals.coverage;

    return c ? `${countText(c.calculatedTrips)} de ${countText(c.eligibleTrips)}` : '';
  });
  protected readonly coverageExtra = computed(() => {
    const d = this.data();

    return d ? coverageDetail(d.totals) : '';
  });
  /** Viajes no filtra por configuración: se avisa cuando ese filtro está puesto. */
  protected readonly configurationHint = computed(() => (this.facade.vehicleConfiguration() ? CONFIGURATION_DRILL_HINT : null));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.facade.stop());
    reloadOnContextChange(() => this.facade.load());
    // El alto del área de la tabla decide cuántas filas caben: se vuelve a medir al cambiar la ventana.
    effect((onCleanup) => {
      const el = this.bodyEl()?.nativeElement;

      if (!el || typeof ResizeObserver === 'undefined') return;

      const observer = new ResizeObserver(() => this.bodyHeight.set(el.getBoundingClientRect().height));

      observer.observe(el);
      onCleanup(() => observer.disconnect());
    });
  }

  protected download(format: ReportFormat): void {
    this.facade.download(format);
  }

  protected closePopovers(): void {
    this.moreOpen.set(false);
    this.coverageOpen.set(false);
  }

  protected onDocumentClick(event: MouseEvent): void {
    const target = event.target as Node;

    if (!this.host.nativeElement.querySelector('.controls')?.contains(target)) this.moreOpen.set(false);
    if (!this.host.nativeElement.querySelector('[data-testid="total-coverage"]')?.contains(target)) this.coverageOpen.set(false);
  }

  protected text(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }

  protected num(event: Event): number {
    return Number(this.text(event));
  }

  protected groupByOf(event: Event): ReportGroupBy | null {
    const value = this.text(event);

    return value === 'fuel' || value === 'vehicle_configuration' ? value : null;
  }
}

/** Alto de la barra de pestañas y el espacio entre ella y la tarjeta (px). */
const TAB_BAR = 40;

/** «Diaria», «Semanal»… (el adjetivo de la granularidad con mayúscula inicial). */
function label(granularity: Granularity): string {
  const text = GRANULARITY_TEXT[granularity].adjective;

  return text.charAt(0).toUpperCase() + text.slice(1);
}
