import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ConfirmService } from '../../core/notifications/confirm.service';
import { BaselineRecalculation } from '../../domain/models/reduction';
import { ProgressRingComponent } from '../../shared/ui/charts/progress-ring.component';
import { ScenarioBarsComponent } from '../../shared/ui/charts/scenario-bars.component';
import { ScenarioSeries } from '../../shared/ui/charts/scenario-bars.model';
import { formatDecimal } from '../../shared/ui/number-format';
import { KpiTone, ReductionKpiComponent } from './reduction-kpi.component';
import { ReductionNotesComponent } from './reduction-notes.component';
import { RecalcDialogComponent } from './reduction-recalc-dialog.component';
import { ReductionStateComponent } from './reduction-state.component';
import { MonthRow, TRACKING_INITIATIVES, TRACKING_NOTES, driftNote, guidance, initiativeRows, monthRows, ringAchievement, splitMonths, trackingNotes } from './reduction-tracking.view';
import { ReductionFrame } from './reduction.frame';
import { ReductionPlanFacade } from './reduction.facade';
import { ICONS, REDUCTION_STYLES } from './reduction.styles';
import { CONFIDENCE_TEXT, measureFor, measureText, monthShort, monthsRange, numberFormatter, signedPct } from './reduction.view';
import { ProgressStatus } from '../../domain/models/reduction';

/** El anillo mide cumplimiento (100 = justo lo esperado a hoy); el máximo deja ver el «adelantado» sin desbordar. */
const RING_MAX = 125;
const RING_MARKER = 100;
const TONE_BY_STATUS: Readonly<Record<ProgressStatus, KpiTone>> = { AHEAD: 'good', ON_TRACK: 'good', AT_RISK: 'warn', OFF_TRACK: 'bad', INSUFFICIENT_DATA: '' };
const MILESTONE_TEXT = { MILESTONE: 'hito de tu plan', TARGET: 'meta final', PATHWAY: 'trayectoria' } as const;

/**
 * «Seguimiento»: cómo vas este año frente a tu trayectoria. Estado (insignia y anillo con la marca de lo esperado a la fecha), real y esperado acumulados, brecha, proyección
 * con su confianza y los motivos, la tabla mes a mes (completo, en curso o sin dato), lo observado frente a lo esperado sin atribuirlo, los avisos del dato con su acción,
 * el próximo hito y la alerta de deriva con la acción de recalcular (solo quien aprueba). Todo lo calcula el servidor; un borrador o un año sin datos dice qué falta.
 */
