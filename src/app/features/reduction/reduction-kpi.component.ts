import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { CountUpComponent } from '../reports/count-up.component';

export type KpiTone = '' | 'good' | 'warn' | 'bad';

/**
 * Tarjeta de cifra del plan: etiqueta, cifra grande que «cuenta» hasta su valor (sin movimiento si la persona lo pidió) con su unidad, y un pie.
 * Sin dato muestra «Sin dato» (nunca cero). El tono colorea la cifra y va siempre acompañado del texto del pie. Presentacional.
 */
@Component({
  selector: 'app-reduction-kpi',
  imports: [CountUpComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; min-width: 0; }
      .kpi { display: grid; align-content: start; gap: 2px; height: 100%; min-width: 0; padding: 10px 14px; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); box-shadow: 0 6px 20px color-mix(in srgb, var(--c-head) 10%, transparent); }
      .label { font-size: 0.78rem; font-weight: 650; color: var(--c-text2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .value { display: flex; align-items: baseline; gap: 4px; min-width: 0; font-size: 1.5rem; font-weight: 800; line-height: 1.15; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; color: var(--c-head); white-space: nowrap; }
      .value small { font-size: 0.78rem; font-weight: 600; letter-spacing: 0; color: var(--c-mu); }
      .value.none { font-size: 1.05rem; font-weight: 650; color: var(--c-mu); }
      .good .value { color: var(--c-success); }
      .warn .value { color: var(--c-warning); }
      .bad .value { color: var(--c-danger); }
      .sk { display: block; width: 70%; height: 1.5rem; border-radius: 6px; }
      .cap { margin: 0; font-size: 0.78rem; line-height: 1.3; color: var(--c-mu); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      :host(.dense) .kpi { padding: 6px 12px; }
      :host(.dense) .value { font-size: 1.25rem; }
    `,
  ],
  host: { '[class.dense]': 'dense()' },
  template: `
    <div role="group" [class]="'kpi ' + tone()" [attr.aria-label]="label()">
      <span class="label" [attr.title]="hint()">{{ label() }}</span>
      @if (loading()) {
        <span class="skeleton sk" role="status" aria-busy="true"><span class="sr-only">Cargando…</span></span>
      } @else if (value() === null) {
        <b class="value none" data-testid="kpi-value">Sin dato</b>
      } @else {
        <b class="value" data-testid="kpi-value"><app-count-up [value]="value()!" [format]="format()" />@if (unit()) { <small>{{ unit() }}</small> }</b>
      }
      <p class="cap" [attr.title]="caption()">{{ caption() }}</p>
    </div>
  `,
})
export class ReductionKpiComponent {
  readonly label = input.required<string>();
  /** Cifra ya en la unidad que se muestra; `null` = sin dato. */
  readonly value = input.required<number | null>();
  readonly format = input.required<(value: number) => string>();
  readonly unit = input('');
  readonly caption = input('');
  readonly hint = input<string | null>(null);
  readonly tone = input<KpiTone>('');
  readonly dense = input(false);
  /** Mientras llega la cifra: esqueleto en lugar de «Sin dato». */
  readonly loading = input(false);
}
