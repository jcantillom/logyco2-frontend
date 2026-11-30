import { ChangeDetectionStrategy, Component, ElementRef, effect, inject, viewChild } from '@angular/core';
import { ToastService } from '../../core/notifications/toast.service';

/**
 * Avisos de la plataforma. El contenedor es un `popover="manual"`: va en la capa superior del navegador, igual que un `<dialog>` modal,
 * y por eso se ve ENCIMA de cualquier diálogo abierto (con `position: fixed` + `z-index` quedaba detrás y el usuario no veía el error).
 * Cada aviso nuevo lo vuelve a poner al frente, aunque se haya abierto un diálogo después.
 */
@Component({
  selector: 'app-toast-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      .host { position: fixed; inset: auto 16px 16px auto; margin: 0; padding: 0; border: 0; background: transparent; overflow: visible; width: min(380px, calc(100vw - 32px)); }
      .host:popover-open { display: flex; flex-direction: column; gap: 10px; }
      .toast { display: flex; gap: 10px; align-items: flex-start; box-shadow: var(--shadow); background: var(--c-sf); }
      .toast .alert { flex: 1; }
    `,
  ],
  template: `
    <div #host class="host" popover="manual" aria-live="polite" aria-atomic="false">
      @for (toast of toasts.toasts(); track toast.id) {
        <div
          class="alert toast"
          [class.alert-success]="toast.kind === 'success'"
          [class.alert-warning]="toast.kind === 'warning'"
          [class.alert-danger]="toast.kind === 'error'"
          [attr.role]="toast.kind === 'error' ? 'alert' : 'status'"
        >
          <div style="flex: 1">
            <div>{{ toast.message }}</div>
            @if (toast.requestId) {
              <div class="small">Solicitud: <code>{{ toast.requestId }}</code></div>
            }
          </div>
          <button type="button" class="btn btn-ghost btn-sm" aria-label="Cerrar notificación" (click)="toasts.dismiss(toast.id)">✕</button>
        </div>
      }
    </div>
  `,
})
export class ToastHostComponent {
  protected readonly toasts = inject(ToastService);
  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');

  constructor() {
    effect(() => {
      const count = this.toasts.toasts().length;
      const element = this.host().nativeElement;

      if (typeof element.showPopover !== 'function') return; // navegador sin popover: queda como un bloque fijo normal

      try {
        if (element.matches(':popover-open')) element.hidePopover();
        if (count > 0) element.showPopover(); // volver a mostrarlo lo sube al frente de cualquier diálogo abierto
      } catch {
        // showPopover falla si el elemento aún no está conectado: el siguiente aviso lo reintenta
      }
    });
  }
}
