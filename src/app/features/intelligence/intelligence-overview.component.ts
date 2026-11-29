import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, output, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IndicatorCard } from '../../domain/models/intelligence';
import { TabItem, TabStripComponent } from '../../shared/ui/tabs/tab-strip.component';
import { ResourceStateComponent } from '../../shared/ui/resource-state.component';
import { relativeTime } from '../platform/platform-labels';
import { costChart, energyChart } from './intelligence-charts';
import { IntelligenceChartPanelComponent } from './intelligence-chart-panel.component';
import { fitRows } from './intelligence-fit';
import { CityPriceRow, GncvPriceRow, IntelligenceCitiesDialogComponent, sortCities } from './intelligence-cities-dialog.component';
import { COST_RANGES, ENERGY_INDICATORS, ENERGY_RANGES, IntelligenceFacade } from './intelligence.facade';
import { formatMoney, formatMonth, formatNumber, formatPct, shortDate, shortMonth } from './intelligence.format';
import { errorLabel, statusLabel, statusOf } from './intelligence.labels';
import { PANEL_STYLES } from './intelligence.styles';

const NO_DATA_HINTS: Readonly<Record<string, string>> = {
  FUEL_ACPM_PRICE: 'Aún no se han adquirido las circulares de precios de referencia de la CREG.',
  FUEL_GASOLINE_PRICE: 'Aún no se han adquirido las circulares de precios de referencia de la CREG.',
  ICTC_TOTAL: 'Aún no se ha adquirido el ICTC del DANE.',
  FUEL_GNCV_PRICE: 'Aún no se han adquirido los precios de datos.gov.co.',
};
const GAP = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });
const KPI_TITLES: Readonly<Record<string, string>> = { FUEL_ACPM_PRICE: 'ACPM', FUEL_GASOLINE_PRICE: 'Gasolina', ICTC_TOTAL: 'ICTC', FUEL_GNCV_PRICE: 'GNCV' };
/** Qué es cada indicador, completo (se ve en el subtítulo de la tarjeta y como ayuda al pasar el puntero). */
const KPI_NAMES: Readonly<Record<string, string>> = { FUEL_ACPM_PRICE: 'Diésel (ACPM), precio de referencia', FUEL_GASOLINE_PRICE: 'Gasolina corriente, precio de referencia', ICTC_TOTAL: 'Costos del transporte de carga', FUEL_GNCV_PRICE: 'Gas natural vehicular' };
/** Mínimo de filas de las tablas del resumen (con más alto disponible caben más); las demás se ven en el diálogo «Ver todas». */
const TOP_ROWS = 5;
const TABS: readonly TabItem[] = [
  { id: 'fuel', label: 'Combustibles' },
  { id: 'ictc', label: 'Costos de transporte (ICTC)' },
];
const ICON = {
  fuel: 'M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M4 21h12M7 8h6M15 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3',
  coins: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6',
  leaf: 'M5 19c0-8 6-14 15-14 0 9-6 15-14 15M5 19c2-5 6-8 10-10',
} as const;
const KPI_ICONS: Readonly<Record<string, string>> = { FUEL_ACPM_PRICE: ICON.fuel, FUEL_GASOLINE_PRICE: ICON.fuel, ICTC_TOTAL: ICON.coins, FUEL_GNCV_PRICE: ICON.leaf };
type OverviewTab = 'fuel' | 'ictc';

