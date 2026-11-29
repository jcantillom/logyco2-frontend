import { Maybe, formatValue, isFiniteNumber } from './chart-geometry';
import { axisFit, axisFor } from './chart-model';

/** Banda de proyección en un período: valor central y rango. Cualquier extremo puede faltar. */
export interface PathwayBand {
  readonly low: Maybe;
  readonly mid: Maybe;
  readonly high: Maybe;
}

export interface PathwayData {
  readonly labels: readonly string[];
  readonly baseline: Maybe;
  readonly target: readonly Maybe[];
  readonly planned: readonly Maybe[];
  readonly actual: readonly Maybe[];
  readonly projection: readonly (PathwayBand | null | undefined)[];
  /** ±% alrededor de la meta (zona de tolerancia «vas al ritmo»); `null`/`0` = sin zona. */
  readonly tolerancePct: Maybe;
}

export interface PathwayAxis {
  readonly step: number;
  readonly bottom: number;
  readonly top: number;
}

/** Banda con los extremos ordenados y completada con el valor central cuando falta alguno (o `null` si no hay nada). */
export function normalizeBand(band: PathwayBand | null | undefined): { low: number; mid: number; high: number } | null {
  if (!band) return null;

  const present = [band.low, band.mid, band.high].filter(isFiniteNumber);

  if (present.length === 0) return null;

  const low = Math.min(...present);
  const high = Math.max(...present);

  return { low, mid: isFiniteNumber(band.mid) ? band.mid : (low + high) / 2, high };
}

/** Límites de la zona de tolerancia en un período; `null` si no hay meta o tolerancia. */
export function toleranceRange(target: Maybe, tolerancePct: Maybe): { low: number; high: number } | null {
  if (!isFiniteNumber(target) || !isFiniteNumber(tolerancePct) || tolerancePct <= 0) return null;

  const delta = (Math.abs(target) * tolerancePct) / 100;

  return { low: target - delta, high: target + delta };
}

/** Todos los valores dibujables (sirven para el eje Y). Nunca incluye `NaN`/`null`. */
export function pathwayValues(data: PathwayData): number[] {
  const values: number[] = [data.baseline, ...data.target, ...data.planned, ...data.actual].filter(isFiniteNumber);

  for (const band of data.projection) {
    const b = normalizeBand(band);

    if (b) values.push(b.low, b.high);
  }
  data.target.forEach((t) => {
    const tol = toleranceRange(t, data.tolerancePct);

    if (tol) values.push(tol.low, tol.high);
  });

  return values;
}

/** Eje Y: ajustado al rango real (por defecto) o desde cero; `null` si no hay ningún dato. */
export function pathwayAxis(data: PathwayData, zeroBased: boolean): PathwayAxis | null {
  const values = pathwayValues(data);

  if (values.length === 0) return null;

  const low = Math.min(...values);
  const high = Math.max(...values);

  if (zeroBased) return { ...axisFor(Math.max(high, 0)), bottom: 0 };

  return axisFit(low, high);
}

export interface PathwayRow {
  readonly label: string;
  readonly baseline: string;
  readonly target: string;
  readonly planned: string;
  readonly actual: string;
  readonly projection: string;
  readonly milestone: boolean;
}

/** Filas de la tabla alternativa (y del tooltip): texto ya formateado, «Sin dato» donde falta. */
export function pathwayRows(data: PathwayData, milestones: readonly number[], decimals: number): PathwayRow[] {
  return data.labels.map((label, i) => {
    const band = normalizeBand(data.projection[i]);

    return {
      label,
      baseline: i === 0 || data.labels.length === 1 ? formatValue(data.baseline, decimals) : '—',
      target: formatValue(data.target[i], decimals),
      planned: formatValue(data.planned[i], decimals),
      actual: formatValue(data.actual[i], decimals),
      projection: band ? `${formatValue(band.mid, decimals)} (${formatValue(band.low, decimals)} a ${formatValue(band.high, decimals)})` : 'Sin dato',
      milestone: milestones.includes(i),
    };
  });
}

function lastIndexWith(values: readonly Maybe[]): number {
  for (let i = values.length - 1; i >= 0; i -= 1) if (isFiniteNumber(values[i])) return i;

  return -1;
}

/** Resumen hablado de la trayectoria (`aria-label`): lo esencial sin recorrer los puntos. */
export function pathwaySummary(title: string, data: PathwayData, unit: string, decimals: number): string {
  const n = data.labels.length;

  if (n === 0 || pathwayValues(data).length === 0) return `${title}. Sin datos para dibujar.`;

  const parts = [`${title}. ${n} ${n === 1 ? 'período' : 'períodos'}, de ${data.labels[0]} a ${data.labels[n - 1]}`];
  const firstTarget = data.target.findIndex(isFiniteNumber);
  const lastTarget = lastIndexWith(data.target);

  if (firstTarget >= 0 && lastTarget > firstTarget) {
    parts.push(`Meta: de ${formatValue(data.target[firstTarget], decimals)} en ${data.labels[firstTarget]} a ${formatValue(data.target[lastTarget], decimals)} en ${data.labels[lastTarget]} ${unit}`);
  } else if (lastTarget >= 0) {
    parts.push(`Meta: ${formatValue(data.target[lastTarget], decimals)} ${unit} en ${data.labels[lastTarget]}`);
  }
  if (isFiniteNumber(data.baseline)) parts.push(`Línea base: ${formatValue(data.baseline, decimals)} ${unit}`);

  const lastActual = lastIndexWith(data.actual);

  parts.push(lastActual >= 0 ? `Real: ${formatValue(data.actual[lastActual], decimals)} ${unit} en ${data.labels[lastActual]}` : 'Sin datos reales todavía');

  const bands = data.projection.map(normalizeBand);
  let lastBand = bands.length - 1;

  while (lastBand >= 0 && !bands[lastBand]) lastBand -= 1;

  if (lastBand >= 0) {
    const band = bands[lastBand]!;

    parts.push(`Proyección en ${data.labels[lastBand]}: ${formatValue(band.mid, decimals)} ${unit}, entre ${formatValue(band.low, decimals)} y ${formatValue(band.high, decimals)}`);
  }

  return `${parts.join('. ')}.`;
}
