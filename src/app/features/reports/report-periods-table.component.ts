import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, signal } from '@angular/core';
import { Params, RouterLink } from '@angular/router';
import { ReportGroup, ReportGroupBy, ReportMeasures, ReportQuery, ReportRow } from '../../domain/models/reports';
import { CHART_COLORS } from '../../shared/ui/charts/chart-model';
import { ScopeBarComponent } from '../../shared/ui/scope/scope-bar.component';
import { SCOPE_COLORS, SCOPE_ORDER, SCOPE_SHORT_LABELS } from '../../shared/ui/scope/scope.view';
import { EMPTY_ROW_LABEL, NONE, PARTIAL_LABEL, coverageDetail, countText, distanceText, drillDownParams, kgText, originText, pctText, tkmText, tonnesText } from './reports.view';

/** Alto de cada fila de la tabla (px): con él la pantalla calcula cuántas filas caben sin scroll. */
export const ROW_HEIGHT = 34;
/** Alto fijo del encabezado, la leyenda, el paginador y el relleno de la tabla (px). */
export const TABLE_CHROME = 32 + 40 + 22 + 18;
export const MIN_PAGE_SIZE = 3;
export const MAX_PAGE_SIZE = 15;

/** Cuántas filas caben en `height` px de tabla (sin scroll): nunca menos de 3 ni más de 15. */
export const pageSizeFor = (height: number): number => Math.max(MIN_PAGE_SIZE, Math.min(MAX_PAGE_SIZE, Math.floor((height - TABLE_CHROME) / ROW_HEIGHT)));

/** Un color por cubo del origen del dato, en el orden fijo del servidor (consumo real, declarado, medido, estimado). */
const ORIGIN_COLORS: readonly string[] = [CHART_COLORS.green, CHART_COLORS.petrol, CHART_COLORS.blue, CHART_COLORS.amber];

/**
 * Tabla de periodos de «Reportes». Presentacional: recibe las filas ya calculadas por el servidor y no suma ni divide nada.
 * Nunca crece ni se desplaza: pagina con un tamaño fijo (`pageSize`, calculado por la pantalla según el alto disponible).
 * El desglose de una fila (grupos) se abre en un panel flotante sobre la tabla (no empuja la página) con los grupos que caben;
 * el resto va en la descarga. «Ver viajes» abre Viajes filtrado a la cubeta. El contenedor reduce columnas según su ancho.
 */
