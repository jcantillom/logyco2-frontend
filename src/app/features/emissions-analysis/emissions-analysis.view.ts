import { AnalysisFinding, AnalysisRow, CompareMode, ContributorDimension, EmissionsAnalysis, FindingSeverity } from '../../domain/models/emissions-analysis';
import { scopeRows } from '../../shared/ui/scope/scope.view';
import { compactPeriodText } from '../my-emissions/my-emissions.view';

/** Lógica pura de «Análisis de emisiones» (sin Angular): formatos es-CO, deltas, comparación en palabras, hallazgos y niveles de ajuste al alto. */

const T1 = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const INT = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
const DEC2 = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Toneladas con un decimal («2.847,3»); el servidor entrega kg. */
export const tonnesText = (kg: number): string => T1.format(kg / 1000);
export const kgText = (kg: number): string => INT.format(Math.round(kg));
export const pctText = (pct: number | null): string => (pct === null ? '—' : `${T1.format(pct)} %`);
export const countText = (n: number): string => INT.format(Math.round(n));
export const kgPerKmText = (value: number | null): string => (value === null ? '—' : DEC2.format(value));

/** Unidad visible: la plataforma calcula CO₂ TTW, no CO₂e. */
export const UNIT_T = 't CO₂';
export const UNIT_KG = 'kg CO₂';

// ---------------------------------------------------------------------------------------------------------------------------------------------------------
// Variación frente a la comparación
// ---------------------------------------------------------------------------------------------------------------------------------------------------------

export type DeltaDirection = 'up' | 'down' | 'flat';

export interface DeltaView {
  readonly direction: DeltaDirection;
  /** «+4,8 %», «−2,1 %» o «0,0 %». */
  readonly text: string;
  /** Flecha como texto (la dirección no depende del color). */
  readonly arrow: '▲' | '▼' | '▬';
  /** Lectura para lector de pantalla y `title`. */
  readonly label: string;
}

/**
 * Variación porcentual con flecha Y texto. Subir NO es «bueno»: el tono es de atención (ámbar/terracota) y bajar usa el tono de acento; el color nunca va solo.
 * `null` (sin comparación o fila nueva) no produce nada: no se inventa un 0.
 */
