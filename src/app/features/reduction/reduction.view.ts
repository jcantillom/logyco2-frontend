import {
  BaselineFigures,
  ConfidenceLevel,
  Initiative,
  Pathway,
  PathwayGranularity,
  PlanStatus,
  Progress,
  ReadinessWarning,
  ReductionPlan,
  TargetKind,
} from '../../domain/models/reduction';
import { formatDecimal } from '../../shared/ui/number-format';

/* ───────────── Medida del plan: absoluto (t CO₂) o intensidad (kg CO₂/t·km) ───────────── */

export interface Measure {
  readonly unit: string;
  /** Las cifras absolutas llegan en kg y se muestran en toneladas. */
  readonly divisor: number;
  readonly decimals: number;
}

export const ABSOLUTE_MEASURE: Measure = { unit: 't CO₂', divisor: 1000, decimals: 0 };
export const INTENSITY_MEASURE: Measure = { unit: 'kg CO₂/t·km', divisor: 1, decimals: 3 };

export const measureFor = (kind: TargetKind): Measure => (kind === 'INTENSITY_TKM' ? INTENSITY_MEASURE : ABSOLUTE_MEASURE);

/** Cifra ya dividida en la medida del plan: las absolutas pequeñas conservan un decimal («12,4»), las demás van al entero o a los decimales de la medida. */
export const numberFormatter =
  (measure: Measure) =>
  (shown: number): string =>
    formatDecimal(shown, measure.divisor > 1 && Math.abs(shown) < 100 ? 1 : measure.decimals);

/** «1.234 t CO₂»; sin dato, «Sin dato» (nunca cero). */
export function measureText(value: number | null | undefined, measure: Measure): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Sin dato';

  return `${numberFormatter(measure)(value / measure.divisor)} ${measure.unit}`;
}

/** Solo el número (para el conteo animado de las tarjetas). */
export const measureNumber = (value: number, measure: Measure): number => value / measure.divisor;

export function signedPct(pct: number | null | undefined, decimals = 1): string {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return 'Sin dato';

  const sign = pct > 0 ? '+' : pct < 0 ? '−' : '';

  return `${sign}${formatDecimal(Math.abs(pct), decimals)} %`;
}

export const pctText = (pct: number | null | undefined, decimals = 1): string => (pct === null || pct === undefined || !Number.isFinite(pct) ? 'Sin dato' : `${formatDecimal(pct, decimals)} %`);

/* ───────────── Textos del plan ───────────── */

export const TARGET_KIND_TEXT: Readonly<Record<TargetKind, string>> = { ABSOLUTE: 'Absoluto', INTENSITY_TKM: 'Intensidad' };
export const PLAN_STATUS_TEXT: Readonly<Record<PlanStatus, string>> = { DRAFT: 'Borrador', ACTIVE: 'Activo', ARCHIVED: 'Archivado' };
export const CONFIDENCE_TEXT: Readonly<Record<ConfidenceLevel, string>> = { HIGH: 'Alta', MEDIUM: 'Media', LOW: 'Baja' };

/** «−21 %» o, en una trayectoria por hitos (sin porcentaje), «por hitos». */
export function reductionText(plan: Pick<ReductionPlan, 'targetReductionPct'>): string {
  return plan.targetReductionPct === null ? 'por hitos' : `−${formatDecimal(plan.targetReductionPct, 1)} %`;
}

/** «Plan 2025-2030 · Absoluto −21 % · 2025 → 2030». */
export function planSubtitle(plan: Pick<ReductionPlan, 'name' | 'targetKind' | 'targetReductionPct' | 'baselineYear' | 'targetYear'>): string {
  return `${plan.name} · ${TARGET_KIND_TEXT[plan.targetKind]} ${reductionText(plan)} · ${plan.baselineYear} → ${plan.targetYear}`;
}

/** Tasa anual equivalente de la meta (reducción total ÷ años), el dato que se compara con las trayectorias de referencia. */
export function equivalentRatePct(plan: Pick<ReductionPlan, 'targetReductionPct' | 'baselineYear' | 'targetYear'>): number | null {
  const years = plan.targetYear - plan.baselineYear;

  return years > 0 && plan.targetReductionPct !== null ? plan.targetReductionPct / years : null;
}

