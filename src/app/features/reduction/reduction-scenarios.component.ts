import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from '@angular/core';
import { ScenarioBarsComponent } from '../../shared/ui/charts/scenario-bars.component';
import { WaterfallChartComponent } from '../../shared/ui/charts/waterfall-chart.component';
import { formatDecimal } from '../../shared/ui/number-format';
import { ReductionNotesComponent } from './reduction-notes.component';
import { ReductionStateComponent } from './reduction-state.component';
import {
  COST_ROWS,
  ND,
  SCENARIO_NOTES,
  ambitionNote,
  copText,
  costRows,
  growthText,
  priceReferenceText,
  scenarioChart,
  scenarioNotes,
  waterfallModel,
  yearsText,
} from './reduction-scenarios.view';
import { ReductionFrame } from './reduction.frame';
import { ReductionPlanFacade } from './reduction.facade';
import { REDUCTION_STYLES } from './reduction.styles';
import { measureFor } from './reduction.view';

/**
 * «Escenarios»: de dónde sale la reducción y cuánto falta. Cascada del año meta (sin medidas → cada iniciativa → plan completo, con la meta), comparador por año
 * (sin medidas, solo comprometidas, plan completo, meta y real), costo-beneficio con «n/d» donde falta un dato, y los supuestos con lo esperado separado de lo observado.
 * Todo lo calcula el servidor; aquí solo se presenta. Cada bloque carga, falla y reintenta por su cuenta y todo cabe en el alto del marco (sin scroll).
 */
