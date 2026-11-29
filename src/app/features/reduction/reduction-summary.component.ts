import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from '@angular/core';
import { ConfirmService } from '../../core/notifications/confirm.service';
import { Progress, ProgressStatus } from '../../domain/models/reduction';
import { PathwayChartComponent } from '../../shared/ui/charts/pathway-chart.component';
import { ProgressRingComponent } from '../../shared/ui/charts/progress-ring.component';
import { ScenarioBarsComponent } from '../../shared/ui/charts/scenario-bars.component';
import { ScenarioSeries } from '../../shared/ui/charts/scenario-bars.model';
import { formatDecimal } from '../../shared/ui/number-format';
import { KpiTone, ReductionKpiComponent } from './reduction-kpi.component';
import { ReductionNotesComponent } from './reduction-notes.component';
import { ReductionStateComponent } from './reduction-state.component';
import { ReductionFrame } from './reduction.frame';
import { REDUCTION_STYLES } from './reduction.styles';
import { ReductionPlanFacade } from './reduction.facade';
import {
  ALERT_LIMIT,
  CONFIDENCE_TEXT,
  achievementPct,
  baselineToDate,
  baselineValue,
  dateText,
  equivalentRatePct,
  reductionText,
  measureFor,
  measureText,
  milestoneIndexes,
  monthShort,
  monthsRange,
  nextMilestone,
  numberFormatter,
  observedChangePct,
  pathwaySeries,
  planAlerts,
  projectionSeries,
  signedPct,
  targetValue,
  todayIndex,
} from './reduction.view';

/** El anillo mide cumplimiento (100 = justo lo esperado a hoy); el máximo deja ver el «adelantado» sin desbordar. */
const RING_MAX = 125;
const RING_MARKER = 100;
/** Un plan activado hace menos de esto estrena la trayectoria con su dibujo de base a meta (una sola vez). */
const ACTIVATION_WINDOW_MS = 10 * 60 * 1000;

const TONE_BY_STATUS: Readonly<Record<ProgressStatus, KpiTone>> = { AHEAD: 'good', ON_TRACK: 'good', AT_RISK: 'warn', OFF_TRACK: 'bad', INSUFFICIENT_DATA: '' };

/**
 * «Resumen» del plan: cifras clave (línea base, meta, real a la fecha, esperado y brecha), la trayectoria anual, el estado de avance con su anillo y los
 * próximos pasos (próximo hito y avisos). Todo lo calcula el servidor; aquí solo se presenta. Cada bloque carga, falla y reintenta por su cuenta.
 * En ventanas altas suma la tira mensual (esperado frente a real). Un plan en borrador muestra lo que falta para empezar el seguimiento.
 */
