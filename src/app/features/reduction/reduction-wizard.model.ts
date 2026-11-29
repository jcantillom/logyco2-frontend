import { AppError } from '../../core/errors/app-error';
import { AvailableYear, BaselinePreview, Milestone, PathwayKind, PathwayReference, PlanDraft, TargetKind } from '../../domain/models/reduction';
import { formatDecimal } from '../../shared/ui/number-format';
import { Measure, baselineValue, measureFor, measureNumber } from './reduction.view';

/**
 * Lógica pura del asistente de creación del plan: pasos, validaciones, plantillas, vista previa de la trayectoria y mapeo de errores.
 * No calcula reglas de dominio: lo que el servidor decide (validar el objetivo, evaluar la ambición, congelar la línea base) lo decide él;
 * aquí solo se valida lo que se puede avisar antes de enviar y se dibuja lo que la persona va escribiendo.
 */

/** Último año meta que acepta el servicio (`MAX_TARGET_YEAR` del dominio); se avisa antes de enviar, el servidor lo vuelve a validar. */
export const MAX_TARGET_YEAR = 2050;
/** Hitos intermedios que se pueden agregar (el del año meta es aparte). */
export const MAX_MILESTONES = 4;
export const NAME_MAX = 120;
/** Años por delante del año base que se propone como año meta (editable). */
export const DEFAULT_HORIZON_YEARS = 5;

export type WizardStep = 0 | 1 | 2 | 3;

export const WIZARD_STEPS: readonly { readonly id: string; readonly label: string }[] = [
  { id: 'base', label: 'Base' },
  { id: 'target', label: 'Objetivo' },
  { id: 'rules', label: 'Alcance y reglas' },
  { id: 'review', label: 'Revisar y crear' },
];

export type FieldKey = 'baselineYear' | 'targetKind' | 'targetYear' | 'reductionPct' | 'template' | 'milestones' | 'finalValue' | 'significance' | 'tolOk' | 'tolRisk' | 'minCoverage' | 'bauGrowth' | 'name';
export type FieldErrors = Partial<Record<FieldKey, string>>;

/** Paso donde vive cada campo (para volver al que falló cuando el servidor rechaza algo). */
export const FIELD_STEP: Readonly<Record<FieldKey, WizardStep>> = {
  baselineYear: 0,
  targetKind: 1,
  targetYear: 1,
  reductionPct: 1,
  template: 1,
  milestones: 1,
  finalValue: 1,
  significance: 2,
  tolOk: 2,
  tolRisk: 2,
  minCoverage: 2,
  bauGrowth: 2,
  name: 3,
};

/** Hito intermedio tal como se escribe: año y valor en la medida que se ve (t CO₂ o kg CO₂/t·km). */
export interface MilestoneRow {
  readonly year: string;
  readonly value: string;
}

/** Lo que la persona escribe. Los números van como texto para distinguir «vacío» de «0». */
export interface WizardForm {
  readonly baselineYear: number | null;
  readonly targetKind: TargetKind;
  readonly pathwayKind: PathwayKind;
  readonly targetYear: string;
  readonly reductionPct: string;
  /** Plantilla de referencia adoptada (nunca preseleccionada). */
  readonly templateId: string | null;
  readonly milestones: readonly MilestoneRow[];
  /** Valor del año meta cuando la trayectoria es por hitos. */
  readonly finalValue: string;
  readonly significance: string;
  readonly tolOk: string;
  readonly tolRisk: string;
  readonly minCoverage: string;
  readonly bauGrowth: string;
  readonly name: string;
  readonly nameTouched: boolean;
}

/** Valores por defecto del servicio para las reglas (los que aplica si el cuerpo no los trae); se envían solo si la persona los cambia. */
export const RULE_DEFAULTS = { significance: 5, tolOk: 2, tolRisk: 10, minCoverage: 50 } as const;

