import { CostBenefit, EvidenceKind, FuelPriceReference, InitiativeCost, ReadinessWarning, Scenarios, WaterfallStep as ServerStep } from '../../domain/models/reduction';
import { ScenarioSeries } from '../../shared/ui/charts/scenario-bars.model';
import { WaterfallStep } from '../../shared/ui/charts/waterfall-chart.model';
import { formatDecimal } from '../../shared/ui/number-format';
import { FrameTier, Measure, QualityNote, dateText, readinessNote } from './reduction.view';

/**
 * Lógica pura de «Escenarios»: pasa lo que devuelve el servidor a lo que dibujan los gráficos y la tabla de costo-beneficio.
 * Nada de reducciones ni de estados se calcula aquí: se muestran las cifras del servidor, solo cambian de unidad (kg a t) o de forma.
 */

/** Nombres cortos de cada escenario para la leyenda; los nombres completos y honestos del servidor (`labels`) se muestran en el panel de supuestos. */
export const SCENARIO_NAMES = {
  without_measures: 'Sin medidas',
  committed: 'Solo comprometidas',
  plan: 'Plan completo',
  target: 'Meta',
  actual: 'Real',
} as const;

export type ScenarioKey = keyof typeof SCENARIO_NAMES;

/** Iniciativas en la cascada según el alto: las demás se agrupan en «Otras» para que cada barra siga siendo legible. */
export const WATERFALL_STEPS: Readonly<Record<FrameTier, number>> = { compact: 4, normal: 5, tall: 8 };
/** Filas de iniciativas en la tabla de costo-beneficio según el alto. */
export const COST_ROWS: Readonly<Record<FrameTier, number>> = { compact: 2, normal: 3, tall: 6 };
/** Avisos del servidor que caben según el alto. */
export const SCENARIO_NOTES: Readonly<Record<FrameTier, number>> = { compact: 1, normal: 2, tall: 4 };

export const EVIDENCE_SHORT: Readonly<Record<EvidenceKind, string>> = { COMPUTED: 'Calculada', ASSUMED: 'Supuesto tuyo', DECLARED: 'Declarada' };

export interface ScenarioChart {
  readonly categories: readonly string[];
  readonly series: readonly ScenarioSeries[];
}

/** Escenarios por año para el comparador, en la medida del plan. «Real» solo aparece si algún año terminado lo trae. */
export function scenarioChart(scenarios: Scenarios, measure: Measure): ScenarioChart | null {
  if (scenarios.years.length === 0) return null;

  const scale = (value: number | null): number | null => (value === null ? null : value / measure.divisor);
  const series: ScenarioSeries[] = [
    { id: 'without_measures', label: SCENARIO_NAMES.without_measures, tone: 'reference', values: scenarios.years.map((y) => scale(y.withoutMeasures)) },
    { id: 'committed', label: SCENARIO_NAMES.committed, tone: 'committed', values: scenarios.years.map((y) => scale(y.committed)) },
    { id: 'plan', label: SCENARIO_NAMES.plan, tone: 'plan', values: scenarios.years.map((y) => scale(y.plan)) },
    { id: 'target', label: SCENARIO_NAMES.target, tone: 'target', values: scenarios.years.map((y) => scale(y.target)) },
  ];

  if (scenarios.years.some((y) => y.actual !== null)) series.push({ id: 'actual', label: SCENARIO_NAMES.actual, tone: 'actual', values: scenarios.years.map((y) => scale(y.actual)) });

  return { categories: scenarios.years.map((y) => String(y.year)), series };
}

export interface WaterfallModel {
  readonly steps: readonly WaterfallStep[];
  /** Meta del año de la cascada, en la medida del plan. */
  readonly target: number;
  readonly year: number;
}

const evidenceDetail = (step: ServerStep): string | undefined => (step.evidenceKind ? EVIDENCE_SHORT[step.evidenceKind] : undefined);

/**
 * Cascada del año meta: «sin medidas» → cada iniciativa (resta) → «plan completo», con la meta como línea. `delta_kg` llega SIEMPRE en kg y positivo; en un plan de
 * intensidad la cascada va en kg CO₂/t·km, así que cada resta se pasa a esa unidad con la misma proporción que el servidor usó para el total (`inicio − fin` entre la
 * suma en kg): así las barras cuadran con los extremos. Las iniciativas que no caben se agrupan en «Otras» (misma suma).
 */
export function waterfallModel(scenarios: Scenarios, measure: Measure, tier: FrameTier): WaterfallModel | null {
  const summary = scenarios.waterfallSummary;

  if (!summary) return null;

  const absolute = scenarios.targetKind !== 'INTENSITY_TKM';
  const factor = absolute ? 1 / measure.divisor : summary.stepsTotalKg > 0 ? (summary.start - summary.end) / summary.stepsTotalKg : null;
  const shown = (value: number): number => value / (absolute ? measure.divisor : 1);
  const limit = WATERFALL_STEPS[tier];
  const reducing = scenarios.waterfall.filter((s) => s.deltaKg !== 0);
  const kept = reducing.length > limit ? reducing.slice(0, limit - 1) : reducing;
  const rest = reducing.slice(kept.length);
  const steps: WaterfallStep[] = [{ id: 'start', label: `${SCENARIO_NAMES.without_measures} ${summary.year}`, kind: 'total', value: shown(summary.start) }];

  if (factor !== null) {
    for (const step of kept) steps.push({ id: step.initiativeId, label: step.name, kind: 'delta', value: -step.deltaKg * factor, detail: evidenceDetail(step) });
    if (rest.length > 0) steps.push({ id: 'others', label: `Otras (${rest.length})`, kind: 'delta', value: -rest.reduce((sum, s) => sum + s.deltaKg, 0) * factor, detail: rest.map((s) => s.name).join(', ') });
  }

  steps.push({ id: 'end', label: `${SCENARIO_NAMES.plan} ${summary.year}`, kind: 'total', value: shown(summary.end) });

  return { steps, target: shown(summary.target), year: summary.year };
}