@Component({
  selector: 'app-reduction-scenarios',
  imports: [ReductionNotesComponent, ReductionStateComponent, ScenarioBarsComponent, WaterfallChartComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    REDUCTION_STYLES,
    `
      :host { display: flex; flex-direction: column; flex: 1 1 auto; gap: 10px; min-height: 0; container-type: inline-size; }
      .top { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 10px; flex: 1 1 0; min-height: 0; }
      .bottom { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 10px; flex: none; min-height: 0; }
      .panel { display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
      .top .panel { padding: 10px 14px 6px; }
      .panel app-waterfall-chart, .panel app-scenario-bars { flex: 1 1 0; min-height: 0; }
      .head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 12px; }
      .gap { margin: 0 0 4px; padding: 3px 10px; width: fit-content; max-width: 100%; border-radius: 999px; font-size: 0.82rem; font-weight: 700; background: var(--c-info-bg); color: var(--c-text2); }
      .gap.good { background: var(--c-success-bg); color: var(--c-success); }
      .gap.warn { background: var(--c-warning-bg); color: var(--c-warning); }
      .gap svg { vertical-align: -3px; margin-right: 4px; width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
      .bottom .card { padding: 8px 14px; }
      .bottom h2 { margin-bottom: 4px; }
      table { width: 100%; border-collapse: collapse; font-size: 0.82rem; font-variant-numeric: tabular-nums; }
      caption { text-align: left; }
      th, td { padding: 3px 8px; text-align: right; border-bottom: 1px solid var(--c-bd); white-space: nowrap; }
      th:first-child, td:first-child { text-align: left; max-width: 190px; overflow: hidden; text-overflow: ellipsis; }
      thead th { font-size: 0.75rem; font-weight: 700; color: var(--c-text2); }
      tbody th { font-weight: 650; color: var(--c-head); }
      tfoot th, tfoot td { font-weight: 800; color: var(--c-head); border-bottom: 0; }
      .nd { color: var(--c-mu); }
      .src { display: inline-block; padding: 0 8px; border-radius: 999px; font-size: 0.75rem; font-weight: 700; background: var(--c-s3); color: var(--c-text2); }
      .src.user { background: var(--c-primary-100); color: var(--c-primary-600); }
      .price { margin: 4px 0 0; font-size: 0.76rem; line-height: 1.3; color: var(--c-mu); }
      dl { display: grid; grid-template-columns: auto 1fr; gap: 2px 12px; margin: 0; font-size: 0.82rem; }
      dt { color: var(--c-mu); }
      dd { margin: 0; font-weight: 700; text-align: right; font-variant-numeric: tabular-nums; color: var(--c-head); }
      .honest { margin: 4px 0 0; font-size: 0.76rem; line-height: 1.3; color: var(--c-mu); }
      .excluded { margin: 4px 0 0; font-size: 0.78rem; color: var(--c-warning); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bottom app-reduction-notes { margin-top: 4px; }
      :host(.compact) { gap: 6px; }
      :host(.compact) .bottom .card { padding: 6px 12px; }
      @container (max-width: 760px) { .top, .bottom { grid-template-columns: minmax(0, 1fr); } }
    `,
  ],
  host: { '[class.compact]': "frame.tier() === 'compact'" },
  template: `
    @if (scenarios.status() !== 'idle' || plan()) {
      <div class="top">
        <section class="card panel" aria-labelledby="sc-wf" data-testid="waterfall-card">
          <div class="head">
            <h2 id="sc-wf">Cascada de reducción{{ year() ? ' ' + year() : '' }}</h2>
          </div>
          <app-reduction-state [status]="scenarios.status()" [error]="scenarios.error()" (retry)="reload()">
            @if (ambition(); as a) {
              <p class="gap" [class.good]="a.tone === 'good'" [class.warn]="a.tone === 'warn'" data-testid="ambition">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="a.tone === 'good' ? 'M5 12.5l4.5 4.5L19 7.5' : 'M12 3 22 20H2zM12 10v4.5M12 17.5v.01'" /></svg>{{ a.text }}
              </p>
            }
            @if (waterfall(); as w) {
              <app-waterfall-chart [steps]="w.steps" [target]="w.target" [unit]="measure().unit" [decimals]="measure().decimals" [fill]="true" [reveal]="true" ariaLabel="Cascada de reducción por iniciativa" />
            } @else {
              <p class="muted small" data-testid="no-waterfall">Aún no hay iniciativas que sumen a la cascada.</p>
            }
          </app-reduction-state>
        </section>

        <section class="card panel" aria-labelledby="sc-bars" data-testid="comparator-card">
          <h2 id="sc-bars">Escenarios por año</h2>
          <app-reduction-state [status]="scenarios.status()" [error]="scenarios.error()" (retry)="reload()">
            @if (chart(); as c) {
              <app-scenario-bars [categories]="c.categories" [series]="c.series" [unit]="measure().unit" [decimals]="measure().decimals" [fill]="true" ariaLabel="Escenarios por año: sin medidas, comprometidas, plan completo y meta" />
            }
          </app-reduction-state>
        </section>
      </div>

      @if (data(); as s) {
        <div class="bottom">
          <section class="card" aria-labelledby="sc-cost" data-testid="cost-card">
            <h2 id="sc-cost">Costo-beneficio</h2>
            <table data-testid="cost-table">
              <caption class="sr-only">Ahorro, inversión, retorno y costo por tonelada evitada de tus iniciativas; n/d es que falta un dato.</caption>
              <thead><tr><th scope="col">Iniciativa</th><th scope="col">Ahorro/año</th><th scope="col">Inversión</th><th scope="col">Retorno</th><th scope="col">COP/t evitada</th><th scope="col">Precio</th></tr></thead>
              <tbody>
                @for (r of costTable().rows; track r.id) {
                  <tr [attr.data-testid]="'cost-' + r.id">
                    <th scope="row" [attr.title]="r.name">{{ r.name }}</th>
                    <td [class.nd]="r.saving === nd" [attr.title]="r.missing || null">{{ r.saving }}</td>
                    <td [class.nd]="r.investment === nd">{{ r.investment }}</td>
                    <td [class.nd]="r.payback === nd">{{ r.payback }}</td>
                    <td [class.nd]="r.perTonne === nd">{{ r.perTonne }}</td>
                    <td><span class="src" [class.user]="r.source === 'Tu precio'">{{ r.source }}</span></td>
                  </tr>
                }
              </tbody>
              <tfoot>
                <tr data-testid="cost-total">
                  <th scope="row">Total del plan{{ costTable().hidden > 0 ? ' (+' + costTable().hidden + ' más)' : '' }}</th>
                  <td [class.nd]="s.cost.annualSavingCop === null">{{ cop(s.cost.annualSavingCop) }}</td>
                  <td [class.nd]="s.cost.investmentCop === null">{{ cop(s.cost.investmentCop) }}</td>
                  <td [class.nd]="s.cost.paybackYears === null">{{ years(s.cost.paybackYears) }}</td>
                  <td [class.nd]="s.cost.costPerTco2Cop === null">{{ cop(s.cost.costPerTco2Cop) }}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
            <p class="price" data-testid="price-reference">{{ priceText() }}</p>
            @if (!s.cost.complete && s.cost.notes.length > 0) { <p class="price" data-testid="cost-note">{{ s.cost.notes[0] }}</p> }
          </section>

          <section class="card" aria-labelledby="sc-ass" data-testid="assumptions-card">
            <h2 id="sc-ass">Supuestos y lo observado</h2>
            <dl>
              <dt>Crecimiento sin medidas</dt><dd data-testid="growth">{{ growth() }}</dd>
              <dt>Línea base</dt><dd data-testid="base-ref">{{ baseText() }}</dd>
              <dt>Esperada con el plan{{ year() ? ' ' + year() : '' }}</dt><dd data-testid="expected">{{ expectedText() }}</dd>
              <dt>Observada {{ trackingYear() ?? 'a la fecha' }}</dt><dd data-testid="observed">{{ observedText() }}</dd>
            </dl>
            <p class="honest" data-testid="honesty">Lo esperado es un cálculo de tus iniciativas, no una reducción lograda. Lo observado es lo que cambió en tus viajes y no se atribuye a una iniciativa.</p>
            @if (s.excludedInitiatives.length > 0) {
              <p class="excluded" data-testid="excluded" [attr.title]="excludedFull()">No suman: {{ excludedShort() }}</p>
            }
            <app-reduction-notes [notes]="notes()" [limit]="noteLimit()" ariaLabel="Avisos de los escenarios" />
          </section>
        </div>
      }
    }
  `,
})
export class ReductionScenariosComponent {
  protected readonly facade = inject(ReductionPlanFacade);
  protected readonly frame = inject(ReductionFrame);

