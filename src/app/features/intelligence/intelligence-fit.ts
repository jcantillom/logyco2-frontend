import { ElementRef, Signal, effect, inject, signal, DestroyRef } from '@angular/core';

/** Cuántas filas de `rowHeight` caben en `available` px (nunca menos que `min`: el mínimo lo garantiza el diseño de la tarjeta). */
export function rowsThatFit(available: number, rowHeight: number, min: number, max = Number.POSITIVE_INFINITY): number {
  if (!(available > 0) || !(rowHeight > 0)) return min;

  return Math.min(max, Math.max(min, Math.floor(available / rowHeight)));
}

/**
 * Observa el tamaño de una caja (la que reparte el alto sobrante de la pantalla) y avisa con la caja ya medida. La caja debe tener un alto que no
 * dependa de lo que se pinta dentro (flex `1 1 0` con un mínimo), para que medir y repintar no oscilen. Devuelve la función que deja de observar.
 */
export function observeBox(box: Element, onChange: () => void): () => void {
  onChange();

  if (typeof ResizeObserver === 'undefined') return () => undefined;

  const observer = new ResizeObserver(onChange);

  observer.observe(box);

  return () => observer.disconnect();
}

/**
 * Cuántas filas caben en la caja que apunta `box` (un `viewChild`): mide el alto de la caja y el de una fila (`row`, el primer elemento que coincide)
 * más el hueco entre filas. Con menos de `min` filas posibles (ventanas bajas) devuelve `min`; el mínimo lo garantiza el alto mínimo de la caja.
 */
export function fitRows(box: Signal<ElementRef<HTMLElement> | undefined>, row: string, gap: number, min: number, fallbackRow: number, reserved: () => number = () => 0): Signal<number> {
  const rows = signal(min);
  const destroyRef = inject(DestroyRef);
  let stop: (() => void) | null = null;

  effect((onCleanup) => {
    const el = box()?.nativeElement;

    if (!el) return;

    stop = observeBox(el, () => {
      const first = el.querySelector<HTMLElement>(row);
      const rowHeight = (first?.offsetHeight || fallbackRow) + gap;

      rows.set(rowsThatFit(el.clientHeight - reserved(), rowHeight, min));
    });
    onCleanup(() => stop?.());
  });
  destroyRef.onDestroy(() => stop?.());

  return rows;
}
