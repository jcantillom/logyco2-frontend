import { EstimateRequest, Initiative, InitiativeDraft, InitiativeInputs, Lever, LeverInputField, LeverReference, ScopeFilter } from '../../domain/models/reduction';
import { formatDecimal } from '../../shared/ui/number-format';

/** Cómo se dibuja un campo de la palanca: número, texto largo o elección de combustible. */
export type ControlKind = 'number' | 'text' | 'fuel';

/** Control de formulario generado a partir de un campo de `input_schema`: nada de esto está escrito a mano por palanca. */
export interface FieldControl {
  readonly key: string;
  readonly label: string;
  readonly kind: ControlKind;
  readonly unit: string | null;
  readonly min: number | null;
  readonly minExclusive: boolean;
  readonly max: number | null;
  readonly required: boolean;
  readonly help: string | null;
  readonly defaultValue: string;
}

const KIND_OF: Readonly<Record<LeverInputField['type'], ControlKind>> = { percent: 'number', ratio: 'number', kg_co2_per_year: 'number', number: 'number', text: 'text', fuel_code: 'fuel' };

export const controlsFor = (lever: Lever | null): FieldControl[] =>
  (lever?.inputFields ?? []).map((f) => ({
    key: f.key,
    label: f.label,
    kind: KIND_OF[f.type] ?? 'number',
    unit: f.type === 'percent' && !f.unit ? '%' : f.unit,
    min: f.min,
    minExclusive: f.minExclusive,
    max: f.max,
    required: f.required,
    help: f.help,
    defaultValue: f.defaultValue === null ? '' : String(f.defaultValue),
  }));

/** Número escrito por la persona: acepta coma o punto decimal y espacios («5,5», «1 200»); `null` si no es un número. */
export function parseNumber(raw: string): number | null {
  const clean = raw.trim().replace(/\s+/g, '').replace(',', '.');

  if (clean === '' || !/^-?\d*\.?\d+$|^-?\d+\.$/.test(clean)) return null;

  const value = Number(clean);

  return Number.isFinite(value) ? value : null;
}

const bound = (n: number): string => formatDecimal(n, 4);

/** Mensaje de error de un campo o `null` si está bien. Los límites salen del esquema de la palanca. */
export function validateField(control: FieldControl, raw: string): string | null {
  const value = raw.trim();

  if (value === '') return control.required ? 'Este dato es obligatorio.' : null;
  if (control.kind !== 'number') return null;

  const n = parseNumber(value);

  if (n === null) return 'Escribe un número.';
  if (control.min !== null && (control.minExclusive ? n <= control.min : n < control.min)) return control.minExclusive ? `Debe ser mayor que ${bound(control.min)}.` : `Debe ser ${bound(control.min)} o más.`;
  if (control.max !== null && n > control.max) return `Debe ser ${bound(control.max)} o menos.`;

  return null;
}

export type FieldValues = Readonly<Record<string, string>>;

export function validateInputs(controls: readonly FieldControl[], values: FieldValues): Record<string, string> {
  const errors: Record<string, string> = {};

  for (const c of controls) {
    const error = validateField(c, values[c.key] ?? '');

    if (error) errors[c.key] = error;
  }

  return errors;
}

/** Valores iniciales: al crear, los `default` del esquema; al editar, lo guardado en la iniciativa. */
export function initialValues(controls: readonly FieldControl[], saved?: InitiativeInputs): Record<string, string> {
  return Object.fromEntries(controls.map((c) => [c.key, saved && saved[c.key] !== undefined ? String(saved[c.key]) : saved ? '' : c.defaultValue]));
}

/** Entradas listas para enviar: números como números, vacíos omitidos. */
export function inputsFrom(controls: readonly FieldControl[], values: FieldValues): InitiativeInputs {
  const out: Record<string, string | number> = {};

  for (const c of controls) {
    const raw = (values[c.key] ?? '').trim();

    if (raw === '') continue;
    out[c.key] = c.kind === 'number' ? (parseNumber(raw) as number) : raw;
  }

  return out;
}

/** La referencia del catálogo que se puede adoptar con un botón (nunca se aplica sola) y el campo que llenaría. */
export interface ReferenceHint {
  readonly reference: LeverReference;
  readonly field: string;
  readonly value: number;
  readonly text: string;
}

export function referenceHint(lever: Lever | null): ReferenceHint | null {
  const reference = lever?.references.find((r) => r.typical !== null && r.unit.includes('%'));
  const field = lever?.inputFields.find((f) => f.type === 'percent' && f.required) ?? lever?.inputFields.find((f) => f.type === 'percent');

  if (!lever || !reference || !field || reference.typical === null) return null;

  const range = reference.low !== null && reference.high !== null ? ` (${formatDecimal(reference.low, 1)}–${formatDecimal(reference.high, 1)} %)` : '';
  const name = reference.sourceShortName ?? '';
  const year = reference.referenceYear !== null && !name.includes(String(reference.referenceYear)) ? String(reference.referenceYear) : '';
  const source = [name, year].filter((x) => x !== '').join(' ');

  return { reference, field: field.key, value: reference.typical, text: `${source ? `${source}: ` : ''}${formatDecimal(reference.typical, 1)} % de referencia${range}` };
}

export interface FormState {
  readonly leverCode: string;
  readonly scope: ScopeFilter;
  readonly values: FieldValues;
  readonly priceOverrideCop: number | null;
}

/** Solicitud de la estimación en seco; `null` si faltan datos o hay errores (no se pregunta al servidor con un formulario inválido). */
export function estimateRequestFor(lever: Lever | null, state: FormState): EstimateRequest | null {
  if (!lever) return null;

  const controls = controlsFor(lever);

  if (Object.keys(validateInputs(controls, state.values)).length > 0) return null;

  return { leverCode: lever.code, scopeFilter: state.scope, inputs: inputsFrom(controls, state.values), priceOverrideCop: state.priceOverrideCop };
}

