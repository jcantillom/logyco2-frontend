import { Maybe, clamp, isFiniteNumber } from './chart-geometry';

/** Fracción 0–1 del arco; sin dato o máximo inválido = 0. Los valores fuera de rango se recortan (el texto conserva el real). */
export function ringFraction(value: Maybe, max: number): number {
  if (!isFiniteNumber(value) || !Number.isFinite(max) || max <= 0) return 0;

  return clamp(value / max, 0, 1);
}

/** Geometría del anillo: radio por el centro del trazo y grosor proporcional (mín. 4 px). Nunca negativa. */
export function ringGeometry(size: number): { c: number; r: number; stroke: number } {
  const s = Number.isFinite(size) ? Math.max(24, size) : 120;
  const stroke = Math.max(4, Math.round(s * 0.1));

  return { c: s / 2, r: Math.max(1, (s - stroke) / 2), stroke };
}

/** Extremos (radio interior/exterior) de la marca de «esperado a hoy» en la fracción `f`; el arco arranca a las 12 en punto. */
export function markerSegment(size: number, fraction: number): { x1: number; y1: number; x2: number; y2: number } {
  const { c, r, stroke } = ringGeometry(size);
  const angle = fraction * 2 * Math.PI - Math.PI / 2;
  const inner = r - stroke / 2 - 2;
  const outer = r + stroke / 2 + 2;

  return { x1: c + inner * Math.cos(angle), y1: c + inner * Math.sin(angle), x2: c + outer * Math.cos(angle), y2: c + outer * Math.sin(angle) };
}
