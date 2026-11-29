import { AppError } from '../../core/errors/app-error';
import { ManualFuel, ManualOptions, ManualResult, ManualTripOutcome, ReplaceOutcome } from '../../domain/models/manual-trips';
import { kgText } from './operations.view';

/** El dato del formulario al que corresponde cada nombre del cuerpo del servidor, para mostrar el error bajo el campo correcto. */
export const FIELD_OF_SERVER: Readonly<Record<string, string>> = {
  trip_date: 'date',
  plate: 'vehicle',
  origin: 'origin',
  destination: 'destination',
  distance_km: 'distance',
  consumption: 'value',
  efficiency: 'value',
  consumption_unit: 'unit',
  efficiency_unit: 'unit',
  cargo_ton: 'cargo',
  fuel_type: 'fuel',
};

/** Los códigos cuyo error pertenece a un solo dato del formulario. */
const SINGLE_FIELD_CODES: Readonly<Record<string, string>> = { DATE_OUT_OF_RANGE: 'date', PLATE_NOT_REGISTERED: 'vehicle', VEHICLE_FUEL_MISSING: 'fuel', UNIT_INCOMPATIBLE: 'unit' };

/** El error de un viaje, por dato del formulario (nombre → mensaje); `null` si no es un error de un dato (red caída, `COMPANY_BUSY`…) y se muestra aparte. */
export function serverFieldErrors(failure: AppError): Readonly<Record<string, string>> | null {
  const byField = Object.fromEntries(
    failure.details
      .filter((detail) => !!detail.message && (failure.code === 'INVALID_FIELD_VALUE' || failure.code === 'UNIT_INCOMPATIBLE'))
      .map((detail) => [FIELD_OF_SERVER[detail.field.split('.').at(-1) ?? ''] ?? '', detail.message as string]),
  );

  if (failure.code === 'INVALID_FIELD_VALUE' && Object.keys(byField).length > 0) return Object.fromEntries(Object.entries(byField).filter(([name]) => name !== ''));

  const field = SINGLE_FIELD_CODES[failure.code];

  return field ? { [field]: byField[field] ?? failure.message } : null;
}

/** Como `serverFieldErrors`, pero el rendimiento declarado tiene sus propios campos (`efficiency`, `efficiencyUnit`) en el formulario de la bitácora. */
export function logbookFieldErrors(failure: AppError): Readonly<Record<string, string>> | null {
  const fields = serverFieldErrors(failure);

  if (!fields) return null;

  const lastOf = (detail: { readonly field: string }): string => detail.field.split('.').at(-1) ?? '';
  const [onEfficiency, onConsumption] = [failure.details.filter((d) => !!d.message && lastOf(d).startsWith('efficiency')), failure.details.filter((d) => !!d.message && lastOf(d).startsWith('consumption'))];

  if (onEfficiency.length === 0) return fields;

  const moved: Record<string, string> = { ...fields };

  if (onConsumption.length === 0) {
    delete moved['value'];
    delete moved['unit'];
  }

  for (const detail of onEfficiency) moved[lastOf(detail) === 'efficiency_unit' ? 'efficiencyUnit' : 'efficiency'] = detail.message as string;

  return moved;
}

/** Mensaje de un error al corregir un viaje: casi todos son conflictos de estado del viaje y se dicen con su consecuencia. */
export function correctionErrorText(error: AppError): string {
  switch (error.code) {
    case 'TRIP_NOT_MANUAL':
      return 'Solo se pueden corregir los viajes registrados manualmente. Los de un archivo se corrigen cargándolo de nuevo.';
    case 'TRIP_ALREADY_VOIDED':
      return 'Este viaje ya fue anulado o corregido. Ábralo de nuevo desde Viajes para ver la versión vigente.';
    case 'TRIP_HAS_CONFIRMED_MATCH':
      return 'Este viaje ya fue confirmado con otra empresa; contacta al administrador.';
    case 'TRIP_VERSION_CONFLICT':
      return 'Alguien más modificó este viaje mientras lo corregías. Carga de nuevo el viaje y repite el cambio.';
    case 'IDEMPOTENCY_KEY_REUSED':
      return 'Esta corrección se identificó igual que otra distinta. Cierra el formulario y vuelve a intentarlo.';
    default:
      return error.message;
  }
}

/** Mensaje de un error de anulación: el catálogo habla de «completar» en los códigos compartidos con la Etapa 1. */
export function voidErrorText(error: AppError): string {
  if (error.code === 'TRIP_HAS_CONFIRMED_MATCH') return 'Este viaje ya está confirmado como compartido con una empresa vinculada: no se puede anular sin alterar lo confirmado.';

  return error.message;
}

/** Lo que el servidor calculó, dicho en una línea: nunca un valor de la pantalla. */
export function resultHeadline(result: ManualResult): string {
  if (result.status === 'CALCULATED') return `Emisiones del viaje: ${kgText(result.kgCo2)} kg CO₂`;

  if (result.status === 'DUPLICATE') return 'Quedó como duplicado: no suma';

  return result.reasonLabel ? `Por completar: ${result.reasonLabel}` : 'Por completar';
}

/** «Corregido: antes 412,3 kg → ahora 398,1 kg»: lo que contaba el viaje original y lo que cuenta el corregido, tal como lo dice el servidor. */
export function correctionHeadline(outcome: ReplaceOutcome): string {
  const kg = (value: number | null): string => (value === null ? 'sin calcular' : `${kgText(value)} kg`);

  return `Corregido: antes ${kg(outcome.effect.kgBefore)} → ahora ${kg(outcome.effect.kgAfter)}`;
}

/** El mensaje cortés anunciado al guardar. */
export function registrationAnnouncement(outcome: ManualTripOutcome): string {
  const head = outcome.created ? 'Viaje registrado.' : 'Este viaje ya estaba registrado.';

  return `${head} ${resultHeadline(outcome.result)}`;
}

export const fuelOf = (options: ManualOptions | null, code: string | null): ManualFuel | null => (code ? (options?.fuels.find((fuel) => fuel.value === code) ?? null) : null);

