import { EvidenceKind, Initiative, InitiativeStatus, Lever, LeverCategory, ReductionPlan } from '../../domain/models/reduction';
import { AppError } from '../../core/errors/app-error';
import { formatDecimal } from '../../shared/ui/number-format';
import { FrameTier, REFERENCE_BLIND_SPOT_PCT, targetValue } from './reduction.view';

/* ───────────── Estados y transiciones ───────────── */

/** Columnas del tablero en el orden del avance; las canceladas se muestran solo si se piden. */
export const BOARD_STATUSES: readonly InitiativeStatus[] = ['IDEA', 'PLANNED', 'IN_PROGRESS', 'COMPLETED'];
export const ALL_STATUSES: readonly InitiativeStatus[] = [...BOARD_STATUSES, 'CANCELLED'];

export const INITIATIVE_STATUS_TEXT: Readonly<Record<InitiativeStatus, string>> = {
  IDEA: 'Idea',
  PLANNED: 'Planificada',
  IN_PROGRESS: 'En marcha',
  COMPLETED: 'Completada',
  CANCELLED: 'Cancelada',
};

/** Estados a los que se puede pasar desde cada uno; `COMPLETED` y `CANCELLED` son finales. */
export const NEXT_STATUSES: Readonly<Record<InitiativeStatus, readonly InitiativeStatus[]>> = {
  IDEA: ['PLANNED', 'CANCELLED'],
  PLANNED: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

/** El paso que avanza el tablero con un solo botón (el primero; cancelar pide un motivo y se hace en el detalle). */
export const forwardStatus = (status: InitiativeStatus): InitiativeStatus | null => NEXT_STATUSES[status].find((s) => s !== 'CANCELLED') ?? null;

export const isFinal = (status: InitiativeStatus): boolean => NEXT_STATUSES[status].length === 0;

export interface Permissions {
  readonly canManage: boolean;
  readonly canApprove: boolean;
}

/** Una medida declarada (sin cálculo) que nadie ha aceptado todavía: no suma al plan. */
export const isUnacceptedDeclared = (i: Pick<Initiative, 'evidenceKind' | 'declaredAcceptedAt'>): boolean => i.evidenceKind === 'DECLARED' && !i.declaredAcceptedAt;

/** Poner en marcha sin fecha de inicio no es un callejón: se resuelve en el momento pidiendo la fecha (el servidor la exige: `INITIATIVE_INPUT_INVALID`). */
export const needsStartDate = (initiative: Pick<Initiative, 'startDate'>, target: InitiativeStatus): boolean => target === 'IN_PROGRESS' && !initiative.startDate;

export const DECLARED_NEEDS_ADMIN = 'Una medida declarada necesita que un administrador la acepte.';
/** Lo mismo en pocas palabras, para el renglón de la ficha del tablero. */
export const DECLARED_NEEDS_ADMIN_SHORT = 'Un administrador debe aceptarla';
export const ARCHIVED_PLAN_TEXT = 'El plan está archivado: no admite cambios en sus iniciativas.';
export const VIEW_ONLY_TEXT = 'Tu rol solo permite ver las iniciativas.';

/** Por qué nadie puede cambiar las iniciativas aquí (plan archivado o rol de solo lectura) o `null` si se pueden gestionar. Un plan en borrador sí admite cambios. */
export const readOnlyReason = (planStatus: string | null | undefined, canManage: boolean): string | null => (planStatus === 'ARCHIVED' ? ARCHIVED_PLAN_TEXT : canManage ? null : VIEW_ONLY_TEXT);

/**
 * Por qué NO se puede pasar a `target` (texto para la persona) o `null` si se puede. Solo cuenta lo que quien mira no puede resolver en el momento: falta de la fecha de
 * inicio no bloquea (se pide en el diálogo «Poner en marcha»).
 */
export function transitionBlock(initiative: Initiative, target: InitiativeStatus, perms: Permissions): string | null {
  if (!NEXT_STATUSES[initiative.status].includes(target)) return 'Ese paso no está permitido.';
  if (!perms.canManage) return VIEW_ONLY_TEXT;
  if (target !== 'CANCELLED' && isUnacceptedDeclared(initiative) && !perms.canApprove) return DECLARED_NEEDS_ADMIN;

  return null;
}

/** Texto de la nota que explica la regla de las medidas declaradas, según quién mira. */
export function declaredNote(initiative: Initiative, perms: Permissions): string | null {
  if (initiative.evidenceKind !== 'DECLARED') return null;
  if (initiative.declaredAcceptedAt) return 'Esta cifra la declaraste tú: no es un cálculo. Un administrador la aceptó y ya suma al plan.';

  return perms.canApprove
    ? 'Esta cifra la declaró una persona de tu empresa: no es un cálculo y no suma al plan hasta que la aceptes.'
    : 'Esta cifra es una declaración tuya, no un cálculo. No suma al plan hasta que un administrador la acepte.';
}

/* ───────────── Evidencia y confianza: lo calculado no se confunde con lo declarado ───────────── */

export const EVIDENCE_TEXT: Readonly<Record<EvidenceKind, string>> = { COMPUTED: 'De tus datos', ASSUMED: 'Supuesto tuyo', DECLARED: 'Declarado' };
export const EVIDENCE_LONG: Readonly<Record<EvidenceKind, string>> = {
  COMPUTED: 'Calculado con tus viajes y con referencias del catálogo.',
  ASSUMED: 'Fórmula sobre tus viajes con un supuesto que escribiste tú.',
  DECLARED: 'Cifra que declaras tú: la plataforma no la puede comprobar.',
};
export const CONFIDENCE_OF_EVIDENCE: Readonly<Record<EvidenceKind, string>> = {
  COMPUTED: 'Confianza alta: sale de tus datos.',
  ASSUMED: 'Confianza media: depende de tu supuesto.',
  DECLARED: 'Confianza baja: no se puede comprobar con tus datos.',
};

/* ───────────── Palancas: nombre, categoría e ícono ───────────── */

export const CATEGORY_TEXT: Readonly<Record<LeverCategory, string>> = {
  EFFICIENCY: 'Eficiencia',
  OPERATIONS: 'Operación',
  FLEET: 'Flota',
  ENERGY: 'Energía y combustibles',
  MODAL: 'Cambio modal',
  OTHER: 'Otras',
};
const CATEGORY_ORDER: readonly LeverCategory[] = ['EFFICIENCY', 'OPERATIONS', 'FLEET', 'ENERGY', 'MODAL', 'OTHER'];

/** Íconos de trazo (viewBox 24) por categoría de palanca. */
export const CATEGORY_ICON: Readonly<Record<LeverCategory, string>> = {
  EFFICIENCY: 'M4 16a8 8 0 1 1 16 0M12 16l4-5M7 16h.01M17 16h.01M12 8v.01',
  OPERATIONS: 'M5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM7 17h6a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h6',
  FLEET: 'M3 6h11v9H3zM14 9h4l3 3v3h-7M7 18a1.6 1.6 0 1 0 0-3.2A1.6 1.6 0 0 0 7 18zM17 18a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2z',
  ENERGY: 'M13 3 5 14h6l-1 7 8-11h-6z',
  MODAL: 'M4 8h13l-3-3M20 16H7l3 3',
  OTHER: 'M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z',
};

export function leverOf(levers: readonly Lever[] | null | undefined, code: string): Lever | null {
  return levers?.find((l) => l.code === code) ?? null;
}

export const leverName = (levers: readonly Lever[] | null | undefined, code: string): string => leverOf(levers, code)?.name ?? code;
export const leverCategory = (levers: readonly Lever[] | null | undefined, code: string): LeverCategory => leverOf(levers, code)?.category ?? 'OTHER';

export interface LeverGroup {
  readonly category: LeverCategory;
  readonly label: string;
  readonly levers: readonly Lever[];
}

/** Palancas del catálogo agrupadas por categoría, en el orden de `CATEGORY_ORDER` y sin grupos vacíos. */
export function groupLevers(levers: readonly Lever[]): LeverGroup[] {
  return CATEGORY_ORDER.map((category) => ({ category, label: CATEGORY_TEXT[category], levers: levers.filter((l) => l.category === category) })).filter((g) => g.levers.length > 0);
}

/** Una palanca sin cálculo aún (`NOT_COMPUTABLE_V1`) solo se puede registrar sin cifra: no suma al plan. */
export const isDeclareOnly = (lever: Lever | null): boolean => !!lever && (!lever.computable || lever.formulaType === 'NOT_COMPUTABLE_V1');

/** Desde este % de consumo de referencia, una medida de eficiencia no se vería en el seguimiento (la huella no cambia con ella). */
export function efficiencyBlind(lever: Lever | null, referencePct: number | null | undefined): boolean {
  return !!lever && lever.category === 'EFFICIENCY' && referencePct !== null && referencePct !== undefined && referencePct >= REFERENCE_BLIND_SPOT_PCT;
}

/* ───────────── Cifras de una iniciativa y del conjunto ───────────── */

/** Reducción esperada (kg/año a efecto pleno) o `null` si no hay estimación: nunca se lee como cero. */
export const expectedKg = (i: Pick<Initiative, 'estimate'>): number | null => (i.estimate ? i.estimate.deltaKg : null);

/** Si la cifra suma al plan: ni canceladas ni ideas sin aceptar. Las medidas declaradas suman solo cuando alguien las aceptó. */
export const countsTowardPlan = (i: Initiative): boolean => i.status !== 'CANCELLED' && !isUnacceptedDeclared(i) && expectedKg(i) !== null;

export interface InitiativeSummary {
  readonly counts: Readonly<Record<InitiativeStatus, number>>;
  readonly total: number;
  /** Suma de las estimaciones de las que están en marcha o completadas (comprometido). */
  readonly committedKg: number;
  /** Suma de las estimaciones de las planificadas. */
  readonly plannedKg: number;
  readonly stale: number;
  readonly declaredPending: number;
  readonly withoutEstimate: number;
}

export function summarize(initiatives: readonly Initiative[]): InitiativeSummary {
  const counts: Record<InitiativeStatus, number> = { IDEA: 0, PLANNED: 0, IN_PROGRESS: 0, COMPLETED: 0, CANCELLED: 0 };
  let committedKg = 0;
  let plannedKg = 0;
  let stale = 0;
  let declaredPending = 0;
  let withoutEstimate = 0;

  for (const i of initiatives) {
    counts[i.status]++;
    if (i.status !== 'CANCELLED' && i.estimateStale) stale++;
    if (i.status === 'CANCELLED') continue;
    if (isUnacceptedDeclared(i)) declaredPending++;
    if (expectedKg(i) === null) withoutEstimate++;
    if (!countsTowardPlan(i)) continue;
    if (i.status === 'IN_PROGRESS' || i.status === 'COMPLETED') committedKg += expectedKg(i)!;
    else if (i.status === 'PLANNED') plannedKg += expectedKg(i)!;
  }

  return { counts, total: initiatives.length - counts.CANCELLED, committedKg, plannedKg, stale, declaredPending, withoutEstimate };
}

/** Línea base del plan en kg (la congelada o la en vivo del borrador). */
export const planBaselineKg = (plan: Pick<ReductionPlan, 'baseline' | 'baselinePreview'>): number | null => plan.baseline?.kgCo2 ?? plan.baselinePreview?.kgCo2 ?? null;

/** Parte de la línea base (en %); `null` si no hay base. Es una razón entre dos cifras del servidor, no una reducción calculada aquí. */
export function shareOfBaseline(kg: number | null, baselineKg: number | null): number | null {
  return kg === null || baselineKg === null || baselineKg <= 0 ? null : (kg / baselineKg) * 100;
}

/** Cuánto hay que reducir para llegar a la meta absoluta (kg); `null` en metas de intensidad o por hitos sin dato. */
export function reductionNeededKg(plan: ReductionPlan): number | null {
  if (plan.targetKind !== 'ABSOLUTE') return null;

  const base = planBaselineKg(plan);
  const target = targetValue(base, plan);

  return base === null || target === null ? null : Math.max(0, base - target);
}

/** «−45 t CO₂» con la cifra en toneladas (1 decimal bajo 100 t); `n/d` sin dato. */
export function tonnesText(kg: number | null | undefined): string {
  if (kg === null || kg === undefined || !Number.isFinite(kg)) return 'n/d';

  const t = kg / 1000;

  return `${formatDecimal(t, Math.abs(t) < 100 ? 1 : 0)} t CO₂`;
}

export const shareText = (pct: number | null): string => (pct === null ? '' : `${formatDecimal(pct, pct < 10 ? 1 : 0)} %`);

/* ───────────── Filtro, orden y paginación por alto ───────────── */

export type InitiativeFilter = 'all' | 'stale';
export type SortKey = 'name' | 'status' | 'owner' | 'start' | 'kg';
export type SortDir = 'asc' | 'desc';

export const filterInitiatives = (list: readonly Initiative[], filter: InitiativeFilter, showCancelled: boolean): Initiative[] =>
  list.filter((i) => (showCancelled || i.status !== 'CANCELLED') && (filter === 'all' || (i.estimateStale && i.status !== 'CANCELLED')));

const STATUS_RANK: Readonly<Record<InitiativeStatus, number>> = { IDEA: 0, PLANNED: 1, IN_PROGRESS: 2, COMPLETED: 3, CANCELLED: 4 };

/** Lo que no tiene dato (sin fecha, sin cifra) va siempre al final, sin importar el sentido. */
export function sortInitiatives(list: readonly Initiative[], key: SortKey, dir: SortDir, nameOf: (i: Initiative) => string = (i) => i.name): Initiative[] {
  const sign = dir === 'asc' ? 1 : -1;
  const value = (i: Initiative): string | number | null => {
    switch (key) {
      case 'name': return nameOf(i).toLocaleLowerCase('es-CO');
      case 'status': return STATUS_RANK[i.status];
      case 'owner': return (i.ownerLabel ?? '').toLocaleLowerCase('es-CO') || null;
      case 'start': return i.startDate;
      case 'kg': return expectedKg(i);
    }
  };

  return [...list].sort((a, b) => {
    const x = value(a);
    const y = value(b);

    if (x === null && y === null) return a.name.localeCompare(b.name, 'es-CO');
    if (x === null) return 1;
    if (y === null) return -1;

    const order = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'es-CO');

    return order === 0 ? a.name.localeCompare(b.name, 'es-CO') : order * sign;
  });
}

