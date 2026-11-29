import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { BaselinePreview, PathwayReference } from '../../domain/models/reduction';
import { PathwayChartComponent } from '../../shared/ui/charts/pathway-chart.component';
import { formatCount, formatDecimal } from '../../shared/ui/number-format';
import { ReductionNotesComponent } from './reduction-notes.component';
import { FieldErrors, NAME_MAX, RULE_FIELDS, WizardForm, baseOf, effectivePct, impliedRate, parseNumber, previewSeries, targetSummary } from './reduction-wizard.model';
import { WIZARD_STYLES } from './reduction-wizard.styles';
import { WizardTier } from './reduction-wizard.viewport';
import { ICONS, REDUCTION_STYLES } from './reduction.styles';
import { TARGET_KIND_TEXT, measureFor, measureText, qualityNotes } from './reduction.view';

/** Cómo se creará el plan; lo decide el asistente según el permiso y si ya hay un plan activo. */
export type CreationMode = 'ACTIVATE_OR_DRAFT' | 'DRAFT_ONLY_HAS_ACTIVE' | 'DRAFT_ONLY_NO_APPROVE';

/**
 * Paso 4 · Revisar y crear. Resumen de todo lo elegido, el nombre del plan y lo que pasa al activarlo (se congela la línea base). El honesto aviso de que las medidas de
 * eficiencia no se verán va aquí también si casi todo el rendimiento es de referencia. Presentacional: el botón de crear vive en el pie del asistente.
 */
@Component({
  selector: 'app-reduction-wizard-review',
  imports: [PathwayChartComponent, ReductionNotesComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    REDUCTION_STYLES,
    WIZARD_STYLES,
    `
      .summary { display: grid; gap: 0; margin: 0; }
      .summary > div { display: grid; grid-template-columns: 112px minmax(0, 1fr); gap: 2px 10px; padding: 7px 0; border-bottom: 1px solid var(--c-bd); }
      .summary > div:last-child { border-bottom: 0; }
      .summary dt { font-size: 0.8rem; font-weight: 650; color: var(--c-mu); }
      .summary dd { margin: 0; font-size: 0.88rem; font-weight: 650; color: var(--c-head); font-variant-numeric: tabular-nums; }
      .summary dd small { display: block; font-size: 0.76rem; font-weight: 500; color: var(--c-mu); }
      .freeze { display: grid; gap: 6px; padding: 10px 14px; }
      .freeze ul { display: grid; gap: 5px; margin: 0; padding: 0; list-style: none; font-size: 0.84rem; color: var(--c-text2); line-height: 1.4; }
      .freeze li { display: flex; gap: 8px; }
      .freeze li svg { flex: none; width: 15px; height: 15px; margin-top: 2px; fill: none; stroke: var(--c-secondary); stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
      .chart-card { display: flex; flex-direction: column; flex: 1 1 0; min-height: 0; padding: 8px 12px 4px; }
      .chart-card app-pathway-chart { flex: 1 1 0; }
      .banner { margin: 0; }
    `,
  ],
  template: `
    <div class="step" data-testid="step-review">
      <div class="col">
        <div class="group">
          <label class="lbl" for="wz-name">Nombre del plan</label>
          <input id="wz-name" class="input" type="text" autocomplete="off" [attr.maxlength]="nameMax" data-testid="plan-name" [value]="form().name" [attr.aria-invalid]="!!errors().name" [attr.aria-describedby]="errors().name ? 'wz-name-err' : null" (input)="patch.emit({ name: val($event), nameTouched: true })" />
          @if (errors().name; as e) { <p class="err" id="wz-name-err" role="alert" data-testid="error-name">{{ e }}</p> }
        </div>
        <dl class="summary" aria-label="Resumen del plan" data-testid="summary">
          <div><dt>Línea base</dt><dd data-testid="sum-base">{{ baseText() }}<small>{{ baseSub() }}</small></dd></div>
          <div><dt>Objetivo</dt><dd data-testid="sum-target">{{ targetText() }}<small>{{ targetSub() }}</small></dd></div>
          <div><dt>Cómo llegas</dt><dd data-testid="sum-route">{{ routeText() }}</dd></div>
          <div><dt>Reglas</dt><dd data-testid="sum-rules">{{ rulesText() }}</dd></div>
        </dl>
        @if (blindSpot().length > 0) { <app-reduction-notes [notes]="blindSpot()" ariaLabel="Lo que no verás en el seguimiento" /> }
      </div>

      <div class="col grow">
        <section class="card freeze" aria-labelledby="wz-freeze" data-testid="freeze-card">
          <h3 id="wz-freeze">Qué pasa al activar</h3>
          <ul>
            <li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5 10 17.5 19 7" /></svg><span>{{ freezeText() }}</span></li>
            <li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5 10 17.5 19 7" /></svg><span>Para recalcularla hace falta un motivo y una nota; la versión anterior se conserva.</span></li>
            <li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5 10 17.5 19 7" /></svg><span>Tu empresa solo puede tener un plan activo a la vez.</span></li>
          </ul>
          <p class="hint" data-testid="mode-note">{{ modeNote() }}</p>
        </section>
        @if (error(); as e) { <p class="note warn banner" role="alert" data-testid="create-error"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.warn" /></svg><span>{{ e }}</span></p> }
        @if (tier() === 'tall' && series(); as s) {
          <section class="card chart-card" aria-label="Tu trayectoria">
            <app-pathway-chart [labels]="s.labels" [baseline]="s.baseline" [target]="s.target" [unit]="s.measure.unit" [decimals]="s.measure.decimals" [fill]="true" ariaLabel="Trayectoria de tu meta" />
          </section>
        }
      </div>
    </div>
  `,
})
export class ReductionWizardReviewComponent {
  readonly form = input.required<WizardForm>();
  readonly preview = input<BaselinePreview | null>(null);
  readonly references = input<readonly PathwayReference[]>([]);
  readonly errors = input<FieldErrors>({});
  readonly tier = input<WizardTier>('normal');
  readonly mode = input<CreationMode>('DRAFT_ONLY_NO_APPROVE');
  /** Mensaje general de un error al crear (los de campo van en `errors`). */
  readonly error = input<string | null>(null);
  readonly patch = output<Partial<WizardForm>>();

