import { ReportRow } from '../../domain/models/reports';
import { formatCount, formatDecimal } from '../../shared/ui/number-format';

/** Funciones puras del gráfico de «Reportes» (sin DOM ni Angular): escalas, marcas, etiquetas, anotaciones, trazos y movimiento. */

/** Un periodo del gráfico: lo que el servidor calculó, sin nada inventado. `value` es `null` si no hubo viajes (hueco, no un 0). */
export interface ChartPoint {
  readonly key: string;
  readonly label: string;
  readonly value: number | null;
  readonly trips: number;
  readonly distanceKm: number | null;
  /** Parte de las emisiones del rango que pone este periodo (0–100); `null` si no hay total o el periodo está vacío. */
  readonly sharePct: number | null;
  readonly partial: boolean;
  readonly empty: boolean;
}

export function chartPoints(rows: readonly ReportRow[], totalKg: number): ChartPoint[] {
  return rows.map((r) => ({
    key: r.key,
    label: r.label,
    value: r.empty || !Number.isFinite(r.kgCo2) ? null : Math.max(0, r.kgCo2),
    trips: r.trips,
    distanceKm: r.empty || r.tripsWithDistance === 0 ? null : r.distanceKm,
    sharePct: r.empty || !(totalKg > 0) ? null : (r.kgCo2 / totalKg) * 100,
    partial: r.partial,
    empty: r.empty,
  }));
}

/* ------------------------------------------------------------------ forma */

/** Hasta cuántos periodos se dibujan como barras; con más, la serie es continua (área con línea suave). */
export const BAR_MAX = 40;
export type ChartKind = 'bars' | 'area';
export const kindFor = (count: number): ChartKind => (count <= BAR_MAX ? 'bars' : 'area');

/* ------------------------------------------------------------------ escala */

/** Desde qué tope las marcas del eje pasan a millones («2,5 M»); por debajo van enteras con separador de miles. */
export const COMPACT_FROM = 10_000_000;

export interface Axis {
  readonly top: number;
  readonly step: number;
  readonly ticks: readonly number[];
  /** Divisor de las marcas: 1 (enteras) o 1 000 000 (millones). */
  readonly divisor: 1 | 1_000_000;
}

function niceStep(raw: number): number {
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const n = raw / magnitude;

  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * magnitude;
}

/** Eje Y desde 0 con `target` divisiones aproximadas y un paso 1, 2, 2,5, 5 × 10ⁿ. Sin datos (0 o no finito) el tope es 1. */
export function niceAxis(max: number, target: number): Axis {
  const peak = Number.isFinite(max) && max > 0 ? max : 0;
  const divisions = Math.min(Math.max(Math.round(target), 2), 8);
  const step = peak === 0 ? 1 : niceStep(peak / divisions);
  const top = peak === 0 ? 1 : Math.ceil(peak / step - 1e-9) * step;
  const ticks: number[] = [];

  for (let v = 0; v <= top + step / 1000; v += step) ticks.push(Math.round(v * 1e6) / 1e6);

  return { top, step, ticks, divisor: top >= COMPACT_FROM ? 1_000_000 : 1 };
}

/** Texto de una marca del eje: enteros es-CO, o millones con los decimales que pida el paso («2,5 M»). Nunca «1.2K». */
export function tickText(value: number, axis: Axis): string {
  if (axis.divisor === 1) return formatCount(Math.round(value));

  const decimals = axis.step / axis.divisor < 1 ? 1 : 0;

  return `${formatDecimal(value / axis.divisor, decimals)} M`;
}

/** Cuántas marcas caben en el alto del área de dibujo (una cada ~44 px, entre 2 y 6 divisiones). */
export const tickTarget = (plotHeight: number): number => Math.min(6, Math.max(2, Math.floor(plotHeight / 44)));