/** Cuántos elementos de `slot` px caben en `available` px (al menos 1). */
export const fitCount = (available: number, slot: number): number => (!Number.isFinite(available) || available <= 0 ? 1 : Math.max(1, Math.floor(available / slot)));

export function pageCount(total: number, perPage: number): number {
  return Math.max(1, Math.ceil(total / Math.max(1, perPage)));
}

export const clampPage = (page: number, total: number, perPage: number): number => Math.min(Math.max(0, page), pageCount(total, perPage) - 1);

export function pageSlice<T>(items: readonly T[], page: number, perPage: number): T[] {
  const start = clampPage(page, items.length, perPage) * perPage;

  return items.slice(start, start + perPage);
}

/** Alto en px de cada elemento de las vistas (también lo fija el CSS), para calcular cuántos caben. */
export const CARD_PX: Readonly<Record<FrameTier, number>> = { compact: 94, normal: 121, tall: 139 };
export const CARD_GAP_PX = 8;
export const LIST_ROW_PX = 40;
export const LIST_HEAD_PX = 34;
export const TL_ROW_PX = 34;
export const TL_AXIS_PX = 30;

/** Alto de la región de una vista cuando aún no se midió (arranque o sin `ResizeObserver`): el alto del marco menos lo fijo de arriba. */
export const FALLBACK_OVERHEAD_PX = 330;
export const fallbackRegion = (frameHeight: number): number => Math.max(0, frameHeight - FALLBACK_OVERHEAD_PX);