export interface RuleField {
  readonly key: 'significance' | 'tolOk' | 'tolRisk' | 'minCoverage' | 'bauGrowth';
  readonly label: string;
  readonly unit: string;
  readonly help: string;
  readonly defaultText: string;
}

export const RULE_FIELDS: readonly RuleField[] = [
  { key: 'significance', label: 'Umbral de significancia', unit: '%', defaultText: String(RULE_DEFAULTS.significance), help: 'Desde qué cambio de tu línea base te proponemos recalcularla.' },
  { key: 'tolOk', label: 'Tolerancia «vas al ritmo»', unit: '%', defaultText: String(RULE_DEFAULTS.tolOk), help: 'Hasta cuánto por encima de lo esperado sigues al ritmo.' },
  { key: 'tolRisk', label: 'Tolerancia «en riesgo»', unit: '%', defaultText: String(RULE_DEFAULTS.tolRisk), help: 'Pasado este punto, el avance se marca fuera de ritmo.' },
  { key: 'minCoverage', label: 'Cobertura mínima', unit: '%', defaultText: String(RULE_DEFAULTS.minCoverage), help: 'Con menos viajes calculados, el estado dice «faltan datos».' },
  { key: 'bauGrowth', label: 'Crecimiento sin medidas', unit: '% anual', defaultText: '', help: 'Opcional: cuánto crecería tu huella sin hacer nada. Vacío = no crece.' },
];

/* ───────────── Números ───────────── */

/** Lee un número escrito con coma o punto decimal; vacío o inválido es `null`. */
export function parseNumber(text: string): number | null {
  const clean = text.trim().replace(',', '.');

  if (clean === '' || !/^[+-]?(\d+\.?\d*|\.\d+)$/.test(clean)) return null;

  return Number(clean);
}

const isInteger = (text: string): boolean => /^\d{4}$/.test(text.trim());

/** Años cerrados con viajes: los únicos que pueden ser línea base. */
export const closedYears = (preview: BaselinePreview | null): readonly AvailableYear[] => (preview?.availableYears ?? []).filter((y) => y.closed && y.trips > 0);

/* ───────────── Estado inicial ───────────── */

export const defaultTargetYear = (baselineYear: number): number => Math.min(MAX_TARGET_YEAR, baselineYear + DEFAULT_HORIZON_YEARS);

export const defaultName = (baselineYear: number | null, targetYear: string): string => (baselineYear !== null && isInteger(targetYear) ? `Plan de reducción ${baselineYear}–${targetYear.trim()}` : 'Plan de reducción');

export function initialForm(baselineYear: number | null): WizardForm {
  const target = baselineYear === null ? '' : String(defaultTargetYear(baselineYear));

  return {
    baselineYear,
    targetKind: 'ABSOLUTE',
    pathwayKind: 'LINEAR',
    targetYear: target,
    reductionPct: '',
    templateId: null,
    milestones: [],
    finalValue: '',
    significance: String(RULE_DEFAULTS.significance),
    tolOk: String(RULE_DEFAULTS.tolOk),
    tolRisk: String(RULE_DEFAULTS.tolRisk),
    minCoverage: String(RULE_DEFAULTS.minCoverage),
    bauGrowth: '',
    name: defaultName(baselineYear, target),
    nameTouched: false,
  };
}

/** Aplica un cambio y mantiene el nombre sugerido mientras la persona no lo haya tocado. */
export function patchForm(form: WizardForm, patch: Partial<WizardForm>): WizardForm {
  const next = { ...form, ...patch };

  return next.nameTouched ? next : { ...next, name: defaultName(next.baselineYear, next.targetYear) };
}

/** Hay algo que la persona cambió respecto a lo que se le propuso (para confirmar antes de descartar). */
export function isDirty(form: WizardForm, initial: WizardForm): boolean {
  const keys = Object.keys(form) as (keyof WizardForm)[];

  return keys.some((key) => (key === 'milestones' ? JSON.stringify(form.milestones) !== JSON.stringify(initial.milestones) : form[key] !== initial[key]));
}

