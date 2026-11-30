import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { deltaView } from './emissions-analysis.view';

/**
 * Variación frente a la comparación: flecha ▲/▼ Y texto («+4,8 %»); subir usa el tono de atención y bajar el de acento, pero la dirección siempre se lee sin color
 * (flecha, signo y nombre accesible). Sin variación (`null`: sin comparación o fila nueva) no pinta nada.
 */
@Component({
  selector: 'app-analysis-delta',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: inline-flex; }
      .delta { display: inline-flex; align-items: center; gap: 3px; padding: 1px 8px; border-radius: 999px; font-size: 0.78rem; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .delta.up { background: var(--c-warn-soft); color: var(--c-warning); box-shadow: inset 0 0 0 1px var(--c-dot-warning); }
      .delta.down { background: var(--c-success-bg); color: var(--c-success); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c-success) 45%, transparent); }
      .delta.flat { background: var(--c-s3); color: var(--c-text2); }
      .ar { font-size: 0.62rem; line-height: 1; }
    `,
  ],
  template: `
    @if (view(); as v) {
      <span class="delta" [class]="v.direction" [attr.title]="v.label" data-testid="delta"><span class="ar" aria-hidden="true">{{ v.arrow }}</span>{{ v.text }}<span class="sr-only"> — {{ v.label }}</span></span>
    }
  `,
})
export class AnalysisDeltaComponent {
  readonly pct = input<number | null | undefined>(null);
  protected readonly view = computed(() => deltaView(this.pct()));
}