  protected readonly icons = ICONS;
  protected readonly nameMax = NAME_MAX;

  private readonly context = computed(() => ({ preview: this.preview(), references: this.references() }));
  protected readonly series = computed(() => previewSeries(this.form(), this.context()));
  protected readonly measure = computed(() => measureFor(this.form().targetKind));
  protected readonly baseKg = computed(() => {
    const base = baseOf(this.form(), this.context());

    return base === null ? '' : measureText(base, this.measure());
  });
  protected readonly freezeText = computed(() => `Congelamos tu línea base ${this.form().baselineYear}${this.baseKg() ? `: ${this.baseKg()}` : ''}, versión 1. No cambia sola.`);
  protected readonly baseText = computed(() => `${this.form().baselineYear ?? '—'} · ${this.baseKg() || 'Sin dato'}`);
  protected readonly baseSub = computed(() => {
    const b = this.preview()?.baseline;

    return b ? `${formatCount(b.trips)} viajes${b.coveragePct === null ? '' : ` · cobertura ${formatDecimal(b.coveragePct, 1)} %`}` : '';
  });
  protected readonly targetText = computed(() => {
    const f = this.form();
    const pct = f.pathwayKind === 'LINEAR' ? effectivePct(f, this.context()) : null;
    const s = this.series();
    const reduction = pct !== null ? pct : s ? ((s.baseline - s.target[s.target.length - 1]) / s.baseline) * 100 : null;

    return `${TARGET_KIND_TEXT[f.targetKind]} · ${reduction === null ? 'Sin dato' : `−${formatDecimal(reduction, 1)} %`} en ${f.targetYear}`;
  });
  protected readonly targetSub = computed(() => {
    const f = this.form();
    const rate = f.pathwayKind === 'LINEAR' ? impliedRate(effectivePct(f, this.context()), f.baselineYear, parseNumber(f.targetYear)) : null;
    const range = targetSummary(this.series());

    return [range, rate === null ? '' : `≈ ${formatDecimal(rate, 2)} %/año`].filter(Boolean).join(' · ');
  });
  protected readonly routeText = computed(() => {
    const f = this.form();

    if (f.pathwayKind === 'CUSTOM') return `Hitos propios (${f.milestones.length + 1})`;

    return this.references().find((r) => r.id === f.templateId)?.label ?? 'Tu propio porcentaje, en línea recta';
  });
  protected readonly rulesText = computed(() => {
    const f = this.form();
    const changed = RULE_FIELDS.filter((r) => f[r.key].trim() !== r.defaultText).map((r) => `${r.label.toLowerCase()} ${f[r.key].trim() || '—'} ${r.unit}`);

    return changed.length === 0 ? 'Valores por defecto' : changed.join(' · ');
  });
  protected readonly blindSpot = computed(() => {
    const b = this.preview()?.baseline;

    return b ? qualityNotes(b, null, null).filter((n) => n.id === 'reference-only') : [];
  });
  protected readonly modeNote = computed(() => {
    const mode = this.mode();

    return mode === 'ACTIVATE_OR_DRAFT'
      ? 'Puedes crearlo y activarlo ahora, o dejarlo como borrador para revisarlo.'
      : mode === 'DRAFT_ONLY_HAS_ACTIVE'
        ? 'Ya tienes un plan activo: este queda como borrador hasta que archives el otro.'
        : 'Quedará como borrador. Un administrador de tu empresa podrá activarlo.';
  });

  protected val(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
}
