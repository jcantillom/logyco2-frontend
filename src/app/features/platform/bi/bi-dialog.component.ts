import { CloseOnBackdropDirective } from '../../../shared/ui/close-on-backdrop.directive';
import { ChangeDetectionStrategy, Component, ElementRef, effect, input, model, viewChild } from '@angular/core';

/** Diálogo modal nativo (`<dialog>`: foco atrapado, Escape cierra) con título, contenido proyectado, acciones opcionales (`[dialog-actions]`) y el botón de cierre. */
@Component({
  selector: 'app-bi-dialog',
  imports: [CloseOnBackdropDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      dialog.dialog { width: min(760px, calc(100vw - 32px)); max-height: calc(100dvh - 48px); }
      .body { display: flex; flex-direction: column; gap: 10px; max-height: calc(100dvh - 190px); overflow: auto; }
      h2 { margin: 0; font-size: 1.1rem; color: var(--c-head); }
    `,
  ],
  template: `
    <dialog #dialog class="dialog" [attr.aria-labelledby]="idBase() + '-title'" appCloseOnBackdrop (close)="open.set(false)">
      <div class="dialog-body">
        <h2 [id]="idBase() + '-title'">{{ title() }}</h2>
        <div class="body"><ng-content /></div>
      </div>
      <div class="dialog-actions">
        <ng-content select="[dialog-actions]" />
        <button type="button" class="btn btn-secondary" data-testid="dialog-close" (click)="open.set(false)">{{ closeLabel() }}</button>
      </div>
    </dialog>
  `,
})
export class BiDialogComponent {
  readonly title = input.required<string>();
  readonly idBase = input('bi-dialog');
  readonly closeLabel = input('Cerrar');
  readonly open = model(false);

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    effect(() => {
      const element = this.dialog().nativeElement;

      if (this.open() && !element.open) element.showModal();
      else if (!this.open() && element.open) element.close();
    });
  }
}
