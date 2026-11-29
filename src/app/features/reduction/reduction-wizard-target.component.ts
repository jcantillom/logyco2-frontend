import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { BaselinePreview, PathwayReference, TargetKind } from '../../domain/models/reduction';
import { PathwayChartComponent } from '../../shared/ui/charts/pathway-chart.component';
import { formatDecimal } from '../../shared/ui/number-format';
import {
  FieldErrors,
  MAX_MILESTONES,
  MAX_TARGET_YEAR,
  MilestoneRow,
  WizardForm,
  ambition,
  effectivePct,
  implication,
  impliedRate,
  parseNumber,
  previewReady,
  previewSeries,
  templateOutcome,
  templatesFor,
} from './reduction-wizard.model';
import { WIZARD_STYLES } from './reduction-wizard.styles';
import { WizardTier } from './reduction-wizard.viewport';
import { ICONS, REDUCTION_STYLES } from './reduction.styles';
import { measureFor, signedPct } from './reduction.view';

/** Filas de la tabla de años de las ventanas altas. */
const TABLE_ROWS = 6;

/**
 * Paso 2 · Objetivo. Tipo (absoluto o intensidad), año meta y cuánto reducir: con tu propio porcentaje (control deslizante o campo) o adoptando una plantilla opcional de
 * `pathway-references` (nunca preseleccionada; muestra el porcentaje que resulta y lo que implica). Con trayectoria por hitos, un editor de hitos. A la derecha, la
 * trayectoria viva (`app-pathway-chart`), lo que la meta implica en cifras y cómo se compara con las referencias. Presentacional: valida lo que se puede avisar aquí;
 * lo demás lo decide el servidor.
 */
