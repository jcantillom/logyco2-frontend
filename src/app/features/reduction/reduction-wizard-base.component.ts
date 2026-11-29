import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ResourceStatus } from '../../core/org/scoped-resource';
import { AvailableYear, BaselinePreview } from '../../domain/models/reduction';
import { formatCount, formatDecimal } from '../../shared/ui/number-format';
import { ReductionNotesComponent } from './reduction-notes.component';
import { ReductionWizardMonthsComponent } from './reduction-wizard-months.component';
import { FieldErrors, WizardForm, closedYears, previewReady } from './reduction-wizard.model';
import { WIZARD_STYLES } from './reduction-wizard.styles';
import { WizardTier } from './reduction-wizard.viewport';
import { ALERT_LIMIT, CONFIDENCE_TEXT, qualityNotes } from './reduction.view';

const COMPACT = new Intl.NumberFormat('es-CO', { notation: 'compact', maximumFractionDigits: 1 });
/** Años que se ofrecen como máximo: los más recientes. */
const MAX_YEARS = 8;

/**
 * Paso 1 · Base. Elige el año cerrado de la línea base y muestra, en vivo, lo que dicen tus viajes de ese año: emisiones, t·km, intensidad, viajes,
 * cobertura, perfil mensual, de dónde sale el rendimiento (con el aviso si casi todo es de referencia) y el veredicto de calidad del dato.
 * Todo sale de `baseline-preview`; aquí no hay cifras propias. Presentacional.
 */