@Component({
  selector: 'app-reduction-tracking',
  imports: [ProgressRingComponent, ReductionKpiComponent, ReductionNotesComponent, ReductionStateComponent, ScenarioBarsComponent, RecalcDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    REDUCTION_STYLES,
    `
      :host { display: flex; flex-direction: column; flex: 1 1 auto; gap: 10px; min-height: 0; container-type: inline-size; }
      .top { display: grid; grid-template-columns: minmax(230px, 290px) minmax(0, 1fr); gap: 10px; flex: none; }
      .status-card { display: flex; align-items: center; gap: 12px; padding: 8px 14px; overflow: hidden; animation: rise 0.5s cubic-bezier(0.22, 1, 0.36, 1) both; }
      .status-card .txt { display: grid; gap: 2px; min-width: 0; }
      .status-card .txt b { font-size: 1.05rem; color: var(--c-head); }
      .status-card .txt span { font-size: 0.8rem; line-height: 1.3; color: var(--c-mu); }
      .kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
      .guide { display: flex; flex: none; flex-wrap: wrap; align-items: center; gap: 4px 16px; padding: 8px 14px; }
      .guide div { flex: 1 1 320px; min-width: 0; }
      .guide h2 { margin: 0; }
      .guide p { margin: 0; font-size: 0.86rem; color: var(--c-text2); }
      .main { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(250px, 1fr); gap: 10px; flex: 1 1 0; min-height: 0; }
      .months { display: flex; flex-direction: column; min-height: 0; overflow: hidden; padding: 8px 14px; }
      .months app-scenario-bars { flex: 1 1 0; min-height: 90px; margin-bottom: 6px; }
      .tables { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; flex: none; }
      table { width: 100%; border-collapse: collapse; font-size: max(var(--fs-body-floor, 0rem), 0.8rem); font-variant-numeric: tabular-nums; }
      th, td { padding: 3px 6px; text-align: right; border-bottom: 1px solid var(--c-bd); white-space: nowrap; }
      th:first-child, td:first-child { text-align: left; }
      thead th { font-size: 0.75rem; font-weight: 700; color: var(--c-text2); }
      tbody th { font-weight: 650; color: var(--c-head); }
      tr.dim th, tr.dim td { color: var(--c-mu); font-weight: 500; }
      .st { display: inline-block; width: 13px; height: 13px; margin-left: 4px; vertical-align: -2px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
      .st.ok { color: var(--c-success); }
      .legend { flex: none; margin: 4px 0 0; font-size: 0.75rem; line-height: 1.3; color: var(--c-mu); }
      .side { display: flex; flex-direction: column; gap: 10px; min-height: 0; }
      .side .card { padding: 8px 14px; overflow: hidden; min-height: 0; }
      .side h2 { margin-bottom: 3px; }
      .explain { flex: none; }
      .alerts { flex: 1 1 0; display: flex; flex-direction: column; gap: 6px; }
      dl { display: grid; grid-template-columns: auto 1fr; gap: 1px 12px; margin: 0; font-size: 0.82rem; }
      dt { color: var(--c-mu); }
      dd { margin: 0; font-weight: 700; text-align: right; font-variant-numeric: tabular-nums; color: var(--c-head); }
      .honest { margin: 3px 0 0; font-size: 0.75rem; line-height: 1.3; color: var(--c-mu); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
      .why { margin: 3px 0 0; padding-left: 16px; font-size: 0.76rem; line-height: 1.3; color: var(--c-mu); }
      .drift { display: flex; flex: none; align-items: center; gap: 10px; padding: 5px 12px; border-radius: 12px; background: var(--c-warning-bg); color: var(--c-warning); font-size: 0.82rem; line-height: 1.3; }
      .drift svg { flex: none; width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
      .drift .txt { flex: 1 1 0; min-width: 0; color: var(--c-text2); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
      .drift .who { flex: none; max-width: 32%; font-size: 0.78rem; color: var(--c-text2); }
      .ini { margin: 4px 0 0; padding: 0; list-style: none; font-size: 0.78rem; }
      .ini li { display: flex; justify-content: space-between; gap: 8px; padding: 2px 0; border-bottom: 1px solid var(--c-bd); }
      .ini span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .ini span:last-child { flex: none; font-variant-numeric: tabular-nums; color: var(--c-head); font-weight: 650; }
      :host(.compact) { gap: 6px; }
      @keyframes rise { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
      @media (prefers-reduced-motion: reduce) { .status-card { animation: none; } }
      @container (max-width: 860px) {
        .top, .main { grid-template-columns: minmax(0, 1fr); }
        .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .drift { flex-wrap: wrap; }
      }
    `,
  ],
  host: { '[class.compact]': "frame.tier() === 'compact'" },
  template: `
    @if (plan(); as p) {
      <app-reduction-state [status]="facade.progress.status()" [error]="facade.progress.error()" (retry)="reload()">
        @if (progress(); as pr) {
          <div class="top">
            <section class="card status-card" aria-labelledby="tk-status" data-testid="status-card">
              <app-progress-ring [value]="achievement()" [max]="ringMax" [marker]="ringMarker" [status]="pr.status" [statusLabel]="pr.statusLabel" [size]="ringSize()" [decimals]="0" [showStatus]="false" ariaLabel="Reducción lograda frente a la esperada a la fecha" />
              <div class="txt">
                <b id="tk-status" data-testid="status-label">{{ pr.statusLabel }}</b>
                <span data-testid="rule">{{ pr.rule.text }}</span>
              </div>
            </section>
            <div class="kpis" data-testid="kpis">
              <app-reduction-kpi [label]="realLabel()" [value]="shown(pr.actualYtdKg)" [format]="format()" [unit]="measure().unit" [caption]="realCaption()" [dense]="dense()" />
              <app-reduction-kpi label="Esperado a la fecha" [value]="shown(pr.expectedYtdKg)" [format]="format()" [unit]="measure().unit" caption="Según tu trayectoria" [dense]="dense()" />
              <app-reduction-kpi label="Brecha" [value]="pr.gapPct" [format]="gapFormat" [tone]="tone()" [caption]="'Tolerancia ±' + pct(pr.rule.tolOkPct) + ' %'" hint="Real a la fecha frente al esperado: positiva es que emitiste más de lo previsto." [dense]="dense()" />
              <app-reduction-kpi [label]="'Proyección ' + pr.trackingYear" [value]="shown(pr.projectionYearEndKg)" [format]="format()" [unit]="measure().unit" [caption]="projectionCaption()" hint="Al ritmo de hoy: real a la fecha más lo esperado de los meses que faltan, ajustado por tu ritmo. No es un pronóstico estadístico." [dense]="dense()" />
            </div>
          </div>

          @if (guide(); as g) {
            <section class="card guide" role="status" data-testid="guidance">
              <div><h2>{{ g.title }}</h2><p>{{ g.text }}</p></div>
              @if (p.status === 'DRAFT' && facade.canApprove()) { <button type="button" class="btn btn-primary btn-sm" data-testid="activate" [disabled]="facade.saving()" (click)="activate()">Activar plan</button> }
              @else if (p.status === 'DRAFT') { <p class="muted small" data-testid="draft-approver">Un administrador de tu empresa debe activarlo.</p> }
            </section>
          }

          @if (drift(); as d) {
            <div class="drift" role="alert" data-testid="drift">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.warn" /></svg>
              <span class="txt" [attr.title]="d.text"><span class="sr-only">Atención: </span>{{ d.text }}</span>
              @if (p.status === 'ACTIVE' && facade.canApprove()) {
                <button type="button" class="btn btn-secondary btn-sm" data-testid="recalculate" (click)="openRecalc()">Recalcular línea base</button>
              } @else if (p.status === 'ACTIVE') { <span class="who" data-testid="drift-approver">Un administrador de tu empresa puede recalcularla.</span> }
            </div>
          }

          <div class="main">
            <section class="card months" aria-labelledby="tk-months" data-testid="months-card">
              <h2 id="tk-months">Mes a mes en {{ pr.trackingYear }}</h2>
              @if (frame.tier() === 'tall' && bars(); as b) {
                <app-scenario-bars [categories]="b.categories" [series]="b.series" [unit]="measure().unit" [decimals]="measure().decimals" [fill]="true" [reveal]="true" ariaLabel="Esperado y real por mes" />
              }
              <div class="tables" data-testid="months">
                @for (half of halves(); track $index) {
                  <table [attr.data-testid]="'months-' + $index">
                    <caption class="sr-only">Esperado, real y diferencia por mes en {{ measure().unit }}</caption>
                    <thead><tr><th scope="col">Mes</th><th scope="col">Esperado</th><th scope="col">Real</th><th scope="col">Dif.</th></tr></thead>
                    <tbody>
                      @for (r of half; track r.month) {
                        <tr [class.dim]="!r.counts" [attr.data-testid]="'month-' + r.month" [attr.data-state]="r.state">
                          <th scope="row">{{ r.label }}
                            <svg class="st" [class.ok]="r.state === 'complete'" viewBox="0 0 24 24" aria-hidden="true">
                              @switch (r.state) {
                                @case ('complete') { <path d="M5 12.5l4.5 4.5L19 7.5" /> }
                                @case ('partial') { <circle cx="12" cy="12" r="7" stroke-dasharray="3 3" /> }
                                @default { <path d="M7 12h10" /> }
                              }
                            </svg><span class="sr-only"> {{ r.stateText }}</span></th>
                          <td>{{ r.expected }}</td><td>{{ r.actual }}</td><td>{{ r.difference }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                }
              </div>
              <p class="legend" data-testid="legend">Los meses en gris no cuentan para el estado y nunca se estiman.</p>
            </section>

            <div class="side">
              <section class="card explain" aria-labelledby="tk-explain" data-testid="explain-card">
                <h2 id="tk-explain">Observado y esperado</h2>
                <dl>
                  <dt>Reducción observada</dt><dd data-testid="observed">{{ measured(pr.observedReductionKg) }}</dd>
                  <dt>Sin explicar</dt><dd data-testid="unexplained">{{ measured(pr.unexplainedKg) }}</dd>
                  <dt>Confianza</dt><dd data-testid="confidence">{{ confidence() }}</dd>
                  @if (next(); as n) { <dt>Próximo hito</dt><dd data-testid="next-milestone" [attr.title]="n.kind">{{ n.year }} · {{ n.text }}</dd> }
                </dl>
                @if (pr.observedText) { <p class="honest" data-testid="observed-text">{{ pr.observedText }}</p> }
                @if (reasons().length > 0 && frame.tier() !== 'compact') { <ul class="why" data-testid="confidence-reasons">@for (r of reasons(); track $index) { <li>{{ r }}</li> }</ul> }
                @if (initiatives().rows.length > 0) {
                  <ul class="ini" data-testid="initiatives" aria-label="Esperada frente a observada por iniciativa">
                    @for (i of initiatives().rows; track i.id) { <li><span [title]="i.name">{{ i.name }}</span><span>{{ i.expected }} esp. · {{ i.observed }}</span></li> }
                  </ul>
                }
              </section>

              <section class="card alerts" aria-labelledby="tk-alerts" data-testid="alerts-card">
                <h2 id="tk-alerts">Avisos</h2>
                @if (notes().length === 0) { <p class="small muted" data-testid="no-notes">El servidor no reporta avisos del dato por ahora.</p> }
                <app-reduction-notes [notes]="notes()" [limit]="noteLimit()" ariaLabel="Avisos del dato" />
              </section>
            </div>
          </div>

          @if (recalcOpen()) {
            <app-recalc-dialog [drift]="pr.drift" [saving]="facade.saving()" [error]="facade.actionError()?.message ?? null" (submitted)="recalculate($event)" (closed)="recalcOpen.set(false)" />
          }
        }
      </app-reduction-state>
    }
  `,
})
export class ReductionTrackingComponent {
  protected readonly facade = inject(ReductionPlanFacade);
  protected readonly frame = inject(ReductionFrame);
  private readonly confirm = inject(ConfirmService);

