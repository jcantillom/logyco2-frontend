import { AppliedFactor, ConfigurationIntensity, DistanceBasis, FuelIntensity, IntensityComparison, IntensityIndicator, IntensityKey, IntensityReport } from '../../domain/models/my-emissions';
import { formatPct } from '../../shared/ui/footprint.format';
import { MAX_COMPARISON_COVERAGE_GAP_PTS, MIN_INTENSITY_COVERAGE_PCT, TOP_BREAKDOWN_ROWS } from './my-emissions.constants';

const nf = (min: number, max: number): Intl.NumberFormat => new Intl.NumberFormat('es-CO', { minimumFractionDigits: min, maximumFractionDigits: max });
const INT = nf(0, 0);
const DEC2F = nf(2, 2);

export const countText = (n: number): string => INT.format(Math.round(n));
/** kg CO₂/km de una fila de desglose con dos decimales; `—` si no hay (p. ej. «Otras»). */
export const kgPerKmText = (value: number | null): string => (value === null ? '—' : DEC2F.format(value));
export const tripsLabel = (n: number): string => `${INT.format(n)} ${n === 1 ? 'viaje' : 'viajes'}`;
export const percentText = (pct: number | null): string => (pct === null ? '—' : `${formatPct(pct)} %`);

/** Cifra de una intensidad con los decimales que su magnitud necesita para leerse («525», «1,23», «0,0321»). El valor llega calculado del servidor; aquí solo se le da formato. */
export function intensityText(value: number): string {
  const abs = Math.abs(value);

  if (abs >= 100) return nf(0, 1).format(value);
  if (abs >= 10) return nf(0, 2).format(value);
  if (abs >= 1) return nf(2, 2).format(value);

  return nf(2, 4).format(value);
}

/** Valor del factor tal como lo guardó el viaje (decimal exacto): solo cambia el separador decimal a la coma es-CO, sin tocar ninguna cifra. */
export const factorValueText = (value: string): string => value.replace('.', ',');

/** Texto de un periodo ISO («1 ene 2026 – 31 dic 2026»); sin fechas, «Todo el historial». */
export function periodText(period: { readonly from: string | null; readonly to: string | null }): string {
  if (!period.from || !period.to) return 'Todo el historial';

  const day = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const fmt = (iso: string): string => day.format(new Date(`${iso}T00:00:00Z`)).replace(/\./g, '').replace(/ de /g, ' ');

  return `${fmt(period.from)} – ${fmt(period.to)}`;
}

/** Fila de un desglose (combustible o configuración) lista para dibujar. `kgPerKm` es `null` en «Otras»: agrupa viajes con y sin distancia y no hay un cociente honesto. */
export interface BreakdownRow {
  readonly key: string;
  readonly label: string;
  readonly detail: string | null;
  readonly kgCo2: number;
  readonly pct: number | null;
  readonly trips: number;
  readonly kgPerKm: number | null;
  readonly other: boolean;
}

/** Las `top` filas de mayor emisión y, si sobran más de una, una fila «Otras» que las suma (con 7 filas se muestran todas: «Otras» con un solo elemento no resume nada). */
export function topWithOthers(rows: readonly BreakdownRow[], top = TOP_BREAKDOWN_ROWS): readonly BreakdownRow[] {
  const sorted = [...rows].sort((a, b) => b.kgCo2 - a.kgCo2);

  if (sorted.length <= top + 1) return sorted;

  const rest = sorted.slice(top);
  const pcts = rest.map((r) => r.pct);
  const other: BreakdownRow = {
    key: 'others',
    label: 'Otras',
    detail: `${rest.length} más`,
    kgCo2: rest.reduce((sum, r) => sum + r.kgCo2, 0),
    pct: pcts.every((p) => p !== null) ? Math.round(pcts.reduce((sum, p) => sum + (p as number), 0) * 10) / 10 : null,
    trips: rest.reduce((sum, r) => sum + r.trips, 0),
    kgPerKm: null,
    other: true,
  };

  return [...sorted.slice(0, top), other];
}

const fuelRow = (f: FuelIntensity): BreakdownRow => ({ key: f.fuelCode, label: f.name, detail: null, kgCo2: f.kgCo2, pct: f.pct, trips: f.trips, kgPerKm: f.kgPerKm, other: false });

const configurationRow = (c: ConfigurationIntensity): BreakdownRow => ({
  key: c.configurationCode ?? 'none',
  label: c.configurationCode === null ? 'Sin configuración' : c.shortName || c.name,
  detail: c.configurationCode,
  kgCo2: c.kgCo2,
  pct: c.pct,
  trips: c.trips,
  kgPerKm: c.kgPerKm,
  other: false,
});

export const fuelRows = (report: IntensityReport, top = TOP_BREAKDOWN_ROWS): readonly BreakdownRow[] => topWithOthers(report.byFuel.map(fuelRow), top);
export const configurationRows = (report: IntensityReport, top = TOP_BREAKDOWN_ROWS): readonly BreakdownRow[] => topWithOthers(report.byConfiguration.map(configurationRow), top);