/* ───────────── Plantillas de trayectoria ───────────── */

export interface WizardContext {
  readonly preview: BaselinePreview | null;
  readonly references: readonly PathwayReference[];
}

/** Plantillas que se pueden adoptar para este tipo de objetivo (el contexto nacional nunca es plantilla). */
export function templatesFor(kind: TargetKind, references: readonly PathwayReference[]): readonly PathwayReference[] {
  const wanted = kind === 'ABSOLUTE' ? 'ABSOLUTE' : 'INTENSITY';

  return references.filter((r) => r.kind !== 'CONTEXT_NATIONAL' && (r.appliesTo === 'BOTH' || r.appliesTo === wanted));
}

export interface TemplateOutcome {
  /** Reducción total que daría al año meta; `null` si no se puede calcular. */
  readonly pct: number | null;
  /** Tasa anual equivalente. */
  readonly ratePct: number | null;
}

/** Lo que la plantilla implica para estos años: tasa × años (lineal) o el total fijo; el servidor recalcula lo mismo al crear. */
export function templateOutcome(reference: PathwayReference, baselineYear: number, targetYear: number): TemplateOutcome {
  const years = targetYear - baselineYear;

  if (years <= 0) return { pct: null, ratePct: null };

  return reference.kind === 'LINEAR_ANNUAL_PCT' ? { pct: reference.value * years, ratePct: reference.value } : { pct: reference.value, ratePct: reference.value / years };
}

/** Reducción total elegida: la de la plantilla adoptada o la escrita; `null` si no hay. */
export function effectivePct(form: WizardForm, context: WizardContext): number | null {
  const target = parseNumber(form.targetYear);

  if (form.templateId) {
    const template = context.references.find((r) => r.id === form.templateId);

    return template && form.baselineYear !== null && target !== null ? templateOutcome(template, form.baselineYear, target).pct : null;
  }

  return parseNumber(form.reductionPct);
}

/** Tasa anual equivalente (reducción total ÷ años). */
export function impliedRate(pct: number | null, baselineYear: number | null, targetYear: number | null): number | null {
  if (pct === null || baselineYear === null || targetYear === null || targetYear <= baselineYear) return null;

  return pct / (targetYear - baselineYear);
}

export interface Ambition {
  readonly tone: 'ok' | 'info';
  readonly text: string;
}

/**
 * Compara la tasa anual de tu meta con la más exigente de las trayectorias de referencia que el servidor publica para este tipo de objetivo.
 * No hay umbrales propios: sin referencias no hay comparación (el aviso «muy exigente» lo da el servidor al crear el plan).
 */
export function ambition(rate: number | null, kind: TargetKind, references: readonly PathwayReference[]): Ambition | null {
  if (rate === null) return null;

  const rated = templatesFor(kind, references)
    .map((r) => ({ label: r.label, rate: r.kind === 'LINEAR_ANNUAL_PCT' ? r.value : r.baseYear !== null && r.targetYear !== null && r.targetYear > r.baseYear ? r.value / (r.targetYear - r.baseYear) : null }))
    .filter((r): r is { label: string; rate: number } => r.rate !== null);

  if (rated.length === 0) return null;

  const strictest = rated.reduce((a, b) => (b.rate > a.rate ? b : a));
  const mine = `${formatDecimal(rate, 2)} %/año`;
  const theirs = `${strictest.label} (${formatDecimal(strictest.rate, 2)} %/año)`;

  return rate + 1e-9 < strictest.rate
    ? { tone: 'info', text: `Tu meta equivale a ${mine}: es más suave que ${theirs}.` }
    : { tone: 'ok', text: `Tu meta equivale a ${mine}: iguala o supera a ${theirs}.` };
}

/* ───────────── Validación ───────────── */

/** Línea base en la medida del objetivo (kg o kg/t·km) del año elegido; `null` si el año aún no cargó o no tiene dato. */
export function baseOf(form: WizardForm, context: WizardContext): number | null {
  const preview = context.preview;

  if (!preview || preview.year !== form.baselineYear || !preview.baseline) return null;

  return baselineValue(preview.baseline, form.targetKind);
}

