import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { statusMeta } from './reduction-status';

/**
 * Insignia del estado de avance del plan (`AHEAD`/`ON_TRACK`/`AT_RISK`/`OFF_TRACK`/`INSUFFICIENT_DATA`): texto en
 * español + forma propia (flecha, visto, triángulo, cruz, círculo discontinuo) + color. Presentacional.
 */
@Component({
  selector: 'app-progress-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: inline-flex; }
      .chip { display: inline-flex; align-items: center; gap: 6px; padding: 2px 10px 2px 8px; border-radius: 999px; font-size: 0.78rem; font-weight: 700; white-space: nowrap; background: var(--soft); color: var(--ink); }
      svg { width: 12px; height: 12px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    `,
  ],
  template: `
    <span class="chip" [style.--ink]="meta().ink" [style.--soft]="meta().soft" [attr.data-status]="meta().status">
      <svg viewBox="0 0 12 12" aria-hidden="true">
        @switch (meta().glyph) {
          @case ('arrow-up') { <path d="M6 10.5V1.8M2.4 5.2 6 1.6l3.6 3.6" /> }
          @case ('check') { <path d="M2 6.4 4.9 9.2 10.2 3" /> }
          @case ('triangle') { <path d="M6 1.6 11 10.2H1Z M6 5v2.4 M6 8.9v.1" /> }
          @case ('cross') { <path d="M2.6 2.6l6.8 6.8M9.4 2.6 2.6 9.4" /> }
          @default { <circle cx="6" cy="6" r="4.4" stroke-dasharray="2.2 2" /> }
        }
      </svg>
      {{ text() }}
    </span>
  `,
})
export class ProgressStatusComponent {
  /** Estado del servidor; un valor desconocido se muestra como «Faltan datos». */
  readonly status = input.required<string | null | undefined>();
  /** Texto propio (p. ej. `status_label` del servidor); por defecto la etiqueta estándar. */
  readonly label = input<string | null>(null);

  protected readonly meta = computed(() => statusMeta(this.status()));
  protected readonly text = computed(() => this.label() || this.meta().label);
}

