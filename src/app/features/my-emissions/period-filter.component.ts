import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { DATA_PERIOD_PRESET, PERIOD_PRESETS, PeriodPreset } from './my-emissions.period';

/**
 * Selector de periodo de «Mis emisiones»: atajos de calendario (año, trimestre, mes, todo el historial) y rango de fechas. Controles nativos (`select` y
 * `input type=date`): teclado, lectores de pantalla y selector de fecha del sistema sin código propio. Presentacional.
 */
@Component({
  selector: 'app-emissions-period',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
      .ico { flex: none; width: 20px; height: 20px; fill: none; stroke: var(--c-accent); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
      .f { display: flex; align-items: center; gap: 8px; min-width: 0; }
      label { font-size: 0.8rem; font-weight: 650; color: var(--c-text2); }
      .ctl { min-height: 34px; padding: 0 10px; border: 1px solid var(--c-bd); border-radius: var(--radius-sm); background: var(--c-sf); color: var(--c-head); font: inherit; font-size: 0.9rem; font-variant-numeric: tabular-nums; cursor: pointer; transition: border-color 0.15s, background 0.15s; }
      .ctl:hover { border-color: color-mix(in srgb, var(--c-primary) 55%, var(--c-sf)); background: var(--c-s2); }
      .ctl:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      select.ctl { min-width: 190px; font-weight: 650; }
      @media (prefers-reduced-motion: reduce) { .ctl { transition: none; } }
      .err { flex-basis: 100%; margin: 0; font-size: 0.82rem; color: var(--c-danger); }
    `,
  ],
  template: `
    <div class="bar" role="group" aria-label="Periodo de la pantalla" data-testid="emissions-period">
      <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" /></svg>
      <div class="f">
        <label for="me-period">Periodo</label>
        <select id="me-period" class="ctl" data-testid="period-select" (change)="presetChange.emit(asPreset($any($event.target).value))">
          @for (p of presets(); track p.id) { <option [value]="p.id" [selected]="p.id === preset()">{{ p.label }}</option> }
        </select>
      </div>
      @if (preset() === 'custom') {
        <div class="f">
          <label for="me-from">Desde</label>
          <input #from id="me-from" type="date" class="ctl" min="2000-01-01" max="2100-12-31" [value]="customFrom()" data-testid="period-from" (change)="rangeChange.emit({ from: from.value, to: to.value })" />
        </div>
        <div class="f">
          <label for="me-to">Hasta</label>
          <input #to id="me-to" type="date" class="ctl" min="2000-01-01" max="2100-12-31" [value]="customTo()" data-testid="period-to" (change)="rangeChange.emit({ from: from.value, to: to.value })" />
        </div>
        @if (invalid()) { <p class="err" role="alert" data-testid="period-invalid">Indica la fecha inicial y la final, y que la inicial no sea posterior a la final.</p> }
      }
    </div>
  `,
})
export class PeriodFilterComponent {
  readonly preset = input.required<PeriodPreset>();
  readonly customFrom = input('');
  readonly customTo = input('');
  /** Rango a mano incompleto o inválido (se avisa; no se pide nada). */
  readonly invalid = input(false);
  /** Se ofrece «Último periodo con datos» (la empresa tiene cargas). */
  readonly hasDataPeriod = input(false);
  readonly presetChange = output<PeriodPreset>();
  readonly rangeChange = output<{ readonly from: string; readonly to: string }>();

  protected readonly presets = computed(() => (this.hasDataPeriod() ? [DATA_PERIOD_PRESET, ...PERIOD_PRESETS] : PERIOD_PRESETS));
  protected asPreset(value: string): PeriodPreset {
    return (this.presets().find((p) => p.id === value)?.id ?? 'year') satisfies PeriodPreset;
  }
}