export function deltaView(pct: number | null | undefined): DeltaView | null {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return null;

  const rounded = Math.round(pct * 10) / 10;
  const abs = T1.format(Math.abs(rounded));

  if (rounded === 0) return { direction: 'flat', text: '0,0 %', arrow: '▬', label: 'Sin cambio frente a la comparación' };

  return rounded > 0
    ? { direction: 'up', text: `+${abs} %`, arrow: '▲', label: `Subió ${abs} % frente a la comparación` }
    : { direction: 'down', text: `−${abs} %`, arrow: '▼', label: `Bajó ${abs} % frente a la comparación` };
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------
// Comparación en palabras
// ---------------------------------------------------------------------------------------------------------------------------------------------------------

export const COMPARE_OPTIONS: readonly { readonly id: CompareMode; readonly label: string }[] = [
  { id: 'previous', label: 'Periodo anterior' },
  { id: 'year_ago', label: 'Mismo periodo del año anterior' },
  { id: 'custom', label: 'Personalizado' },
  { id: 'none', label: 'Sin comparación' },
];

export const DEFAULT_COMPARE: CompareMode = 'previous';

export interface ComparisonView {
  /** `true` con comparación disponible. */
  readonly available: boolean;
  /** «vs. 3 oct – 31 dic 2024» o el motivo del servidor. */
  readonly text: string;
}

/** La comparación RESUELTA por el servidor en palabras; si no está disponible, su motivo (nunca un periodo inventado). */
export function comparisonView(analysis: EmissionsAnalysis | null): ComparisonView | null {
  if (!analysis) return null;

  const c = analysis.comparison;

  if (c.mode === 'none') return { available: false, text: 'Sin comparación' };
  if (c.available && c.period) return { available: true, text: `vs. ${compactPeriodText(c.period)}` };

  return { available: false, text: c.reason ?? 'No hay un periodo comparable.' };
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------
// Filas y color
// ---------------------------------------------------------------------------------------------------------------------------------------------------------

/**
 * Rampa de una sola tonalidad (terracota de marca, de la más oscura a la más clara) para las porciones ordenadas por tamaño; «Otras» en gris. Solo tokens: sigue la
 * paleta activa y el tema oscuro. El color refuerza el orden; la identidad la lleva siempre el nombre en la tabla.
 */
export const SLICE_COLORS: readonly string[] = [
  'var(--c-primary-700)',
  'var(--c-primary)',
  'color-mix(in srgb, var(--c-primary) 66%, var(--c-sf))',
  'color-mix(in srgb, var(--c-primary) 44%, var(--c-sf))',
  'color-mix(in srgb, var(--c-primary) 28%, var(--c-sf))',
  'color-mix(in srgb, var(--c-primary) 18%, var(--c-sf))',
];
export const OTHER_COLOR = 'color-mix(in srgb, var(--c-gray) 38%, var(--c-sf))';

export const sliceColor = (index: number, isOther: boolean): string => (isOther ? OTHER_COLOR : SLICE_COLORS[Math.min(index, SLICE_COLORS.length - 1)]);

export interface BreakdownRowView {
  readonly key: string;
  readonly name: string;
  readonly title: string;
  readonly kg: number;
  readonly tonnes: string;
  readonly share: number;
  readonly shareText: string;
  readonly color: string;
  readonly isOther: boolean;
  /** Código del catálogo (configuración) o `null`. */
  readonly code: string | null;
  /** Texto del globo: «C3S3 · Tractocamión», «Bogotá, D.C. → Medellín» u «Otras». */
  readonly label: string;
  /** Variación frente a la comparación (`null`: sin comparación o fila nueva). */
  readonly deltaPct: number | null;
}

/** Nombre corto cuando el catálogo lo da; el nombre completo va en el `title`. */
export const rowLabel = (row: AnalysisRow): string => row.shortName ?? row.name;

export type BreakdownView = 'configuration' | 'route' | 'scope';

/**
 * Filas de la dona y su tabla: por configuración (con «Otras» del servidor) o por ruta (las del servidor, más «Otras rutas» y «Sin ruta identificada» si existen).
 * Sin números inventados: cada fila sale del servidor; `limit` solo recorta lo que se muestra (lo recortado se agrupa en «Otras» sumando kg reales).
 */
export function breakdownRows(analysis: EmissionsAnalysis, view: BreakdownView, limit: number): readonly BreakdownRowView[] {
  if (view === 'scope') return scopeBreakdownRows(analysis);

  const source: AnalysisRow[] =
    view === 'configuration'
      ? [...analysis.byConfiguration]
      : [
          ...analysis.byRoute.rows,
          ...(analysis.byRoute.others ? [restRow('OTHERS', analysis.byRoute.others.count > 0 ? `Otras rutas (${INT.format(analysis.byRoute.others.count)})` : 'Otras rutas', analysis.byRoute.others)] : []),
          ...(analysis.byRoute.unassigned ? [restRow('UNASSIGNED', 'Sin ruta identificada', analysis.byRoute.unassigned)] : []),
        ];
  const kept = source.filter((r) => !r.isOther);
  const others = source.filter((r) => r.isOther);
  const visible = kept.slice(0, Math.max(limit - 1, 1));
  const folded = [...kept.slice(visible.length), ...others];
  const rows: AnalysisRow[] =
    folded.length === 0
      ? visible
      : [...visible, folded.length === 1 ? folded[0] : { ...restRow('OTHERS', 'Otras', { count: 0, kgCo2: sum(folded, (r) => r.kgCo2), sharePct: sumPct(folded), trips: sum(folded, (r) => r.trips) }), isOther: true }];

  return rows.map((r, i) => {
    const other = r.isOther || r.key === 'OTHERS' || r.key === 'UNASSIGNED';

    return {
    key: r.key,
    name: rowLabel(r),
    title: r.name,
    kg: r.kgCo2,
    tonnes: tonnesText(r.kgCo2),
    share: r.sharePct ?? 0,
    shareText: pctText(r.sharePct),
    color: sliceColor(i, other),
    isOther: other,
    code: r.code,
    label: view === 'route' ? r.name.replace(' – ', ' → ') : r.code && !(r.shortName ?? r.name).includes(r.code) ? `${r.code} · ${r.shortName ?? r.name}` : (r.shortName ?? r.name),
    deltaPct: analysis.comparison.available ? r.deltaPct : null,
    };
  });
}

/** Por alcance GHG: las filas con emisiones o viajes, en el orden fijo (Alcance 1, Alcance 3 · categoría 4, sin clasificar), con el color de cada alcance y el % del servidor. Sin `by_scope` no hay filas. */
function scopeBreakdownRows(analysis: EmissionsAnalysis): readonly BreakdownRowView[] {
  if (!analysis.byScope) return [];

  return scopeRows(analysis.byScope)
    .filter((r) => r.kg > 0 || r.trips > 0)
    .map((r) => ({
      key: r.scope,
      name: r.label,
      title: `${r.label}: ${r.hint}`,
      kg: r.kg,
      tonnes: tonnesText(r.kg),
      share: r.pct ?? 0,
      shareText: r.pctText,
      color: r.color,
      isOther: false,
      code: null,
      label: `${r.label} · ${r.hint}`,
      deltaPct: null,
    }));
}

const sum = <T>(items: readonly T[], pick: (item: T) => number): number => items.reduce((total, item) => total + pick(item), 0);
const sumPct = (rows: readonly AnalysisRow[]): number | null => (rows.some((r) => r.sharePct === null) ? null : Math.round(sum(rows, (r) => r.sharePct ?? 0) * 10) / 10);

function restRow(key: string, name: string, rest: { readonly count: number; readonly kgCo2: number; readonly sharePct: number | null; readonly trips: number }): AnalysisRow {
  return { key, name, shortName: null, kgCo2: rest.kgCo2, sharePct: rest.sharePct, trips: rest.trips, distanceKm: null, kgPerKm: null, comparisonKgCo2: null, deltaKgCo2: null, deltaPct: null, isOther: false, code: null, originCode: null, destinationCode: null, intramunicipal: false };
}

/** Texto «Representa el 82,6 % del total» (o `null` sin participación). */
export const shareSentence = (pct: number | null, scope: 'total' | 'period'): string | null =>
  pct === null ? null : scope === 'total' ? `Representa el ${T1.format(pct)} % del total` : `Concentra el ${T1.format(pct)} % de las emisiones del periodo`;

export const DIMENSIONS: readonly { readonly id: ContributorDimension; readonly label: string }[] = [
  { id: 'route', label: 'Ruta' },
  { id: 'configuration', label: 'Configuración' },
  { id: 'fuel', label: 'Combustible' },
];

// ---------------------------------------------------------------------------------------------------------------------------------------------------------
// Hallazgos
// ---------------------------------------------------------------------------------------------------------------------------------------------------------

/** Cuántos hallazgos se muestran como máximo (los primeros por prioridad del servidor). */
export const MAX_FINDINGS = 4;

const SEVERITY_ORDER: Readonly<Record<FindingSeverity, number>> = { critical: 0, warning: 1, info: 2 };

/** Los primeros `limit` hallazgos del servidor, ordenados por severidad y prioridad (el servidor ya los entrega así; se reafirma para no depender del orden). */
export const topFindings = (findings: readonly AnalysisFinding[], limit: number = MAX_FINDINGS): readonly AnalysisFinding[] =>
  [...findings].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.priority - b.priority).slice(0, Math.max(limit, 0));

export const SEVERITY_TEXT: Readonly<Record<FindingSeverity, string>> = { critical: 'Crítico', warning: 'Atención', info: 'Información' };

export interface CtaTarget {
  readonly label: string;
  readonly path: string;
  readonly queryParams: Readonly<Record<string, string>>;
}

export interface CtaContext {
  readonly period: { readonly from: string | null; readonly to: string | null };
  /** La persona puede cargar información (`imports:create`). */
  readonly canImport: boolean;
}

/**
 * Destino del botón de un hallazgo según el tipo de acción del servidor. Lo desconocido no lleva botón. Solo se pasan parámetros que la pantalla destino entiende
 * (Viajes acepta `from`/`to`/`view`; no filtra por ruta ni configuración, por eso no se envían).
 */
export function ctaTarget(finding: AnalysisFinding, ctx: CtaContext): CtaTarget | null {
  const dates: Record<string, string> = ctx.period.from && ctx.period.to ? { from: ctx.period.from, to: ctx.period.to } : {};

  switch (finding.ctaKind) {
    case 'route':
      return { label: 'Ver viajes de la ruta', path: '/operaciones', queryParams: dates };
    case 'configuration':
      return { label: 'Ver vehículos', path: '/vehiculos', queryParams: {} };
    case 'vehicles':
      return { label: 'Ver vehículos', path: '/vehiculos', queryParams: {} };
    case 'efficiency':
      return { label: 'Declarar rendimientos', path: '/vehiculos', queryParams: {} };
    case 'loads':
      return ctx.canImport ? { label: 'Completar datos', path: '/cargas', queryParams: {} } : { label: 'Ver pendientes', path: '/operaciones', queryParams: { view: 'pending', ...dates } };
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------
// Calidad del dato
// ---------------------------------------------------------------------------------------------------------------------------------------------------------

export interface OriginGroupView {
  readonly id: 'measured' | 'declared' | 'estimated';
  readonly label: string;
  readonly pct: number | null;
  readonly text: string;
}

/** Los tres grupos de origen del dato con su % real (medido · declarado · estimado por referencia); sin dato, «—». */
export function originGroups(analysis: EmissionsAnalysis): readonly OriginGroupView[] {
  const o = analysis.quality.origin;

  return [
    { id: 'measured', label: 'con datos medidos', pct: o.measuredPct, text: pctText(o.measuredPct) },
    { id: 'declared', label: 'con datos declarados', pct: o.declaredPct, text: pctText(o.declaredPct) },
    { id: 'estimated', label: 'estimado por referencia', pct: o.estimatedPct, text: pctText(o.estimatedPct) },
  ];
}

/** Mensaje honesto de calidad: parte de lo que el servidor reporta, sin adjetivos que la plataforma no puede dar («alta», «verificada»). */
export function qualityMessage(analysis: EmissionsAnalysis): string {
  const { coverage, origin } = analysis.quality;
  const open = coverage.pendingTrips + coverage.blockedTrips;
  const parts: string[] = [];

  if (origin.estimatedPct !== null && origin.estimatedPct >= 50) parts.push(`El ${T1.format(origin.estimatedPct)} % de las emisiones se estima con rendimiento de referencia, no con consumo medido.`);
  else if (origin.measuredPct !== null && origin.measuredPct > 0) parts.push(`El ${T1.format(origin.measuredPct)} % de las emisiones sale de datos medidos.`);

  if (open > 0) parts.push(`${INT.format(open)} ${open === 1 ? 'viaje' : 'viajes'} sin calcular.`);

  return parts.length ? parts.join(' ') : 'Sin avisos de calidad para estos filtros.';
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------
// Ajuste al alto (sin scroll)
// ---------------------------------------------------------------------------------------------------------------------------------------------------------

export type AnalysisTier = 'compact' | 'normal' | 'tall';

/** Por debajo (≈ ventana de 800 px: 706 px útiles) la pantalla se compacta; desde arriba (≈ 1000 px) usa el alto con más filas y hallazgos más descriptivos. */
export const COMPACT_BELOW_PX = 760;
export const TALL_FROM_PX = 900;

export const analysisTier = (height: number): AnalysisTier => (height < COMPACT_BELOW_PX ? 'compact' : height >= TALL_FROM_PX ? 'tall' : 'normal');

/** Filas de la tabla de configuración/ruta (incluida «Otras»), de «Top contribuyentes» y de la lista de hallazgos según el nivel. */
export const BREAKDOWN_ROWS: Readonly<Record<AnalysisTier, number>> = { compact: 5, normal: 6, tall: 8 };
export const CONTRIBUTOR_ROWS: Readonly<Record<AnalysisTier, number>> = { compact: 5, normal: 6, tall: 8 };
export const FINDINGS_SHOWN: Readonly<Record<AnalysisTier, number>> = { compact: 4, normal: 4, tall: 4 };

// ---------------------------------------------------------------------------------------------------------------------------------------------------------
// Dona
// ---------------------------------------------------------------------------------------------------------------------------------------------------------

export const DONUT_RADIUS = 40;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;
/** Hueco entre porciones (unidades de arco): se ve como un borde fino del color de la tarjeta. */
const DONUT_GAP = 1.4;

export interface DonutArc {
  readonly key: string;
  /** Punto medio del arco como fracción (0–1) de la vuelta, desde las 12 en punto en sentido horario. */
  readonly mid: number;
  readonly color: string;
  readonly dash: string;
  readonly offset: number;
}

/** Arcos de la dona proporcionales a los kg reales de cada fila (no a porcentajes redondeados); sin kg positivos, ninguno. */
export function donutArcs(rows: readonly BreakdownRowView[]): readonly DonutArc[] {
  const total = rows.reduce((sum, r) => sum + Math.max(r.kg, 0), 0);

  if (total <= 0) return [];

  let offset = 0;

  return rows
    .filter((r) => r.kg > 0)
    .map((r) => {
      const length = (r.kg / total) * DONUT_CIRCUMFERENCE;
      const arc = { key: r.key, mid: (offset + length / 2) / DONUT_CIRCUMFERENCE, color: r.color, dash: `${Math.max(length - DONUT_GAP, 0.01)} ${DONUT_CIRCUMFERENCE}`, offset: -offset };

      offset += length;

      return arc;
    });
}

/** Tamaño de letra del total en el hueco de la dona (unidades del viewBox): el normal y, si la cifra es larga, el que cabe. */
export const donutTotalSize = (text: string): number => Math.min(17, 54 / (0.62 * Math.max(text.length, 1)));

// ---------------------------------------------------------------------------------------------------------------------------------------------------------
// Metodología
// ---------------------------------------------------------------------------------------------------------------------------------------------------------

/** Línea de metodología con lo que el servidor reporta: alcance, origen real del dato y fuentes de los factores de emisión. Nada se escribe a mano. */
export function methodologyLine(analysis: EmissionsAnalysis): string {
  const m = analysis.methodology;
  const o = analysis.quality.origin;
  const origin = [`${pctText(o.measuredPct)} medidos`, `${pctText(o.declaredPct)} declarados por la empresa`, `${pctText(o.estimatedPct)} estimados por referencias técnicas`].join(', ');
  const sources = [...new Set(m.factorSources.map((s) => (s.referenceYear ? `${s.sourceName} ${s.referenceYear}` : s.sourceName)))];
  const parts = [`Alcance: ${m.scope}. Emisiones en ${m.unit}.`, `Origen del dato por emisiones: ${origin}.`];

  if (sources.length > 0) parts.push(`Factores de emisión: ${sources.join('; ')}.`);

  return parts.join(' ');
}

/** Alto fijo de una fila de lista (px) por nivel: las filas se dimensionan con él para poder decir cuántas caben. */
export const ROW_PX: Readonly<Record<AnalysisTier, number>> = { compact: 21, normal: 25, tall: 30 };
export const MIN_ROWS = 3;
export const MAX_ROWS = 10;

/**
 * Cuántas filas de `rowPx` caben en un cuerpo de `bodyHeight` px con `headerPx` de encabezado; sin medida, el valor de respaldo por nivel. Acotado entre
 * `MIN_ROWS` y `MAX_ROWS` (lo que sobra se agrupa en «Otras»: nunca se pierde).
 */
export function rowCapacity(bodyHeight: number | null, rowPx: number, headerPx: number, fallback: number): number {
  if (bodyHeight === null || !Number.isFinite(bodyHeight) || bodyHeight <= 0) return fallback;

  return Math.min(Math.max(Math.floor((bodyHeight - headerPx) / rowPx), MIN_ROWS), MAX_ROWS);
}
