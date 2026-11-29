import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { PathwayGranularity } from '../../domain/models/reduction';
import { PathwayChartComponent } from '../../shared/ui/charts/pathway-chart.component';
import { formatDecimal } from '../../shared/ui/number-format';
import { ReductionStateComponent } from './reduction-state.component';
import { ReductionFrame } from './reduction.frame';
import { ReductionPlanFacade } from './reduction.facade';
import { REDUCTION_STYLES } from './reduction.styles';
import {
  ChartGranularity,
  GRANULARITY_TEXT,
  PLAN_STATUS_TEXT,
  TABLE_ROWS,
  TARGET_KIND_TEXT,
  dateText,
  equivalentRatePct,
  reductionText,
  measureFor,
  milestoneIndexes,
  numberFormatter,
  pathwayRows,
  pathwaySeries,
  projectionSeries,
  quarterAvailable,
  signedPct,
  todayIndex,
} from './reduction.view';

const ORDER: readonly ChartGranularity[] = ['month', 'quarter', 'year'];
const SOURCE: Readonly<Record<ChartGranularity, PathwayGranularity>> = { month: 'month', quarter: 'month', year: 'year' };

type View = 'chart' | 'table';

/**
 * «Trayectoria»: la ruta de la meta contra la que se mide el plan. Línea base, meta (con la zona «vas al ritmo» y los hitos), plan con medidas, real, proyección
 * al cierre del año y marcador de hoy; por mes, trimestre (suma de sus tres meses, solo en emisiones absolutas) o año, y la misma información en tabla para
 * leerla sin el gráfico. El objetivo se muestra tal como quedó definido: editarlo es del asistente.
 */
