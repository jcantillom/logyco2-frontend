import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MonthShare } from '../../domain/models/reduction';
import { formatDecimal } from '../../shared/ui/number-format';
import { monthShort } from './reduction.view';

const W = 240;
const BAR_AREA = 52;
const BOTTOM = 14;
const GAP = 3;

/**
 * Perfil mensual de la línea base: 12 barras de una sola serie (sin leyenda: el título la nombra), la barra más alta con su cifra y una tabla para lectores de pantalla.
 * Un mes sin dato se deja vacío (nunca en cero). Presentacional.
 */
@Component({
  selector: 'app-reduction-wizard-months',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; min-width: 0; }
      svg { display: block; width: 100%; height: auto; max-height: var(--months-h, 92px); }
      .axis { stroke: var(--c-bd); stroke-width: 1; }
      .bar { fill: var(--c-primary); }
      .bar.peak { fill: var(--c-accent); }
      .none { fill: var(--c-s3); }
      text { fill: var(--c-mu); font-size: 8.5px; font-weight: 600; }
      text.peak { fill: var(--c-head); font-size: 9.5px; font-weight: 750; }
    `,
  ],
  template: `
    <svg [attr.viewBox]="'0 0 ' + width + ' ' + height" role="img" [attr.aria-label]="summary()" focusable="false">
      <line class="axis" [attr.x1]="0" [attr.x2]="width" [attr.y1]="base" [attr.y2]="base" />
      @for (bar of bars(); track bar.month) {
        @if (bar.h > 0) {
          <path class="bar" [class.peak]="bar.peak" [attr.d]="bar.path"><title>{{ bar.title }}</title></path>
        } @else {
          <rect class="none" [attr.x]="bar.x" [attr.y]="base - 2" [attr.width]="bar.w" height="2" rx="1"><title>{{ bar.title }}</title></rect>
        }
        <text [attr.x]="bar.x + bar.w / 2" [attr.y]="height - 3" text-anchor="middle">{{ bar.letter }}</text>
        @if (bar.peak) { <text class="peak" [attr.x]="clampX(bar.x + bar.w / 2)" [attr.y]="bar.top - 3" text-anchor="middle">{{ bar.value }}</text> }
      }
    </svg>
    <table class="sr-only">
      <caption>{{ caption() }}</caption>
      <thead><tr><th scope="col">Mes</th><th scope="col">{{ unit() }}</th></tr></thead>
      <tbody>
        @for (bar of bars(); track bar.month) { <tr><th scope="row">{{ bar.name }}</th><td>{{ bar.title }}</td></tr> }
      </tbody>
    </table>
  `,
})
export class ReductionWizardMonthsComponent {
  /** Perfil mensual en kg CO₂ (se muestra en t CO₂). */
  readonly months = input.required<readonly MonthShare[]>();
  readonly unit = input('t CO₂');
  readonly caption = input('Emisiones por mes de la línea base');

  protected readonly width = W;
  protected readonly base = BAR_AREA + 12;
  protected readonly height = BAR_AREA + 12 + BOTTOM;

  protected readonly bars = computed(() => {
    const data = this.months();
    const slot = W / Math.max(1, data.length);
    const w = slot - GAP;
    const max = Math.max(0, ...data.map((m) => m.kgCo2));

    return data.map((m, i) => {
      const h = max > 0 && m.kgCo2 > 0 ? Math.max(2, (m.kgCo2 / max) * BAR_AREA) : 0;
      const x = i * slot + GAP / 2;
      const top = this.base - h;
      const r = Math.min(3, w / 2, h);
      const value = formatDecimal(m.kgCo2 / 1000, m.kgCo2 < 100_000 ? 1 : 0);

      return {
        month: m.month,
        x,
        w,
        h,
        top,
        peak: h > 0 && m.kgCo2 === max,
        letter: monthShort(m.month).charAt(0).toUpperCase(),
        name: monthShort(m.month),
        value,
        title: h > 0 || m.kgCo2 > 0 ? `${monthShort(m.month)}: ${value} t CO₂` : `${monthShort(m.month)}: sin viajes`,
        path: h > 0 ? `M${x},${this.base} V${top + r} Q${x},${top} ${x + r},${top} H${x + w - r} Q${x + w},${top} ${x + w},${top + r} V${this.base} Z` : '',
      };
    });
  });
  protected readonly summary = computed(() => {
    const peak = this.bars().find((b) => b.peak);

    return `${this.caption()}${peak ? `; el mes más alto es ${peak.name} con ${peak.value} t CO₂` : ''}.`;
  });

  protected clampX(x: number): number {
    return Math.min(W - 14, Math.max(14, x));
  }
}
