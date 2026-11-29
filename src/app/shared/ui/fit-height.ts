/**
 * Alto (px) que queda hacia abajo desde `anchor` hasta el borde útil del área de contenido (`main` del shell), para pantallas de una sola
 * vista (dato `fit` de la ruta). Devuelve `null` si `main` no se desplaza por su cuenta (ventanas bajas o estrechas, donde la página
 * hace scroll normal): sin un alto fijo no hay nada que medir. El resultado no depende de lo que haya debajo del ancla, por lo que no
 * oscila cuando la pantalla cambia cuántas filas muestra.
 */
export function heightBelow(anchor: HTMLElement): number | null {
  const root = anchor.closest('main');

  if (!root) return null;

  const style = getComputedStyle(root);

  if (!/auto|scroll/.test(style.overflowY)) return null;

  const top = anchor.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop;

  return root.clientHeight - (parseFloat(style.paddingBottom) || 0) - top;
}

/**
 * Vuelve a medir cuando cambia el tamaño del área de contenido, de la pantalla o de los bloques de arriba (`above`). Mide una vez al
 * empezar. Devuelve la función que deja de observar.
 */
export function watchFit(host: HTMLElement, anchor: HTMLElement, above: readonly Element[], onChange: (below: number | null) => void): () => void {
  const measure = (): void => onChange(heightBelow(anchor));

  measure();

  if (typeof ResizeObserver === 'undefined') return () => undefined;

  const observer = new ResizeObserver(measure);
  const root = host.closest('main');

  [host, root, ...above].forEach((node) => node && observer.observe(node));

  return () => observer.disconnect();
}