/** Resumen de LoGyCO₂ Intelligence: indicadores destacados, evolución del combustible y del ICTC, precios por ciudad, grupos del ICTC y fuentes. */
@Component({
  selector: 'app-intelligence-overview',
  imports: [DatePipe, RouterLink, ResourceStateComponent, TabStripComponent, IntelligenceChartPanelComponent, IntelligenceCitiesDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    PANEL_STYLES,
    `
      :host { display: flex; flex-direction: column; flex: 1 1 0; }
      .ov { display: flex; flex-direction: column; gap: 8px; flex: 1 1 0; }
      .ig-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
      @container intel (max-width: 900px) { .ig-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      @container intel (max-width: 520px) { .ig-kpis { grid-template-columns: minmax(0, 1fr); } }
      .ig-kpi { display: flex; flex-direction: column; gap: 3px; padding: 6px 12px; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); box-shadow: 0 1px 2px color-mix(in srgb, var(--c-gray) 4%, transparent); min-width: 0; }
      .ig-kpi header { display: flex; align-items: flex-start; gap: 8px; }
      .ig-kpi .ttl { min-width: 0; flex: 1 1 auto; }
      .ig-kpi header .val { margin-left: auto; text-align: right; flex: none; }
      .ig-kpi .ico { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 10px; background: var(--c-ok-soft); color: var(--c-accent); flex: none; }
      .ig-kpi .ico svg { width: 20px; height: 20px; fill: color-mix(in srgb, currentColor 14%, transparent); }
      .ig-kpi h3 { margin: 0; font-size: 0.95rem; color: var(--c-head); }
      .ig-kpi header p { margin: 1px 0 0; font-size: 0.7rem; line-height: 1.25; color: var(--c-mu); }
      .val strong { display: block; font-size: 1.35rem; line-height: 1.1; letter-spacing: -0.03em; color: var(--c-head); font-variant-numeric: tabular-nums; }
      .val .unit { font-size: 0.7rem; color: var(--c-mu); }
      .vstats { display: grid; grid-template-columns: repeat(auto-fit, minmax(60px, 1fr)); gap: 4px; margin: 0; }
      .vstats div { padding: 2px 5px; border-radius: 9px; background: var(--c-s2); }
      .vstats dt { font-size: max(var(--fs-floor, 0rem), 0.6rem); font-weight: 600; color: var(--c-mu); white-space: nowrap; line-height: 1.15; }
      .vstats dd { margin: 0; font-size: 0.8rem; font-weight: 800; color: var(--c-text2); font-variant-numeric: tabular-nums; white-space: nowrap; }
      .vstats dd.down { color: var(--c-accent); }
      .vstats dd.up { color: var(--c-bad); }
      .mean { margin: 0; font-size: 0.7rem; font-weight: 600; line-height: 1.3; color: var(--c-head); }
      .foot { margin: 0; font-size: max(var(--fs-floor, 0rem), 0.64rem); color: var(--c-mu); line-height: 1.35; }
      .foot a { color: var(--c-accent); }
      .stale { margin: 0; padding: 3px 8px; border-radius: 7px; background: var(--c-warn-soft); color: var(--c-warning); font-size: max(var(--fs-floor, 0rem), 0.68rem); }
      .split { grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); }
      @container intel (max-width: 760px) { .split { grid-template-columns: minmax(0, 1fr); } }
      .ctable { width: 100%; border-collapse: collapse; font-size: max(var(--fs-body-floor, 0rem), 0.76rem); }
      .ctable th { padding: 5px 8px; background: var(--c-s2); font-size: max(var(--fs-floor, 0rem), 0.68rem); font-weight: 700; color: var(--c-mu); text-align: right; border-bottom: 1px solid var(--c-bd); }
      .ctable th:first-child, .ctable td:first-child { text-align: left; }
      .ctable th small { display: block; font-weight: 500; }
      .ctable td { padding: 5px 8px; border-bottom: 1px solid var(--c-bd); text-align: right; font-variant-numeric: tabular-nums; color: var(--c-head); }
      .ctable td:first-child { font-weight: 600; }
      .chip { display: inline-block; padding: 1px 8px; border-radius: 999px; background: var(--c-s2); color: var(--c-text2); font-size: 0.7rem; font-weight: 700; }
      .chip.down { background: var(--c-ok-soft); color: var(--c-accent); }
      .chip.up { background: var(--c-s3); color: var(--c-bad); }
      .groups { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
      .groups li { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) 54px; align-items: center; gap: 10px; font-size: 0.78rem; }
      .groups .gname { font-weight: 600; color: var(--c-head); }
      .groups .gbar { height: 14px; border-radius: 4px; background: var(--c-s3); overflow: hidden; }
      .groups .gbar i { display: block; height: 100%; border-radius: 4px; background: var(--c-primary); }
      .groups .gbar i.neg { background: var(--c-gray-300); }
      .groups .gnum { text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; }
      /* La tabla toma el alto sobrante de la tarjeta (mínimo: encabezado y cinco filas) y muestra tantas filas como caben. */
      .tbl { min-width: 0; flex: 1 1 0; min-height: 12rem; }
      .more { display: flex; flex-wrap: wrap; gap: 4px 16px; }
      .srcline { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 12px; margin: 0; font-size: max(var(--fs-floor, 0rem), 0.74rem); color: var(--c-mu); }
      .srcline b { color: var(--c-head); }
      .srcline .link { padding: 0; font-size: max(var(--fs-floor, 0rem), 0.74rem); }
      .srcline .link:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; border-radius: 4px; }
      .link:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; border-radius: 4px; }
    `,
  ],
  template: `
          <div class="ov">
            @if (sharedError()) {
              <p class="nodata" data-testid="section-unavailable"><strong>No disponible</strong>El resumen no se pudo cargar: consulta el aviso superior.</p>
            } @else {
              <app-resource-state skeleton="kpis" [status]="facade.summary.status()" [error]="facade.summary.error()" (retry)="facade.loadAll()">
                <div class="ig-kpis" data-testid="featured">
                  @for (c of facade.summary.data()?.featured ?? []; track c.code) {
                    <article class="ig-kpi" [attr.data-indicator]="c.code">
                      <header>
                        <span class="ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path [attr.d]="kpiIcon(c.code)" /></svg></span>
                        <div class="ttl"><h3 [title]="kpiName(c)">{{ kpiTitle(c) }}</h3>@if (c.status === 'AVAILABLE') { <p>{{ c.areaName }} · {{ shortMonth(c.referencePeriod) }}</p> }</div>
                        @if (c.status === 'AVAILABLE') { <div class="val"><strong data-testid="value">{{ display(c) }}</strong><span class="unit">{{ unitLabel(c) }}</span></div> }
                      </header>
                      @if (c.status === 'AVAILABLE') {
                        @if (c.variation; as v) {
                          <dl class="vstats" aria-label="Variaciones">
                            @if (v.previousDate) {
                              <div><dt [title]="'Variación frente a la publicación anterior (vigente desde ' + shortDate(v.previousDate) + ')'">vs. anterior</dt><dd [class.up]="(v.previousPct ?? 0) > 0" [class.down]="(v.previousPct ?? 0) < 0">{{ pct(v.previousPct) }}</dd></div>
                            } @else {
                              <div><dt title="Variación frente al mes anterior">Mensual</dt><dd [class.up]="(v.monthlyPct ?? 0) > 0" [class.down]="(v.monthlyPct ?? 0) < 0">{{ pct(v.monthlyPct) }}</dd></div>
                            }
                            <div><dt title="Variación frente al mismo mes del año anterior">Anual</dt><dd [class.up]="(v.annualPct ?? 0) > 0" [class.down]="(v.annualPct ?? 0) < 0">{{ pct(v.annualPct) }}</dd></div>
                            <div><dt title="Variación desde diciembre del año anterior">Año corrido</dt><dd [class.up]="(v.yearToDatePct ?? 0) > 0" [class.down]="(v.yearToDatePct ?? 0) < 0">{{ pct(v.yearToDatePct) }}</dd></div>
                          </dl>
                        }
                        <p class="mean" [title]="meaningFull(c)">{{ meaning(c) }}</p>
                        <p class="foot">
                          @if (c.sourceReference) {
                            Vigente desde {{ shortDate(c.validFrom ?? c.referencePeriod) }} · <a [href]="c.sourceUrl ?? c.source.url" target="_blank" rel="noopener noreferrer">{{ c.source.publisher }} · {{ c.sourceReference }}</a>
                          } @else {
                            Período {{ month(c.referencePeriod) }} · Fuente <a [href]="c.source.url" target="_blank" rel="noopener noreferrer">{{ c.source.publisher }}</a>
                          }
                          @if (c.publishedAt) { · Publ. {{ c.publishedAt | date: 'd MMM y' }} } · Adq. {{ c.acquiredAt ? ago(c.acquiredAt) : '—' }}
                        </p>
                        @if (c.lastErrorCode) { <p class="stale" role="status">La última actualización falló ({{ errorLabel(c.lastErrorCode) }}). Se muestra el último dato válido.</p> }
                      } @else {
                        <p class="nodata" data-testid="no-data"><strong>Sin información disponible</strong>{{ hint(c) }}</p>
                      }
                    </article>
                  }
                </div>
              </app-resource-state>
            }

            <app-tab-strip [tabs]="tabs" [selected]="tab()" ariaLabel="Evolución" idBase="ov" (selectedChange)="onTab($event)" />
            <div class="split" id="ov-panel" role="tabpanel" [attr.aria-labelledby]="'ov-tab-' + tab()">
              @if (tab() === 'fuel') {
                <div class="card panel" data-testid="energy-overview">
                  <div class="panel-head">
                    <div><h3>Evolución del precio del {{ energy.label() }}</h3><p>{{ energySubtitle() }}</p></div>
                    <div class="controls">
                      <div class="seg" role="group" aria-label="Combustible">
                        @for (i of energyOptions; track i.code) { <button type="button" [attr.aria-pressed]="facade.energyCode() === i.code" (click)="facade.selectEnergy(i.code)">{{ i.label }}</button> }
                      </div>
                      <select class="sel" aria-label="Período" (change)="onEnergyRange($event)">
                        @for (m of energyRanges; track m) { <option [value]="m" [selected]="facade.energyMonths() === m">Últimos {{ m }} meses</option> }
                      </select>
                    </div>
                  </div>
                  @if (energyEmpty() && !sharedError()) {
                    <p class="nodata" data-testid="energy-empty"><strong>Sin información disponible</strong>{{ energy.emptyHint() }}</p>
                  } @else {
                  <div class="chart-box">
                    @if (sharedError()) { <p class="nodata"><strong>No disponible</strong>Consulta el aviso superior.</p> } @else {
                      <app-resource-state [grow]="true" skeleton="chart" [status]="facade.energy.status()" [error]="facade.energy.error()" (retry)="facade.selectEnergy(facade.energyCode())">
                        @if (energy.series(); as s) {
                          <app-intelligence-chart-panel [labels]="energy.labels()" [series]="s" [fitRange]="true" [notes]="energy.notes()" [mark]="energy.mark()" [ariaLabel]="'Evolución de ' + (facade.energy.data()?.name ?? 'precios')" [valueHeader]="facade.energy.data()?.unit ?? 'Valor'" [valueFormat]="money" />
                        } @else {
                          <p class="nodata" data-testid="energy-empty"><strong>Sin información disponible</strong>{{ energy.emptyHint() }}</p>
                        }
                      </app-resource-state>
                    }
                  </div>
                  }
                </div>

                <div class="card panel" data-testid="city-table">
                  <div class="panel-head"><div><h3>{{ cityCardTitle() }}</h3><p>{{ cityCardNote() }} · {{ cityUnit() }} · {{ cityPeriod() }}</p></div></div>
                  @if (cityTop().length === 0 && gncvTop().length === 0) {
                    <p class="nodata"><strong>Sin información disponible</strong>Aún no hay una publicación oficial de ACPM y gasolina por ciudad que se pueda leer automáticamente.</p>
                  } @else if (gncvFallback()) {
                    <div class="tbl" #tblBox><table class="ctable" data-testid="gncv-table">
                      <caption class="sr-only">{{ cityCardTitle() }}</caption>
                      <thead><tr><th scope="col">Departamento</th><th scope="col">GNCV</th><th scope="col">Var. mensual</th></tr></thead>
                      <tbody>
                        @for (r of gncvTop(); track r.code) {
                          <tr><td>{{ r.name }}</td><td>{{ money(r.value) }}</td>
                            <td>@if (r.pct === null) { — } @else { <span class="chip" [class.down]="r.pct < 0" [class.up]="r.pct > 0">{{ pct(r.pct) }}</span> }</td></tr>
                        }
                      </tbody>
                    </table></div>
                  } @else {
                    <div class="tbl" #tblBox><table class="ctable" data-testid="top-cities">
                      <caption class="sr-only">{{ cityCardTitle() }}</caption>
                      <thead><tr><th scope="col">Ciudad</th><th scope="col">ACPM</th><th scope="col">Gasolina</th><th scope="col" title="Variación del ACPM frente a la publicación anterior">Var. ACPM</th></tr></thead>
                      <tbody>
                        @for (r of cityTop(); track r.code) {
                          <tr><td>{{ r.name }}</td><td>{{ r.acpm === null ? '—' : money(r.acpm) }}</td><td>{{ r.gasoline === null ? '—' : money(r.gasoline) }}</td>
                            <td>@if (r.acpmPct === null) { — } @else { <span class="chip" [class.down]="r.acpmPct < 0" [class.up]="r.acpmPct > 0">{{ pct(r.acpmPct) }}</span> }</td></tr>
                        }
                      </tbody>
                    </table></div>
                  }
                  <div class="more">
                    @if (moreRows() > 0) {
                      <button type="button" class="link" data-testid="all-cities" (click)="citiesDialog().open()">{{ gncvFallback() ? 'Ver todos los departamentos' : 'Ver todas las ciudades' }} ({{ moreRows() + topRows() }})</button>
                    }
                    <a class="link" routerLink="/intelligence/energia">Histórico por ciudad →</a>
                  </div>
                </div>
              } @else {
                <div class="card panel" data-testid="costs-overview">
                  <div class="panel-head">
                    <div><h3>Evolución del ICTC</h3><p>Índice de costos del transporte de carga por carretera</p></div>
                    <select class="sel" aria-label="Período" (change)="onCostRange($event)">
                      @for (m of costRanges; track m) { <option [value]="m" [selected]="facade.costMonths() === m">Últimos {{ m }} meses</option> }
                    </select>
                  </div>
                  <div class="chart-box">
                    @if (sharedError()) { <p class="nodata"><strong>No disponible</strong>Consulta el aviso superior.</p> } @else {
                      <app-resource-state [grow]="true" skeleton="chart" [status]="facade.costs.status()" [error]="facade.costs.error()" (retry)="facade.selectCost(facade.costCode())">
                        @if (cost.series(); as s) {
                          <app-intelligence-chart-panel [labels]="cost.labels()" [series]="s" [mark]="cost.mark()" [ariaLabel]="'Evolución de ' + (facade.costs.data()?.name ?? 'ICTC')" valueHeader="Índice (dic. 2015 = 100)" [valueFormat]="number" />
                        } @else {
                          <p class="nodata"><strong>Sin información disponible</strong>Aún no se ha adquirido el ICTC del DANE.</p>
                        }
                      </app-resource-state>
                    }
                  </div>
                </div>

                <div class="card panel" data-testid="groups">
                  <div class="panel-head"><div><h3>ICTC por grupo de costos</h3><p>Variación mensual · {{ groupPeriod() }}</p></div></div>
                  @if (groupRows().length === 0) {
                    <p class="nodata"><strong>Sin información disponible</strong>Aún no se ha adquirido el ICTC del DANE.</p>
                  } @else {
                    <ul class="groups" aria-label="Variación mensual por grupo de costos">
                      @for (g of groupRows(); track g.code) {
                        <li><span class="gname">{{ g.name }}</span><span class="gbar" aria-hidden="true"><i [class.neg]="(g.monthlyPct ?? 0) < 0" [style.width.%]="g.width"></i></span><span class="gnum">{{ pct(g.monthlyPct) }}</span></li>
                      }
                    </ul>
                  }
                  <a class="link" routerLink="/intelligence/costos">Ver detalle del ICTC →</a>
                </div>
              }
            </div>

            <p class="srcline" data-testid="sources-brief">
              <span><b>Fuentes de datos:</b> {{ sourcesSummary() }}</span>
              <button type="button" class="link" data-testid="open-sources" (click)="sources.emit()">Ver fuentes</button>
            </p>
          </div>
          <app-intelligence-cities-dialog [kind]="gncvFallback() ? 'gncv' : 'city'" [cities]="cityAll()" [gncv]="gncvAll()" [title]="cityCardTitle()" [period]="cityPeriod()" />
  `,
})
export class IntelligenceOverviewComponent {
  protected readonly facade = inject(IntelligenceFacade);
  protected readonly sharedError = this.facade.sharedError;
  /** Pide abrir el diálogo «Fuentes y actualización». */
  readonly sources = output<void>();
  protected readonly energy = energyChart(this.facade);
  protected readonly cost = costChart(this.facade);
  protected readonly energyOptions = ENERGY_INDICATORS;
  protected readonly energyRanges = ENERGY_RANGES;
  protected readonly costRanges = COST_RANGES;