/** Valor de la línea base en la medida del plan (kg o kg/t·km); `null` si no hay dato (p. ej. intensidad sin t·km). */
export function baselineValue(figures: Pick<BaselineFigures, 'kgCo2' | 'kgPerTkm'> | null | undefined, kind: TargetKind): number | null {
  if (!figures) return null;

  return kind === 'INTENSITY_TKM' ? figures.kgPerTkm : figures.kgCo2;
}

/** Meta del plan en la medida de la línea base: la reducción pedida sobre la base, o el último hito (valor absoluto del año meta) en una trayectoria por hitos. */
export function targetValue(base: number | null, plan: Pick<ReductionPlan, 'targetReductionPct' | 'milestones'>): number | null {
  if (plan.targetReductionPct === null) return plan.milestones.at(-1)?.targetValue ?? null;

  return base === null ? null : base * (1 - plan.targetReductionPct / 100);
}

/** Línea base hasta el último mes completo del seguimiento (misma ventana que el real a la fecha); solo para objetivos absolutos. */
export function baselineToDate(figures: Pick<BaselineFigures, 'monthly'> | null | undefined, completeMonths: number): number | null {
  if (!figures || completeMonths <= 0) return null;

  const months = figures.monthly.filter((m) => m.month <= completeMonths);

  return months.length === completeMonths ? months.reduce((sum, m) => sum + m.kgCo2, 0) : null;
}

/** Reducción lograda frente a la esperada a la fecha, en %: (base − real) ÷ (base − esperado). `null` si no hay base o la esperada aún no pide reducción. */
export function achievementPct(base: number | null, expected: number | null, actual: number | null): number | null {
  if (base === null || expected === null || actual === null) return null;

  const required = base - expected;

  return required > 0 ? ((base - actual) / required) * 100 : null;
}

