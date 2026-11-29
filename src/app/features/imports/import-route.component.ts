import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export interface ImportRouteStep {
  readonly label: string;
  readonly hint: string;
}

const CHECK_ICON = 'M5 12.5l4.5 4.5L19 7.5';

/** Ruta de la carga: tres paradas en una sola fila según el estado real de la cola (presentacional: recibe los pasos y la parada actual). */
@Component({
  selector: 'app-import-route',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  styles: [
    `
      .route { display: flex; align-items: center; gap: 12px; margin: 0; }
      .route ol { display: contents; list-style: none; margin: 0; padding: 0; }
      .route li { display: flex; align-items: center; gap: 10px; flex: 1 1 0; min-width: 0; }
      .route li:last-child { flex: 0 1 auto; }
      .route li:not(:last-child)::after { content: ''; flex: 1; min-width: 16px; height: 3px; margin-left: 6px; border-radius: 999px; background: color-mix(in srgb, var(--c-head) 14%, var(--c-sf)); transition: background 0.4s; }
      .route li.done:not(:last-child)::after { background: var(--c-primary); }
      .route .stop { display: grid; place-items: center; width: 30px; height: 30px; flex: none; border-radius: 50%; background: var(--c-sf); border: 3px solid color-mix(in srgb, var(--c-head) 20%, var(--c-sf)); color: var(--c-mu); font-weight: 800; font-size: 0.85rem; transition: background 0.3s, border-color 0.3s, color 0.3s; }
      .route .stop svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
      .route li.done .stop { background: var(--c-primary); border-color: var(--c-primary); color: var(--c-sf); }
      .route li.current .stop { border-color: var(--c-primary); color: var(--c-primary); box-shadow: 0 0 0 4px color-mix(in srgb, var(--c-primary) 20%, transparent); }
      .route .txt { display: grid; min-width: 0; }
      .route strong { color: var(--c-head); font-size: 0.95rem; white-space: nowrap; }
      .route li.todo strong { color: var(--c-text2); }
      .route small { color: var(--c-mu); font-size: 0.8rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      @media (max-width: 768px) { .route small { display: none; } }
      @media (prefers-reduced-motion: reduce) { .route .stop { transition: none; } }
    `,
  ],
  template: `
    <div class="route" data-testid="route">
      <ol aria-label="Pasos de la carga">
        @for (step of steps(); track step.label; let n = $index) {
          <li [class.done]="n < stage()" [class.current]="n === stage()" [class.todo]="n > stage()" [attr.aria-current]="n === stage() ? 'step' : null" data-testid="route-step">
            <span class="stop">@if (n < stage()) { <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="check" /></svg> } @else { {{ n + 1 }} }</span>
            <span class="txt"><strong>{{ step.label }}</strong><small>{{ step.hint }}</small></span>
          </li>
        }
      </ol>
    </div>
  `,
})
export class ImportRouteComponent {
  readonly steps = input.required<readonly ImportRouteStep[]>();
  /** Parada actual: 0 sin cargas, 1 en curso, 2 cargas listas. */
  readonly stage = input.required<number>();
  protected readonly check = CHECK_ICON;
}
