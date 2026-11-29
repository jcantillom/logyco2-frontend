import { AppError } from '../../core/errors/app-error';
import { CappedCount, DedupFilter, OperationsView, TripDetail, TripPlace, TripQuantity, TripStatus } from '../../domain/models/operations';
import { unitLabel } from '../../shared/ui/footprint.format';
import { placeText } from '../imports/duplicates.view';
import { BASIS_LABELS, ORIGIN_LABELS } from '../vehicles/vehicle-efficiency.view';
import { FUEL_LABELS } from '../vehicles/vehicles.labels';

export const NONE = '—';

export const FIT_MIN_ROWS = 5;
export const FIT_MAX_ROWS = 50;

/** «Ajustar a la pantalla»: filas que caben en `available` px (el espacio de la tarjeta de la lista sin el paginador), descontada la cabecera. Entre 5 y 50. */
export function fitPageSize(available: number, headerHeight: number, rowHeight: number): number {
  if (!(available > 0) || !(rowHeight > 0)) return FIT_MIN_ROWS;

  return Math.min(FIT_MAX_ROWS, Math.max(FIT_MIN_ROWS, Math.floor((available - Math.max(0, headerHeight)) / rowHeight)));
}

const COUNT = new Intl.NumberFormat('es-CO');
const DISTANCE = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });
const TONS = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
const KG = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 3 });
const FACTOR = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 6 });
const QUANTITY = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 4 });
const DAY = new Intl.DateTimeFormat('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
const MOMENT = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short' });

/** Etiquetas de las pestañas (las del diseño; «Inconsistencias» es el estado BLOQUEADO del servidor). */
export const VIEW_LABELS: Readonly<Record<OperationsView, string>> = {
  all: 'Todos los viajes',
  calculated: 'Calculados',
  pending: 'Por completar',
  issues: 'Inconsistencias',
  shared: 'Compartidos',
};

export const STATUS_OPTIONS: readonly { readonly value: 'CALCULATED' | 'PENDING' | 'BLOCKED'; readonly label: string }[] = [
  { value: 'CALCULATED', label: 'Calculado' },
  { value: 'PENDING', label: 'Por completar' },
  { value: 'BLOCKED', label: 'Inconsistencia' },
];

/** Qué viajes entran: los que cuentan por defecto y, con un filtro explícito, los demás con su estado (nunca suman). */
export const DEDUP_OPTIONS: readonly { readonly value: DedupFilter; readonly label: string }[] = [
  { value: 'counted', label: 'Solo los que cuentan' },
  { value: 'duplicates', label: 'Duplicados confirmados' },
  { value: 'auto_resolved', label: 'Resueltos automáticamente' },
  { value: 'held', label: 'Posibles duplicados retenidos' },
  { value: 'all_states', label: 'Todos, con su estado' },
];

/** Etiqueta de estado de la fila: un duplicado que resolvió el sistema se distingue del confirmado por una persona; el resto, la del servidor. */
export const AUTO_RESOLVED_LABEL = 'Resuelto automáticamente';
export const AUTO_RESOLVED_HINT = 'El sistema lo resolvió solo: es el mismo viaje repetido y no suma a tus totales.';
export const stateLabelText = (stateLabel: string, autoResolved: boolean): string => (autoResolved ? AUTO_RESOLVED_LABEL : stateLabel);

export type Tone = 'success' | 'warning' | 'danger' | 'info';

/** Color del chip por estado; el texto del chip es siempre el del servidor, así que el color no es la única señal. */
export const statusTone = (status: TripStatus): Tone => (status === 'CALCULATED' ? 'success' : status === 'PENDING' ? 'warning' : status === 'BLOCKED' ? 'danger' : 'info');

/** Color del chip del viaje: un viaje anulado no es un error ni un éxito (neutro); el resto, por su estado. */
export const tripTone = (status: TripStatus, dedupStatus: string): Tone => (dedupStatus === 'VOIDED' ? 'info' : statusTone(status));

export const sharedTone = (state: string): Tone => (state === 'CONFIRMED_MATCH' ? 'success' : state === 'CONFLICTING_DATA' ? 'danger' : 'warning');

/** «254» o «10.000+» cuando el conteo llegó acotado. */
export const countText = (count: CappedCount | null | undefined): string => (count ? `${COUNT.format(count.value)}${count.capped ? '+' : ''}` : '');

/** «15/03/2026» de una fecha ISO (solo cuenta el día, sin zona horaria); sin fecha, «—». */
export function dayText(iso: string | null): string {
  if (!iso) return NONE;

  const time = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);

  return Number.isNaN(time) ? iso : DAY.format(time);
}

