import { DestroyRef, ElementRef, afterNextRender } from '@angular/core';
import { formatDecimal } from '../number-format';

/** Funciones puras de geometría y formato de los gráficos de reducción (sin DOM, sin Angular). */

export type Maybe = number | null | undefined;

/** `true` solo para números finitos: `null`, `undefined`, `NaN` e `Infinity` son «sin dato». */
export function isFiniteNumber(value: Maybe): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function clamp(value: number, low: number, high: number): number {
  if (!Number.isFinite(value)) return low;

  return Math.min(Math.max(value, low), high);
}

/** Escala lineal `domain → range`; un dominio degenerado cae al punto medio del rango (nunca `NaN`). */
export function scaleLinear(domain: readonly [number, number], range: readonly [number, number]): (value: number) => number {
  const [d0, d1] = domain;
  const [r0, r1] = range;

  return (value) => {
    if (!Number.isFinite(value)) return r0;
    if (d1 === d0) return (r0 + r1) / 2;

    return r0 + ((value - d0) / (d1 - d0)) * (r1 - r0);
  };
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

const fixed = (n: number): string => n.toFixed(1);

/** Trazo `M/L`; un `null` (o punto no finito) corta la línea: no se interpola sobre huecos. */
export function linePath(points: readonly (Point | null)[]): string {
  let drawing = false;
  const parts: string[] = [];

  for (const p of points) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      drawing = false;
      continue;
    }
    parts.push(`${drawing ? 'L' : 'M'}${fixed(p.x)} ${fixed(p.y)}`);
    drawing = true;
  }

  return parts.join(' ');
}

/** Área entre dos bordes alineados (`upper` y `lower`): un polígono por tramo continuo, sin cruzar huecos. */
export function bandPath(upper: readonly (Point | null)[], lower: readonly (Point | null)[]): string {
  const segments: string[] = [];
  let start = -1;
  const valid = (i: number): boolean => !!upper[i] && !!lower[i] && [upper[i]!.x, upper[i]!.y, lower[i]!.y].every(Number.isFinite);
  const close = (end: number): void => {
    const top = upper.slice(start, end + 1) as Point[];
    const bottom = lower.slice(start, end + 1) as Point[];
    const ring = [...top.map((p) => `${fixed(p.x)} ${fixed(p.y)}`), ...bottom.reverse().map((p) => `${fixed(p.x)} ${fixed(p.y)}`)];

    segments.push(`M${ring.join(' L')} Z`);
  };

  for (let i = 0; i < Math.max(upper.length, lower.length); i += 1) {
    if (valid(i)) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      close(i - 1);
      start = -1;
    }
  }
  if (start >= 0) close(Math.max(upper.length, lower.length) - 1);

  return segments.join(' ');
}

/** Índices de etiquetas del eje X que caben en `maxLabels`, siempre con el primero y el último. */
export function labelIndices(count: number, maxLabels: number): number[] {
  if (count <= 0) return [];

  const every = Math.max(1, Math.ceil(count / Math.max(2, Math.floor(maxLabels))));
  const picked = Array.from({ length: count }, (_, i) => i).filter((i) => i % every === 0);

  if (picked[picked.length - 1] !== count - 1) {
    // El último siempre se muestra; si queda pegado al anterior, el anterior cede.
    if (count - 1 - picked[picked.length - 1] < every / 2) picked.pop();
    picked.push(count - 1);
  }

  return picked;
}

/** Navegación por teclado de un conjunto de puntos (flechas, Inicio, Fin): índice nuevo o `null` si la tecla no navega. */
export function rovingIndex(key: string, current: number, count: number): number | null {
  if (count <= 0) return null;

  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return Math.min(current + 1, count - 1);
    case 'ArrowLeft':
    case 'ArrowUp':
      return Math.max(current - 1, 0);
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

/** Número es-CO con `decimals` cifras como máximo; «Sin dato» si no es finito. */
export function formatValue(value: Maybe, decimals = 0): string {
  return isFiniteNumber(value) ? formatDecimal(value, decimals) : 'Sin dato';
}

/** Con signo explícito: «+12», «−42» (menos tipográfico), «0». */
export function formatSigned(value: number, decimals = 0): string {
  if (!Number.isFinite(value)) return 'Sin dato';

  const text = formatDecimal(Math.abs(value), decimals);

  return value > 0 ? `+${text}` : value < 0 && Number(text.replace(/\./g, '').replace(',', '.')) !== 0 ? `−${text}` : text;
}

let counter = 0;

/** Identificador único para `<pattern>`/`<clipPath>` (varias instancias en la misma página no chocan). */
export function uniqueId(prefix: string): string {
  counter += 1;

  return `${prefix}-${counter}`;
}

/**
 * Observa el tamaño del elemento con `ResizeObserver` (sin consultas de ventana) y entrega el ancho/alto
 * redondeados. Sin `ResizeObserver` (pruebas antiguas, SSR) no hace nada: el gráfico usa su tamaño inicial.
 */
export function observeSize(el: () => ElementRef<HTMLElement>, destroyRef: DestroyRef, onSize: (w: number, h: number) => void): void {
  afterNextRender(() => {
    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(([entry]) => {
      if (entry) onSize(Math.round(entry.contentRect.width), Math.round(entry.contentRect.height));
    });
    observer.observe(el().nativeElement);
    destroyRef.onDestroy(() => observer.disconnect());
  });
}

/** Foco programático sobre el punto `index` de un gráfico (los puntos llevan `data-i`). */
export function focusPoint(root: HTMLElement, index: number): void {
  root.querySelector<SVGElement>(`[data-i="${index}"]`)?.focus();
}