@Component({
  selector: 'app-reduction-pathway',
  imports: [PathwayChartComponent, ReductionStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    REDUCTION_STYLES,
    `
      :host { display: flex; flex-direction: column; flex: 1 1 auto; gap: 8px; min-height: 0; }
      .bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 16px; flex: none; }
      .facts { display: flex; flex-wrap: wrap; gap: 2px 18px; margin: 0; font-size: 0.86rem; }
      .facts div { display: flex; gap: 6px; }
      .facts dt { color: var(--c-mu); }
      .facts dd { margin: 0; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--c-head); }
      .controls { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
      .panel { display: flex; flex-direction: column; flex: 1 1 0; min-height: 0; padding: 10px 14px 8px; }
      .panel app-pathway-chart { flex: 1 1 0; }
      .rule { flex: none; margin: 4px 0 0; font-size: 0.8rem; line-height: 1.35; color: var(--c-mu); }
      .foot { flex: none; margin: 0; font-size: 0.8rem; color: var(--c-mu); }
      .table-wrap { flex: 1 1 0; min-height: 0; overflow: hidden; }
      table { width: 100%; border-collapse: collapse; font-size: 0.86rem; font-variant-numeric: tabular-nums; }
      caption { padding: 0 0 4px; text-align: left; font-size: 0.8rem; color: var(--c-mu); }
      th, td { padding: 5px 8px; text-align: right; border-bottom: 1px solid var(--c-bd); white-space: nowrap; }
      th:first-child, td:first-child { text-align: left; }
      thead th { font-size: 0.78rem; font-weight: 700; color: var(--c-text2); }
      tbody th { font-weight: 650; color: var(--c-head); }
      tr.today th, tr.today td { background: var(--c-ok-soft); }
      .pager { display: flex; flex: none; align-items: center; justify-content: flex-end; gap: 8px; padding-top: 6px; font-size: 0.82rem; color: var(--c-mu); }
      .pager .btn { min-height: 28px; padding: 0 10px; }
    `,
  ],
  template: `
    @if (plan(); as p) {
      <div class="bar">
        <dl class="facts" data-testid="goal-facts">
          <div><dt>Objetivo</dt><dd>{{ kindText() }} {{ reduction(p) }}</dd></div>
          <div><dt>Año meta</dt><dd>{{ p.targetYear }}</dd></div>
          @if (rate(); as r) { <div><dt>Equivale a</dt><dd>{{ pct(r) }} %/año</dd></div> }
          @if (p.baseline; as b) { <div><dt>Línea base</dt><dd data-testid="baseline-line">{{ p.baselineYear }} · v{{ b.version }} · congelada el {{ date(b.computedAt) }}</dd></div> }
          @else { <div><dt>Plan</dt><dd>{{ statusText() }}</dd></div> }
        </dl>
        <div class="controls">
          <div class="seg" role="group" aria-label="Detalle de la trayectoria">
            @for (g of granularities(); track g) {
              <button type="button" [attr.aria-pressed]="granularity() === g" [attr.data-testid]="'granularity-' + g" (click)="setGranularity(g)">{{ text[g] }}</button>
            }
          </div>
          <div class="seg" role="group" aria-label="Forma de ver la trayectoria">
            <button type="button" [attr.aria-pressed]="view() === 'chart'" data-testid="view-chart" (click)="view.set('chart')">Gráfico</button>
            <button type="button" [attr.aria-pressed]="view() === 'table'" data-testid="view-table" (click)="view.set('table')">Tabla</button>
          </div>
        </div>
      </div>

      <section class="card panel" aria-label="Trayectoria del plan">
        <app-reduction-state [status]="status()" [error]="facade.pathway.error()" (retry)="reload()">
          @if (series(); as s) {
            @if (view() === 'chart') {
              <app-pathway-chart
                [labels]="s.labels" [baseline]="s.baseline" [target]="s.target" [planned]="s.planned" [actual]="s.actual" [projection]="projection()" [tolerancePct]="p.tolOkPct"
                [milestones]="milestones()" [todayIndex]="today()" [unit]="measure().unit" [decimals]="measure().decimals" [fill]="true" ariaLabel="Trayectoria de reducción del plan" />
            } @else {
              <div class="table-wrap">
                <table data-testid="pathway-table">
                  <caption>Valores por período en {{ measure().unit }}; la brecha es el real frente a la meta.</caption>
                  <thead><tr><th scope="col">Período</th><th scope="col">Meta</th><th scope="col">Plan</th><th scope="col">Real</th><th scope="col">Brecha</th></tr></thead>
                  <tbody>
                    @for (row of pageRows(); track row.label) {
                      <tr [class.today]="row.index === today()">
                        <th scope="row">{{ row.label }}{{ row.index === today() ? ' · hoy' : '' }}</th><td>{{ num(row.target) }}</td><td>{{ num(row.planned) }}</td><td>{{ num(row.actual) }}</td><td>{{ gap(row.gapPct) }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
              @if (pages() > 1) {
                <div class="pager" data-testid="table-pager">
                  <span aria-live="polite">{{ rangeText() }}</span>
                  <button type="button" class="btn btn-secondary btn-sm" data-testid="page-prev" [disabled]="currentPage() === 0" (click)="goTo(currentPage() - 1)">Anterior</button>
                  <button type="button" class="btn btn-secondary btn-sm" data-testid="page-next" [disabled]="currentPage() >= pages() - 1" (click)="goTo(currentPage() + 1)">Siguiente</button>
                </div>
              }
            }
            <p class="rule" data-testid="tolerance">{{ toleranceText() }}</p>
          }
        </app-reduction-state>
      </section>
    }
  `,
})
export class ReductionPathwayComponent {
  protected readonly facade = inject(ReductionPlanFacade);
  private readonly frame = inject(ReductionFrame);

  protected readonly text = GRANULARITY_TEXT;
  protected readonly plan = this.facade.plan.data;
  protected readonly granularity = signal<ChartGranularity>('year');
  protected readonly view = signal<View>('chart');
  private readonly page = signal<number | null>(null);

  protected readonly measure = computed(() => measureFor(this.plan()?.targetKind ?? 'ABSOLUTE'));
  protected readonly granularities = computed(() => ORDER.filter((g) => g !== 'quarter' || quarterAvailable(this.plan()?.targetKind ?? 'ABSOLUTE')));
  protected readonly kindText = computed(() => TARGET_KIND_TEXT[this.plan()?.targetKind ?? 'ABSOLUTE']);
  protected readonly statusText = computed(() => PLAN_STATUS_TEXT[this.plan()?.status ?? 'DRAFT']);
  protected readonly rate = computed(() => {
    const p = this.plan();

    return p ? equivalentRatePct(p) : null;
  });