/* ───────────── Línea de tiempo ───────────── */

const DAY = 86_400_000;
const toMs = (iso: string): number => Date.parse(`${iso}T00:00:00Z`);

export interface TimelineBar {
  readonly id: string;
  /** % desde el inicio del eje. */
  readonly left: number;
  readonly width: number;
  /** % del ancho de la barra que es rampa (efecto creciente); 0 sin rampa. */
  readonly rampWidth: number;
  /** Sin fecha de fin: la barra sigue hasta el final del eje. */
  readonly open: boolean;
}

export interface TimelineTick {
  readonly label: string;
  readonly left: number;
}

export interface TimelineModel {
  readonly start: string;
  readonly end: string;
  readonly ticks: readonly TimelineTick[];
  readonly bars: readonly TimelineBar[];
  /** Iniciativas que no tienen fecha de inicio: no tienen barra. */
  readonly undated: readonly string[];
  /** Posición de hoy en % (o `null` si cae fuera del eje). */
  readonly today: number | null;
}

const MONTH_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const monthStart = (ms: number): number => {
  const d = new Date(ms);

  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
};
const addMonths = (ms: number, n: number): number => {
  const d = new Date(ms);

  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1);
};

/** Fecha en que termina la barra: fin, o fin del efecto; sin ninguna, la barra queda abierta. */
export const barEnd = (i: Pick<Initiative, 'endDate' | 'effectEndDate'>): string | null => i.endDate ?? i.effectEndDate;