@Component({
  selector: 'app-reduction-wizard-target',
  imports: [PathwayChartComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    REDUCTION_STYLES,
    WIZARD_STYLES,
    `
      .pair { display: grid; grid-template-columns: 112px minmax(0, 1fr); gap: 0 14px; align-items: start; }
      .slider { width: 100%; accent-color: var(--c-primary); min-height: 24px; cursor: pointer; }
      .slider:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 3px; border-radius: 6px; }
      .slider:disabled { opacity: 0.5; cursor: not-allowed; }
      .templates { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
      .tpl { all: unset; box-sizing: border-box; display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 0 10px; width: 100%; min-height: 40px; padding: 5px 12px; border: 1px solid var(--c-bd); border-radius: 10px; background: var(--c-sf); cursor: pointer; transition: border-color 0.15s, background-color 0.15s; }
      .tpl:hover { border-color: var(--c-secondary); }
      .tpl[aria-pressed='true'] { border-color: var(--c-secondary); background: color-mix(in srgb, var(--c-secondary) 10%, var(--c-sf)); box-shadow: inset 0 0 0 1px var(--c-secondary); }
      .tpl:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .tpl b { font-size: 0.84rem; font-weight: 700; color: var(--c-head); }
      .tpl small { grid-column: 1; font-size: 0.75rem; color: var(--c-mu); }
      .tpl .out { grid-column: 2; grid-row: 1 / span 2; font-size: 0.95rem; font-weight: 800; font-variant-numeric: tabular-nums; color: var(--c-secondary); }
      .ms { display: grid; gap: 3px; margin: 0; padding: 0; list-style: none; }
      .ms li { display: grid; grid-template-columns: 64px minmax(0, 1fr) 30px; align-items: center; gap: 6px; }
      .ms .input { min-height: 30px; padding: 2px 8px; }
      .ms .final-year { display: flex; align-items: center; min-height: 30px; padding: 0 8px; border-radius: var(--radius-sm); background: var(--c-s3); font-weight: 750; font-variant-numeric: tabular-nums; }
      .ms .x { all: unset; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 8px; cursor: pointer; color: var(--c-mu); }
      .ms .x:hover { background: var(--c-s3); color: var(--c-danger); }
      .ms .x:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 1px; }
      .ms .x svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
      .chart-card { display: flex; flex-direction: column; flex: 1 1 0; min-height: 0; padding: 8px 12px 4px; }
      .chart-card app-pathway-chart { flex: 1 1 0; }
      .empty-chart { display: grid; place-items: center; flex: 1 1 0; min-height: 0; margin: 0; text-align: center; font-size: 0.86rem; color: var(--c-mu); }
      .impl { margin: 0; font-size: 0.86rem; color: var(--c-text2); line-height: 1.4; }
      .impl b { color: var(--c-head); font-variant-numeric: tabular-nums; }
      table.years { width: 100%; border-collapse: collapse; font-size: max(var(--fs-body-floor, 0rem), 0.78rem); font-variant-numeric: tabular-nums; }
      table.years th, table.years td { padding: 2px 8px; text-align: right; border-bottom: 1px solid var(--c-bd); }
      table.years th:first-child, table.years td:first-child { text-align: left; }
      table.years thead th { color: var(--c-mu); font-weight: 650; }
      .dense .input { min-height: 32px; }
      .dense .col { gap: 6px; } .dense .group { gap: 3px; } .dense .lead { display: none; }
      .tpl-meta { margin: 0; }
      @media (prefers-reduced-motion: reduce) { .tpl { transition: none; } }
    `,
  ],
  template: `
    <div class="step" [class.dense]="tier() === 'compact'" data-testid="step-target">
      <div class="col">
        <fieldset class="group">
          <legend>Tipo de objetivo</legend>
          <div class="seg" role="group" aria-label="Tipo de objetivo">
            <button type="button" data-testid="kind-absolute" [attr.aria-pressed]="form().targetKind === 'ABSOLUTE'" (click)="setKind('ABSOLUTE')">Absoluto</button>
            <button type="button" data-testid="kind-intensity" [attr.aria-pressed]="form().targetKind === 'INTENSITY_TKM'" [disabled]="!intensityAvailable()" (click)="setKind('INTENSITY_TKM')">Intensidad</button>
          </div>
          <p class="hint">{{ form().targetKind === 'ABSOLUTE' ? 'Kg CO₂ totales de todos tus viajes.' : 'Kg CO₂ por t·km; las emisiones totales van al lado.' }}</p>
          @if (errors().targetKind; as e) { <p class="err" role="alert" data-testid="error-targetKind">{{ e }}</p> }
          @if (!intensityAvailable() && ready()) { <p class="hint" data-testid="no-intensity">Intensidad no está disponible: ese año no tiene t·km.</p> }
        </fieldset>

        <div class="pair">
          <div class="group">
            <label class="lbl" for="wz-target-year">Año meta</label>
            <input id="wz-target-year" class="input" type="text" inputmode="numeric" maxlength="4" autocomplete="off" data-testid="target-year" [value]="form().targetYear" [attr.aria-invalid]="!!errors().targetYear" [attr.aria-describedby]="'wz-target-year-hint'" (input)="patch.emit({ targetYear: val($event) })" />
          </div>
          <fieldset class="group">
            <legend>Trayectoria</legend>
            <div class="seg" role="group" aria-label="Trayectoria">
              <button type="button" data-testid="path-linear" [attr.aria-pressed]="form().pathwayKind === 'LINEAR'" (click)="patch.emit({ pathwayKind: 'LINEAR' })">Lineal</button>
              <button type="button" data-testid="path-custom" [attr.aria-pressed]="form().pathwayKind === 'CUSTOM'" (click)="patch.emit({ pathwayKind: 'CUSTOM', templateId: null })">Por hitos</button>
            </div>
          </fieldset>
        </div>
        @if (errors().targetYear; as e) { <p class="err" id="wz-target-year-hint" role="alert" data-testid="error-targetYear">{{ e }}</p> } @else { <p class="hint" id="wz-target-year-hint">El año meta va después de {{ form().baselineYear }} y hasta {{ maxYear }}.</p> }

        @if (form().pathwayKind === 'LINEAR') {
          <div class="group">
            <label class="lbl" for="wz-pct">Cuánto quieres reducir</label>
            <div class="row">
              <input class="slider" type="range" min="1" max="99" step="1" data-testid="pct-slider" aria-label="Reducción en porcentaje" [value]="sliderValue()" [disabled]="!!form().templateId" [attr.aria-valuetext]="pctText()" (input)="patch.emit({ reductionPct: val($event), templateId: null })" />
              <input id="wz-pct" class="input short" type="text" inputmode="decimal" autocomplete="off" data-testid="pct-input" [value]="pctField()" [readOnly]="!!form().templateId" [attr.aria-invalid]="!!errors().reductionPct" [attr.aria-describedby]="errors().reductionPct ? 'wz-pct-err' : null" (input)="patch.emit({ reductionPct: val($event), templateId: null })" />
              <span aria-hidden="true">%</span>
            </div>
            @if (errors().reductionPct; as e) { <p class="err" id="wz-pct-err" role="alert" data-testid="error-reductionPct">{{ e }}</p> }
          </div>

          @if (templates().length > 0) {
            <div class="group">
              <span class="lbl" id="wz-tpl-label">O adopta una referencia <span class="muted small">(opcional)</span></span>
              <ul class="templates" aria-labelledby="wz-tpl-label" data-testid="templates">
                @for (t of templates(); track t.id) {
                  <li>
                    <button type="button" class="tpl" data-testid="template" [attr.data-code]="t.code" [attr.aria-pressed]="form().templateId === t.id" (click)="toggleTemplate(t)">
                      <b>{{ t.label }}</b>
                      <small>{{ templateNote(t) }}</small>
                      <span class="out">{{ outcomeText(t) }}</span>
                    </button>
                  </li>
                }
              </ul>
              @if (errors().template; as e) { <p class="err" role="alert" data-testid="error-template">{{ e }}</p> }
              @if (selectedTemplate(); as t) { @if (t.caveats ?? t.scopeText; as c) { <p class="hint tpl-meta" data-testid="template-caveats">{{ c }}</p> } }
            </div>
          }
        } @else {
          <div class="group" data-testid="milestones">
            <span class="lbl" id="wz-ms-label">Hitos: valor de cada año en {{ measure().unit }}</span>
            <ul class="ms" aria-labelledby="wz-ms-label">
              @for (row of form().milestones; track $index; let i = $index) {
                <li>
                  <input class="input" type="text" inputmode="numeric" maxlength="4" autocomplete="off" [attr.aria-label]="'Año del hito ' + (i + 1)" data-testid="ms-year" [value]="row.year" (input)="setRow(i, { year: val($event) })" />
                  <input class="input" type="text" inputmode="decimal" autocomplete="off" [attr.aria-label]="'Valor del hito ' + (i + 1) + ' en ' + measure().unit" data-testid="ms-value" [value]="row.value" (input)="setRow(i, { value: val($event) })" />
                  <button type="button" class="x" [attr.aria-label]="'Quitar el hito ' + (i + 1)" data-testid="ms-remove" (click)="removeRow(i)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
                </li>
              }
              <li>
                <span class="final-year" data-testid="ms-final-year">{{ form().targetYear || '—' }}</span>
                <input class="input" type="text" inputmode="decimal" autocomplete="off" aria-label="Valor del año meta" data-testid="ms-final" [value]="form().finalValue" [attr.aria-invalid]="!!errors().finalValue" (input)="patch.emit({ finalValue: val($event) })" />
                <span class="small muted" aria-hidden="true">meta</span>
              </li>
            </ul>
            <div class="row">
              <button type="button" class="btn btn-secondary btn-sm" data-testid="ms-add" [disabled]="form().milestones.length >= maxMilestones" (click)="addRow()">Agregar hito</button>
              @if (baseText(); as b) { <span class="hint">Hoy partes de {{ b }}.</span> }
            </div>
            @if (errors().finalValue; as e) { <p class="err" role="alert" data-testid="error-finalValue">{{ e }}</p> }
            @if (errors().milestones; as e) { <p class="err" role="alert" data-testid="error-milestones">{{ e }}</p> }
          </div>
        }
      </div>

      <div class="col grow">
        <h3>Así sería tu trayectoria</h3>
        <section class="card chart-card" aria-label="Vista previa de la trayectoria">
          @if (series(); as s) {
            <app-pathway-chart [labels]="s.labels" [baseline]="s.baseline" [target]="s.target" [milestones]="milestoneIdx()" [unit]="s.measure.unit" [decimals]="s.measure.decimals" [fill]="true" ariaLabel="Vista previa de la trayectoria de tu meta" />
          } @else {
            <p class="empty-chart" data-testid="chart-empty">{{ emptyText() }}</p>
          }
        </section>
        @if (impact(); as i) {
          <p class="impl" data-testid="implication">
            Reducirás <b>{{ fmt(i.total) }} {{ unit() }}</b> en {{ years() }} {{ years() === 1 ? 'año' : 'años' }} (unos <b>{{ fmt(i.perYear) }}</b> por año): de <b>{{ fmt(series()!.baseline) }}</b> a <b>{{ fmt(i.final) }} {{ unit() }}</b>.
          </p>
        }
        @if (assessment(); as a) {
          <p class="note" data-testid="ambition"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.info" /></svg><span>{{ a.text }}</span></p>
        }
        @if (tier() === 'tall' && rows().length > 0) {
          <table class="years" data-testid="years-table">
            <caption class="sr-only">Meta por año</caption>
            <thead><tr><th scope="col">Año</th><th scope="col">Meta ({{ unit() }})</th><th scope="col">Frente a la base</th></tr></thead>
            <tbody>
              @for (r of rows(); track r.year) { <tr><th scope="row">{{ r.year }}</th><td>{{ r.value }}</td><td>{{ r.delta }}</td></tr> }
            </tbody>
          </table>
        }
      </div>
    </div>
  `,
})
export class ReductionWizardTargetComponent {
  readonly form = input.required<WizardForm>();
  readonly preview = input<BaselinePreview | null>(null);
  readonly references = input<readonly PathwayReference[]>([]);
  readonly errors = input<FieldErrors>({});
  readonly tier = input<WizardTier>('normal');
  readonly patch = output<Partial<WizardForm>>();