  protected readonly ringMax = RING_MAX;
  protected readonly ringMarker = RING_MARKER;
  protected readonly icons = ICONS;
  protected readonly gapFormat = (value: number): string => signedPct(value);
  protected readonly recalcOpen = signal(false);

  protected readonly plan = this.facade.plan.data;
  protected readonly progress = this.facade.progress.data;
  protected readonly measure = computed(() => measureFor(this.progress()?.targetKind ?? this.plan()?.targetKind ?? 'ABSOLUTE'));
  protected readonly format = computed(() => numberFormatter(this.measure()));
  protected readonly dense = computed(() => this.frame.tier() === 'compact');
  protected readonly ringSize = computed(() => ({ compact: 72, normal: 92, tall: 116 })[this.frame.tier()]);
  protected readonly tone = computed<KpiTone>(() => TONE_BY_STATUS[this.progress()?.status ?? 'INSUFFICIENT_DATA']);

  protected readonly achievement = computed(() => {
    const p = this.plan();
    const pr = this.progress();

    return p && pr ? ringAchievement(p, pr) : null;
  });
  protected readonly realLabel = computed(() => {
    const pr = this.progress();

    return pr ? `Real ${pr.trackingYear}${pr.completeMonths > 0 ? ` ${monthsRange(pr.completeMonths)}` : ''}` : 'Real a la fecha';
  });
  protected readonly realCaption = computed(() => {
    const pr = this.progress();

    if (!pr) return '';
    if (pr.completeMonths === 0) return 'Aún no hay un mes completo';

    const months = `${pr.completeMonths} ${pr.completeMonths === 1 ? 'mes completo' : 'meses completos'}`;

    return pr.indicative ? `${months} · indicativo` : months;
  });
  protected readonly projectionCaption = computed(() => {
    const pr = this.progress();

    if (!pr) return '';
    if (pr.targetKind === 'INTENSITY_TKM') return 'No aplica a una meta de intensidad';

    return pr.projectionYearEndKg === null ? 'Sin proyección todavía' : `Confianza ${CONFIDENCE_TEXT[pr.confidence.level].toLowerCase()}`;
  });
  protected readonly confidence = computed(() => CONFIDENCE_TEXT[this.progress()?.confidence.level ?? 'LOW']);
  protected readonly reasons = computed(() => (this.progress()?.confidence.reasons ?? []).slice(0, this.frame.tier() === 'tall' ? 3 : 1));