export const INSUFFICIENT_COVERAGE_TEXT = `Cobertura de distancia insuficiente (<${MIN_INTENSITY_COVERAGE_PCT} %)`;

const INDICATOR_LABELS: Readonly<Record<IntensityKey, { readonly title: string; readonly definitionKey: string }>> = {
  perKm: { title: 'kg CO₂ por km', definitionKey: 'per_km' },
  perTrip: { title: 'kg CO₂ por viaje', definitionKey: 'per_trip' },
  perTonneKm: { title: 'kg CO₂ por t·km', definitionKey: 'per_tonne_km' },
};

export const INTENSITY_KEYS: readonly IntensityKey[] = ['perKm', 'perTrip', 'perTonneKm'];

/** Estado de un indicador: con valor, sin valor del servidor (`none`, con su motivo) o con valor pero cobertura bajo el mínimo (`insufficient`, nunca se muestra la cifra). */
export type IndicatorState = 'value' | 'none' | 'insufficient';

export interface IndicatorView {
  readonly key: IntensityKey;
  readonly title: string;
  readonly unit: string;
  readonly state: IndicatorState;
  readonly valueText: string | null;
  /** Motivo en español: el del servidor si no hay valor, o la regla de cobertura si es insuficiente. */
  readonly note: string | null;
  /** «9 viajes · 90,0 % de los viajes · 91,5 % de los kg»: cuántos califican, siempre visible. */
  readonly qualifying: string;
  /** % de los viajes contabilizados que califican (para la barra fina) y su texto es-CO; `null` sin viajes. */
  readonly coveragePct: number | null;
  readonly coverageText: string;
  readonly definition: string | null;
}

/** Los indicadores por km y por t·km solo se muestran con cobertura ≥ mínimo; el de por viaje aplica a todo viaje contabilizado y no se limita. */
export function indicatorView(key: IntensityKey, indicator: IntensityIndicator, definitions: Readonly<Record<string, string>>): IndicatorView {
  const labels = INDICATOR_LABELS[key];
  const coverage = indicator.qualifyingTripsPct;
  const limited = key !== 'perTrip';
  const state: IndicatorState = indicator.value === null ? 'none' : limited && (coverage ?? 0) < MIN_INTENSITY_COVERAGE_PCT ? 'insufficient' : 'value';
  const qualifying = `${tripsLabel(indicator.qualifyingTrips)} · ${percentText(coverage)} de los viajes · ${percentText(indicator.qualifyingKgPct)} de los kg`;

  return {
    key,
    title: labels.title,
    unit: indicator.unit,
    state,
    valueText: state === 'value' && indicator.value !== null ? intensityText(indicator.value) : null,
    note: state === 'none' ? (indicator.reason ?? 'No hay datos suficientes para calcularlo.') : state === 'insufficient' ? INSUFFICIENT_COVERAGE_TEXT : null,
    qualifying,
    coveragePct: coverage,
    coverageText: percentText(coverage),
    definition: definitions[labels.definitionKey] ?? null,
  };
}

export type ComparisonView =
  | { readonly shown: true; readonly previousText: string; readonly previousPeriod: string | null; readonly direction: 'down' | 'up' | 'flat'; readonly deltaText: string }
  | { readonly shown: false; readonly note: string };

const signed = (value: number, text: string): string => (value > 0 ? `+${text}` : value < 0 ? `−${text.replace('-', '')}` : text);

/**
 * Variación de kg CO₂/km contra el periodo anterior: solo si el servidor la da como comparable, el indicador actual se puede mostrar (cobertura suficiente) y la
 * cobertura de distancia de ambos periodos no difiere más de `MAX_COMPARISON_COVERAGE_GAP_PTS` puntos (si el servidor entrega la del anterior). Si no, una línea explica por qué se oculta.
 */
export function comparisonView(comparison: IntensityComparison, perKm: IntensityIndicator): ComparisonView {
  if (!comparison.available || comparison.previousKgPerKm === null || perKm.value === null) {
    return { shown: false, note: comparison.reason ?? 'No hay un periodo anterior comparable.' };
  }

  const current = perKm.qualifyingTripsPct ?? 0;

  if (current < MIN_INTENSITY_COVERAGE_PCT) return { shown: false, note: `No se compara con el periodo anterior: ${INSUFFICIENT_COVERAGE_TEXT.toLowerCase()}.` };

  if (comparison.previousCoveragePct !== null && Math.abs(current - comparison.previousCoveragePct) > MAX_COMPARISON_COVERAGE_GAP_PTS) {
    return {
      shown: false,
      note: `No se compara con el periodo anterior: la cobertura de distancia cambió más de ${MAX_COMPARISON_COVERAGE_GAP_PTS} puntos (${percentText(comparison.previousCoveragePct)} antes, ${percentText(current)} ahora).`,
    };
  }

  const delta = comparison.deltaPct ?? comparison.deltaAbs ?? 0;
  const deltaText = comparison.deltaPct !== null ? `${signed(comparison.deltaPct, formatPct(comparison.deltaPct))} %` : comparison.deltaAbs !== null ? `${signed(comparison.deltaAbs, intensityText(comparison.deltaAbs))} kg CO₂/km` : '—';

  return {
    shown: true,
    previousText: `${intensityText(comparison.previousKgPerKm)} kg CO₂/km`,
    previousPeriod: comparison.previousPeriod ? periodText(comparison.previousPeriod) : null,
    direction: delta < 0 ? 'down' : delta > 0 ? 'up' : 'flat',
    deltaText,
  };
}