  /** El combustible elegido ya cargó y no tiene datos: la tarjeta se compacta y el ICTC aprovecha el espacio. */
  protected readonly energyEmpty = computed(() => this.facade.energy.status() === 'ready' && !this.energy.series());
  protected readonly energySubtitle = computed(() => {
    const data = this.facade.energy.data();

    return data ? `${data.areaName ?? ''}${data.areaName ? ' · ' : ''}${data.unit}` : 'Precio de referencia';
  });

  protected readonly tabs = TABS;
  protected readonly tab = signal<OverviewTab>('fuel');
  private readonly tblBox = viewChild<ElementRef<HTMLElement>>('tblBox');
  /** Filas que caben en la tabla de ciudades: el alto de la caja menos el encabezado. */
  protected readonly topRows = fitRows(this.tblBox, 'tbody tr', 0, TOP_ROWS, 30, () => this.tblBox()?.nativeElement.querySelector('thead')?.offsetHeight ?? 36);
  protected readonly citiesDialog = viewChild.required(IntelligenceCitiesDialogComponent);
  protected onTab(id: string): void {
    this.tab.set(id as OverviewTab);
  }

  /** ACPM y gasolina por ciudad, unidas por código de municipio (el diálogo los ordena y filtra). */
  protected readonly cityAll = computed<readonly CityPriceRow[]>(() => {
    const acpm = this.facade.acpmAreas.data()?.rows ?? [];
    const gasoline = this.facade.gasolineAreas.data()?.rows ?? [];
    const codes = [...new Set([...acpm.map((r) => r.areaCode), ...gasoline.map((r) => r.areaCode)])];

    return codes.map((code) => {
      const a = acpm.find((r) => r.areaCode === code);
      const g = gasoline.find((r) => r.areaCode === code);

      return { code, name: a?.areaName ?? g?.areaName ?? code, acpm: a?.value ?? null, gasoline: g?.value ?? null, acpmPct: a?.previousPct ?? a?.monthlyPct ?? null };
    });
  });
  /** Si no hay precios de ACPM ni de gasolina por ciudad, la tarjeta muestra lo que sí hay: el GNCV por departamento. */
  protected readonly gncvAll = computed<readonly GncvPriceRow[]>(() =>
    [...(this.facade.gncvAreas.data()?.rows ?? [])]
      .sort((a, b) => a.areaName.localeCompare(b.areaName, 'es'))
      .map((r) => ({ code: r.areaCode, name: r.areaName, value: r.value, pct: r.monthlyPct })),
  );
  protected readonly gncvFallback = computed(() => this.cityAll().length === 0 && this.gncvAll().length > 0);
  /** Las cinco ciudades con el ACPM más alto (el combustible del transporte de carga). */
  protected readonly cityTop = computed(() => sortCities(this.cityAll(), 'acpm').slice(0, this.topRows()));
  protected readonly gncvTop = computed(() => [...this.gncvAll()].sort((a, b) => b.value - a.value).slice(0, this.topRows()));
  protected readonly moreRows = computed(() => Math.max(0, (this.gncvFallback() ? this.gncvAll().length : this.cityAll().length) - this.topRows()));
  protected readonly cityCardTitle = computed(() => (this.gncvFallback() ? 'Precio del GNCV por departamento' : 'Precio de combustibles por ciudad'));
  protected readonly cityUnit = computed(() => (this.gncvFallback() ? 'COP/m³' : 'COP/galón'));
  protected readonly cityCardNote = computed(() => (this.gncvFallback() ? `Los ${this.topRows()} departamentos con el GNCV más alto` : `Las ${this.topRows()} ciudades con el ACPM más alto`));
  protected readonly cityPeriod = computed(() =>
    formatMonth(
      this.gncvFallback()
        ? (this.facade.gncvAreas.data()?.referencePeriod ?? null)
        : (this.facade.acpmAreas.data()?.referencePeriod ?? this.facade.gasolineAreas.data()?.referencePeriod ?? null),
    ),
  );
  /** Resumen de las fuentes en una línea: cuántas hay, cuántas están al día y la última actualización. */
  protected readonly sourcesSummary = computed(() => {
    const sources = this.facade.sources.data() ?? [];

    if (sources.length === 0) return 'sin información de fuentes';

    const ok = sources.filter((s) => statusOf(s) === 'ok').length;
    const failed = sources.filter((s) => statusOf(s) === 'err').length;
    const latest = sources.flatMap((s) => (s.lastSuccessAt ? [s.lastSuccessAt.getTime()] : []));
    const parts = [`${sources.length} ${sources.length === 1 ? 'fuente' : 'fuentes'}`, `${ok} al día`];

    if (failed > 0) parts.push(`${failed} con error`);
    if (latest.length > 0) parts.push(`última actualización ${new Date(Math.max(...latest)).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })}`);

    return parts.join(' · ');
  });
  protected readonly groupPeriod = computed(() => formatMonth(this.facade.groups.data()?.referencePeriod ?? null));
  protected readonly groupRows = computed(() => {
    const items = this.facade.groups.data()?.items ?? [];
    const max = Math.max(0.01, ...items.map((g) => Math.abs(g.monthlyPct ?? 0)));

    return items.map((g) => ({ ...g, width: Math.max(4, Math.round((Math.abs(g.monthlyPct ?? 0) / max) * 100)) }));
  });