export interface PlotBox {
  readonly width: number;
  readonly height: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** Ancho aproximado de un carácter a 12 px (números y etiquetas), para decidir qué cabe. */
export const CHAR_PX = 7;

/** Márgenes según lo que hay que rotular: el eje Y se ensancha con sus cifras; arriba queda aire para las anotaciones y abajo para el eje X. */
export function plotBox(width: number, height: number, axis: Axis): PlotBox {
  const longest = Math.max(...axis.ticks.map((t) => tickText(t, axis).length), 1);

  return { width, height, left: Math.round(longest * CHAR_PX + 18), right: 14, top: 26, bottom: 30 };
}

export const plotWidth = (box: PlotBox): number => Math.max(1, box.width - box.left - box.right);
export const plotHeight = (box: PlotBox): number => Math.max(1, box.height - box.top - box.bottom);

/** Ancho de la franja de cada periodo; el centro de la franja es donde van la barra, el punto y la etiqueta. */
export const slotOf = (count: number, box: PlotBox): number => plotWidth(box) / Math.max(1, count);
export const centerX = (index: number, count: number, box: PlotBox): number => box.left + slotOf(count, box) * (index + 0.5);
export const valueY = (value: number, axis: Axis, box: PlotBox): number => box.top + plotHeight(box) - (Math.min(Math.max(value, 0), axis.top) / axis.top) * plotHeight(box);

/** Ancho de la barra: 64 % de la franja, con tope de 64 px (pocos periodos) y mínimo de 1 px (muchos). */
export const barWidthOf = (count: number, box: PlotBox): number => Math.max(1, Math.min(slotOf(count, box) * 0.64, 64));

/** Periodo bajo la posición `x` del puntero (coordenadas del SVG); siempre un índice válido, o `-1` sin periodos. */
export function indexAtX(x: number, count: number, box: PlotBox): number {
  if (count <= 0) return -1;

  return Math.min(count - 1, Math.max(0, Math.floor((x - box.left) / slotOf(count, box))));
}

/** Índices de las etiquetas del eje X visibles: a paso fijo contado desde el último periodo (el más reciente siempre se rotula), sin que se encimen. */
export function labelPlan(labels: readonly string[], box: PlotBox): number[] {
  const count = labels.length;

  if (count === 0) return [];

  const widest = Math.max(...labels.map((l) => l.length), 1) * CHAR_PX + 14;
  const stride = Math.max(1, Math.ceil(widest / slotOf(count, box)));
  const out: number[] = [];

  for (let i = count - 1; i >= 0; i -= stride) out.push(i);

  return out.reverse();
}

/* ------------------------------------------------------------ anotaciones */

export type AnnotationKind = 'peak' | 'min' | 'last';
export interface Annotation {
  readonly index: number;
  readonly kinds: readonly AnnotationKind[];
}

/**
 * Pico, mínimo y último periodo con dato. Un mismo periodo reúne sus rótulos; el mínimo se omite con menos de 3 periodos con dato, si coincide con el pico
 * o si queda a menos de `minGapPx` de otra anotación (se encimaría).
 */
export function annotationPlan(values: readonly (number | null)[], slotPx: number, minGapPx = 96): Annotation[] {
  const present = values.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => p.v !== null);

  if (present.length === 0) return [];

  const peak = present.reduce((a, b) => (b.v > a.v ? b : a));
  const last = present[present.length - 1];
  const min = present.length >= 3 ? present.reduce((a, b) => (b.v < a.v ? b : a)) : null;
  const byIndex = new Map<number, AnnotationKind[]>();
  const add = (i: number, kind: AnnotationKind): void => void byIndex.set(i, [...(byIndex.get(i) ?? []), kind]);

  add(peak.i, 'peak');

  add(last.i, 'last');

  if (min && min.i !== peak.i && min.i !== last.i && [...byIndex.keys()].every((i) => Math.abs(i - min.i) * slotPx >= minGapPx)) add(min.i, 'min');

  return [...byIndex.entries()].sort((a, b) => a[0] - b[0]).map(([index, kinds]) => ({ index, kinds }));
}

export interface ChartStats {
  readonly total: number;
  readonly mean: number | null;
  readonly peak: { readonly index: number; readonly value: number } | null;
  readonly min: { readonly index: number; readonly value: number } | null;
  readonly last: { readonly index: number; readonly value: number } | null;
  readonly withData: number;
}

/** Total, promedio por periodo con dato, pico, mínimo y último, calculados de los mismos puntos que se dibujan. */
export function chartStats(values: readonly (number | null)[]): ChartStats {
  const present = values.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => p.v !== null);

  if (present.length === 0) return { total: 0, mean: null, peak: null, min: null, last: null, withData: 0 };

  const total = present.reduce((s, p) => s + p.v, 0);
  const peak = present.reduce((a, b) => (b.v > a.v ? b : a));
  const min = present.reduce((a, b) => (b.v < a.v ? b : a));
  const last = present[present.length - 1];

  return { total, mean: total / present.length, peak: { index: peak.i, value: peak.v }, min: { index: min.i, value: min.v }, last: { index: last.i, value: last.v }, withData: present.length };
}

/* ------------------------------------------------------------------ trazos */

export interface Pt {
  readonly x: number;
  readonly y: number;
}

const f = (n: number): string => (Math.round(n * 10) / 10).toString();

/** Tangentes monótonas (Fritsch–Carlson): la curva no se pasa de los datos ni oscila. */
function slopes(points: readonly Pt[]): number[] {
  const n = points.length;
  const d: number[] = [];
  const m: number[] = new Array<number>(n).fill(0);

  for (let i = 0; i < n - 1; i++) d.push((points[i + 1].y - points[i].y) / (points[i + 1].x - points[i].x || 1));

  if (n === 1) return m;

  m[0] = d[0];
  m[n - 1] = d[n - 2];

  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;

  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }

    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = a * a + b * b;

    if (s > 9) {
      const t = 3 / Math.sqrt(s);

      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }

  return m;
}