  private readonly rows = computed<MonthRow[]>(() => {
    const pr = this.progress();

    return pr ? monthRows(pr, this.measure()) : [];
  });
  protected readonly halves = computed(() => splitMonths(this.rows()));
  protected readonly bars = computed(() => {
    const pr = this.progress();

    if (!pr || pr.months.length === 0) return null;

    const m = this.measure().divisor;
    const series: ScenarioSeries[] = [
      { id: 'expected', label: 'Esperado', tone: 'target', values: pr.months.map((x) => x.expected / m) },
      { id: 'actual', label: 'Real', tone: 'actual', values: pr.months.map((x) => (x.actual === null ? null : x.actual / m)) },
    ];

    return { categories: pr.months.map((x) => monthShort(x.month)), series };
  });
  protected readonly guide = computed(() => {
    const p = this.plan();
    const pr = this.progress();

    return p && pr ? guidance(p, pr) : null;
  });
  protected readonly drift = computed(() => {
    const pr = this.progress();
    const note = driftNote(pr?.drift ?? null);

    return note;
  });
  protected readonly notes = computed(() => {
    const pr = this.progress();

    return pr ? trackingNotes(pr) : [];
  });
  protected readonly noteLimit = computed(() => TRACKING_NOTES[this.frame.tier()]);
  protected readonly initiatives = computed(() => initiativeRows(this.progress()?.initiatives ?? [], TRACKING_INITIATIVES[this.frame.tier()]));
  protected readonly next = computed(() => {
    const n = this.progress()?.nextMilestone;

    return n ? { year: n.year, text: measureText(n.value, this.measure()), kind: MILESTONE_TEXT[n.kind] } : null;
  });

  constructor() {
    const key = computed(() => (this.plan() && this.facade.planId() ? `${this.facade.planId()}:${this.plan()!.status}` : null));

    effect(() => {
      if (key()) untracked(() => this.facade.loadProgress());
    });
  }

  protected shown(value: number | null): number | null {
    return value === null ? null : value / this.measure().divisor;
  }

  protected measured(value: number | null): string {
    return measureText(value, this.measure());
  }

  protected pct(value: number): string {
    return formatDecimal(value, 0);
  }

  protected reload(): void {
    this.facade.loadProgress();
  }

  protected openRecalc(): void {
    this.facade.actionError.set(null);
    this.recalcOpen.set(true);
  }

  protected recalculate(request: BaselineRecalculation): void {
    this.facade.recalculateBaseline(request, () => this.recalcOpen.set(false));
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
