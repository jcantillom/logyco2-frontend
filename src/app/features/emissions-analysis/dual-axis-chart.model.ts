import { Point, isFiniteNumber, linePath, scaleLinear } from '../../shared/ui/charts/chart-geometry';

/** Geometría pura del gráfico «barras + línea en segundo eje» (sin DOM, sin Angular): kg de CO₂ por mes (barras, eje izquierdo) y distancia (línea, eje derecho). */

export interface DualDatum {
  readonly label: string;
  /** kg de CO₂ del mes. */
  readonly kg: number;
  /** km del mes; `null` = sin distancia válida (la línea se corta, no cae a 0). */
  readonly km: number | null;
  readonly partial: boolean;
}

export interface DualInput {
  readonly points: readonly DualDatum[];
  /** Misma longitud que `points` (alineada por posición) o `null`. */
  readonly comparison: readonly DualDatum[] | null;
}

export interface Tick {
  readonly value: number;
  readonly y: number;
  readonly label: string;
}

export interface DualBar {
  readonly index: number;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly cx: number;
  readonly partial: boolean;
  /** Texto del valor sobre la barra (toneladas) o `null` si no cabe. */
  readonly valueText: string | null;
  readonly ghost: { readonly x: number; readonly y: number; readonly width: number; readonly height: number } | null;
}

export interface DualLayout {
  readonly width: number;
  readonly height: number;
  readonly plot: { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number };
  readonly bars: readonly DualBar[];
  readonly dots: readonly (Point & { readonly index: number })[];
  /** Trazo de la línea de distancia (un tramo por racha de meses con dato). */
  readonly line: string;
  readonly leftTicks: readonly Tick[];
  readonly rightTicks: readonly Tick[];
  /** Etiquetas del eje X que se rotulan (una de cada `labelEvery`). */
  readonly labelEvery: number;
  readonly hasDistance: boolean;
  readonly empty: boolean;
}

const DIVISIONS = 4;
const NICE = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];

/** Tope y paso «redondos» para `peak` con `divisions` divisiones exactas (el tope cubre el pico; sin pico, 1). */
export function niceAxis(peak: number, divisions: number = DIVISIONS): { step: number; top: number } {
  // Sin pico (sin datos) un eje de 0 a 4 con marcas enteras.
  const value = Number.isFinite(peak) && peak > 0 ? peak : divisions;
  const raw = value / divisions;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = (NICE.find((n) => n * magnitude >= raw - 1e-12) ?? 10) * magnitude;

  return { step, top: step * divisions };
}

const TICK_INT = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });

/** Marca del eje: enteros con separador de miles; con pasos menores de 1 los decimales justos. */
export function tickText(value: number, step: number): string {
  let decimals = 0;

  while (decimals < 3 && Math.abs(step * 10 ** decimals - Math.round(step * 10 ** decimals)) > 1e-9) decimals++;

  return decimals === 0 ? TICK_INT.format(Math.round(value)) : new Intl.NumberFormat('es-CO', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value);
}

const MAX_BAR = 84;

/**
 * Distribuye el gráfico en `width × height` px. Eje izquierdo en toneladas de CO₂ y derecho en miles de km (ambos de 0 al tope, con las mismas 4 divisiones: las
 * líneas guía sirven a los dos). Con comparación, cada mes lleva una barra «fantasma» a su izquierda (la del periodo comparado, misma posición).
 */
export function layoutDualAxis(input: DualInput, width: number, height: number): DualLayout {
  const w = Math.max(width, 120);
  const h = Math.max(height, 80);
  const plot = { left: 46, right: w - 46, top: 20, bottom: h - 22 };
  const n = input.points.length;
  const tonnes = (kg: number): number => kg / 1000;
  const peakT = Math.max(0, ...input.points.map((p) => tonnes(p.kg)), ...(input.comparison ?? []).map((p) => tonnes(p.kg)));
  const kmValues = [...input.points, ...(input.comparison ?? [])].map((p) => p.km).filter(isFiniteNumber);
  const peakK = Math.max(0, ...kmValues.map((k) => k / 1000));
  const left = niceAxis(peakT);
  const right = niceAxis(peakK);
  const yLeft = scaleLinear([0, left.top], [plot.bottom, plot.top]);
  const yRight = scaleLinear([0, right.top], [plot.bottom, plot.top]);
  const slot = n > 0 ? (plot.right - plot.left) / n : 0;
  const pair = input.comparison !== null;
  const barW = Math.min(MAX_BAR, pair ? slot * 0.34 : slot * 0.52);
  const ghostW = barW * 0.7;
  const gap = pair ? 4 : 0;
  const groupW = pair ? ghostW + gap + barW : barW;
  const labelFits = barW >= 44;
  const bars: DualBar[] = input.points.map((p, i) => {
    const cx = plot.left + slot * i + slot / 2;
    const x = cx - groupW / 2 + (pair ? ghostW + gap : 0);
    const y = yLeft(tonnes(p.kg));
    const other = input.comparison?.[i];
    const gy = other ? yLeft(tonnes(other.kg)) : 0;

    return {
      index: i,
      label: p.label,
      x,
      y,
      width: barW,
      height: Math.max(plot.bottom - y, 0),
      cx,
      partial: p.partial,
      valueText: labelFits ? TICK_INT.format(Math.round(tonnes(p.kg))) : null,
      ghost: other ? { x: cx - groupW / 2, y: gy, width: ghostW, height: Math.max(plot.bottom - gy, 0) } : null,
    };
  });
  const pts: (Point | null)[] = input.points.map((p, i) => (isFiniteNumber(p.km) ? { x: bars[i].cx, y: yRight(p.km / 1000) } : null));

  return {
    width: w,
    height: h,
    plot,
    bars,
    dots: pts.flatMap((p, i) => (p ? [{ ...p, index: i }] : [])),
    line: linePath(pts),
    leftTicks: Array.from({ length: DIVISIONS + 1 }, (_, i) => ({ value: left.step * i, y: yLeft(left.step * i), label: tickText(left.step * i, left.step) })),
    rightTicks: Array.from({ length: DIVISIONS + 1 }, (_, i) => ({ value: right.step * i, y: yRight(right.step * i), label: tickText(right.step * i, right.step) })),
    labelEvery: slot >= 52 ? 1 : slot >= 26 ? 2 : Math.ceil(52 / Math.max(slot, 1)),
    hasDistance: kmValues.length > 0,
    empty: n === 0,
  };
}
