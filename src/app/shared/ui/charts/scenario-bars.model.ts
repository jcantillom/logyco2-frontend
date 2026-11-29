import { Maybe, formatValue, isFiniteNumber } from './chart-geometry';
import { axisFor } from './chart-model';

/** Papel de la serie en el comparador; fija color y textura (el color nunca es el único canal). */
export type ScenarioTone = 'reference' | 'committed' | 'plan' | 'target' | 'actual';

export interface ScenarioSeries {
  readonly id: string;
  readonly label: string;
  readonly tone: ScenarioTone;
  /** Un valor por categoría; `null`/`NaN` = sin dato (no se dibuja barra). */
  readonly values: readonly Maybe[];
}

export type ScenarioTexture = 'solid' | 'hatch45' | 'hatch135' | 'dots';

export interface ToneSpec {
  readonly color: string;
  readonly soft: string;
  readonly texture: ScenarioTexture;
}

/** Orden fijo de lectura de los roles y su codificación (tokens de marca; ninguno repite textura+color). */
export const SCENARIO_TONES: Readonly<Record<ScenarioTone, ToneSpec>> = {
  reference: { color: 'var(--c-gray-700)', soft: 'var(--c-s3)', texture: 'hatch45' },
  committed: { color: 'var(--c-primary-400)', soft: 'var(--c-primary-100)', texture: 'hatch135' },
  plan: { color: 'var(--c-primary-600)', soft: 'var(--c-primary-200)', texture: 'dots' },
  target: { color: 'var(--c-secondary)', soft: 'var(--c-secondary)', texture: 'solid' },
  actual: { color: 'var(--c-primary)', soft: 'var(--c-primary)', texture: 'solid' },
};

export function toneSpec(tone: ScenarioTone): ToneSpec {
  return Object.prototype.hasOwnProperty.call(SCENARIO_TONES, tone) ? SCENARIO_TONES[tone] : SCENARIO_TONES.reference;
}

/** Eje Y desde cero (las barras comparan magnitudes); los negativos se tratan como 0 en la altura. `null` sin datos. */
export function scenarioAxis(series: readonly ScenarioSeries[]): { step: number; top: number } | null {
  const values = series.flatMap((s) => s.values).filter(isFiniteNumber);

  return values.length === 0 ? null : axisFor(Math.max(0, ...values));
}

/** Resumen hablado: categorías y, por serie, su último valor disponible. */
export function scenarioSummary(title: string, categories: readonly string[], series: readonly ScenarioSeries[], unit: string, decimals: number): string {
  if (categories.length === 0 || scenarioAxis(series) === null) return `${title}. Sin datos para dibujar.`;

  const parts = series.map((s) => {
    let last = categories.length - 1;

    while (last >= 0 && !isFiniteNumber(s.values[last])) last -= 1;

    return last >= 0 ? `${s.label} ${formatValue(s.values[last], decimals)} en ${categories[last]}` : `${s.label} sin datos`;
  });

  return `${title}. ${series.length} ${series.length === 1 ? 'serie' : 'series'} en ${categories.length} ${categories.length === 1 ? 'período' : 'períodos'}, de ${categories[0]} a ${categories[categories.length - 1]} (${unit}). ${parts.join('; ')}.`;
}