export function momentText(iso: string | null): string {
  if (!iso) return NONE;

  const time = Date.parse(iso);

  return Number.isNaN(time) ? iso : MOMENT.format(time);
}

export const distanceText = (km: number | null): string => (km === null ? NONE : DISTANCE.format(km));
/** Marca de una carga que el servidor derivó de kilogramos (`cargo_converted_from_kg`). */
export const CONVERTED_FROM_KG = 'Convertida de kg';
export const CONVERTED_FROM_KG_HINT = 'El archivo conserva su valor original en kilogramos.';

export const tonsText = (tons: number | null): string => (tons === null ? NONE : TONS.format(tons));
export const kgText = (kg: number | null): string => (kg === null ? NONE : KG.format(kg));
export const factorText = (value: number | null): string => (value === null ? NONE : FACTOR.format(value));

/** Combustible en español; un código fuera del vocabulario se muestra tal cual, nunca inventado. */
export const fuelText = (code: string | null): string => (code === null ? NONE : (FUEL_LABELS[code] ?? code));

const placeOrNone = (place: TripPlace): string => (place.label ? placeText(place.label) : NONE);

/** Mensaje del listado: el catálogo compartido pide 3 caracteres, pero aquí el mínimo es 2 (`SEARCH_MIN_LENGTH`). */
export function listErrorText(error: AppError | null): string {
  if (error?.code === 'SEARCH_TOO_SHORT') return 'Escribe al menos 2 caracteres para buscar.';

  return error?.message ?? 'No se pudieron cargar los viajes.';
}

/** Mensaje del detalle: un viaje que ya no existe se dice en singular y con la salida (el catálogo habla de «alguno de los viajes»). */
export function detailErrorText(error: AppError | null): string {
  if (error?.code === 'TRIP_NOT_FOUND' || error?.status === 404) return 'Este viaje ya no está disponible. Actualiza la lista.';

  return error?.message ?? 'No se pudo cargar el detalle del viaje.';
}

/** Origen y destino por separado (para mostrarlos en dos líneas); si falta un extremo se dice «—». */
export const routePlaces = (origin: TripPlace, destination: TripPlace): readonly [string, string] => [placeOrNone(origin), placeOrNone(destination)];

/** «Yumbo» y «Valle del Cauca» de «Yumbo, Valle del Cauca»: el municipio va primero y el departamento queda debajo, atenuado. */
export function splitPlace(text: string): readonly [string, string] {
  const at = text.indexOf(',');

  return at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at + 1).trim()];
}

/** «Yumbo → Palmira»; si falta un extremo se dice «—», no se adivina. */
export const routeText = (origin: TripPlace, destination: TripPlace): string => routePlaces(origin, destination).join(' → ');

/** Una cantidad con su unidad («8 km/gal»); sin cantidad, «—». */
export const quantityText = (value: TripQuantity): string => {
  if (value.quantity === null) return NONE;

  const amount = QUANTITY.format(value.quantity);

  return value.unit ? `${amount} ${unitLabel(value.unit)}` : amount;
};

/**
 * El rendimiento con el que se calculó el viaje y de dónde salió, tal como lo dice el servidor. Si se usó el del vehículo, el valor es el del registro
 * (lo que declaró la fila no existe) y el detalle largo (nota, fecha y quién lo declaró) va aparte, como ayuda. Sin origen, lo de siempre: lo de la
 * fila y el método de cálculo.
 */
export function efficiencyDisplay(d: Pick<TripDetail, 'efficiency' | 'efficiencyLabel' | 'vehicleEfficiency' | 'methodLabel'>): { readonly value: string; readonly hint: string | null; readonly tip: string | null } {
  const record = d.vehicleEfficiency;

  if (!record) return { value: quantityText(d.efficiency), hint: d.efficiencyLabel ?? d.methodLabel, tip: null };

  const label = d.efficiencyLabel ?? ORIGIN_LABELS[record.origin].text;
  const when = dayText(record.measuredOn ?? record.declaredAt);
  const hint = [`${label}${record.basis ? ` (${BASIS_LABELS[record.basis]})` : ''}`, record.isCurrent ? null : 'valor anterior', when].filter(Boolean).join(' · ');
  const tip = [record.note, record.measuredOn ? `Medido el ${when}` : `Declarado el ${when}`, record.declaredByName ? `por ${record.declaredByName}` : null, record.isCurrent ? null : 'El vehículo tiene ahora otro rendimiento; este viaje no se recalcula solo'].filter(Boolean).join(' · ');

  return { value: quantityText({ quantity: record.value, unit: record.unit }), hint, tip };
}