  protected kpiTitle(card: IndicatorCard): string {
    return KPI_TITLES[card.code] ?? card.name;
  }
  protected kpiIcon(code: string): string {
    return KPI_ICONS[code] ?? ICON.coins;
  }
  /** Valor principal: los precios en pesos con «$» y sin decimales; los índices con dos decimales. */
  protected display(card: IndicatorCard): string {
    return card.unit.startsWith('COP') ? formatMoney(card.value ?? 0) : formatNumber(card.value);
  }
  /** Qué significa el valor, en una línea corta (el índice se compara con su base; los precios, con su definición). */
  protected meaning(card: IndicatorCard): string {
    if (card.code === 'ICTC_TOTAL' && card.value !== null) {
      const gap = Math.round((card.value - 100) * 10) / 10;

      return `${GAP.format(Math.abs(gap))} % ${gap >= 0 ? 'por encima' : 'por debajo'} de la base (dic. 2015 = 100)`;
    }

    return card.code === 'FUEL_GNCV_PRICE' ? 'Promedio de estaciones; no es un precio nacional único' : 'Precio de referencia (CREG) por galón';
  }
  /** La misma explicación, completa, como ayuda al pasar el puntero. */
  protected meaningFull(card: IndicatorCard): string {
    if (card.code === 'ICTC_TOTAL') return this.meaning(card);

    return card.code === 'FUEL_GNCV_PRICE'
      ? 'Promedio simple de los precios publicados por las estaciones (no es un precio nacional oficial único)'
      : 'Precio de referencia (CREG) por galón; sigue vigente hasta una nueva circular';
  }
  protected kpiName(card: IndicatorCard): string {
    return KPI_NAMES[card.code] ?? card.name;
  }
  protected unitLabel(card: IndicatorCard): string {
    return card.unit;
  }
  protected detail(card: IndicatorCard): string {
    return `${card.name} · ${formatMonth(card.referencePeriod)} · ${card.source.name}${card.validFrom ? ' · vigente desde ' + card.validFrom.toLocaleDateString('es-CO') : ''}`;
  }
  protected hint(card: IndicatorCard): string {
    return NO_DATA_HINTS[card.code] ?? 'Esta fuente aún no ha publicado datos en LoGyCO₂ Intelligence.';
  }
  protected ago(moment: Date): string {
    return relativeTime(moment);
  }
  protected onEnergyRange(event: Event): void {
    this.facade.setEnergyMonths(Number((event.target as HTMLSelectElement).value));
  }
  protected onCostRange(event: Event): void {
    this.facade.setCostMonths(Number((event.target as HTMLSelectElement).value));
  }

  protected readonly errorLabel = errorLabel;
  protected readonly statusOf = statusOf;
  protected readonly statusLabel = statusLabel;
  protected readonly money = formatMoney;
  protected readonly number = formatNumber;
  protected readonly pct = formatPct;
  protected readonly month = formatMonth;
  protected readonly shortDate = shortDate;
  protected readonly shortMonth = shortMonth;
}
