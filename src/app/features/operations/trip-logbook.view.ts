import { ManualLastTrip, ManualResult, PreviewMissing, RepeatedTrip, TripPreview } from '../../domain/models/manual-trips';
import { ManualTripOutcome } from '../../domain/models/manual-trips';
import { TripDetail, TripQuality, TripQualityCode } from '../../domain/models/operations';
import { DISTANCE_FIELD } from './completion.view';
import { routeText } from './operations.view';

const KG = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });
const TONS = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const SHORT_DAY = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const part = (parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes): string => parts.find((p) => p.type === type)?.value ?? '';

/** Hoy en la zona horaria de quien registra, como `AAAA-MM-DD`. Es el único valor que se propone: la fecha del viaje. */
export function todayIso(now: Date = new Date()): string {
  const pad = (value: number): string => String(value).padStart(2, '0');

  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** «15 mar»: la fecha corta de un viaje; sin fecha, texto vacío. */
export function shortDay(iso: string | null): string {
  if (!iso) return '';

  const time = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);

  if (Number.isNaN(time)) return '';

  const parts = SHORT_DAY.formatToParts(time);

  return `${part(parts, 'day')} ${part(parts, 'month').replace('.', '')}`;
}

/** El resultado del servidor en dos unidades de lectura: kg y toneladas (cambio de unidad para mostrar, no un cálculo de emisiones). */
export function co2Display(kg: number | null): { readonly kg: string; readonly tons: string } | null {
  return kg === null ? null : { kg: KG.format(kg), tons: TONS.format(kg / 1000) };
}

/** Tono de la insignia de calidad del dato: la paleta de estados de la plataforma. */
export const QUALITY_TONE: Readonly<Record<TripQualityCode, 'ok' | 'info' | 'warn' | 'muted'>> = { HIGH: 'ok', MEDIUM: 'info', REFERENCE: 'warn', INCOMPLETE: 'muted' };

/** La ruta del último viaje con su fecha: «Yumbo → Cartago · 15 mar». */
export function lastTripLabel(last: ManualLastTrip): string {
  const day = shortDay(last.tripDate);

  return `${routeText(last.origin, last.destination)}${day ? ` · ${day}` : ''}`;
}

/** El último viaje solo se puede repetir si sus dos lugares tienen código (si no, hay que elegirlos de nuevo). */
export const canRepeat = (last: ManualLastTrip | null): last is ManualLastTrip => !!last && !!last.origin.code && !!last.destination.code;

/** Ids de los campos del formulario a los que lleva cada «Falta…». */
export const FIELD_IDS = { vehicle: 'lb-vehicle', date: 'lb-date', origin: 'lb-origin', destination: 'lb-destination', cargo: 'lb-cargo', value: 'lb-value', distance: 'lb-distance' } as const;

const DISTANCE_CODES: ReadonlySet<string> = new Set(['DISTANCE_REQUIRED_INTRAMUNICIPAL', 'ROUTE_PENDING']);

/** El servidor pide la distancia: el viaje es dentro de un municipio, no hay ruta o la ruta no respondió. */
export const distanceRequired = (preview: TripPreview | null): boolean =>
  !!preview && (preview.pendingRoute || preview.result.reason === 'DISTANCE_REQUIRED_INTRAMUNICIPAL' || preview.result.missingFields.includes(DISTANCE_FIELD) || preview.missing.some((item) => DISTANCE_CODES.has(item.code)));

export interface MissingAction {
  readonly message: string;
  /** Campo al que lleva la acción; `null` si lo que falta no se escribe aquí. */
  readonly fieldId: string | null;
  readonly actionLabel: string | null;
}

/** Cada «Falta…» con su siguiente paso: la distancia se escribe en su campo; el consumo real, en el suyo; lo demás se explica y se completa después. */
export function missingActions(preview: TripPreview): readonly MissingAction[] {
  const energy = preview.result.missingFields.some((field) => field.startsWith('consumption') || field.startsWith('efficiency'));

  return preview.missing.map((item: PreviewMissing): MissingAction => {
    if (DISTANCE_CODES.has(item.code)) return { message: item.message, fieldId: FIELD_IDS.distance, actionLabel: 'Escribir los km' };

    if (energy && item.code === preview.result.reason) return { message: item.message, fieldId: FIELD_IDS.value, actionLabel: 'Escribir el consumo' };

    return { message: item.message, fieldId: null, actionLabel: null };
  });
}

/** Lo que el servidor devolvió al guardar, en una línea para la lista de la sesión. */
export const savedKgLabel = (result: ManualResult): string => (result.status === 'CALCULATED' ? (co2Display(result.kgCo2)?.kg ?? '—') : '—');

/** Una línea por candidato repetido: «M-000118 · 12 nov · Yumbo → Cartago · Manual». */
export function candidateLabel(candidate: RepeatedTrip): string {
  const day = shortDay(candidate.tripDate);

  return [candidate.tripId ?? 'Sin ID', day, routeText(candidate.origin, candidate.destination), candidate.source === 'MANUAL' ? 'Manual' : 'Archivo'].filter(Boolean).join(' · ');
}

/** Un viaje guardado en esta sesión de trabajo (no es historial: se pierde al salir o cambiar de empresa). */
export interface SessionTrip {
  readonly id: string;
  readonly tripId: string | null;
  readonly plate: string | null;
  readonly tripDate: string | null;
  readonly origin: string | null;
  readonly destination: string | null;
  readonly status: ManualTripOutcome['result']['status'];
  readonly kgCo2: number | null;
  readonly quality: TripQuality | null;
  readonly voided: boolean;
  /** El detalle tal como lo devolvió el servidor: de aquí sale si se puede anular. */
  readonly detail: TripDetail;
}

/** El viaje guardado como fila de la lista de la sesión. */
export function sessionTripOf(outcome: ManualTripOutcome): SessionTrip {
  const { trip, result } = outcome;

  return {
    id: trip.id,
    tripId: trip.tripId,
    plate: trip.plate,
    tripDate: trip.tripDate,
    origin: trip.origin.label,
    destination: trip.destination.label,
    status: result.status,
    kgCo2: result.kgCo2,
    quality: trip.quality,
    voided: false,
    detail: trip,
  };
}

/** Lo mínimo del formulario que decide si se puede guardar. */
export interface LogbookFormState {
  readonly date: string;
  readonly vehicle: unknown;
  readonly needsFuel: boolean;
  readonly fuelChoice: string;
  readonly origin: unknown;
  readonly destination: unknown;
  readonly consumption: string;
  readonly consumptionUnit: string;
  readonly efficiency: string;
  readonly efficiencyUnit: string;
}

/** Los campos que faltan antes de guardar, por nombre de campo; vacío si el formulario está completo. */
export function logbookProblems(form: LogbookFormState): Record<string, string> {
  const problems: Record<string, string> = {};

  if (!form.date) problems['date'] = 'Elige la fecha del viaje.';

  if (!form.vehicle) problems['vehicle'] = 'Elige un vehículo de la lista.';
  else if (form.needsFuel && !form.fuelChoice) problems['fuel'] = 'Elige el combustible del viaje.';

  if (!form.origin) problems['origin'] = 'Elige un municipio de la lista.';

  if (!form.destination) problems['destination'] = 'Elige un municipio de la lista.';

  if (form.consumption.trim() && !form.consumptionUnit) problems['unit'] = 'Elige la unidad.';

  if (form.efficiency.trim() && !form.efficiencyUnit) problems['efficiencyUnit'] = 'Elige la unidad.';

  return problems;
}
