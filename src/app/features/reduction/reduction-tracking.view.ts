import { BaselineDrift, Progress, ProgressInitiative, ProgressMonth, RecalculationReason, ReductionPlan } from '../../domain/models/reduction';
import { formatDecimal } from '../../shared/ui/number-format';
import { FrameTier, Measure, QualityNote, achievementPct, baselineToDate, baselineValue, monthShort, numberFormatter, readinessNote, signedPct } from './reduction.view';

/**
 * Lógica pura de «Seguimiento»: el año en curso contra la trayectoria. El estado, la brecha, la proyección y la confianza los calcula el servidor; aquí solo se
 * presentan (la diferencia mensual es la resta que se ve en la tabla, no un estado).
 */

/** Avisos del servidor que caben según el alto. */
export const TRACKING_NOTES: Readonly<Record<FrameTier, number>> = { compact: 1, normal: 2, tall: 4 };
/** Iniciativas (esperada frente a observada) que caben según el alto; con menos de 3 filas no se muestran. */
export const TRACKING_INITIATIVES: Readonly<Record<FrameTier, number>> = { compact: 0, normal: 0, tall: 3 };

export type MonthState = 'complete' | 'partial' | 'nodata' | 'pending';

export const MONTH_STATE_TEXT: Readonly<Record<MonthState, string>> = {
  complete: 'Completo',
  partial: 'En curso: no cuenta todavía',
  nodata: 'Completo sin viajes: no se estima',
  pending: 'Pendiente',
};

export interface MonthRow {
  readonly month: number;
  readonly label: string;
  readonly state: MonthState;
  readonly stateText: string;
  readonly expected: string;
  readonly actual: string;
  /** Real − esperado en la medida del plan; vacío si el mes no tiene real o no está completo. */
  readonly difference: string;
  /** El mes entró al estado (lo dice el servidor en `used_months`). */
  readonly counts: boolean;
}

export function monthState(month: ProgressMonth): MonthState {
  if (month.partial) return 'partial';
  if (month.complete) return month.actual === null ? 'nodata' : 'complete';

  return 'pending';
}

export function monthRows(progress: Progress, measure: Measure): MonthRow[] {
  const format = numberFormatter(measure);
  const shown = (value: number): string => format(value / measure.divisor);

  return progress.months.map((m) => {
    const state = monthState(m);
    const diff = state === 'complete' && m.actual !== null ? m.actual - m.expected : null;

    return {
      month: m.month,
      label: monthShort(m.month),
      state,
      stateText: MONTH_STATE_TEXT[state],
      expected: shown(m.expected),
      actual: m.actual === null ? '—' : shown(m.actual),
      difference: diff === null ? '—' : `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${format(Math.abs(diff) / measure.divisor)}`,
      counts: progress.usedMonths.includes(m.month),
    };
  });
}

/** Mitades de la tabla mensual (6 + 6): cabe a lo ancho sin alargar la pantalla. */
export const splitMonths = <T>(rows: readonly T[]): readonly [readonly T[], readonly T[]] => [rows.slice(0, 6), rows.slice(6)];

/** Cumplimiento para el anillo: (base − real) ÷ (base − esperado) del mismo periodo; `null` si no hay base. Es la misma cuenta del Resumen. */
export function ringAchievement(plan: ReductionPlan, progress: Progress): number | null {
  const base = plan.targetKind === 'INTENSITY_TKM' ? baselineValue(plan.baseline, plan.targetKind) : baselineToDate(plan.baseline, progress.completeMonths);

  return achievementPct(base, progress.expectedYtdKg, progress.actualYtdKg);
}

export const RECALCULATION_REASONS: readonly { readonly code: RecalculationReason; readonly label: string; readonly help: string }[] = [
  { code: 'STRUCTURAL', label: 'Cambio estructural', help: 'Tu flota o tu operación cambiaron de forma duradera (compra, venta, nuevas rutas).' },
  { code: 'METHOD', label: 'Cambio de metodología', help: 'Cambió la forma de calcular las emisiones.' },
  { code: 'ERROR', label: 'Corrección de un error', help: 'La línea base congelada tenía un error de datos.' },
  { code: 'DATA_COMPLETION', label: 'Datos que faltaban', help: 'Se completaron viajes que no estaban al congelar la línea base.' },
];

export const NOTE_MIN = 10;
export const NOTE_MAX = 2000;

export type NoteProblem = 'short' | 'long' | null;

/** La nota del motivo: entre 10 y 2000 letras (sin contar los espacios de los bordes). */
export function noteProblem(note: string): NoteProblem {
  const length = note.trim().length;

  return length < NOTE_MIN ? 'short' : length > NOTE_MAX ? 'long' : null;
}

/** Aviso de deriva con su causa probable; la acción (recalcular) la pone la pantalla según el permiso. `null` si la deriva no pasa el umbral. */
export function driftNote(drift: BaselineDrift | null): QualityNote | null {
  if (!drift?.aboveThreshold) return null;

  const causes = drift.probableCauses.length > 0 ? ` Causa probable: ${drift.probableCauses.join('; ').replace(/\.$/, '').toLowerCase()}.` : '';

  return {
    id: 'drift',
    tone: 'warn',
    text: `Tu línea base cambió ${signedPct(drift.driftPct)} frente a la congelada (v${drift.baselineVersion}); el umbral es ${formatDecimal(drift.thresholdPct, 0)} %.${causes}`,
    link: null,
  };
}

/** Avisos del servidor sin el de deriva (la deriva tiene su propio bloque con la acción). */
export const trackingNotes = (progress: Progress): QualityNote[] => progress.readinessWarnings.filter((w) => w.code !== 'BASELINE_DRIFT').map(readinessNote);

export interface DraftGuidance {
  readonly title: string;
  readonly text: string;
}

/** Qué hacer cuando todavía no hay estado: el plan es borrador o faltan meses completos o datos. */
export function guidance(plan: ReductionPlan, progress: Progress): DraftGuidance | null {
  if (plan.status === 'DRAFT') return { title: 'El seguimiento empieza al activar', text: 'Tu plan sigue en borrador. Al activarlo se congela tu línea base y desde ahí se compara cada mes con tu trayectoria.' };
  if (progress.status !== 'INSUFFICIENT_DATA') return null;

  const reasons = progress.readinessWarnings.filter((w) => w.code === 'NO_COMPLETE_MONTHS' || w.code === 'LOW_COVERAGE' || w.code === 'MISSING_ACTUAL' || w.code === 'NO_TRACKING_DATA');

  return { title: 'Aún faltan datos para decir cómo vas', text: reasons[0]?.message ?? 'Hace falta al menos un mes completo con viajes calculados y la cobertura mínima del plan.' };
}

export interface InitiativeRow {
  readonly id: string;
  readonly name: string;
  readonly expected: string;
  readonly observed: string;
}

const tonnes = (kg: number): string => `${formatDecimal(kg / 1000, Math.abs(kg) < 100_000 ? 1 : 0)} t CO₂`;
export function initiativeRows(initiatives: readonly ProgressInitiative[], limit: number): { readonly rows: readonly InitiativeRow[]; readonly hidden: number } {
  const rows = initiatives.map((i) => ({ id: i.id, name: i.name, expected: tonnes(i.expectedDeltaKg), observed: i.observedScopeDeltaKg === null ? 'No se afirma' : tonnes(i.observedScopeDeltaKg) }));

  return { rows: rows.slice(0, limit), hidden: Math.max(0, rows.length - limit) };
}
