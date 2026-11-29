import { Maybe, formatSigned, formatValue, isFiniteNumber } from './chart-geometry';
import { axisFit } from './chart-model';

export interface WaterfallStep {
  readonly id: string;
  readonly label: string;
  /** `total`: barra desde la base del eje (p. ej. línea base, plan). `delta`: cuña flotante sobre el acumulado. */
  readonly kind: 'total' | 'delta';
  /** `null`/`NaN` = sin dato: no dibuja barra ni altera el acumulado. */
  readonly value: Maybe;
  readonly detail?: string;
}

export type WaterfallDirection = 'total' | 'down' | 'up' | 'flat' | 'none';

export interface WaterfallBar {
  readonly index: number;
  readonly id: string;
  readonly label: string;
  readonly kind: 'total' | 'delta';
  readonly value: number | null;
  /** Extremos de la barra en unidades de datos (`from` = acumulado previo; `to` = acumulado tras el paso). */
  readonly from: number;
  readonly to: number;
  readonly direction: WaterfallDirection;
  readonly detail?: string;
}

/** Acumula los pasos: un total fija el acumulado, un delta lo mueve; un paso sin dato lo deja igual. */
export function waterfallBars(steps: readonly WaterfallStep[]): WaterfallBar[] {
  let running = 0;
  let started = false;

  return steps.map((step, index) => {
    const base = { index, id: step.id, label: step.label, kind: step.kind, detail: step.detail };

    if (!isFiniteNumber(step.value)) return { ...base, value: null, from: running, to: running, direction: 'none' as const };

    if (step.kind === 'total') {
      running = step.value;
      started = true;

      return { ...base, value: step.value, from: 0, to: step.value, direction: 'total' as const };
    }

    const from = started ? running : 0;

    running = from + step.value;
    started = true;

    return { ...base, value: step.value, from, to: running, direction: step.value < 0 ? ('down' as const) : step.value > 0 ? ('up' as const) : ('flat' as const) };
  });
}

/** Eje Y: desde cero (por defecto, barras honestas) o ajustado al rango; incluye la línea de meta. `null` sin datos. */
export function waterfallAxis(bars: readonly WaterfallBar[], target: Maybe, zeroBased: boolean): { step: number; bottom: number; top: number } | null {
  // Un total nace en la base del eje: solo su extremo superior cuenta para el rango.
  const values = bars.filter((b) => b.direction !== 'none').flatMap((b) => (b.kind === 'total' ? [b.to] : [b.from, b.to]));

  if (isFiniteNumber(target)) values.push(target);
  if (values.length === 0) return null;

  const low = Math.min(...values);
  const high = Math.max(...values);

  return axisFit(zeroBased ? Math.min(0, low) : low, high);
}

/** Parte una etiqueta en hasta `maxLines` líneas de `maxChars`; lo que no cabe termina en «…» (el texto completo vive en la tabla). */
export function wrapLabel(text: string, maxChars: number, maxLines: number): string[] {
  const width = Math.max(3, Math.floor(maxChars));
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;

    if (candidate.length <= width) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);

  if (lines.length <= maxLines) return lines.map((l) => (l.length > width ? `${l.slice(0, width - 1)}…` : l));

  const kept = lines.slice(0, maxLines);
  const last = kept[maxLines - 1];

  kept[maxLines - 1] = `${last.length >= width ? last.slice(0, width - 1) : last}…`;

  return kept;
}

/** Texto de una barra para lectores y tooltip: «Ruteo: −42 kg CO₂ (acumulado 1.192)». */
export function barText(bar: WaterfallBar, unit: string, decimals: number): string {
  if (bar.direction === 'none') return `${bar.label}: sin dato`;
  if (bar.kind === 'total') return `${bar.label}: ${formatValue(bar.value, decimals)} ${unit}`;

  return `${bar.label}: ${formatSigned(bar.value ?? 0, decimals)} ${unit} (acumulado ${formatValue(bar.to, decimals)})`;
}

/** Resumen hablado: de dónde a dónde baja la cascada y cuánto falta (o sobra) frente a la meta. */
export function waterfallSummary(title: string, bars: readonly WaterfallBar[], target: Maybe, unit: string, decimals: number): string {
  const drawn = bars.filter((b) => b.direction !== 'none');

  if (drawn.length === 0) return `${title}. Sin datos para dibujar.`;

  const first = drawn[0];
  const last = drawn[drawn.length - 1];
  const parts = [`${title}. ${drawn.length} ${drawn.length === 1 ? 'paso' : 'pasos'}: de ${first.label} ${formatValue(first.to, decimals)} a ${last.label} ${formatValue(last.to, decimals)} ${unit}`];
  const deltas = drawn.filter((b) => b.kind === 'delta' && b.value !== null);

  if (deltas.length > 0) parts.push(`Suma de las medidas: ${formatSigned(deltas.reduce((s, b) => s + (b.value ?? 0), 0), decimals)} ${unit}`);
  if (isFiniteNumber(target)) {
    const gap = last.to - target;

    parts.push(gap > 0 ? `Meta ${formatValue(target, decimals)}: faltan ${formatValue(gap, decimals)} ${unit}` : `Meta ${formatValue(target, decimals)}: se cumple con ${formatValue(-gap, decimals)} ${unit} de margen`);
  }

  return `${parts.join('. ')}.`;
}