/**
 * Eje y barras de la línea de tiempo. El eje va del mes del primer inicio al mes siguiente al último fin (mínimo 6 meses); las marcas son cada mes,
 * trimestre o año según el largo del eje. La rampa es el tramo inicial (`rampMonths`) en que el efecto crece; sin fin, la barra queda abierta.
 */
export function buildTimeline(initiatives: readonly Initiative[], today: Date = new Date()): TimelineModel | null {
  const dated = initiatives.filter((i) => i.startDate);
  const undated = initiatives.filter((i) => !i.startDate).map((i) => i.id);

  if (dated.length === 0) return null;

  const starts = dated.map((i) => toMs(i.startDate!));
  const ends = dated.map((i) => barEnd(i)).filter((e): e is string => !!e).map(toMs);
  const first = monthStart(Math.min(...starts));
  let last = addMonths(monthStart(Math.max(...starts, ...ends)), 1);

  if (last < addMonths(first, 6)) last = addMonths(first, 6);

  const span = last - first;
  const pct = (ms: number): number => Math.min(100, Math.max(0, ((ms - first) / span) * 100));
  const months = Math.round(span / (30.4375 * DAY));
  const stepMonths = months <= 14 ? 1 : months <= 40 ? 3 : 12;
  const ticks: TimelineTick[] = [];

  for (let at = first; at < last; at = addMonths(at, stepMonths)) {
    const d = new Date(at);

    ticks.push({ label: stepMonths === 12 || d.getUTCMonth() === 0 ? `${d.getUTCFullYear()}` : MONTH_SHORT[d.getUTCMonth()], left: pct(at) });
  }

  const bars = dated.map((i): TimelineBar => {
    const startMs = toMs(i.startDate!);
    const end = barEnd(i);
    const endMs = end ? Math.max(toMs(end), startMs) + DAY : last;
    const left = pct(startMs);
    const width = Math.max(1.2, pct(endMs) - left);
    const rampMs = addMonths(startMs, i.rampMonths) - addMonths(startMs, 0);
    const rampWidth = i.rampMonths > 0 ? Math.min(100, ((pct(startMs + Math.max(0, rampMs)) - left) / width) * 100) : 0;

    return { id: i.id, left, width, rampWidth, open: !end };
  });
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const nowPct = now >= first && now <= last ? pct(now) : null;

  return { start: new Date(first).toISOString().slice(0, 10), end: new Date(last).toISOString().slice(0, 10), ticks, bars, undated, today: nowPct };
}