/** El año elegido ya tiene su vista previa en pantalla (mientras llega la del año nuevo, se ve la anterior). */
export const previewReady = (form: WizardForm, context: WizardContext): boolean => !!context.preview && context.preview.year === form.baselineYear && !!context.preview.baseline;

function validateBase(form: WizardForm, context: WizardContext): FieldErrors {
  const errors: FieldErrors = {};
  const years = closedYears(context.preview);

  if (form.baselineYear === null) errors.baselineYear = 'Elige el año de tu línea base.';
  else if (context.preview && !years.some((y) => y.year === form.baselineYear)) errors.baselineYear = `${form.baselineYear} aún no termina o no tiene viajes: elige un año cerrado.`;
  else if (previewReady(form, context) && !(context.preview!.baseline!.kgCo2 > 0)) errors.baselineYear = `En ${form.baselineYear} no hay emisiones calculadas.`;

  return errors;
}

/** Hitos (intermedios + el del año meta) en kg o kg/t·km, o el primer problema que tienen. */
export function milestonePoints(form: WizardForm, measure: Measure): { readonly points: readonly Milestone[]; readonly error: string | null } {
  const target = parseNumber(form.targetYear);
  const base = form.baselineYear;
  const points: Milestone[] = [];
  let previous = base ?? 0;

  for (const [index, row] of form.milestones.entries()) {
    const year = isInteger(row.year) ? Number(row.year) : null;
    const value = parseNumber(row.value);
    const n = index + 1;

    if (year === null || value === null) return { points, error: `Completa el año y el valor del hito ${n}.` };
    if (value <= 0) return { points, error: `El valor del hito ${n} debe ser mayor que cero.` };
    if (year <= previous) return { points, error: `El año del hito ${n} debe ser posterior a ${previous}.` };
    if (target !== null && year >= target) return { points, error: `El año del hito ${n} debe ser anterior al año meta (${target}).` };

    previous = year;
    points.push({ year, targetValue: value * measure.divisor });
  }

  const final = parseNumber(form.finalValue);

  if (target !== null && final !== null && final > 0) points.push({ year: target, targetValue: final * measure.divisor });

  return { points, error: null };
}

function validateTarget(form: WizardForm, context: WizardContext): FieldErrors {
  const errors: FieldErrors = {};
  const target = isInteger(form.targetYear) ? Number(form.targetYear) : null;

  if (form.targetKind === 'INTENSITY_TKM' && previewReady(form, context) && context.preview!.baseline!.kgPerTkm === null) errors.targetKind = `En ${form.baselineYear} no hay t·km: no se puede medir intensidad.`;

  if (form.targetYear.trim() === '') errors.targetYear = 'Indica el año meta.';
  else if (target === null) errors.targetYear = 'Escribe el año con 4 cifras.';
  else if (form.baselineYear !== null && target <= form.baselineYear) errors.targetYear = `Debe ser posterior a ${form.baselineYear}.`;
  else if (target > MAX_TARGET_YEAR) errors.targetYear = `No puede pasar de ${MAX_TARGET_YEAR}.`;

  if (form.pathwayKind === 'LINEAR') {
    const pct = effectivePct(form, context);

    if (form.templateId && pct === null && !errors.targetYear) errors.template = 'No pudimos calcular esa plantilla para estos años.';
    else if (pct === null) errors.reductionPct = form.reductionPct.trim() === '' ? 'Indica cuánto quieres reducir o elige una plantilla.' : 'Escribe un porcentaje válido.';
    else if (pct <= 0 || pct >= 100) errors[form.templateId ? 'template' : 'reductionPct'] = form.templateId ? `Con esta plantilla la reducción sería ${formatDecimal(pct, 1)} %: debe estar entre 0 y 100 %. Acorta el plazo o usa tu propio porcentaje.` : 'Debe ser mayor que 0 % y menor que 100 %.';
  } else {
    const final = parseNumber(form.finalValue);
    const { error } = milestonePoints(form, measureFor(form.targetKind));

    if (form.finalValue.trim() === '') errors.finalValue = 'Indica el valor que quieres tener en el año meta.';
    else if (final === null || final <= 0) errors.finalValue = 'Debe ser un número mayor que cero.';

    if (error) errors.milestones = error;
  }

  return errors;
}