@Component({
  selector: 'app-reduction-summary',
  imports: [ReductionKpiComponent, ReductionNotesComponent, ReductionStateComponent, PathwayChartComponent, ProgressRingComponent, ScenarioBarsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    REDUCTION_STYLES,
    `
      :host { display: flex; flex-direction: column; flex: 1 1 auto; gap: 10px; min-height: 0; container-type: inline-size; }
      .kpis { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; flex: none; }
      .main { display: grid; grid-template-columns: minmax(0, 1fr) minmax(240px, 300px); gap: 10px; flex: 1 1 0; min-height: 0; }
      .chart-card, .status-card { display: flex; flex-direction: column; min-height: 0; }
      .chart-card { padding: 10px 14px 6px; }
      .chart-card app-pathway-chart { flex: 1 1 0; }
      .status-card { align-items: center; gap: 6px; text-align: center; overflow: hidden; }
      .status-card h2 { align-self: flex-start; }
      .status-card app-reduction-state { align-items: center; gap: 6px; }
      .facts { display: grid; gap: 2px; margin: 0; width: 100%; font-size: 0.86rem; text-align: left; }
      .facts div { display: flex; justify-content: space-between; gap: 8px; }
      .facts dt { color: var(--c-mu); }
      .facts dd { margin: 0; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--c-head); text-align: right; }
      .why { width: 100%; margin: 0; font-size: 0.78rem; line-height: 1.35; text-align: left; color: var(--c-mu); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
      .steps { flex: none; display: grid; gap: 6px; padding: 8px 14px; }
      .steps h2 { margin: 0; }
      .next { margin: 0; font-size: 0.86rem; color: var(--c-text2); }
      .next b { color: var(--c-head); font-variant-numeric: tabular-nums; }
      .months { display: flex; flex-direction: column; flex: 0 0 clamp(150px, 24%, 210px); min-height: 0; padding: 8px 14px 4px; }
      .months app-scenario-bars { flex: 1 1 0; }
      .draft { display: grid; gap: 8px; align-content: start; padding: 18px 20px; }
      .draft p { margin: 0; max-width: 62ch; color: var(--c-text2); }
      .draft .btn { justify-self: start; }
      :host(.compact) .kpis { gap: 8px; }
      @container (max-width: 880px) { .kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); } .main { grid-template-columns: minmax(0, 1fr); } }
    `,
  ],
  host: { '[class.compact]': "frame.tier() === 'compact'" },
  template: `
    @if (plan(); as p) {
      @if (p.status === 'DRAFT') {
        <section class="card draft" data-testid="draft-card" aria-labelledby="rd-draft">
          <h2 id="rd-draft">Tu plan sigue en borrador</h2>
          <p>Al activarlo se congela tu línea base de {{ p.baselineYear }}
            @if (baseline() !== null) { ({{ baselineText() }}) }
            y empieza el seguimiento frente a tu meta de {{ p.targetYear }}.</p>
          @if (facade.canApprove()) {
            <button type="button" class="btn btn-primary" data-testid="activate" [disabled]="facade.saving()" (click)="activate()">Activar plan</button>
          } @else {
            <p class="muted small" data-testid="draft-approver">Un administrador de tu empresa debe activarlo.</p>
          }
        </section>
      } @else {
        <div class="kpis" data-testid="kpis">
          <app-reduction-kpi label="Línea base {{ p.baselineYear }}" [value]="baselineShown()" [format]="format()" [unit]="measure().unit" [caption]="baselineCaption()" [dense]="dense()" />
          <app-reduction-kpi label="Meta {{ p.targetYear }}" [value]="targetShown()" [format]="format()" [unit]="measure().unit" [caption]="targetCaption()" [dense]="dense()" />
          <app-reduction-kpi [label]="realLabel()" [value]="realShown()" [format]="format()" [unit]="measure().unit" [caption]="realCaption()" [loading]="progressLoading()" [dense]="dense()" />
          <app-reduction-kpi label="Esperado a la fecha" [value]="expectedShown()" [format]="format()" [unit]="measure().unit" caption="Según tu trayectoria" hint="Lo que tu trayectoria pide haber emitido hasta el último mes completo." [loading]="progressLoading()" [dense]="dense()" />
          <app-reduction-kpi label="Brecha" [value]="progress()?.gapPct ?? null" [format]="gapFormat" [tone]="gapTone()" [caption]="gapCaption()" hint="Real a la fecha frente al esperado: positiva es que emitiste más de lo previsto." [loading]="progressLoading()" [dense]="dense()" />
        </div>

        <div class="main">
          <section class="card chart-card" aria-labelledby="rd-path">
            <h2 id="rd-path">Trayectoria</h2>
            <app-reduction-state [status]="pathwayStatus()" [error]="facade.pathway.error()" (retry)="facade.loadPathway('year')">
              @if (series(); as s) {
                <app-pathway-chart
                  [labels]="s.labels" [baseline]="s.baseline" [target]="s.target" [planned]="s.planned" [actual]="s.actual" [projection]="projection()" [tolerancePct]="p.tolOkPct"
                  [milestones]="milestones()" [todayIndex]="today()" [unit]="measure().unit" [decimals]="measure().decimals" [fill]="true" [reveal]="reveal()" ariaLabel="Trayectoria de reducción del plan" />
              }
            </app-reduction-state>
          </section>

          <section class="card status-card" aria-labelledby="rd-state" data-testid="status-card">
            <h2 id="rd-state">Estado del plan</h2>
            <app-reduction-state [status]="facade.progress.status()" [error]="facade.progress.error()" (retry)="facade.loadProgress()">
              @if (progress(); as pr) {
                <app-progress-ring [value]="achievement()" [max]="ringMax" [marker]="ringMarker" [status]="pr.status" [statusLabel]="pr.statusLabel" [size]="ringSize()" [decimals]="0" ariaLabel="Reducción lograda frente a la esperada a la fecha" />
                <dl class="facts">
                  <div><dt>Brecha</dt><dd>{{ gapText() }}</dd></div>
                  <div><dt>Proyección {{ pr.trackingYear }}</dt><dd data-testid="projection">{{ projectionText() }}</dd></div>
                  <div><dt>Confianza</dt><dd data-testid="confidence">{{ confidenceText() }}</dd></div>
                </dl>
                @if (confidenceReason(); as reason) { <p class="why" [attr.title]="pr.confidence.reasons.join(' ')" data-testid="confidence-reason">{{ reason }}</p> }
              }
            </app-reduction-state>
          </section>
        </div>

        @if (frame.tier() === 'tall' && months(); as m) {
          <section class="card months" aria-labelledby="rd-months" data-testid="months-card">
            <h2 id="rd-months">Mes a mes en {{ progress()?.trackingYear }}</h2>
            <app-scenario-bars [categories]="m.categories" [series]="m.series" [unit]="measure().unit" [decimals]="measure().decimals" [fill]="true" ariaLabel="Esperado y real por mes" />
          </section>
        }

        @if (next() || alerts().length > 0) {
          <section class="card steps" aria-labelledby="rd-steps" data-testid="steps">
            <h2 id="rd-steps">Próximos pasos</h2>
            @if (next(); as n) { <p class="next" data-testid="next-milestone">Próximo hito: <b>{{ n.year }}</b> · meta de <b>{{ n.text }}</b>.</p> }
            <app-reduction-notes [notes]="alerts()" [limit]="alertLimit()" ariaLabel="Avisos del plan" />
          </section>
        }
      }
    }
  `,
})
export class ReductionSummaryComponent {
  protected readonly facade = inject(ReductionPlanFacade);
  protected readonly frame = inject(ReductionFrame);
  private readonly confirm = inject(ConfirmService);