@Component({
  selector: 'app-report-periods-table',
  imports: [NgTemplateOutlet, RouterLink, ScopeBarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(keydown.escape)': 'closeGroups()' },
  styles: [
    `
      :host { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
      .wrap { position: relative; container-type: inline-size; }
      table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 0.84rem; }
      th, td { padding: 0 8px; text-align: right; font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      thead th { height: 32px; border-bottom: 1px solid var(--c-bd); background: var(--c-s2); font-size: max(var(--fs-floor, 0rem), 0.74rem); font-weight: 700; color: var(--c-text2); }
      th.period, td.period { padding-left: 10px; text-align: left; }
      th.c-kg, td.c-kg { width: 112px; } th.c-t, td.c-t { width: 80px; } th.c-trips, td.c-trips { width: 70px; } th.c-km, td.c-km { width: 92px; } th.c-tkm, td.c-tkm { width: 100px; } th.c-cov, td.c-cov { width: 90px; } th.c-mix, td.c-mix { width: 120px; text-align: left; } th.c-scope, td.c-scope { width: 112px; text-align: left; } th.c-act, td.c-act { width: 92px; padding-right: 10px; text-align: center; }
      tbody th, tbody td { height: 34px; border-bottom: 1px solid color-mix(in srgb, var(--c-bd) 40%, transparent); color: var(--c-head); font-weight: 400; }
      tbody tr:hover > * { background: var(--c-row-hover); }
      td.c-kg { font-weight: 700; }
      .pl { display: flex; align-items: center; gap: 6px; min-width: 0; }
      .name { display: block; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-weight: 650; }
      .name small { margin-left: 6px; font-weight: 400; font-size: max(var(--fs-floor, 0rem), 0.72rem); color: var(--c-text2); }
      .tag { display: inline-block; margin-left: 6px; padding: 0 7px; border-radius: 999px; background: var(--c-warning-bg); color: var(--c-warning); font-size: max(var(--fs-floor, 0rem), 0.66rem); font-weight: 700; }
      tr.empty > * { color: var(--c-text2); background: color-mix(in srgb, var(--c-s2) 60%, transparent); }
      tr.empty .name { font-weight: 500; }
      .tog { display: grid; place-items: center; flex: none; width: 26px; height: 26px; border: 1px solid var(--c-bd); border-radius: 8px; background: var(--c-sf); color: var(--c-head); cursor: pointer; }
      .tog:hover, .tog[aria-expanded='true'] { border-color: var(--c-primary); background: var(--c-s2); }
      .tog:focus-visible, a.go:focus-visible, .pg button:focus-visible, .x:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .tog svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
      .spacer { flex: none; width: 26px; }
      .mix { display: flex; height: 10px; overflow: hidden; border-radius: 999px; background: var(--c-s3); }
      .mix i { display: block; height: 100%; }
      td.c-scope app-scope-bar { --scope-bar-h: 10px; }
      .legend .sep { width: 1px; height: 10px; padding: 0; background: var(--c-bd); }
      a.go { color: var(--c-accent); font-weight: 650; text-decoration: none; }
      a.go:hover { text-decoration: underline; }
      .legend { display: flex; flex-wrap: wrap; gap: 2px 14px; margin: 0 0 6px; padding: 0; list-style: none; font-size: max(var(--fs-floor, 0rem), 0.72rem); color: var(--c-text2); }
      .legend li { display: inline-flex; align-items: center; gap: 5px; }
      .legend i { width: 9px; height: 9px; border-radius: 3px; }
      .pg { display: flex; align-items: center; gap: 8px 12px; height: 40px; padding-top: 6px; font-size: 0.8rem; color: var(--c-text2); }
      .pg p { margin: 0; flex: 1; font-variant-numeric: tabular-nums; }
      .pg button { min-height: 30px; padding: 0 12px; border: 1px solid var(--c-bd); border-radius: 8px; background: var(--c-sf); color: var(--c-head); font: inherit; font-weight: 600; cursor: pointer; }
      .pg button:disabled { opacity: 0.4; cursor: not-allowed; }
      .panel { position: absolute; z-index: 20; top: 32px; right: 0; box-sizing: border-box; width: min(680px, 100%); border: 1px solid var(--c-bd); border-radius: 12px; background: var(--c-sf); box-shadow: 0 14px 32px color-mix(in srgb, var(--c-head) 20%, transparent); }
      .panel header { display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 10px 0 12px; border-bottom: 1px solid var(--c-bd); }
      .panel h3 { flex: 1; margin: 0; font-size: 0.86rem; color: var(--c-head); }
      .x { display: grid; place-items: center; width: 26px; height: 26px; border: 0; border-radius: 8px; background: transparent; color: var(--c-text2); cursor: pointer; }
      .x svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; }
      .panel table { font-size: 0.82rem; }
      .panel tbody th, .panel tbody td { height: 30px; }
      .panel .rest { margin: 0; padding: 4px 12px 6px; font-size: max(var(--fs-floor, 0rem), 0.74rem); color: var(--c-text2); }
      @container (max-width: 1040px) { th.c-tkm, td.c-tkm { display: none; } }
      @container (max-width: 820px) { th.c-km, td.c-km, th.c-t, td.c-t { display: none; } }
      @container (max-width: 760px) { th.c-scope, td.c-scope, .legend .sc { display: none; } }
      @container (max-width: 640px) { th.c-mix, td.c-mix { display: none; } }
      @container (max-width: 500px) { th.c-cov, td.c-cov { display: none; } th.c-act, td.c-act { width: 80px; } }
    `,
  ],
  template: `
    @if (legend().length > 0 || scopeOn()) {
      <ul class="legend" aria-label="Origen del dato y alcance" data-testid="origin-legend">
        @for (o of legend(); track o.key) { <li><i [style.background]="o.color" aria-hidden="true"></i>{{ o.label }}</li> }
        @if (scopeOn()) {
          @if (legend().length > 0) { <li class="sc sep" aria-hidden="true"></li> }
          @for (s of scopeLegend; track s.scope) { <li class="sc" data-testid="scope-legend"><i [style.background]="s.color" aria-hidden="true"></i>{{ s.label }}</li> }
        }
      </ul>
    }
    <div class="wrap">
      <table data-testid="periods-table">
        <caption class="sr-only">Emisiones por periodo, en kg CO₂</caption>
        <thead>
          <tr>
            <th scope="col" class="period">Periodo</th>
            <th scope="col" class="c-kg">kg CO₂</th>
            <th scope="col" class="c-t">t CO₂</th>
            <th scope="col" class="c-trips">Viajes</th>
            <th scope="col" class="c-km" title="Suma de los viajes que traen distancia">Distancia km</th>
            <th scope="col" class="c-tkm" title="Solo con viajes que traen distancia y carga">kg CO₂/t·km</th>
            <th scope="col" class="c-cov" title="Por cantidad de viajes">Cobertura %</th>
            <th scope="col" class="c-mix">Origen del dato</th>
            @if (scopeOn()) { <th scope="col" class="c-scope" title="Alcance GHG según la propiedad declarada de cada vehículo">Alcance</th> }
            <th scope="col" class="c-act"><span class="sr-only">Acción</span></th>
          </tr>
        </thead>
        <tbody>
          @for (row of shown(); track row.key) {
            <tr [class.empty]="row.empty" [attr.data-testid]="'row-' + row.key">
              <th scope="row" class="period">
                <span class="pl">
                  @if (row.groups && row.groups.length > 0) {
                    <button type="button" class="tog" [id]="'tog-' + row.key" [attr.aria-expanded]="openKey() === row.key" [attr.aria-controls]="'groups-' + row.key" [attr.aria-label]="(openKey() === row.key ? 'Ocultar el desglose de ' : 'Ver el desglose de ') + row.label" [attr.data-testid]="'toggle-' + row.key" (click)="toggle(row.key)">
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
                    </button>
                  } @else if (groupsOn()) { <span class="spacer" aria-hidden="true"></span> }
                  <span class="name" [attr.title]="row.start + ' a ' + row.end">{{ row.label }}@if (row.partial) { <span class="tag" data-testid="partial-tag">{{ partial }}</span> }@if (row.empty) { <small>{{ emptyLabel }}</small> }</span>
                </span>
              </th>
              @if (row.empty) {
                <td class="c-kg">{{ none }}</td><td class="c-t">{{ none }}</td><td class="c-trips">0</td><td class="c-km">{{ none }}</td><td class="c-tkm">{{ none }}</td><td class="c-cov">{{ none }}</td><td class="c-mix">{{ none }}</td>@if (scopeOn()) { <td class="c-scope">{{ none }}</td> }<td class="c-act"></td>
              } @else {
                <ng-container *ngTemplateOutlet="cells; context: { m: row }" />
                <td class="c-act"><a class="go" routerLink="/operaciones" [queryParams]="drill(row)" [attr.data-testid]="'drill-' + row.key">Ver viajes<span class="sr-only"> de {{ row.label }}</span></a></td>
              }
            </tr>
          }
        </tbody>
      </table>
      @if (openRow(); as row) {
        <section class="panel" role="region" [id]="'groups-' + row.key" [attr.aria-label]="'Desglose de ' + row.label" data-testid="groups-panel">
          <header>
            <h3>{{ row.label }}: desglose por {{ groupBy() === 'fuel' ? 'combustible' : 'configuración del vehículo' }}</h3>
            <button type="button" class="x" aria-label="Cerrar el desglose" data-testid="groups-close" (click)="closeGroups(true)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
          </header>
          <table>
            <thead>
              <tr><th scope="col" class="period">Grupo</th><th scope="col" class="c-kg">kg CO₂</th><th scope="col" class="c-trips">Viajes</th><th scope="col" class="c-cov">Cobertura %</th>@if (scopeOn()) { <th scope="col" class="c-scope">Alcance</th> }<th scope="col" class="c-act"><span class="sr-only">Acción</span></th></tr>
            </thead>
            <tbody>
              @for (g of visibleGroups(); track g.key) {
                <tr [attr.data-testid]="'group-' + row.key + '-' + g.key">
                  <th scope="row" class="period">{{ g.label }}</th>
                  <td class="c-kg">{{ kg(g) }}</td><td class="c-trips">{{ count(g.trips) }}</td><td class="c-cov" [attr.title]="coverage(g)">{{ pct(g.coverage.coveragePct) }}</td>
                  @if (scopeOn()) { <td class="c-scope" data-testid="group-scope">@if (g.byScope && hasKg(g)) { <app-scope-bar [scope]="g.byScope" [interactive]="false" /> } @else { {{ none }} }</td> }
                  <td class="c-act">@if (groupBy() === 'fuel' && g.key) { <a class="go" routerLink="/operaciones" [queryParams]="drill(row, g)">Ver viajes<span class="sr-only"> de {{ g.label }} en {{ row.label }}</span></a> }</td>
                </tr>
              }
            </tbody>
          </table>
          @if (hiddenGroups() > 0) { <p class="rest" data-testid="groups-rest">y {{ count(hiddenGroups()) }} {{ hiddenGroups() === 1 ? 'grupo más' : 'grupos más' }} en la descarga.</p> }
        </section>
      }
    </div>
    <div class="pg">
      <p aria-live="polite" data-testid="rows-count">{{ rangeText() }}</p>
      @if (pages() > 1) {
        <button type="button" data-testid="prev" [disabled]="page() === 0" (click)="go(-1)">Anterior</button>
        <span data-testid="page-of">Página {{ page() + 1 }} de {{ pages() }}</span>
        <button type="button" data-testid="next" [disabled]="page() >= pages() - 1" (click)="go(1)">Siguiente</button>
      }
    </div>

    <ng-template #cells let-m="m">
      <td class="c-kg">{{ kg(m) }}</td>
      <td class="c-t">{{ tonnes(m) }}</td>
      <td class="c-trips">{{ count(m.trips) }}</td>
      <td class="c-km">{{ distance(m) }}</td>
      <td class="c-tkm">{{ tkm(m) }}</td>
      <td class="c-cov" [attr.title]="coverage(m)">{{ pct(m.coverage.coveragePct) }}</td>
      <td class="c-mix">
        <span class="mix" role="img" [attr.aria-label]="origin(m)" [attr.title]="origin(m)">
          @for (o of m.byOrigin; track o.key; let i = $index) { @if (o.pct) { <i [style.width.%]="o.pct" [style.background]="color(i)"></i> } }
        </span>
      </td>
      @if (scopeOn()) {
        <td class="c-scope" data-testid="cell-scope">
          @if (m.byScope; as sc) { @if (hasKg(m)) { <app-scope-bar [scope]="sc" [interactive]="false" /> } @else { {{ none }} } } @else { {{ none }} }
        </td>
      }
    </ng-template>
  `,
})
export class ReportPeriodsTableComponent {
  readonly rows = input.required<readonly ReportRow[]>();
  /** Lo que se pidió: «Ver viajes» pasa a Viajes los mismos filtros. */
  readonly query = input<ReportQuery | null>(null);
  readonly groupBy = input<ReportGroupBy | null>(null);
  /** Filas por página (las que caben en el alto disponible). */
  readonly pageSize = input(8);

  protected readonly partial = PARTIAL_LABEL;
  protected readonly emptyLabel = EMPTY_ROW_LABEL;
  protected readonly none = NONE;
  /** Página actual (desde 0); vuelve a la primera cuando llegan filas nuevas. */
  protected readonly page = linkedSignal<readonly ReportRow[], number>({ source: this.rows, computation: () => 0 });
  protected readonly openKey = signal<string | null>(null);

  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.rows().length / this.pageSize())));
  protected readonly start = computed(() => Math.min(this.page(), this.pages() - 1) * this.pageSize());
  protected readonly shown = computed(() => this.rows().slice(this.start(), this.start() + this.pageSize()));
  protected readonly rangeText = computed(() => {
    const total = this.rows().length;

    return total === 0 ? '' : `Mostrando ${countText(this.start() + 1)}–${countText(this.start() + this.shown().length)} de ${countText(total)} ${total === 1 ? 'periodo' : 'periodos'}.`;
  });
  protected readonly groupsOn = computed(() => this.rows().some((r) => r.groups !== null));
  protected readonly openRow = computed(() => this.shown().find((r) => r.key === this.openKey()) ?? null);
  /** El panel nunca es más alto que la tabla: muestra los grupos que caben (los de mayor kg primero, como los entrega el servidor). */
  private readonly groupBudget = computed(() => Math.max(2, Math.floor((ROW_HEIGHT * this.pageSize() - 62) / 30)));
  protected readonly visibleGroups = computed(() => (this.openRow()?.groups ?? []).slice(0, this.groupBudget()));
  protected readonly hiddenGroups = computed(() => Math.max(0, (this.openRow()?.groups?.length ?? 0) - this.groupBudget()));
  /** Leyenda del origen del dato con los nombres del servidor, tomados de la primera fila con ellos. */
  protected readonly legend = computed(() => (this.rows().find((r) => r.byOrigin.length > 0)?.byOrigin ?? []).map((o, i) => ({ key: o.key, label: o.label, color: ORIGIN_COLORS[i % ORIGIN_COLORS.length] })));

  /** Hay reparto por alcance en alguna fila (o grupo): la columna y su leyenda solo existen si el servidor lo envía. */
  protected readonly scopeOn = computed(() => this.rows().some((r) => !r.empty && !!r.byScope));
  protected readonly scopeLegend = SCOPE_ORDER.map((scope) => ({ scope, label: SCOPE_SHORT_LABELS[scope], color: SCOPE_COLORS[scope] }));
  protected readonly hasKg = (m: ReportMeasures): boolean => !!m.byScope && m.kgCo2 > 0;
  protected readonly kg = (m: ReportMeasures): string => kgText(m.kgCo2);
  protected readonly tonnes = (m: ReportMeasures): string => tonnesText(m.tCo2);
  protected readonly count = countText;
  protected readonly distance = distanceText;
  protected readonly tkm = tkmText;
  protected readonly pct = pctText;
  protected readonly origin = originText;
  protected readonly color = (i: number): string => ORIGIN_COLORS[i % ORIGIN_COLORS.length];
  protected readonly coverage = (m: ReportMeasures): string => `Calculados ${countText(m.coverage.calculatedTrips)} de ${countText(m.coverage.eligibleTrips)}. ${coverageDetail(m)}`.trim();

  protected toggle(key: string): void {
    this.openKey.update((current) => (current === key ? null : key));
  }

  /** Cierra el panel de grupos; con `focus` devuelve el foco al botón que lo abrió. */
  protected closeGroups(focus = false): void {
    const key = this.openKey();

    this.openKey.set(null);

    if (focus && key) setTimeout(() => document.getElementById(`tog-${key}`)?.focus());
  }

  protected go(step: number): void {
    this.openKey.set(null);
    this.page.set(Math.max(0, Math.min(this.pages() - 1, this.page() + step)));
  }

  protected drill(row: ReportRow, group?: ReportGroup): Params {
    return drillDownParams(row.start, row.end, this.query(), group?.key);
  }
}