function validateRules(form: WizardForm): FieldErrors {
  const errors: FieldErrors = {};
  const range = (key: 'significance' | 'tolOk' | 'tolRisk' | 'minCoverage', min: number, max: number, text: string): number | null => {
    const value = parseNumber(form[key]);

    if (value === null || value < min || value > max) errors[key] = text;

    return value;
  };

  range('significance', 0, 100, 'Escribe un porcentaje entre 0 y 100.');
  const ok = range('tolOk', 0, 1000, 'Escribe un porcentaje desde 0.');
  const risk = range('tolRisk', 0, 1000, 'Escribe un porcentaje desde 0.');

  if (ok !== null && risk !== null && risk < ok && !errors.tolRisk) errors.tolRisk = 'No puede ser menor que la de «vas al ritmo».';

  range('minCoverage', 0, 100, 'Escribe un porcentaje entre 0 y 100.');

  if (form.bauGrowth.trim() !== '') {
    const growth = parseNumber(form.bauGrowth);

    if (growth === null || growth < -100 || growth > 1000) errors.bauGrowth = 'Escribe un porcentaje entre −100 y 1.000.';
  }

  return errors;
}

function validateReview(form: WizardForm): FieldErrors {
  const name = form.name.trim();

  return name === '' ? { name: 'Ponle un nombre al plan.' } : name.length > NAME_MAX ? { name: `Máximo ${NAME_MAX} caracteres.` } : {};
}

/** Errores de un paso. */
export function stepErrors(step: WizardStep, form: WizardForm, context: WizardContext): FieldErrors {
  return [validateBase, validateTarget, (f: WizardForm) => validateRules(f), (f: WizardForm) => validateReview(f)][step](form, context);
}

/** Errores de todos los pasos hasta el indicado (un paso no es válido si uno anterior dejó de serlo). */
export function allErrors(form: WizardForm, context: WizardContext): FieldErrors {
  return { ...stepErrors(0, form, context), ...stepErrors(1, form, context), ...stepErrors(2, form, context), ...stepErrors(3, form, context) };
}

/** El paso se puede dejar atrás: sin errores y, en el primero, con la línea base del año elegido a la vista. */
export function canAdvance(step: WizardStep, form: WizardForm, context: WizardContext): boolean {
  if (Object.keys(stepErrors(step, form, context)).length > 0) return false;

  return step === 0 ? previewReady(form, context) : step === 1 ? baseOf(form, context) !== null : true;
}

/** Primer paso con errores (o `null`). */
export function firstInvalidStep(form: WizardForm, context: WizardContext): WizardStep | null {
  for (const step of [0, 1, 2, 3] as const) if (!canAdvance(step, form, context)) return step;

  return null;
}

/* ───────────── Envío ───────────── */

const sameAsDefault = (text: string, fallback: number): boolean => parseNumber(text) === fallback;