  protected readonly nd = ND;
  protected readonly cop = copText;
  protected readonly years = yearsText;
  protected readonly scenarios = this.facade.scenarios;
  protected readonly plan = this.facade.plan.data;
  protected readonly data = computed(() => (this.scenarios.status() === 'ready' ? this.scenarios.data() : null));
  protected readonly measure = computed(() => measureFor(this.data()?.targetKind ?? this.plan()?.targetKind ?? 'ABSOLUTE'));
  protected readonly tier = this.frame.tier;

  protected readonly chart = computed(() => {
    const s = this.data();

    return s ? scenarioChart(s, this.measure()) : null;
  });
  protected readonly waterfall = computed(() => {
    const s = this.data();

    return s ? waterfallModel(s, this.measure(), this.tier()) : null;
  });
  protected readonly ambition = computed(() => {
    const s = this.data();

    return s ? ambitionNote(s) : null;
  });
  protected readonly year = computed(() => this.data()?.waterfallSummary?.year ?? null);
  protected readonly costTable = computed(() => {
    const s = this.data();

    return s ? costRows(s.cost, COST_ROWS[this.tier()]) : { rows: [], hidden: 0 };
  });
  protected readonly priceText = computed(() => priceReferenceText(this.data()?.cost.priceReference ?? null));
  protected readonly growth = computed(() => growthText(this.data()?.growthPct ?? null));
  protected readonly baseText = computed(() => {
    const s = this.data();

    if (!s) return '';

    return `${s.baselineYear ?? ''} · ${s.baselineVersion === null ? 'en vivo' : 'v' + s.baselineVersion}`;
  });
  protected readonly expectedText = computed(() => {
    const summary = this.data()?.waterfallSummary;

    return summary ? `${formatDecimal(summary.stepsTotalKg / 1000, summary.stepsTotalKg < 100_000 ? 1 : 0)} t CO₂/año` : 'Sin dato';
  });
  private readonly progress = computed(() => (this.plan()?.status === 'ACTIVE' ? this.facade.progress.data() : null));
  protected readonly trackingYear = computed(() => this.progress()?.trackingYear ?? null);
  protected readonly observedText = computed(() => {
    const pr = this.progress();

    return pr && pr.observedReductionKg !== null ? `${formatDecimal(pr.observedReductionKg / 1000, Math.abs(pr.observedReductionKg) < 100_000 ? 1 : 0)} t CO₂` : 'Sin dato';
  });
  protected readonly notes = computed(() => {
    const s = this.data();

    return s ? scenarioNotes(s, this.progress()?.readinessWarnings ?? []) : [];
  });
  protected readonly noteLimit = computed(() => SCENARIO_NOTES[this.tier()]);
  protected readonly excludedShort = computed(() => (this.data()?.excludedInitiatives ?? []).map((e) => e.name).join(', '));
  protected readonly excludedFull = computed(() => (this.data()?.excludedInitiatives ?? []).map((e) => `${e.name}: ${e.message}`).join(' '));

  constructor() {
    const key = computed(() => {
      const p = this.plan();

      return p && this.facade.planId() ? `${this.facade.planId()}:${p.status}` : null;
    });

    effect(() => {
      const current = key();

      if (!current) return;

      untracked(() => {
        this.facade.loadScenarios();
        if (current.endsWith(':ACTIVE')) this.facade.loadProgress();
      });
    });
  }

  protected reload(): void {
    this.facade.loadScenarios();
  }
}
