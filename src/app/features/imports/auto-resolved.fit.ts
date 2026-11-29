import { autoFitPageSize } from './duplicates.view';

/** Espacio bajo el paginador hasta el borde de la ventana (relleno de la tarjeta y de la página); la altura de la fila y de la cabecera se leen del DOM. */
const FIT_BOTTOM_RESERVE = 52;
const FIT_ROW_FALLBACK = 38;
const FIT_PAGER_FALLBACK = 56;

/** Filas que caben entre la tabla de `root` y el borde de la ventana (`viewportHeight`, por defecto el alto real); `null` si la tabla aún no se pintó. En un diálogo (posición fija) `scrollY` es 0 y `reserve` suma el pie del diálogo. */
export function measureAutoFit(root: HTMLElement, viewportHeight: number = window.innerHeight, options: { readonly scrollY?: number; readonly reserve?: number } = {}): number | null {
  const table = root.querySelector<HTMLElement>('[data-testid="auto-table"]');

  if (!table) return null;

  const header = table.querySelector<HTMLElement>('thead')?.getBoundingClientRect().height ?? 0;
  const row = table.querySelector<HTMLElement>('tbody tr')?.getBoundingClientRect().height || FIT_ROW_FALLBACK;
  const pager = root.querySelector<HTMLElement>('app-pager')?.getBoundingClientRect().height || FIT_PAGER_FALLBACK;
  const top = table.getBoundingClientRect().top + (options.scrollY ?? window.scrollY);

  return autoFitPageSize(viewportHeight - top - pager - (options.reserve ?? FIT_BOTTOM_RESERVE), header, row);
}