@Component({
  selector: 'app-reduction-wizard-base',
  imports: [ReductionNotesComponent, ReductionWizardMonthsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    WIZARD_STYLES,
    `
      .years { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
      .year { all: unset; box-sizing: border-box; display: flex; flex-direction: column; gap: 1px; min-height: 58px; padding: 8px 12px; border: 1px solid var(--c-bd); border-radius: 12px; background: var(--c-sf); cursor: pointer; transition: border-color 0.15s, background-color 0.15s, box-shadow 0.15s; }
      .year:hover:not([aria-disabled='true']) { border-color: var(--c-primary); }
      .year[aria-checked='true'] { border-color: var(--c-primary); background: var(--c-ok-soft); box-shadow: inset 0 0 0 1px var(--c-primary); }
      .year[aria-disabled='true'] { cursor: not-allowed; background: var(--c-s2); color: var(--c-mu); }
      .year:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .year b { font-size: 1.1rem; font-weight: 800; font-variant-numeric: tabular-nums; color: var(--c-head); }
      .year[aria-disabled='true'] b { color: var(--c-mu); }
      .year span { font-size: 0.76rem; color: var(--c-text2); }
      .tag { align-self: flex-start; margin-left: auto; padding: 1px 8px; border-radius: 999px; background: var(--c-sf); color: var(--c-accent); font-size: 0.7rem; font-weight: 750; border: 1px solid var(--c-primary); }
      .year-head { display: flex; align-items: center; gap: 6px; }
      .skeleton-box { display: grid; gap: 10px; align-content: start; }
      .sk { height: 18px; border-radius: 6px; background: linear-gradient(90deg, var(--c-s3) 25%, var(--c-s2) 50%, var(--c-s3) 75%); background-size: 200% 100%; animation: shimmer 1.4s linear infinite; }
      .sk.tall { height: 54px; }
      .chart-wrap { display: flex; flex-direction: column; gap: 2px; }
      .mix { display: flex; gap: 2px; height: 12px; }
      .mix i { display: block; min-width: 3px; border-radius: 3px; }
      .mix .real { background: var(--c-secondary); }
      .mix .declared { background: var(--c-primary); }
      .mix .ref { background: var(--c-gray-400); }
      .legend { display: flex; flex-wrap: wrap; gap: 2px 14px; margin: 0; padding: 0; list-style: none; font-size: 0.78rem; color: var(--c-text2); }
      .legend li { display: inline-flex; align-items: center; gap: 5px; }
      .legend i { width: 9px; height: 9px; border-radius: 3px; }
      .verdict { display: flex; flex-wrap: wrap; gap: 2px 8px; margin: 0; font-size: 0.8rem; color: var(--c-text2); }
      .verdict b { color: var(--c-head); }
      .comp { display: flex; flex-wrap: wrap; gap: 4px 10px; margin: 0; padding: 0; list-style: none; font-size: 0.78rem; color: var(--c-text2); }
      .comp b { color: var(--c-head); font-variant-numeric: tabular-nums; }
      @media (prefers-reduced-motion: reduce) { .sk { animation: none; } .year { transition: none; } }
    `,
  ],
  template: `
    <div class="step" [style.--months-h.px]="tier() === 'compact' ? 60 : tier() === 'tall' ? 120 : 92" data-testid="step-base">
      <div class="col">
        <h3 id="wz-years-label">Año de tu línea base</h3>
        <p class="lead">Elige un año cerrado: es el punto de partida de tu meta.</p>
        <div class="years" role="radiogroup" aria-labelledby="wz-years-label" data-testid="years">
          @for (y of years(); track y.year) {
            <button type="button" class="year" role="radio" data-testid="year" [attr.data-year]="y.year" [attr.aria-checked]="form().baselineYear === y.year" [attr.aria-disabled]="!selectable(y)" [attr.tabindex]="tabbable(y) ? 0 : -1" (click)="choose(y)" (keydown)="onKey($event, y)">
              <span class="year-head"><b>{{ y.year }}</b>@if (preview()?.suggestedYear === y.year) { <span class="tag">Sugerido</span> }</span>
              <span>{{ yearNote(y) }}</span>
            </button>
          }
        </div>
        @if (errors().baselineYear; as e) { <p class="err" role="alert" data-testid="error-baselineYear">{{ e }}</p> }
        @if (status() === 'error') { <p class="err" role="alert" data-testid="preview-error">No pudimos leer tus viajes. <button type="button" class="link-btn" (click)="retry.emit()">Reintentar</button></p> }
        @if (years().length === 0 && status() === 'ready') { <p class="hint" data-testid="no-years">Aún no tienes un año cerrado con viajes calculados. Carga tus viajes y vuelve.</p> }
      </div>

      <div class="col grow" [attr.aria-busy]="!ready() && !!form().baselineYear">
        @if (ready() && baseline(); as b) {
          <div>
            <div class="big" data-testid="base-kg">{{ tonnes(b.tCo2) }} t CO₂</div>
            <p class="hint">Tu {{ form().baselineYear }}: lo que emitieron tus viajes calculados. {{ preview()?.methodology?.scopeLabel }}.</p>
          </div>
          <dl class="stats" aria-label="Cifras de la línea base">
            <div class="stat"><b data-testid="base-tkm">{{ b.tripsWithTkm > 0 ? compact(b.tkm) : 'Sin dato' }}</b><span>t·km</span></div>
            <div class="stat"><b data-testid="base-intensity">{{ b.kgPerTkm === null ? 'Sin dato' : decimal(b.kgPerTkm, 3) }}</b><span>kg CO₂/t·km</span></div>
            <div class="stat"><b data-testid="base-trips">{{ count(b.trips) }}</b><span>viajes</span></div>
            <div class="stat"><b data-testid="base-coverage">{{ b.coveragePct === null ? 'Sin dato' : decimal(b.coveragePct, 1) + ' %' }}</b><span>cobertura</span></div>
          </dl>
          <div class="chart-wrap">
            <span class="lbl">Emisiones por mes</span>
            <app-reduction-wizard-months [months]="b.monthly" [caption]="'Emisiones por mes de ' + form().baselineYear" />
          </div>
          <div>
            <span class="lbl">De dónde sale el rendimiento</span>
            <div class="mix" role="img" [attr.aria-label]="mixLabel()" data-testid="origin-mix">
              @for (o of origins(); track o.key) { @if (o.pct > 0) { <i [class]="o.key" [style.flex-grow]="o.pct" [title]="o.label + ': ' + decimal(o.pct, 1) + ' %'"></i> } }
            </div>
            <ul class="legend" aria-label="Origen del rendimiento">
              @for (o of origins(); track o.key) { <li><i [class]="o.key" [style.background]="o.color"></i>{{ o.label }} {{ decimal(o.pct, 1) }} %</li> }
            </ul>
          </div>
          <app-reduction-notes [notes]="notes()" [limit]="noteLimit()" ariaLabel="Calidad del dato" />
          <p class="verdict" data-testid="verdict"><b>Calidad del dato: {{ confidenceText() }}.</b>@if (firstReason(); as r) { <span>{{ r }}</span> }</p>
          @if (tier() === 'tall' && fuels().length > 0) {
            <ul class="comp" aria-label="Combustibles de la línea base" data-testid="composition">
              @for (f of fuels(); track f.fuelCode) { <li>{{ f.name }} <b>{{ f.pct === null ? '' : decimal(f.pct, 1) + ' %' }}</b></li> }
            </ul>
          }
        } @else if (form().baselineYear !== null && status() !== 'error') {
          <div class="skeleton-box" data-testid="preview-loading"><div class="sk tall"></div><div class="sk"></div><div class="sk"></div><div class="sk tall"></div><span class="sr-only">Calculando tu {{ form().baselineYear }}…</span></div>
        } @else if (form().baselineYear === null) {
          <p class="hint" data-testid="pick-year">Elige un año para ver qué dicen tus viajes.</p>
        }
      </div>
    </div>
  `,
})
export class ReductionWizardBaseComponent {
  readonly form = input.required<WizardForm>();
  readonly preview = input<BaselinePreview | null>(null);
  readonly status = input<ResourceStatus>('idle');
  readonly errors = input<FieldErrors>({});
  readonly tier = input<WizardTier>('normal');
  readonly patch = output<Partial<WizardForm>>();
  readonly retry = output<void>();