  protected readonly icons = ICONS;
  protected readonly maxYear = MAX_TARGET_YEAR;
  protected readonly maxMilestones = MAX_MILESTONES;

  private readonly context = computed(() => ({ preview: this.preview(), references: this.references() }));
  protected readonly ready = computed(() => previewReady(this.form(), this.context()));
  protected readonly intensityAvailable = computed(() => !this.ready() || this.preview()!.baseline!.kgPerTkm !== null);
  protected readonly measure = computed(() => measureFor(this.form().targetKind));
  protected readonly templates = computed(() => templatesFor(this.form().targetKind, this.references()));
  protected readonly selectedTemplate = computed(() => this.templates().find((t) => t.id === this.form().templateId) ?? null);
  protected readonly pct = computed(() => effectivePct(this.form(), this.context()));
  protected readonly series = computed(() => previewSeries(this.form(), this.context()));
  protected readonly impact = computed(() => {
    const s = this.series();

    return s ? implication(s) : null;
  });
  protected readonly years = computed(() => (this.series() ? this.series()!.years.length - 1 : 0));
  protected readonly unit = computed(() => this.series()?.measure.unit ?? this.measure().unit);
  protected readonly assessment = computed(() => {
    const f = this.form();
    const target = parseNumber(f.targetYear);

    if (f.pathwayKind !== 'LINEAR' || !this.series()) return null;

    return ambition(impliedRate(this.pct(), f.baselineYear, target), f.targetKind, this.references());
  });
  protected readonly milestoneIdx = computed(() => {
    const s = this.series();

    return s && this.form().pathwayKind === 'CUSTOM' ? [...this.form().milestones.map((m) => s.years.indexOf(Number(m.year))).filter((i) => i > 0), s.years.length - 1] : [];
  });
  protected readonly rows = computed(() => {
    const s = this.series();

    if (!s) return [];

    const step = Math.max(1, Math.ceil((s.years.length - 1) / TABLE_ROWS));
    const picks = s.years.map((_, i) => i).filter((i) => i > 0 && (i % step === 0 || i === s.years.length - 1));

    return picks.map((i) => ({ year: s.years[i], value: this.fmtRaw(s.target[i], s), delta: `${signedPct(((s.target[i] - s.baseline) / s.baseline) * 100)}` }));
  });
  protected readonly sliderValue = computed(() => Math.min(99, Math.max(1, Math.round(this.pct() ?? 1))));
  protected readonly pctField = computed(() => (this.form().templateId ? (this.pct() === null ? '' : formatDecimal(this.pct()!, 1)) : this.form().reductionPct));
  protected readonly pctText = computed(() => (this.pct() === null ? 'Sin definir' : `${formatDecimal(this.pct()!, 1)} %`));
  protected readonly emptyText = computed(() =>
    !this.ready() ? 'Calculando tu línea base…' : this.form().pathwayKind === 'CUSTOM' ? 'Escribe el valor de tu año meta para ver la trayectoria.' : 'Define cuánto quieres reducir para ver la trayectoria.',
  );
  protected readonly baseText = computed(() => {
    const s = previewSeries({ ...this.form(), pathwayKind: 'LINEAR', templateId: null, reductionPct: '1' }, this.context());

    return s ? `${this.fmtRaw(s.baseline, s)} ${s.measure.unit}` : null;
  });

