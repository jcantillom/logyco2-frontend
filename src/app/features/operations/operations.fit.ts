import { fitPageSize } from './operations.view';

/** Espacio bajo el paginador hasta el borde de la ventana (relleno de la tarjeta y de la página); la altura de la fila y de la cabecera se leen del DOM. */
const FIT_BOTTOM_RESERVE = 30;
const FIT_ROW_FALLBACK = 40;
const FIT_PAGER_FALLBACK = 50;

/** Filas que caben entre la tabla de `root` y el borde de la ventana; `null` si la lista aún no se pintó. */
export function measureFitPageSize(root: HTMLElement): number | null {
  const list = root.querySelector<HTMLElement>('.list');

  if (!list) return null;

  const header = list.querySelector<HTMLElement>('thead')?.getBoundingClientRect().height ?? 0;
  const row = list.querySelector<HTMLElement>('tbody tr[data-testid="trip-row"]')?.getBoundingClientRect().height || FIT_ROW_FALLBACK;
  const pager = root.querySelector<HTMLElement>('app-cursor-pager')?.getBoundingClientRect().height || FIT_PAGER_FALLBACK;
  const top = list.getBoundingClientRect().top + window.scrollY;

  return fitPageSize(window.innerHeight - top - pager - FIT_BOTTOM_RESERVE, header, row);
}