/** El borrador que se envía: solo las reglas que la persona cambió (el servicio pone el resto); `null` si el formulario no es válido. */
export function buildDraft(form: WizardForm, context: WizardContext): PlanDraft | null {
  if (firstInvalidStep(form, context) !== null || form.baselineYear === null) return null;

  const measure = measureFor(form.targetKind);
  const rule = (key: 'significance' | 'tolOk' | 'tolRisk' | 'minCoverage'): number | undefined => (sameAsDefault(form[key], RULE_DEFAULTS[key]) ? undefined : (parseNumber(form[key]) ?? undefined));
  const growth = parseNumber(form.bauGrowth);
  const common = {
    name: form.name.trim(),
    baselineYear: form.baselineYear,
    targetKind: form.targetKind,
    pathwayKind: form.pathwayKind,
    targetYear: Number(form.targetYear),
    significanceThresholdPct: rule('significance'),
    tolOkPct: rule('tolOk'),
    tolRiskPct: rule('tolRisk'),
    minCoveragePct: rule('minCoverage'),
    bauGrowthPct: growth ?? undefined,
  };

  if (form.pathwayKind === 'CUSTOM') return { ...common, milestones: milestonePoints(form, measure).points };

  return form.templateId ? { ...common, pathwayReferenceId: form.templateId } : { ...common, targetReductionPct: parseNumber(form.reductionPct) ?? undefined };
}

/* ───────────── Vista previa de la trayectoria ───────────── */

export interface PreviewSeries {
  readonly labels: readonly string[];
  readonly years: readonly number[];
  readonly baseline: number;
  /** Meta por año, en la medida que se muestra (t CO₂ o kg CO₂/t·km); el primer punto es la línea base. */
  readonly target: readonly number[];
  readonly measure: Measure;
}

/** Solo para dibujar: interpola la meta año a año entre la línea base y el año meta (lineal o por hitos). Lo que vale lo valida y calcula el servidor. */
export function previewSeries(form: WizardForm, context: WizardContext): PreviewSeries | null {
  const base = baseOf(form, context);
  const target = isInteger(form.targetYear) ? Number(form.targetYear) : null;

  if (base === null || form.baselineYear === null || target === null || target <= form.baselineYear || target > MAX_TARGET_YEAR) return null;

  const measure = measureFor(form.targetKind);
  let anchors: { year: number; value: number }[] = [];

  if (form.pathwayKind === 'LINEAR') {
    const pct = effectivePct(form, context);

    if (pct === null || pct <= 0 || pct >= 100) return null;

    anchors = [{ year: form.baselineYear, value: base }, { year: target, value: base * (1 - pct / 100) }];
  } else {
    const { points, error } = milestonePoints(form, measure);

    if (error || points.length === 0 || points[points.length - 1].year !== target) return null;

    anchors = [{ year: form.baselineYear, value: base }, ...points.map((p) => ({ year: p.year, value: p.targetValue }))];
  }

  const years: number[] = [];
  const values: number[] = [];

  for (let year = form.baselineYear; year <= target; year++) {
    const next = anchors.findIndex((a) => a.year >= year);
    const to = anchors[next];
    const from = next > 0 ? anchors[next - 1] : to;
    const value = from.year === to.year ? to.value : from.value + ((to.value - from.value) * (year - from.year)) / (to.year - from.year);

    years.push(year);
    values.push(measureNumber(value, measure));
  }

  return { labels: years.map(String), years, baseline: measureNumber(base, measure), target: values, measure };
}

/** Lo que la meta implica en cifras: reducción total y por año, en la medida del objetivo. */
export function implication(series: PreviewSeries): { readonly total: number; readonly perYear: number; readonly final: number } {
  const final = series.target[series.target.length - 1];
  const total = series.baseline - final;

  return { total, perYear: total / (series.years.length - 1), final };
}

/* ───────────── Errores del servidor ───────────── */

/** Campo del formulario al que apunta la ruta del cuerpo que informa el servidor (`body.target_year`…). */
const SERVER_FIELD: Readonly<Record<string, FieldKey>> = {
  baseline_year: 'baselineYear',
  target_kind: 'targetKind',
  target_year: 'targetYear',
  target_reduction_pct: 'reductionPct',
  pathway_reference_id: 'template',
  milestones: 'milestones',
  significance_threshold_pct: 'significance',
  tol_ok_pct: 'tolOk',
  tol_risk_pct: 'tolRisk',
  min_coverage_pct: 'minCoverage',
  bau_growth_pct: 'bauGrowth',
  name: 'name',
};