  /** Los datos solo sirven si son de la granularidad pedida; mientras llegan los nuevos, la sección dice «cargando» en vez de dibujar los de otra. */
  private readonly data = computed(() => {
    const d = this.facade.pathway.data();

    return d && d.granularity === SOURCE[this.granularity()] ? d : null;
  });
  protected readonly status = computed(() => (this.data() ? this.facade.pathway.status() : this.facade.pathway.status() === 'error' ? 'error' : 'loading'));
  protected readonly series = computed(() => {
    const d = this.data();

    return d ? pathwaySeries(d, this.granularity(), this.measure()) : null;
  });
  private readonly progress = computed(() => (this.plan()?.status === 'ACTIVE' ? this.facade.progress.data() : null));
  protected readonly today = computed(() => {
    const s = this.series();

    return s ? todayIndex(s.periods, this.progress()?.asOf) : null;
  });
  protected readonly projection = computed(() => {
    const s = this.series();

    return s && this.granularity() === 'year' ? projectionSeries(s.periods, s.actual, this.progress(), this.measure()) : [];
  });
  protected readonly milestones = computed(() => {
    const s = this.series();
    const p = this.plan();

    return s && p ? milestoneIndexes(s.periods, p) : [];
  });

  protected readonly toleranceText = computed(() => {
    const p = this.plan();

    if (!p) return '';

    const ok = formatDecimal(p.tolOkPct, 0);
    const risk = formatDecimal(p.tolRiskPct, 0);

    return `La franja verde es la zona «vas al ritmo»: hasta ${ok} % por encima o por debajo de la meta. Entre ${ok} % y ${risk} % por encima estás en riesgo; más de ${risk} %, fuera de ritmo.`;
  });

  private readonly rows = computed(() => {
    const s = this.series();

    return s ? pathwayRows(s).map((row, index) => ({ ...row, index })) : [];
  });
  private readonly rowsPerPage = computed(() => TABLE_ROWS[this.frame.tier()]);
  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.rows().length / this.rowsPerPage())));
  /** Abre en la página del período actual; después, la que elija la persona. */
  protected readonly currentPage = computed(() => {
    const chosen = this.page();
    const fromToday = this.today() === null ? 0 : Math.floor(this.today()! / this.rowsPerPage());

    return Math.min(chosen ?? fromToday, this.pages() - 1);
  });
  protected readonly pageRows = computed(() => this.rows().slice(this.currentPage() * this.rowsPerPage(), (this.currentPage() + 1) * this.rowsPerPage()));
  protected readonly rangeText = computed(() => {
    const from = this.currentPage() * this.rowsPerPage() + 1;
    const to = Math.min(this.rows().length, (this.currentPage() + 1) * this.rowsPerPage());

    return `${from}–${to} de ${this.rows().length}`;
  });

  constructor() {
    const key = computed(() => {
      const p = this.plan();

      return p && this.facade.planId() ? `${this.facade.planId()}:${p.status}` : null;
    });

    effect(() => {
      const current = key();
      const granularity = this.granularity();

      if (!current) return;

      untracked(() => {
        this.facade.loadPathway(SOURCE[granularity]);
        if (current.endsWith(':ACTIVE')) this.facade.loadProgress();
      });
    });
  }

  protected setGranularity(value: ChartGranularity): void {
    this.granularity.set(value);
    this.page.set(null);
  }

  protected reload(): void {
    this.facade.loadPathway(SOURCE[this.granularity()]);
  }

  protected goTo(page: number): void {
    this.page.set(Math.max(0, Math.min(this.pages() - 1, page)));
  }

  protected readonly reduction = reductionText;

  protected pct(value: number): string {
    return formatDecimal(value, 1);
  }

  protected date(iso: string): string {
    return dateText(iso);
  }

  protected num(value: number | null): string {
    return value === null ? 'Sin dato' : numberFormatter(this.measure())(value);
  }

  protected gap(value: number | null): string {
    return value === null ? 'Sin dato' : signedPct(value);
  }
}