export const emptyScope = (): ScopeFilter => ({ fuelCodes: [], configurationCodes: [], vehicleIds: [], modelYearMax: null });

/** «DIESEL, GASOLINE»-style: qué combustibles o configuraciones entran, o «Toda tu operación». */
export function scopeText(scope: ScopeFilter, fuelName: (code: string) => string = (c) => c): string {
  const parts = [...scope.fuelCodes.map(fuelName), ...scope.configurationCodes];

  return parts.length === 0 ? 'Toda tu operación' : parts.join(', ');
}

/** Alterna un código en una lista conservando el orden de selección. */
export const toggleCode = (list: readonly string[], code: string): string[] => (list.includes(code) ? list.filter((c) => c !== code) : [...list, code]);

export interface BaseForForm {
  readonly byFuel: readonly { fuelCode: string; name: string; kgCo2: number }[];
  readonly byConfiguration: readonly { configurationCode: string | null; name: string; kgCo2: number }[];
}

/** Kg de la línea base que entran en el alcance elegido (suma de datos reales; sin elegir, todo). Se usa solo para decir «aquí hay X t». */
export function scopeBaselineKg(base: BaseForForm | null, scope: ScopeFilter): number | null {
  if (!base) return null;
  if (scope.fuelCodes.length === 0 && scope.configurationCodes.length === 0) return base.byFuel.reduce((s, f) => s + f.kgCo2, 0);
  if (scope.fuelCodes.length > 0 && scope.configurationCodes.length === 0) return base.byFuel.filter((f) => scope.fuelCodes.includes(f.fuelCode)).reduce((s, f) => s + f.kgCo2, 0);

  // Combinar combustible y configuración exige el cruce que la línea base no trae: sin cifra antes que una inventada.
  return scope.fuelCodes.length === 0 ? base.byConfiguration.filter((c) => c.configurationCode && scope.configurationCodes.includes(c.configurationCode)).reduce((s, c) => s + c.kgCo2, 0) : null;
}

export interface FormFields {
  readonly name: string;
  readonly description: string;
  readonly ownerLabel: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly rampMonths: string;
  readonly capexCop: string;
  readonly opexAnnualCop: string;
  readonly usefulLifeYears: string;
  readonly priceOverrideCop: string;
}

export const emptyFields = (): FormFields => ({ name: '', description: '', ownerLabel: '', startDate: '', endDate: '', rampMonths: '0', capexCop: '', opexAnnualCop: '', usefulLifeYears: '', priceOverrideCop: '' });

export function fieldsOf(i: Initiative): FormFields {
  const s = (n: number | null): string => (n === null ? '' : String(n));

  return {
    name: i.name,
    description: i.description ?? '',
    ownerLabel: i.ownerLabel ?? '',
    startDate: i.startDate ?? '',
    endDate: i.endDate ?? '',
    rampMonths: String(i.rampMonths),
    capexCop: s(i.capexCop),
    opexAnnualCop: s(i.opexAnnualCop),
    usefulLifeYears: s(i.usefulLifeYears),
    priceOverrideCop: s(i.priceOverrideCop),
  };
}

export const NAME_MAX = 120;

/** Errores de los datos generales (por clave); vacío si todo está bien. */
export function validateFields(f: FormFields): Record<string, string> {
  const errors: Record<string, string> = {};
  const nonNegative = (key: keyof FormFields, label: string): void => {
    const raw = f[key].trim();

    if (raw === '') return;

    const n = parseNumber(raw);

    if (n === null || n < 0) errors[key] = `${label}: escribe un número desde 0.`;
  };

  if (f.name.trim().length < 3) errors['name'] = 'Ponle un nombre de al menos 3 letras.';
  if (f.name.trim().length > NAME_MAX) errors['name'] = `Máximo ${NAME_MAX} caracteres.`;
  if (f.startDate && f.endDate && f.endDate < f.startDate) errors['endDate'] = 'El fin no puede ser antes del inicio.';

  const ramp = parseNumber(f.rampMonths || '0');

  if (ramp === null || ramp < 0 || !Number.isInteger(ramp)) errors['rampMonths'] = 'Escribe meses enteros desde 0.';
  nonNegative('capexCop', 'Inversión');
  nonNegative('opexAnnualCop', 'Costo anual');
  nonNegative('usefulLifeYears', 'Vida útil');
  nonNegative('priceOverrideCop', 'Precio');

  return errors;
}

const optionalNumber = (raw: string): number | null => (raw.trim() === '' ? null : parseNumber(raw));

/** Cuerpo de la solicitud (crear): solo se envía lo escrito. */
export function draftFrom(lever: Lever, fields: FormFields, state: FormState): InitiativeDraft {
  const controls = controlsFor(lever);

  return {
    leverCode: lever.code,
    name: fields.name.trim(),
    description: fields.description.trim() || null,
    ownerLabel: fields.ownerLabel.trim() || null,
    startDate: fields.startDate || null,
    endDate: fields.endDate || null,
    rampMonths: parseNumber(fields.rampMonths || '0') ?? 0,
    scopeFilter: state.scope,
    inputs: inputsFrom(controls, state.values),
    capexCop: optionalNumber(fields.capexCop),
    opexAnnualCop: optionalNumber(fields.opexAnnualCop),
    usefulLifeYears: optionalNumber(fields.usefulLifeYears),
    priceOverrideCop: optionalNumber(fields.priceOverrideCop),
  };
}