export interface MappedError {
  readonly fields: FieldErrors;
  /** Mensaje general (del catálogo, con tuteo) cuando el error no es de un campo. */
  readonly banner: string | null;
  /** Paso al que volver para corregir. */
  readonly step: WizardStep;
  /** Ya hay un plan activo: no se ofrece «Crear y activar». */
  readonly blocksActivation: boolean;
}

/** Texto de campo de cada código del dominio (mensajes cortos; el resto del mensaje sale del catálogo de errores). */
const CODE_FIELD: Readonly<Record<string, readonly [FieldKey, string]>> = {
  BASELINE_YEAR_NOT_CLOSED: ['baselineYear', 'Ese año aún no termina: elige un año calendario cerrado.'],
  BASELINE_NOT_AVAILABLE: ['baselineYear', 'Ese año no tiene una línea base utilizable. Prueba con otro año o con otro tipo de objetivo.'],
  REFERENCE_NOT_VERIFIED: ['template', 'Esa plantilla ya no está disponible. Elige otra o escribe tu porcentaje.'],
};

/**
 * Lleva el error del servidor al campo que lo causó: primero por la ruta que informa (`details`), después por el código del dominio
 * (`INVALID_TARGET` se explica con lo que el formulario ya sabe validar) y, si no hay campo, queda como mensaje general.
 */
export function mapCreateError(error: AppError, form: WizardForm, context: WizardContext): MappedError {
  const fields: FieldErrors = {};

  for (const issue of error.details) {
    const key = SERVER_FIELD[issue.field.split('.').pop() ?? ''];

    if (key && !fields[key]) fields[key] = issue.message?.trim() || error.message;
  }

  const coded = CODE_FIELD[error.code];

  if (coded && !fields[coded[0]]) fields[coded[0]] = coded[1];

  if (error.code === 'INVALID_TARGET' && Object.keys(fields).length === 0) Object.assign(fields, allErrors(form, context));

  const keys = Object.keys(fields) as FieldKey[];
  const step = keys.length === 0 ? 3 : (Math.min(...keys.map((k) => FIELD_STEP[k])) as WizardStep);

  return { fields, banner: keys.length === 0 ? error.message : null, step, blocksActivation: error.code === 'PLAN_ALREADY_ACTIVE' };
}

/* ───────────── Textos ───────────── */

/** «Absoluto: −21 % · de 1.234 t CO₂ a 975 t CO₂». */
export function targetSummary(series: PreviewSeries | null): string {
  if (!series) return '';

  const pct = ((series.baseline - series.target[series.target.length - 1]) / series.baseline) * 100;
  const f = (v: number): string => formatDecimal(v, series.measure.divisor > 1 && Math.abs(v) < 100 ? 1 : series.measure.decimals);

  return `${f(series.baseline)} → ${f(series.target[series.target.length - 1])} ${series.measure.unit} · ${formatDecimal(pct, 1)} %`;
}

/**
 * Errores que se muestran: todos los del paso una vez que la persona intentó avanzar; antes, solo los de campos que ya escribió
 * (un campo vacío que aún no tocó no se marca en rojo).
 */
export function visibleErrors(errors: FieldErrors, form: WizardForm, attempted: boolean): FieldErrors {
  if (attempted) return errors;

  const typed: Readonly<Record<FieldKey, boolean>> = {
    baselineYear: form.baselineYear !== null,
    targetKind: true,
    targetYear: form.targetYear.trim() !== '',
    reductionPct: form.reductionPct.trim() !== '',
    template: form.templateId !== null,
    milestones: form.milestones.length > 0 || form.finalValue.trim() !== '',
    finalValue: form.finalValue.trim() !== '',
    significance: true,
    tolOk: true,
    tolRisk: true,
    minCoverage: true,
    bauGrowth: true,
    name: form.nameTouched,
  };

  return Object.fromEntries(Object.entries(errors).filter(([key]) => typed[key as FieldKey])) as FieldErrors;
}