export interface AmbitionNote {
  readonly tone: 'good' | 'warn';
  readonly text: string;
}

const tonnes = (kg: number): string => `${formatDecimal(kg / 1000, Math.abs(kg) < 100_000 ? 1 : 0)} t CO₂`;

/** Lo que falta (o sobra) para la meta del año final, en t CO₂ al año; `ambition_gap_kg` del servidor: positivo = falta. */
export function ambitionNote(scenarios: Scenarios): AmbitionNote | null {
  const gap = scenarios.ambitionGapKg;
  const year = scenarios.targetYear ?? scenarios.waterfallSummary?.year;
  const when = year ? ` ${year}` : '';

  if (gap === null) return null;
  if (gap > 0) return { tone: 'warn', text: `Te faltan ${tonnes(gap)} al año para la meta${when}.` };
  if (gap < 0) return { tone: 'good', text: `Tu plan supera la meta${when} por ${tonnes(-gap)} al año.` };

  return { tone: 'good', text: `Tu plan llega justo a la meta${when}.` };
}

/* ───────────── Costo-beneficio ───────────── */

export const ND = 'n/d';

export const copText = (value: number | null): string => (value === null ? ND : `$ ${formatDecimal(value, 0)}`);
export const yearsText = (value: number | null): string => (value === null ? ND : `${formatDecimal(value, 1)} años`);

const PRICE_SOURCE: Readonly<Record<InitiativeCost['priceSource'], string>> = { USER: 'Tu precio', REFERENCE: 'Referencia', NONE: ND };

export interface CostRow {
  readonly id: string;
  readonly name: string;
  readonly saving: string;
  readonly investment: string;
  readonly payback: string;
  readonly perTonne: string;
  readonly source: string;
  /** Qué entrada falta para cada «n/d» (vacío si la fila está completa). */
  readonly missing: string;
}

export function costRows(cost: CostBenefit, limit: number): { readonly rows: readonly CostRow[]; readonly hidden: number } {
  const all = cost.perInitiative.map<CostRow>((c) => ({
    id: c.initiativeId,
    name: c.name,
    saving: copText(c.netAnnualSavingCop ?? c.annualSavingCop),
    investment: copText(c.investmentCop),
    payback: yearsText(c.paybackYears),
    perTonne: copText(c.costPerTco2Cop),
    source: PRICE_SOURCE[c.priceSource],
    missing: c.missing.join('; '),
  }));

  return { rows: all.slice(0, limit), hidden: Math.max(0, all.length - limit) };
}

/** «Promedio $ 9.300 (7.089–11.800 COP/gal) · 12 ciudades · vigente el 1 nov 2026 · MinEnergía»; sin precio, lo dice. */
export function priceReferenceText(reference: FuelPriceReference | null): string {
  if (!reference) return 'Sin precio de referencia vigente: escribe tu propio precio en la iniciativa para calcular el ahorro.';

  const average = reference.averageCop === null ? '' : `Promedio $ ${formatDecimal(reference.averageCop, 0)} `;
  const range = `${average}(${formatDecimal(reference.minCop, 0)}–${formatDecimal(reference.maxCop, 0)}${reference.unit ? ' ' + reference.unit : ' COP'})`;
  const areas = reference.areas === null ? '' : ` · ${reference.areas} ${reference.areas === 1 ? 'ciudad' : 'ciudades'}`;
  const source = reference.source ? ` · ${reference.source}` : '';

  return `${range}${areas} · vigente el ${dateText(reference.validOn)}${source}`;
}

/* ───────────── Avisos ───────────── */

/** Avisos del servidor para escenarios, sin los de iniciativas excluidas (se listan aparte) y con el punto ciego de eficiencia del seguimiento si ya llegó. */
export function scenarioNotes(scenarios: Scenarios, progressWarnings: readonly ReadinessWarning[]): QualityNote[] {
  const own = scenarios.warnings.filter((w) => w.code !== 'INITIATIVE_EXCLUDED');
  const blind = progressWarnings.filter((w) => w.code === 'EFFICIENCY_BLIND_SPOT' && !own.some((o) => o.code === w.code));

  return [...own, ...blind].map(readinessNote);
}

/** Crecimiento sin medidas declarado por la persona (`bau_growth_pct`; sin dato = 0 % según el servidor). */
export const growthText = (pct: number | null): string => (pct === null ? 'Sin dato' : `${pct > 0 ? '+' : pct < 0 ? '−' : ''}${formatDecimal(Math.abs(pct), 1)} % al año`);