/** Solo enlaces http(s): la URL de la fuente viene del servidor y no se enlaza si es de otro tipo. */
export const safeUrl = (url: string | null): string | null => (url && /^https?:\/\//i.test(url) ? url : null);

/** Dónde está el factor en su documento: «Tabla 6 · p. 41 · versión FECOC-2016-v1»; lo que el servidor no pudo confirmar no se escribe (`—` si no hay nada). */
export function factorLocation(factor: Pick<AppliedFactor, 'table' | 'page' | 'version'>): string {
  const parts = [factor.table, factor.page ? `p. ${factor.page}` : null, factor.version ? `versión ${factor.version}` : null].filter((p): p is string => !!p);

  return parts.length > 0 ? parts.join(' · ') : '—';
}

/** Combustibles con más de un valor de factor en el periodo (viajes hechos con valores o versiones distintas): se avisa, no se promedian. */
export function mixedFactorFuels(factors: readonly AppliedFactor[]): readonly string[] {
  const names = new Map<string, Set<string>>();

  for (const f of factors) names.set(f.fuelName, (names.get(f.fuelName) ?? new Set<string>()).add(f.value));

  return [...names].filter(([, values]) => values.size > 1).map(([name]) => name);
}

/** Frase de lo que más pesa en un reparto: «Diésel concentra el 99,3 % de tus emisiones.» (≥ 50 %) o «Diésel es lo que más aporta: 42,0 %.»; `null` sin filas o sin % del servidor. */
export function topShareText(rows: readonly BreakdownRow[]): string | null {
  const top = rows.find((r) => !r.other && r.pct !== null);

  if (!top || top.pct === null) return null;

  const name = top.detail ? `${top.label} ${top.detail}` : top.label;

  return top.pct >= 50 ? `${name} concentra el ${percentText(top.pct)} de tus emisiones.` : `${name} es lo que más aporta: ${percentText(top.pct)}.`;
}

/** Partes del total por debajo de las cuales una intensidad por km no es representativa (grupos de unos pocos viajes). */
const MIN_REPRESENTATIVE_SHARE_PCT = 1;

/** La fila de mayor kg CO₂/km entre las que pesan al menos el 1 %; `null` si hay menos de dos filas comparables (no hay nada que contrastar). */
export function highestIntensityText(rows: readonly BreakdownRow[]): string | null {
  const comparable = rows.filter((r) => !r.other && r.kgPerKm !== null && (r.pct ?? 0) >= MIN_REPRESENTATIVE_SHARE_PCT);

  if (comparable.length < 2) return null;

  const top = comparable.reduce((max, r) => ((r.kgPerKm as number) > (max.kgPerKm as number) ? r : max));

  return `Mayor intensidad: ${top.detail ? `${top.label} ${top.detail}` : top.label} · ${kgPerKmText(top.kgPerKm)} kg CO₂/km.`;
}

/** Quién fija la distancia; `null` si el servidor no lo clasifica (no se inventa «declarada» ni «calculada»). */
export function distanceBasisTag(basis: DistanceBasis): { readonly text: string; readonly title: string } | null {
  if (basis === 'DECLARED') return { text: 'declarada', title: 'La declara la empresa (en el archivo o en pantalla).' };

  return basis === 'COMPUTED' ? { text: 'calculada', title: 'La calcula la plataforma.' } : null;
}

/** Solo la ruta y el promedio por municipio son aproximaciones; una distancia declarada para el viaje no lo es. */
export const isApproximateDistance = (source: string): boolean => source === 'ROUTE' || source === 'USER_AVERAGE';

/** Rango del periodo para la tarjeta del encabezado: con el mismo año en los dos extremos se escribe una sola vez («2 ene – 31 dic 2025»); sin fechas, «Todo el historial». */
export function compactPeriodText(period: { readonly from: string | null; readonly to: string | null }): string {
  const full = periodText(period);

  if (!period.from || !period.to || period.from.slice(0, 4) !== period.to.slice(0, 4)) return full;

  const [start, end] = full.split(' – ');

  return `${start.replace(/ \d{4}$/, '')} – ${end}`;
}
