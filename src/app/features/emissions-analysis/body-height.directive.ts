import { DestroyRef, Directive, ElementRef, afterNextRender, inject, signal } from '@angular/core';

/**
 * Mide el alto del cuerpo de un bloque (un elemento con `flex: 1 1 0; min-height: 0`, así su alto lo reparte el diseño y NO depende de lo que muestre: no hay
 * bucle). Los bloques de listas lo usan para decidir cuántas filas caben (`rowCapacity`). Sin medida (host sin layout o sin `ResizeObserver`) es `null`.
 */
@Directive({ selector: '[appBodyHeight]', exportAs: 'appBodyHeight' })
export class BodyHeightDirective {
  readonly height = signal<number | null>(null);

  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const measure = (): void => {
        const h = el.getBoundingClientRect().height;

        this.height.set(h > 0 ? Math.floor(h) : null);
      };

      measure();

      if (typeof ResizeObserver === 'undefined') return;

      const observer = new ResizeObserver(measure);

      observer.observe(el);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }
}