  protected readonly ringMax = RING_MAX;
  protected readonly ringMarker = RING_MARKER;
  protected readonly gapFormat = (value: number): string => signedPct(value);

  protected readonly plan = this.facade.plan.data;
  protected readonly progress = computed<Progress | null>(() => (this.plan()?.status === 'ACTIVE' ? this.facade.progress.data() : null));
  protected readonly measure = computed(() => measureFor(this.plan()?.targetKind ?? 'ABSOLUTE'));
  protected readonly format = computed(() => numberFormatter(this.measure()));
  protected readonly dense = computed(() => this.frame.tier() === 'compact');
  protected readonly alertLimit = computed(() => ALERT_LIMIT[this.frame.tier()]);
  protected readonly progressLoading = computed(() => this.facade.progress.status() === 'loading' || this.facade.progress.status() === 'idle');

  /** Línea base en la medida del plan: la congelada si el plan está activo. */
  protected readonly baseline = computed(() => {
    const p = this.plan();

    return p ? baselineValue(p.baseline ?? p.baselinePreview, p.targetKind) : null;
  });
  protected readonly baselineText = computed(() => measureText(this.baseline(), this.measure()));
  private readonly shown = (value: number | null): number | null => (value === null ? null : value / this.measure().divisor);
  protected readonly baselineShown = computed(() => this.shown(this.baseline()));
  protected readonly targetShown = computed(() => {
    const p = this.plan();

    return p ? this.shown(targetValue(this.baseline(), p)) : null;
  });
  protected readonly expectedShown = computed(() => this.shown(this.progress()?.expectedYtdKg ?? null));
  protected readonly realShown = computed(() => this.shown(this.progress()?.actualYtdKg ?? null));

  protected readonly baselineCaption = computed(() => {
    const b = this.plan()?.baseline;

    return b ? `Versión ${b.version} · congelada el ${dateText(b.computedAt)}` : 'Sin línea base congelada';
  });
  protected readonly targetCaption = computed(() => {
    const p = this.plan();
    const rate = p ? equivalentRatePct(p) : null;

    return p ? `${reductionText(p)}${rate === null ? '' : ` · ${formatDecimal(rate, 1)} %/año`}` : '';
  });
  protected readonly realLabel = computed(() => {
    const pr = this.progress();

    return pr ? `Real ${pr.trackingYear}${pr.completeMonths > 0 ? ` ${monthsRange(pr.completeMonths)}` : ''}` : 'Real a la fecha';
  });

  /** Base del mismo periodo del real: la suma mensual (absoluto) o la intensidad de la línea base. */
  private readonly baselineForPeriod = computed(() => {
    const p = this.plan();
    const pr = this.progress();

    if (!p || !pr) return null;

    return p.targetKind === 'INTENSITY_TKM' ? this.baseline() : baselineToDate(p.baseline, pr.completeMonths);
  });
  protected readonly realCaption = computed(() => {
    const p = this.plan();
    const pr = this.progress();

    if (this.facade.progress.status() === 'error') return 'No se pudo cargar';
    if (!p || !pr) return '';
    if (pr.completeMonths === 0) return 'Aún no hay un mes completo';

    const observed = observedChangePct(this.baselineForPeriod(), pr.actualYtdKg);

    return observed === null ? `${pr.completeMonths} ${pr.completeMonths === 1 ? 'mes completo' : 'meses completos'}` : `${signedPct(observed)} frente a ${p.baselineYear} (observado)`;
  });
  protected readonly gapTone = computed<KpiTone>(() => TONE_BY_STATUS[this.progress()?.status ?? 'INSUFFICIENT_DATA']);
  protected readonly gapCaption = computed(() => {
    const pr = this.progress();
    const p = this.plan();

    return pr && p ? `${pr.statusLabel} · tolerancia ±${formatDecimal(pr.rule.tolOkPct, 0)} %` : '';
  });

