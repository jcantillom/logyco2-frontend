import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { percentText } from './my-emissions.view';

const RADIUS = 36;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Anillo de cobertura: el `%` que entrega el servidor (calculados de los elegibles, por viajes) dibujado como arco, con la cifra en el centro. Presentacional; el porcentaje
 * no se recalcula. Accesible: `role="img"` con el mismo texto que el centro; sin dato (`null`) no se dibuja arco.
 */
@Component({
  selector: 'app-coverage-ring',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: inline-block; flex: none; }
      svg { display: block; width: var(--ring, 96px); height: var(--ring, 96px); }
      .track { fill: none; stroke: var(--c-s3); stroke-width: 10; }
      .arc { fill: none; stroke: var(--c-chart-2); stroke-width: 10; stroke-linecap: round; }
      .pct { text-anchor: middle; fill: var(--c-head); font-size: 17px; font-weight: 750; font-variant-numeric: tabular-nums; }
      .cap { text-anchor: middle; fill: var(--c-text2); font-size: 9px; font-weight: 600; }
    `,
  ],
  template: `
    <svg viewBox="0 0 100 100" role="img" [attr.aria-label]="label()" data-testid="coverage-ring">
      <circle class="track" cx="50" cy="50" [attr.r]="radius" />
      @if (arc(); as dash) { <circle class="arc" cx="50" cy="50" [attr.r]="radius" [attr.stroke-dasharray]="dash" transform="rotate(-90 50 50)" /> }
      <text class="pct" x="50" y="51">{{ text() }}</text>
      <text class="cap" x="50" y="65">Cobertura</text>
    </svg>
  `,
})
export class CoverageRingComponent {
  /** Porcentaje de cobertura del servidor (0–100); `null` si no lo entregó. */
  readonly pct = input<number | null>(null);

  protected readonly radius = RADIUS;
  protected readonly text = computed(() => percentText(this.pct()));
  protected readonly label = computed(() => `Cobertura: ${this.text()}`);
  protected readonly arc = computed(() => {
    const pct = this.pct();

    return pct === null || pct <= 0 ? null : `${(Math.min(pct, 100) / 100) * CIRCUMFERENCE} ${CIRCUMFERENCE}`;
  });
}