/* ───────────── Errores ───────────── */

export const isVersionConflict = (error: AppError | null): boolean => error?.code === 'ROW_VERSION_CONFLICT';

export const CONFLICT_TEXT = 'Otra persona cambió esta iniciativa antes que tú. Ya cargamos la versión vigente: revísala y vuelve a intentarlo.';

/* ───────────── Fechas ───────────── */

const TODAY_FORMAT = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' });

/** Hoy en Colombia como `AAAA-MM-DD` (el día de la persona, no el del servidor ni el UTC). */
export const todayBogota = (now: Date = new Date()): string => TODAY_FORMAT.format(now);

/** Suma meses calendario a `AAAA-MM-DD`; si el día no existe en el mes destino cae en su último día (igual que el servidor). */
export function addMonthsIso(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const index = m - 1 + months;
  const year = y + Math.floor(index / 12);
  const month = ((index % 12) + 12) % 12;
  const day = Math.min(d, new Date(Date.UTC(year, month + 1, 0)).getUTCDate());

  return `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

const isRealDate = (iso: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(iso) && new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) === iso;

/** Lo que el servidor valida del calendario al fijar el inicio (fin ≥ inicio, fin del efecto ≥ inicio y la rampa cabe en el efecto), dicho antes de enviar. */
export function startDateProblem(i: Pick<Initiative, 'endDate' | 'effectEndDate' | 'rampMonths'>, value: string, now: Date = new Date()): string | null {
  if (!value) return 'Elige la fecha en que arranca.';
  if (!isRealDate(value)) return 'Escribe una fecha válida.';
  if (i.endDate && i.endDate < value) return `No puede ser posterior al fin de la iniciativa (${shortDate(i.endDate, now)}).`;
  if (i.effectEndDate && i.effectEndDate < value) return `No puede ser posterior al fin del efecto (${shortDate(i.effectEndDate, now)}).`;
  if (i.effectEndDate && i.rampMonths > 0 && addMonthsIso(value, i.rampMonths) > i.effectEndDate) {
    return `La rampa de ${i.rampMonths} meses desde esta fecha termina después del fin del efecto (${shortDate(i.effectEndDate, now)}): elige una fecha anterior o edita la iniciativa.`;
  }

  return null;
}

/** «14 mar» (o «14 mar 2027» si no es el año en curso); `null` sin fecha. */
export function shortDate(iso: string | null | undefined, now: Date = new Date()): string | null {
  if (!iso) return null;

  const ms = toMs(iso);

  if (Number.isNaN(ms)) return null;

  const date = new Date(ms);
  const text = `${date.getUTCDate()} ${MONTH_SHORT[date.getUTCMonth()]}`;

  return date.getUTCFullYear() === now.getFullYear() ? text : `${text} ${date.getUTCFullYear()}`;
}

/** «14 mar → 30 sep», «desde 14 mar» o «sin fechas». */
export function datesText(i: Pick<Initiative, 'startDate' | 'endDate'>, now: Date = new Date()): string {
  const from = shortDate(i.startDate, now);
  const to = shortDate(i.endDate, now);

  if (from && to) return `${from} → ${to}`;

  return from ? `desde ${from}` : to ? `hasta ${to}` : 'sin fechas';
}
