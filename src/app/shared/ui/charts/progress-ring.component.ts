import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Maybe, formatValue, isFiniteNumber } from './chart-geometry';
import { formatDecimal } from '../number-format';
import { ProgressStatusComponent } from './progress-status.component';
import { markerSegment, ringFraction, ringGeometry } from './progress-ring.model';
import { statusMeta } from './reduction-status';

/**
 * Anillo de avance: arco naranja = lo logrado (`value` de `max`), marca radial = lo esperado a hoy (`marker`) y el
 * estado en texto con su forma (insignia). Presentacional. Bajo 72 px muestra solo arco y marca (el texto lo pone
 * la pantalla); el `aria-label` siempre dice valor, esperado y estado. El arco se dibuja una vez al montarse
 * (respeta `prefers-reduced-motion`).
 */
@Component({
  selector: 'app-progress-ring',
  imports: [ProgressStatusComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: inline-flex; flex-direction: column; align-items: center; gap: 6px; font-variant-numeric: tabular-nums; }
      svg { display: block; overflow: visible; }
      .track { stroke: var(--c-bd); }
      .arc { stroke: var(--c-primary); }
      .tick { stroke: var(--c-text2); stroke-width: 2; stroke-linecap: round; }
      .big { fill: var(--c-head); font-weight: 800; }
      .unit { fill: var(--c-mute2); }
      .caption { font-size: 0.78rem; color: var(--c-mu); text-align: center; }
      @media (prefers-reduced-motion: no-preference) { .arc { animation: ring-in 0.9s ease-out; } }
      @keyframes ring-in { from { stroke-dasharray: 0 100; } }
    `,
  ],
  template: `
    <svg [attr.width]="px()" [attr.height]="px()" [attr.viewBox]="'0 0 ' + px() + ' ' + px()" role="img" [attr.aria-label]="summary()">
      <circle class="track" [attr.cx]="geo().c" [attr.cy]="geo().c" [attr.r]="geo().r" fill="none" [attr.stroke-width]="geo().stroke" />
      @if (fraction() > 0) {
        <circle class="arc" [attr.cx]="geo().c" [attr.cy]="geo().c" [attr.r]="geo().r" fill="none" [attr.stroke-width]="geo().stroke" pathLength="100"
          [attr.stroke-dasharray]="fraction() * 100 + ' 100'" [attr.transform]="'rotate(-90 ' + geo().c + ' ' + geo().c + ')'" />
      }
      @if (markerLine(); as m) { <line class="tick" [attr.x1]="m.x1" [attr.y1]="m.y1" [attr.x2]="m.x2" [attr.y2]="m.y2" /> }
      @if (px() >= 72) {
        <text class="big" [attr.x]="geo().c" [attr.y]="geo().c + px() * 0.05" text-anchor="middle" [attr.font-size]="px() * 0.22">{{ valueText() }}<tspan class="unit" [attr.font-size]="px() * 0.12" dx="2">{{ unit() }}</tspan></text>
      }
    </svg>
    @if (showStatus() && status()) { <app-progress-status [status]="status()" [label]="statusLabel()" /> }
    @if (caption()) { <span class="caption">{{ caption() }}</span> }
  `,
})
export class ProgressRingComponent {
  /** Avance logrado; `null` = sin dato (anillo vacío y «Sin dato»). */
  readonly value = input<Maybe>(null);
  readonly max = input(100);
  /** Avance esperado a hoy, en la misma unidad (marca radial); `null` = sin marca. */
  readonly marker = input<Maybe>(null);
  /** Estado del servidor (`AHEAD`…`INSUFFICIENT_DATA`); `null` = sin insignia. */
  readonly status = input<string | null>(null);
  readonly statusLabel = input<string | null>(null);
  readonly unit = input('%');
  readonly decimals = input(1);
  /** Lado en px (≥ 24). */
  readonly size = input(120);
  readonly caption = input<string | null>(null);
  readonly showStatus = input(true);
  readonly ariaLabel = input('Avance del plan');

  protected readonly px = computed(() => (Number.isFinite(this.size()) ? Math.max(24, this.size()) : 120));
  protected readonly geo = computed(() => ringGeometry(this.px()));
  protected readonly fraction = computed(() => ringFraction(this.value(), this.max()));
  protected readonly valueText = computed(() => (isFiniteNumber(this.value()) ? formatDecimal(this.value() as number, this.decimals()) : '—'));
  protected readonly markerLine = computed(() => (isFiniteNumber(this.marker()) && this.max() > 0 ? markerSegment(this.px(), ringFraction(this.marker(), this.max())) : null));
  protected readonly summary = computed(() => {
    const parts = [`${this.ariaLabel()}: ${formatValue(this.value(), this.decimals())}${isFiniteNumber(this.value()) ? ` ${this.unit()}` : ''}`];

    if (isFiniteNumber(this.marker())) parts.push(`esperado a hoy ${formatDecimal(this.marker() as number, this.decimals())} ${this.unit()}`);
    if (this.status()) parts.push(`estado: ${this.statusLabel() || statusMeta(this.status()).label}`);

    return parts.join(', ');
  });
}