  protected val(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected fmt(value: number): string {
    return this.fmtRaw(value, this.series());
  }

  private fmtRaw(value: number, s: { measure: { divisor: number; decimals: number } } | null): string {
    const m = s?.measure ?? this.measure();

    return formatDecimal(value, m.divisor > 1 && Math.abs(value) < 100 ? 1 : m.decimals);
  }

  protected setKind(kind: TargetKind): void {
    if (kind === this.form().targetKind) return;

    const keep = this.form().templateId ? templatesFor(kind, this.references()).some((t) => t.id === this.form().templateId) : true;

    this.patch.emit({ targetKind: kind, templateId: keep ? this.form().templateId : null, milestones: [], finalValue: '' });
  }

  protected toggleTemplate(t: PathwayReference): void {
    this.patch.emit(this.form().templateId === t.id ? { templateId: null } : { templateId: t.id, reductionPct: '' });
  }

  protected outcomeText(t: PathwayReference): string {
    const f = this.form();
    const target = parseNumber(f.targetYear);
    const outcome = f.baselineYear !== null && target !== null ? templateOutcome(t, f.baselineYear, target) : null;

    return outcome?.pct == null ? '—' : `−${formatDecimal(outcome.pct, 1)} %`;
  }

  protected templateNote(t: PathwayReference): string {
    const rate = t.kind === 'LINEAR_ANNUAL_PCT' ? `${formatDecimal(t.value, 2)} %/año` : `${formatDecimal(t.value, 1)} % en total`;

    return [rate, t.sourceShortName].filter(Boolean).join(' · ');
  }

  protected addRow(): void {
    const f = this.form();

    if (f.milestones.length < MAX_MILESTONES) this.patch.emit({ milestones: [...f.milestones, { year: '', value: '' }] });
  }

  protected removeRow(index: number): void {
    this.patch.emit({ milestones: this.form().milestones.filter((_, i) => i !== index) });
  }

  protected setRow(index: number, change: Partial<MilestoneRow>): void {
    this.patch.emit({ milestones: this.form().milestones.map((row, i) => (i === index ? { ...row, ...change } : row)) });
  }
}