  protected readonly achievement = computed(() => {
    const pr = this.progress();

    return pr ? achievementPct(this.baselineForPeriod(), pr.expectedYtdKg, pr.actualYtdKg) : null;
  });
  protected readonly ringSize = computed(() => ({ compact: 72, normal: 104, tall: 124 })[this.frame.tier()]);
  protected readonly gapText = computed(() => `${signedPct(this.progress()?.gapPct ?? null)} frente al esperado`);
  protected readonly projectionText = computed(() => measureText(this.progress()?.projectionYearEndKg ?? null, this.measure()));
  protected readonly confidenceText = computed(() => CONFIDENCE_TEXT[this.progress()?.confidence.level ?? 'LOW']);
  protected readonly confidenceReason = computed(() => this.progress()?.confidence.reasons[0] ?? null);

  /** El gráfico anual solo sirve con la granularidad anual (la sección Trayectoria puede haber pedido otra). */
  private readonly annual = computed(() => {
    const data = this.facade.pathway.data();

    return data?.granularity === 'year' ? data : null;
  });
  protected readonly pathwayStatus = computed(() => (this.annual() ? this.facade.pathway.status() : this.facade.pathway.status() === 'error' ? 'error' : 'loading'));
  protected readonly series = computed(() => {
    const data = this.annual();

    return data ? pathwaySeries(data, 'year', this.measure()) : null;
  });
  protected readonly projection = computed(() => {
    const s = this.series();

    return s ? projectionSeries(s.periods, s.actual, this.progress(), this.measure()) : [];
  });
  protected readonly today = computed(() => {
    const s = this.series();

    return s ? todayIndex(s.periods, this.progress()?.asOf) : null;
  });
  protected readonly milestones = computed(() => {
    const s = this.series();
    const p = this.plan();

    return s && p ? milestoneIndexes(s.periods, p) : [];
  });
  protected readonly reveal = computed(() => {
    const at = this.plan()?.activatedAt;
    const time = at ? Date.parse(at) : Number.NaN;

    return Number.isFinite(time) && Date.now() - time >= 0 && Date.now() - time < ACTIVATION_WINDOW_MS;
  });

  protected readonly next = computed(() => {
    const milestone = nextMilestone(this.annual(), this.progress()?.trackingYear ?? null);

    return milestone ? { year: milestone.year, text: measureText(milestone.value, this.measure()) } : null;
  });
  protected readonly alerts = computed(() => {
    const p = this.plan();

    return p ? planAlerts(p, this.progress(), this.facade.initiatives.data()) : [];
  });
  protected readonly months = computed(() => {
    const pr = this.progress();

    if (!pr || pr.months.length === 0) return null;

    const m = this.measure().divisor;
    const series: ScenarioSeries[] = [
      { id: 'expected', label: 'Esperado', tone: 'target', values: pr.months.map((x) => x.expected / m) },
      { id: 'actual', label: 'Real', tone: 'actual', values: pr.months.map((x) => (x.actual === null ? null : x.actual / m)) },
    ];

    return { categories: pr.months.map((x) => monthShort(x.month)), series };
  });

  constructor() {
    const key = computed(() => {
      const p = this.plan();

      return p && this.facade.planId() ? `${this.facade.planId()}:${p.status}` : null;
    });

    effect(() => {
      const current = key();

      if (!current) return;

      untracked(() => {
        if (!current.endsWith(':ACTIVE')) return;

        this.facade.loadPathway('year');
        this.facade.loadProgress();
      });
    });
  }

  protected async activate(): Promise<void> {
    const accepted = await this.confirm.confirm({
      title: 'Activar el plan',
      message: 'Se congela tu línea base y desde ahí se mide el avance. Cambiar el objetivo después exige un motivo y queda auditado.',
      confirmLabel: 'Activar plan',
    });

    if (accepted) this.facade.activatePlan();
  }
}
