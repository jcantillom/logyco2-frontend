import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { OrganizationContext } from '../../core/org/organization-context';
import { PossibleDuplicate } from '../../domain/models/duplicates';
import { PagerComponent } from '../../shared/ui/pager.component';
import { AutoResolvedFacade } from './auto-resolved.facade';
import { measureAutoFit } from './auto-resolved.fit';
import { AutoResolvedTableComponent } from './auto-resolved-table.component';

/** Espera (ms) antes de volver a medir cuántas filas caben, para no pedir una página nueva en cada pixel de un cambio de tamaño de la ventana. */
const FIT_DEBOUNCE_MS = 150;

/** Espacio bajo el paginador dentro del diálogo: el pie con «Cerrar», el relleno y el margen hasta el borde de la ventana. */
const DIALOG_FIT_RESERVE = 140;

/**
 * «Resueltos automáticamente», dentro de «Cargar información»: una línea discreta («Ver los N repetidos que resolvimos por ti») que solo aparece si hay alguno. Abre un
 * diálogo de solo lectura con la tabla compacta (nada que decidir: cuenta el primer registro y el repetido no suma). El diálogo no tiene scroll: el tamaño de página se calcula
 * por el alto de la ventana. El total no alimenta contadores ni la campana.
 */
@Component({
  selector: 'app-auto-resolved-link',
  imports: [PagerComponent, AutoResolvedTableComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      .quiet { margin: 0; color: var(--c-text2); font-size: 0.9rem; }
      .linkbtn { all: unset; box-sizing: border-box; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; font-weight: 700; color: var(--c-accent); }
      .linkbtn:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; border-radius: 4px; }
      /* Anclado arriba: así la tabla no cambia de posición al variar las filas y el ajuste al alto no oscila. */
      dialog.dialog { width: min(960px, calc(100vw - var(--dlg-left, 0px) - 32px)); max-height: calc(100dvh - 32px); margin: 16px auto auto; }
      .dialog-body { gap: 10px; padding: 18px 22px; }
      h2 { margin: 0; font-size: 1.1rem; color: var(--c-head); }
      .intro { margin: 0; color: var(--c-text2); font-size: 0.92rem; line-height: 1.45; }
    `,
  ],
  template: `
    @if (total() > 0) {
      <p class="quiet" data-testid="auto-link-line"><button type="button" class="linkbtn" data-testid="auto-link" (click)="show()">{{ total() === 1 ? 'Ver el repetido que resolvimos por ti' : 'Ver los ' + total() + ' repetidos que resolvimos por ti' }}</button></p>
    }

    @if (opened()) {
      <dialog #dialog class="dialog" aria-labelledby="auto-title" aria-describedby="auto-intro" (close)="hide()" data-testid="auto-dialog">
        <div class="dialog-body">
          <h2 id="auto-title">Resueltos automáticamente</h2>
          <p id="auto-intro" class="intro">Se repetían en el archivo. El sistema los resolvió solo: cuenta el primer registro y el repetido no suma. No hay nada que decidir.</p>
          <app-auto-resolved-table [items]="items()" data-testid="auto-list" />
          <app-pager [page]="auto.page()" [pageSize]="auto.pageSize()" [total]="total()" [showSizes]="false" (pageChange)="auto.load({ page: $event })" />
        </div>
        <div class="dialog-actions">
          <button type="button" class="btn btn-primary" data-testid="auto-close" (click)="dialog.close()">Cerrar</button>
        </div>
      </dialog>
    }
  `,
})
export class AutoResolvedLinkComponent {
  protected readonly auto = inject(AutoResolvedFacade);
  private readonly context = inject(OrganizationContext);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');
  private fitTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly opened = signal(false);
  protected readonly items = computed<readonly PossibleDuplicate[]>(() => this.auto.list.data()?.items ?? []);
  protected readonly total = computed(() => this.auto.list.data()?.total ?? 0);

  constructor() {
    // El total se pide al entrar y al cambiar de empresa; la línea solo aparece si hay alguno.
    effect(() => {
      this.context.activeOrganizationId();

      untracked(() => {
        this.opened.set(false);
        this.auto.load();
      });
    });

    // Con el diálogo abierto se mide cuántas filas caben entre la tabla y el borde de la ventana; se vuelve a medir al cambiar la ventana o la lista (con espera; la petición solo sale si el tamaño cambia).
    const resize = (): void => this.measureSoon();

    window.addEventListener('resize', resize);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('resize', resize);
      clearTimeout(this.fitTimer);
    });
    effect(() => {
      void this.items();

      if (this.opened()) untracked(() => this.measureSoon());
    });
    // Al abrir, el diálogo se muestra como modal (el foco queda dentro).
    effect(() => {
      const element = this.dialog()?.nativeElement;

      if (element) queueMicrotask(() => { if (element.isConnected && !element.open) element.showModal(); });
    });
  }

  protected show(): void {
    this.opened.set(true);
  }

  protected hide(): void {
    this.opened.set(false);
    clearTimeout(this.fitTimer);
  }

  private measureSoon(): void {
    if (!this.opened()) return;

    clearTimeout(this.fitTimer);
    this.fitTimer = setTimeout(() => {
      const size = measureAutoFit(this.host.nativeElement, window.innerHeight, { scrollY: 0, reserve: DIALOG_FIT_RESERVE });

      if (size !== null) this.auto.applyFit(size);
    }, FIT_DEBOUNCE_MS);
  }
}