  protected readonly years = computed(() => [...(this.preview()?.availableYears ?? [])].sort((a, b) => b.year - a.year).slice(0, MAX_YEARS));
  protected readonly ready = computed(() => previewReady(this.form(), { preview: this.preview(), references: [] }));
  protected readonly baseline = computed(() => this.preview()?.baseline ?? null);
  protected readonly noteLimit = computed(() => ALERT_LIMIT[this.tier()]);
  protected readonly notes = computed(() => {
    const p = this.preview();

    return p?.baseline ? qualityNotes(p.baseline, p.baseline.pendingTrips, null) : [];
  });
  protected readonly origins = computed(() => {
    const o = this.baseline()?.byOrigin;
    const pct = (v: number | null | undefined): number => v ?? 0;

    return [
      { key: 'real', label: 'Consumo real', pct: pct(o?.realConsumption.pct), color: 'var(--c-secondary)' },
      { key: 'declared', label: 'Rendimiento declarado', pct: pct(o?.declaredEfficiency.pct), color: 'var(--c-primary)' },
      { key: 'ref', label: 'Rendimiento de referencia', pct: pct(o?.referenceEstimated.pct), color: 'var(--c-gray-400)' },
    ];
  });
  protected readonly mixLabel = computed(() => `Origen del rendimiento: ${this.origins().map((o) => `${o.label} ${formatDecimal(o.pct, 1)} %`).join(', ')}.`);
  protected readonly confidenceText = computed(() => CONFIDENCE_TEXT[this.preview()?.confidence.level ?? 'LOW']);
  protected readonly firstReason = computed(() => this.preview()?.confidence.reasons[0] ?? null);
  protected readonly fuels = computed(() => (this.baseline()?.byFuel ?? []).slice(0, 3));
  private readonly selectableYears = computed(() => this.years().filter((y) => this.selectable(y)));

  protected selectable(y: AvailableYear): boolean {
    return closedYears(this.preview()).some((c) => c.year === y.year);
  }

  protected tabbable(y: AvailableYear): boolean {
    const chosen = this.form().baselineYear;
    const first = this.selectableYears()[0]?.year;

    return this.selectable(y) && (chosen !== null && this.selectableYears().some((s) => s.year === chosen) ? chosen === y.year : first === y.year);
  }

  protected yearNote(y: AvailableYear): string {
    if (!y.closed) return 'Año en curso';

    const coverage = y.coveragePct === null ? '' : `${formatDecimal(y.coveragePct, 1)} % · `;

    return `${coverage}${formatCount(y.trips)} viajes`;
  }

  protected choose(y: AvailableYear): void {
    if (this.selectable(y)) this.patch.emit({ baselineYear: y.year });
  }

  /** Flechas: cambian el año elegido entre los seleccionables (patrón de grupo de opciones). */
  protected onKey(event: KeyboardEvent, y: AvailableYear): void {
    const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 0;

    if (step === 0) return;

    event.preventDefault();

    const list = this.selectableYears();
    const at = list.findIndex((c) => c.year === y.year);
    const next = list[(at + step + list.length) % list.length];

    if (next) {
      this.patch.emit({ baselineYear: next.year });
      queueMicrotask(() => (event.target as HTMLElement | null)?.parentElement?.querySelector<HTMLElement>(`[data-year="${next.year}"]`)?.focus());
    }
  }

  protected tonnes = (t: number): string => formatDecimal(t, t < 100 ? 1 : 0);
  protected decimal = (v: number, d: number): string => formatDecimal(v, d);
  protected count = (v: number): string => formatCount(v);
  protected compact = (v: number): string => COMPACT.format(v);
}
