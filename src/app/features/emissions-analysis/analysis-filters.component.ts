import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { AnalysisOptions, CompareMode } from '../../domain/models/emissions-analysis';
import { DATA_PERIOD_PRESET, PERIOD_PRESETS, PeriodPreset } from '../my-emissions/my-emissions.period';
import { COMPARE_OPTIONS, ComparisonView } from './emissions-analysis.view';

/**
 * Barra de filtros: Período (los mismos atajos y «Rango de fechas» de Mis emisiones, con «Último periodo con datos» primero), Combustible y Configuración de vehículo
 * (opciones del servidor, «Todos…» por defecto) y «Comparar con». Controles nativos con etiqueta (teclado y lectores de pantalla sin código propio). Muestra en palabras el
 * periodo y la comparación que el servidor resolvió, o su motivo si no hay con qué comparar. Presentacional.
 */
@Component({
  selector: 'app-analysis-filters',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; min-width: 0; }
      .bar { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 4px 12px; padding: 4px 12px 6px; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); box-shadow: var(--shadow); }
      .f { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1 1 150px; }
      .f.cmp { flex: 1.4 1 220px; }
      .lbl { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; min-width: 0; line-height: 1.25; font-size: 0.74rem; font-weight: 650; color: var(--c-text2); }
      .lbl label { white-space: nowrap; }
      .hint { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; color: var(--c-mu); font-variant-numeric: tabular-nums; }
      .hint.warn { color: var(--c-warning); }
      .ctl-wrap { display: flex; align-items: center; gap: 6px; min-width: 0; }
      .ctl { width: 100%; min-width: 0; min-height: 30px; padding: 0 8px; border: 1px solid var(--c-bd); border-radius: var(--radius-sm); background: var(--c-sf); color: var(--c-head); font: inherit; font-size: 0.86rem; font-weight: 600; cursor: pointer; transition: border-color 0.15s, background 0.15s; text-overflow: ellipsis; }
      input.ctl { flex: 1 1 110px; font-variant-numeric: tabular-nums; font-weight: 500; }
      .ctl:hover { border-color: color-mix(in srgb, var(--c-primary) 55%, var(--c-sf)); background: var(--c-s2); }
      .ctl:disabled { cursor: not-allowed; opacity: 0.6; }
      .ctl:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .err { flex-basis: 100%; margin: 0; font-size: 0.8rem; color: var(--c-danger); }
      @media (prefers-reduced-motion: reduce) { .ctl { transition: none; } }
    `,
  ],
  template: `
    <div class="bar" role="group" aria-label="Filtros del análisis" data-testid="filters" [attr.aria-busy]="busy()">
      <div class="f">
        <div class="lbl"><label for="an-period">Período</label><span class="hint" data-testid="period-text">{{ periodText() }}</span></div>
        <div class="ctl-wrap">
          <select id="an-period" class="ctl" data-testid="period-select" (change)="presetChange.emit(asPreset($any($event.target).value))">
            @for (p of presets(); track p.id) { <option [value]="p.id" [selected]="p.id === preset()">{{ p.label }}</option> }
          </select>
          @if (preset() === 'custom') {
            <input #from type="date" class="ctl" min="2000-01-01" max="2100-12-31" aria-label="Período desde" [value]="customFrom()" data-testid="period-from" (change)="rangeChange.emit({ from: from.value, to: to.value })" />
            <input #to type="date" class="ctl" min="2000-01-01" max="2100-12-31" aria-label="Período hasta" [value]="customTo()" data-testid="period-to" (change)="rangeChange.emit({ from: from.value, to: to.value })" />
          }
        </div>
      </div>
      <div class="f">
        <div class="lbl"><label for="an-fuel">Combustible</label></div>
        <select id="an-fuel" class="ctl" data-testid="fuel-select" [disabled]="!options()" (change)="fuelChange.emit($any($event.target).value || null)">
          <option value="" [selected]="!fuel()">Todos los combustibles</option>
          @for (f of fuels(); track f.code) { <option [value]="f.code" [selected]="f.code === fuel()">{{ f.name }}</option> }
        </select>
      </div>
      <div class="f">
        <div class="lbl"><label for="an-config">Configuración de vehículo</label></div>
        <select id="an-config" class="ctl" data-testid="config-select" [disabled]="!options()" (change)="configurationChange.emit($any($event.target).value || null)">
          <option value="" [selected]="!configuration()">Todas las configuraciones</option>
          @for (c of configurations(); track c.code) { <option [value]="c.code" [selected]="c.code === configuration()" [title]="c.name">{{ c.shortName ?? c.name }}</option> }
        </select>
      </div>
      <div class="f cmp">
        <div class="lbl"><label for="an-compare">Comparar con</label>@if (comparison(); as c) { <span class="hint" [class.warn]="!c.available && compare() !== 'none'" data-testid="comparison-text" [attr.title]="c.text">{{ c.text }}</span> }</div>
        <div class="ctl-wrap">
          <select id="an-compare" class="ctl" data-testid="compare-select" (change)="compareChange.emit(asCompare($any($event.target).value))">
            @for (o of compareOptions; track o.id) { <option [value]="o.id" [selected]="o.id === compare()">{{ o.label }}</option> }
          </select>
          @if (compare() === 'custom') {
            <input #cfrom type="date" class="ctl" min="2000-01-01" max="2100-12-31" aria-label="Comparar desde" [value]="compareFrom()" data-testid="compare-from" (change)="compareRangeChange.emit({ from: cfrom.value, to: cto.value })" />
            <input #cto type="date" class="ctl" min="2000-01-01" max="2100-12-31" aria-label="Comparar hasta" [value]="compareTo()" data-testid="compare-to" (change)="compareRangeChange.emit({ from: cfrom.value, to: cto.value })" />
          }
        </div>
      </div>
      @if (customInvalid()) { <p class="err" role="alert" data-testid="period-invalid">Indica la fecha inicial y la final del período, y que la inicial no sea posterior a la final.</p> }
      @if (compareInvalid()) { <p class="err" role="alert" data-testid="compare-invalid">Indica la fecha inicial y la final con las que quieres comparar, y que la inicial no sea posterior a la final.</p> }
    </div>
  `,
})
export class AnalysisFiltersComponent {
  readonly preset = input.required<PeriodPreset>();
  readonly customFrom = input('');
  readonly customTo = input('');
  readonly customInvalid = input(false);
  readonly hasDataPeriod = input(false);
  readonly periodText = input('');
  readonly options = input<AnalysisOptions | null>(null);
  readonly fuel = input<string | null>(null);
  readonly configuration = input<string | null>(null);
  readonly compare = input<CompareMode>('previous');
  readonly compareFrom = input('');
  readonly compareTo = input('');
  readonly compareInvalid = input(false);
  readonly comparison = input<ComparisonView | null>(null);
  readonly busy = input(false);

  readonly presetChange = output<PeriodPreset>();
  readonly rangeChange = output<{ readonly from: string; readonly to: string }>();
  readonly fuelChange = output<string | null>();
  readonly configurationChange = output<string | null>();
  readonly compareChange = output<CompareMode>();
  readonly compareRangeChange = output<{ readonly from: string; readonly to: string }>();

  protected readonly compareOptions = COMPARE_OPTIONS;
  protected readonly presets = computed(() => (this.hasDataPeriod() ? [DATA_PERIOD_PRESET, ...PERIOD_PRESETS] : PERIOD_PRESETS));
  protected readonly fuels = computed(() => this.options()?.fuels ?? []);
  /** «Sin configuración» no es filtrable (el servidor no la acepta): solo las del catálogo. */
  protected readonly configurations = computed(() => (this.options()?.configurations ?? []).filter((c) => c.code !== null));

  protected asPreset(value: string): PeriodPreset {
    return this.presets().find((p) => p.id === value)?.id ?? 'year';
  }

  protected asCompare(value: string): CompareMode {
    return COMPARE_OPTIONS.find((o) => o.id === value)?.id ?? 'previous';
  }
}