/** Reducción observada del real a la fecha frente al mismo periodo de la línea base (%; negativa = bajó). Observada, no atribuida. */
export function observedChangePct(base: number | null, actual: number | null): number | null {
  return base === null || actual === null || base <= 0 ? null : ((actual - base) / base) * 100;
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const monthShort = (month: number): string => MONTHS[month - 1] ?? '';

/** «ene–oct» (o «ene» si es solo uno); vacío sin meses completos. */
export function monthsRange(completeMonths: number): string {
  if (completeMonths <= 0) return '';

  return completeMonths === 1 ? monthShort(1) : `${monthShort(1)}–${monthShort(Math.min(12, completeMonths))}`;
}

const LONG_DATE = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Bogota' });

export function dateText(iso: string | null | undefined): string {
  const date = iso ? new Date(iso) : null;

  return date && !Number.isNaN(date.getTime()) ? LONG_DATE.format(date) : '—';
}

/* ───────────── Calidad del dato: lo que el plan no puede ver ───────────── */

/** Desde este % de viajes con rendimiento de referencia, las medidas de eficiencia no se verán en el seguimiento. */
export const REFERENCE_BLIND_SPOT_PCT = 90;

export type NoteTone = 'warn' | 'info';

export interface QualityNote {
  readonly id: string;
  readonly tone: NoteTone;
  readonly text: string;
  /** Atajo a donde se resuelve (ruta de la app). */
  readonly link: { readonly label: string; readonly to: string } | null;
}

const VEHICLES_LINK = { label: 'Ir a Vehículos', to: '/vehiculos' };
const OPERATIONS_LINK = { label: 'Ir a Cargas', to: '/cargas' };
/** Atajo por código del aviso del servidor (`EFFICIENCY_BLIND_SPOT` es el de B6; `REFERENCE_ONLY` era del contrato D12 y se deja por compatibilidad); un código que no se conoce se muestra sin enlace. */
const WARNING_LINKS: Readonly<Record<string, { label: string; to: string }>> = {
  REFERENCE_ONLY: VEHICLES_LINK,
  EFFICIENCY_BLIND_SPOT: VEHICLES_LINK,
  PENDING_TRIPS: OPERATIONS_LINK,
  BLOCKED_TRIPS: OPERATIONS_LINK,
};
/** Destino sugerido por el propio servidor (`cta`) cuando el código no tiene atajo propio. */
const CTA_LINKS: Readonly<Record<string, { label: string; to: string }>> = { vehicles: VEHICLES_LINK, operations: OPERATIONS_LINK };

export function readinessNote(warning: ReadinessWarning): QualityNote {
  return { id: `w-${warning.code}`, tone: 'warn', text: warning.message, link: WARNING_LINKS[warning.code] ?? (warning.cta ? CTA_LINKS[warning.cta] : undefined) ?? null };
}

/**
 * Avisos de honestidad del dato de la línea base (S5): punto ciego de eficiencia cuando casi todo el consumo es de referencia y cobertura incompleta
 * (viajes por completar). Todo sale de las cifras de la línea base; nunca de valores fijos.
 */
export function qualityNotes(figures: Pick<BaselineFigures, 'byOrigin' | 'coveragePct'>, pendingTrips: number | null, minCoveragePct: number | null): QualityNote[] {
  const notes: QualityNote[] = [];
  const reference = figures.byOrigin.referenceEstimated.pct;

  if (reference !== null && reference >= REFERENCE_BLIND_SPOT_PCT) {
    notes.push({
      id: 'reference-only',
      tone: 'warn',
      text: `El ${formatDecimal(reference, 1)} % de tus viajes usa rendimiento de referencia: las medidas de eficiencia (conducción eficiente, neumáticos, aerodinámica, renovación) no se verán en el seguimiento hasta que haya rendimiento declarado o medido.`,
      link: { label: 'Ir a Vehículos', to: '/vehiculos' },
    });
  }

  const coverage = figures.coveragePct;

  if (coverage !== null && (pendingTrips ?? 0) > 0) {
    const below = minCoveragePct !== null && coverage < minCoveragePct;

    notes.push({
      id: 'coverage',
      tone: below ? 'warn' : 'info',
      text: `Solo el ${formatDecimal(coverage, 1)} % de tus viajes está calculado; faltan ${formatDecimal(pendingTrips ?? 0, 0)} por completar${below ? ': con esa cobertura el estado no es confiable' : ''}.`,
      link: null,
    });
  }

  return notes;
}

/* ───────────── Alertas y próximos pasos del Resumen ───────────── */

/** Iniciativas vivas (ni canceladas ni completadas) que nadie tiene a cargo. */
export function withoutOwner(initiatives: readonly Initiative[]): number {
  return initiatives.filter((i) => i.status !== 'CANCELLED' && i.status !== 'COMPLETED' && !i.ownerUserId && !i.ownerLabel).length;
}

export const staleEstimates = (initiatives: readonly Initiative[]): number => initiatives.filter((i) => i.status !== 'CANCELLED' && i.estimateStale).length;

const plural = (n: number, one: string, many: string): string => `${formatDecimal(n, 0)} ${n === 1 ? one : many}`;

/** Alertas del plan en orden de importancia: deriva de la línea base, avisos del servidor (o el punto ciego calculado), iniciativas sin responsable o por reestimar. */
export function planAlerts(plan: ReductionPlan, progress: Progress | null, initiatives: readonly Initiative[] | null): QualityNote[] {
  const notes: QualityNote[] = [];
  const drift = progress?.drift ?? plan.drift;

  if (drift?.aboveThreshold) {
    const causes = drift.probableCauses.length > 0 ? ` Causa probable: ${drift.probableCauses.join('; ').toLowerCase()}.` : '';

    notes.push({ id: 'drift', tone: 'warn', text: `Tu línea base cambió ${formatDecimal(Math.abs(drift.driftPct), 1)} % frente a la congelada.${causes} Un administrador puede recalcularla.`, link: null });
  }

  const server = progress?.readinessWarnings ?? [];

  if (server.length > 0) notes.push(...server.map(readinessNote));
  else if (plan.baseline) notes.push(...qualityNotes(plan.baseline, null, plan.minCoveragePct));

  if (initiatives) {
    if (initiatives.filter((i) => i.status !== 'CANCELLED').length === 0) {
      notes.push({ id: 'no-initiatives', tone: 'info', text: 'Aún no tienes iniciativas: sin ellas el plan no tiene cómo llegar a la meta.', link: null });
    } else {
      const orphans = withoutOwner(initiatives);
      const stale = staleEstimates(initiatives);

      if (orphans > 0) notes.push({ id: 'owner', tone: 'info', text: `${plural(orphans, 'iniciativa sin responsable', 'iniciativas sin responsable')}.`, link: null });
      if (stale > 0) notes.push({ id: 'stale', tone: 'info', text: `${plural(stale, 'estimación', 'estimaciones')} por actualizar: la línea base cambió después de calcularla.`, link: null });
    }
  }

  return notes;
}

/* ───────────── Trayectoria: series para el gráfico ───────────── */

export type ChartGranularity = PathwayGranularity | 'quarter';

export const GRANULARITY_TEXT: Readonly<Record<ChartGranularity, string>> = { month: 'Mensual', quarter: 'Trimestral', year: 'Anual' };

export interface PathwaySeries {
  readonly periods: readonly string[];
  readonly labels: readonly string[];
  readonly baseline: number | null;
  readonly target: readonly (number | null)[];
  readonly planned: readonly (number | null)[];
  readonly actual: readonly (number | null)[];
}

const sumOrNull = (values: readonly (number | null)[]): number | null => (values.length > 0 && values.every((v) => v !== null) ? (values as number[]).reduce((a, b) => a + b, 0) : null);

/**
 * Agrupa los puntos mensuales en trimestres: un trimestre solo tiene valor si sus tres meses lo tienen (nunca se completa a ciegas).
 * Solo para series de kg, que se pueden sumar; una intensidad no (el servidor la pondera por t·km), por eso `quarterAvailable` la excluye.
 */
export function toQuarters(points: Pathway['points']): Pathway['points'] {
  const groups = new Map<string, Pathway['points'][number][]>();

  for (const point of points) {
    const [year, month] = point.period.split('-');
    const quarter = Math.ceil(Number(month) / 3);

    if (!year || !Number.isInteger(quarter) || quarter < 1) continue;

    groups.set(`${year}-T${quarter}`, [...(groups.get(`${year}-T${quarter}`) ?? []), point]);
  }

  return Array.from(groups, ([period, rows]) => ({
    period,
    baseline: rows.length === 3 ? sumOrNull(rows.map((r) => r.baseline)) : null,
    target: rows.length === 3 ? sumOrNull(rows.map((r) => r.target)) : null,
    planned: rows.length === 3 ? sumOrNull(rows.map((r) => r.planned)) : null,
    actual: rows.length === 3 && rows.every((r) => !r.partial) ? sumOrNull(rows.map((r) => r.actual)) : null,
    partial: rows.some((r) => r.partial),
  }));
}

/** El trimestre se calcula sumando meses: solo vale para emisiones absolutas. */
export const quarterAvailable = (kind: TargetKind): boolean => kind === 'ABSOLUTE';

export function periodLabel(period: string): string {
  const monthly = /^(\d{4})-(\d{2})$/.exec(period);

  if (monthly) return `${monthShort(Number(monthly[2]))} ${monthly[1].slice(2)}`;

  const quarterly = /^(\d{4})-T(\d)$/.exec(period);

  return quarterly ? `T${quarterly[2]} ${quarterly[1].slice(2)}` : period;
}

/** Series alineadas con las etiquetas, ya en la medida del plan. `baseline` es la línea plana de la base (primer valor con dato). */
export function pathwaySeries(pathway: Pathway, granularity: ChartGranularity, measure: Measure): PathwaySeries {
  const points = granularity === 'quarter' ? toQuarters(pathway.points) : pathway.points;
  const scale = (v: number | null): number | null => (v === null ? null : v / measure.divisor);
  const firstBase = points.find((p) => p.baseline !== null)?.baseline ?? null;

  return {
    periods: points.map((p) => p.period),
    labels: points.map((p) => periodLabel(p.period)),
    baseline: scale(firstBase === null || granularity !== 'year' ? null : firstBase),
    target: points.map((p) => scale(p.target)),
    planned: points.map((p) => scale(p.planned)),
    actual: points.map((p) => scale(p.actual)),
  };
}

/** Índice del período que contiene la fecha de corte del servidor (`as_of`); sin fecha o fuera del rango, `null` (sin marcador «Hoy»). */
export function todayIndex(periods: readonly string[], asOf: string | null | undefined): number | null {
  const match = asOf ? /^(\d{4})-(\d{2})/.exec(asOf) : null;

  if (!match) return null;

  const year = match[1];
  const month = Number(match[2]);
  const quarter = Math.ceil(month / 3);
  const keys = [`${year}-${match[2]}`, `${year}-T${quarter}`, year];
  const index = periods.findIndex((p) => keys.includes(p));

  return index >= 0 ? index : null;
}

/** Proyección al cierre del año de seguimiento (anual): el punto del año de seguimiento con la cifra del servidor, anclado en el último real. */
export function projectionSeries(periods: readonly string[], actual: readonly (number | null)[], progress: Progress | null, measure: Measure): ({ low: number; mid: number; high: number } | null)[] {
  const out: ({ low: number; mid: number; high: number } | null)[] = periods.map(() => null);

  if (!progress || progress.projectionYearEndKg === null || progress.status === 'INSUFFICIENT_DATA') return out;

  const at = periods.indexOf(String(progress.trackingYear));

  if (at < 0) return out;

  const mid = progress.projectionYearEndKg / measure.divisor;
  const anchor = actual.slice(0, at).reduce<number>((found, v, i) => (v !== null ? i : found), -1);

  out[at] = { low: mid, mid, high: mid };
  if (anchor >= 0 && actual[anchor] !== null) out[anchor] = { low: actual[anchor]!, mid: actual[anchor]!, high: actual[anchor]! };

  return out;
}

/** Índices de la meta que son hitos: los años de los hitos propios del plan (solo trayectoria personalizada). */
export function milestoneIndexes(periods: readonly string[], plan: Pick<ReductionPlan, 'milestones' | 'pathwayKind'>): number[] {
  if (plan.pathwayKind !== 'CUSTOM') return [];

  return plan.milestones.map((m) => periods.indexOf(String(m.year))).filter((i) => i >= 0);
}

/** Próximo hito anual de la meta después del período actual: el año siguiente al de seguimiento (o al primero con meta si no hay seguimiento). */
export function nextMilestone(pathway: Pathway | null, trackingYear: number | null): { readonly year: number; readonly value: number } | null {
  if (!pathway || pathway.granularity !== 'year') return null;

  for (const point of pathway.points) {
    const year = Number(point.period);

    if (Number.isInteger(year) && point.target !== null && (trackingYear === null || year > trackingYear)) return { year, value: point.target };
  }

  return null;
}

/* ───────────── Filas de la tabla de datos ───────────── */

export interface PathwayRow {
  readonly label: string;
  readonly target: number | null;
  readonly planned: number | null;
  readonly actual: number | null;
  /** (real − meta) ÷ meta en %; `null` si falta alguno. */
  readonly gapPct: number | null;
}

export function pathwayRows(series: PathwaySeries): PathwayRow[] {
  return series.labels.map((label, i) => {
    const target = series.target[i];
    const actual = series.actual[i];

    return { label, target, planned: series.planned[i], actual, gapPct: target !== null && actual !== null && target !== 0 ? ((actual - target) / target) * 100 : null };
  });
}

/* ───────────── Alto del marco (sin scroll) ───────────── */

export type FrameTier = 'compact' | 'normal' | 'tall';

/** Por debajo (≈ ventana de 700 px) la pantalla se compacta; desde arriba (≈ 1000 px) usa el alto con más contenido real. */
export const COMPACT_BELOW_PX = 640;
export const TALL_FROM_PX = 820;
/** Alto del área de contenido cuando no se puede medir: ventana menos menú superior y márgenes (706 px a 800 px). */
const CHROME_PX = 94;
const FALLBACK_PX = 706;

/**
 * Alto útil del marco. Con una medida real del marco se usa tal cual; si no es un número (host sin layout, `ResizeObserver` ausente) se parte del alto de la
 * ventana, y sin ninguno de los dos queda el de 1280×800.
 */
export function frameHeight(measured: unknown, viewport: unknown): number {
  if (typeof measured === 'number' && Number.isFinite(measured) && measured > 0) return measured;

  if (typeof viewport === 'number' && Number.isFinite(viewport) && viewport > CHROME_PX) return viewport - CHROME_PX;

  return FALLBACK_PX;
}

export const frameTier = (height: number): FrameTier => (height < COMPACT_BELOW_PX ? 'compact' : height >= TALL_FROM_PX ? 'tall' : 'normal');

/** Cuántas alertas caben según el alto. */
export const ALERT_LIMIT: Readonly<Record<FrameTier, number>> = { compact: 1, normal: 2, tall: 4 };
/** Filas de la tabla de datos según el alto. */
export const TABLE_ROWS: Readonly<Record<FrameTier, number>> = { compact: 5, normal: 7, tall: 12 };
