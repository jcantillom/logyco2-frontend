import { ChangeDetectionStrategy, Component, input } from '@angular/core';

let nextId = 0;

/**
 * Aviso de una línea (chip) cuyo detalle vive en un popover nativo (`popover`/`popovertarget`: Esc y clic fuera lo cierran, teclado incluido). Mantiene la vista
 * sin crecer en alto: la nota completa solo ocupa espacio cuando la persona la pide. Presentacional; el detalle se proyecta.
 */
@Component({
  selector: 'app-me-note',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: inline-block; max-width: 100%; }
      .chip { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; min-height: 28px; padding: 2px 10px; border: 1px solid var(--c-bd); border-radius: 999px; background: var(--c-s2); color: var(--c-text2); font: inherit; font-size: 0.78rem; font-weight: 650; cursor: pointer; }
      .chip:hover { border-color: color-mix(in srgb, var(--c-primary) 40%, var(--c-sf)); }
      .chip:focus-visible, .close:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .chip.warn { background: var(--c-warn-soft); border-color: var(--c-dot-warning); color: var(--c-warning); }
      .chip svg { flex: none; width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
      .chip span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .pop { width: min(440px, calc(100vw - 32px)); padding: 14px 16px; border: 1px solid var(--c-bd); border-radius: 12px; background: var(--c-sf); color: var(--c-text); box-shadow: 0 14px 32px color-mix(in srgb, var(--c-head) 20%, transparent); font-size: 0.86rem; line-height: 1.45; }
      .pop strong { display: block; margin-bottom: 4px; color: var(--c-head); }
      .close { margin-top: 10px; }
    `,
  ],
  template: `
    <button type="button" class="chip" [class.warn]="tone() === 'warn'" [attr.popovertarget]="id" [attr.title]="label()" data-testid="note-chip">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8h.01M11 12h1v5h1M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" /></svg>
      <span>{{ label() }}</span>
    </button>
    <div popover [id]="id" class="pop" role="dialog" [attr.aria-label]="label()" data-testid="note-popover">
      <strong>{{ label() }}</strong>
      <ng-content />
      <button type="button" class="btn btn-secondary btn-sm close" [attr.popovertarget]="id" popovertargetaction="hide">Cerrar</button>
    </div>
  `,
})
export class NoteChipComponent {
  readonly label = input.required<string>();
  readonly tone = input<'' | 'warn'>('');
  protected readonly id = `me-note-${nextId++}`;
}