/** Tramo suave `M… C…` por una racha de puntos. */
export function smoothSegment(points: readonly Pt[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M${f(points[0].x)} ${f(points[0].y)}`;

  const m = slopes(points);
  let d = `M${f(points[0].x)} ${f(points[0].y)}`;

  for (let i = 0; i < points.length - 1; i++) {
    const p = points[i];
    const q = points[i + 1];
    const h = (q.x - p.x) / 3;

    d += ` C${f(p.x + h)} ${f(p.y + m[i] * h)} ${f(q.x - h)} ${f(q.y - m[i + 1] * h)} ${f(q.x)} ${f(q.y)}`;
  }

  return d;
}

export interface Strokes {
  readonly lines: readonly string[];
  readonly areas: readonly string[];
}

/** Línea suave y área hasta la base, un trazo por racha de periodos con dato: un hueco (sin viajes) corta, no se interpola. */
export function areaStrokes(points: readonly (Pt | null)[], baseline: number): Strokes {
  const lines: string[] = [];
  const areas: string[] = [];
  let run: Pt[] = [];
  const flush = (): void => {
    if (run.length > 0) {
      const line = smoothSegment(run);

      lines.push(line);
      areas.push(`${line} L${f(run[run.length - 1].x)} ${f(baseline)} L${f(run[0].x)} ${f(baseline)} Z`);
    }

    run = [];
  };

  for (const p of points) {
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) run.push(p);
    else flush();
  }

  flush();

  return { lines, areas };
}

/* ----------------------------------------------------------------- tooltip */

/** Posición del globo (esquina superior izquierda) junto al puntero, dentro del área: pasa a la izquierda o arriba si no cabe. */
export function tipPosition(px: number, py: number, tip: { w: number; h: number }, area: { w: number; h: number }, gap = 14): Pt {
  const x = px + gap + tip.w > area.w ? px - gap - tip.w : px + gap;
  const y = py - tip.h - gap < 0 ? py + gap : py - tip.h - gap;

  return { x: Math.min(Math.max(x, 0), Math.max(0, area.w - tip.w)), y: Math.min(Math.max(y, 0), Math.max(0, area.h - tip.h)) };
}

/* ------------------------------------------------------------------ vistas */

/** El texto accesible de un periodo, con las mismas cifras del globo. */
export function pointText(p: ChartPoint): string {
  if (p.empty || p.value === null) return `${p.label}: sin viajes`;

  const km = p.distanceKm === null ? '' : `, ${formatCount(Math.round(p.distanceKm))} km`;
  const share = p.sharePct === null ? '' : `, ${formatDecimal(p.sharePct, 1)} % del total`;

  return `${p.label}: ${formatCount(Math.round(p.value))} kg CO₂, ${formatCount(p.trips)} ${p.trips === 1 ? 'viaje' : 'viajes'}${km}${share}${p.partial ? ', periodo parcial' : ''}`;
}

/* ------------------------------------------------------------------ efectos */

/** Con más periodos que esto no hay entrada escalonada (todos entran a la vez): el costo no crece con la serie. */
export const STAGGER_MAX = 60;
export const ENTER_MS = 520;
export const MORPH_MS = 420;
export const COUNT_UP_MS = 600;

/** Retraso entre un periodo y el siguiente (ms): la entrada completa dura ~320 ms; `0` si hay demasiados periodos. */
export function staggerStep(count: number): number {
  if (count <= 1 || count > STAGGER_MAX) return 0;

  return Math.min(36, Math.round(320 / count));
}

export type Transition = 'none' | 'enter' | 'morph';

/** Qué movimiento acompaña a un cambio de datos: sin movimiento si la persona lo pidió; al primer dibujo o si cambia la forma, entra; si es la misma forma, los valores se deslizan. */
export function transitionFor(prev: { count: number; granularity: string } | null, next: { count: number; granularity: string }, reduced: boolean): Transition {
  if (reduced) return 'none';

  return prev !== null && prev.count === next.count && prev.granularity === next.granularity ? 'morph' : 'enter';
}

export const easeOutCubic = (t: number): number => 1 - (1 - Math.min(Math.max(t, 0), 1)) ** 3;

/** Valor intermedio del conteo animado; en `progress >= 1` es exactamente el valor final. */
export const tweenValue = (from: number, to: number, progress: number): number => (progress >= 1 ? to : from + (to - from) * easeOutCubic(progress));

/* ------------------------------------------------------------ rótulos */

/** Centro de un rótulo de ancho `w` dentro de `[left, right]` (no se sale del área de dibujo). */
export const clampCenter = (x: number, w: number, left: number, right: number): number => Math.min(Math.max(x, left + w / 2), Math.max(left + w / 2, right - w / 2));

/** Qué rótulos se dibujan: en el orden dado (prioridad), cada uno solo si no se encima con uno ya aceptado. */
export function fitLabels(items: readonly { readonly x: number; readonly w: number }[], pad = 6): boolean[] {
  const taken: { from: number; to: number }[] = [];

  return items.map((item) => {
    const from = item.x - item.w / 2 - pad;
    const to = item.x + item.w / 2 + pad;
    const free = taken.every((t) => to <= t.from || from >= t.to);

    if (free) taken.push({ from, to });

    return free;
  });
}
