import { CandidateDecision, ColumnRequirement, ImportFormat, ImportHeadline, ImportOutcome, ImportStatus, IssueSeverity, VehiclesDetected } from '../../domain/models/imports';
import { Label } from '../../shared/ui/labels';

const PHASES: Readonly<Record<string, string>> = {
  READING: 'Leyendo el archivo',
  REVIEWING: 'Revisando los datos',
  CALCULATING: 'Calculando emisiones',
  DONE: 'Revisión terminada',
};

/** Fase de la revisión en español; una fase que el cliente no conoce se muestra con un texto neutro. */
export const phaseLabel = (phase: string | null): string => (phase ? (PHASES[phase] ?? 'Procesando') : 'En cola, esperando su turno');

export const STATUS_LABELS: Readonly<Record<ImportStatus, Label>> = {
  QUEUED: { text: 'En cola', tone: 'neutral' },
  RUNNING: { text: 'Revisando', tone: 'info' },
  COMPLETED: { text: 'Lista', tone: 'success' },
  FAILED: { text: 'Falló', tone: 'danger' },
};

export const FORMAT_LABELS: Readonly<Record<ImportFormat, Label>> = {
  LOGYCO2_TEMPLATE: { text: 'Plantilla LOGYCA', tone: 'success' },
  CARITRANS: { text: 'Formato CARITRANS', tone: 'info' },
  UNRECOGNIZED: { text: 'No reconocido', tone: 'warning' },
};

export const REQUIREMENT_LABELS: Readonly<Record<ColumnRequirement, Label>> = {
  REQUIRED: { text: 'Obligatoria', tone: 'warning' },
  CONDITIONAL: { text: 'Condicional', tone: 'info' },
  RECOMMENDED: { text: 'Recomendada', tone: 'neutral' },
  OPTIONAL: { text: 'Opcional', tone: 'neutral' },
};

export const SEVERITY_LABELS: Readonly<Record<IssueSeverity, Label>> = {
  ERROR: { text: 'Error', tone: 'danger' },
  WARNING: { text: 'Aviso', tone: 'warning' },
  INFO: { text: 'Información', tone: 'info' },
};

/** `true` mientras la carga sigue en cola o en revisión. */
export const isRunning = (status: ImportStatus): boolean => status === 'QUEUED' || status === 'RUNNING';

/** Avance de 0 a 100; `null` (barra indeterminada) cuando el servidor aún no estima el total de filas. */
export function percent(rowsProcessed: number, rowsTotal: number | null): number | null {
  if (rowsTotal === null || rowsTotal <= 0) return null;

  return Math.min(100, Math.round((rowsProcessed / rowsTotal) * 100));
}

/** «Filas de muestra»: «filas 2, 9» o «fila 2». */
export const sampleRows = (rows: readonly number[]): string => (rows.length === 0 ? '' : `${rows.length === 1 ? 'fila' : 'filas'} ${rows.join(', ')}`);

/** Decisión ya tomada sobre un vehículo detectado (`PENDING` no muestra nada). */
export const DECISION_LABELS: Readonly<Record<Exclude<CandidateDecision, 'PENDING'>, Label>> = {
  ACCEPTED: { text: 'Aprobado', tone: 'success' },
  REJECTED: { text: 'Omitido', tone: 'neutral' },
};

/** Motivos por los que una decisión no se aplicó a algunos vehículos; uno que el cliente no conoce se muestra con un texto neutro. */
const SKIPPED_REASONS: Readonly<Record<string, string>> = {
  ALREADY_DECIDED: 'Ya tenían una decisión',
  ALREADY_REGISTERED: 'La placa ya estaba registrada',
  NO_CHANGES: 'No tenían cambios',
};

export const skippedReasonLabel = (code: string): string => SKIPPED_REASONS[code] ?? 'Otro motivo';

/** Estado de la licencia de una referencia técnica; `VERIFIED` no necesita aviso y un código desconocido se muestra como sin confirmar (no se afirma lo que no se sabe). */
const LICENCE_NOTES: Readonly<Record<string, string | null>> = {
  VERIFIED: null,
  PUBLIC_CITED: 'Fuente pública citada',
};

export const licenceNote = (status: string): string | null => (status in LICENCE_NOTES ? LICENCE_NOTES[status] : 'Licencia sin confirmar: solo para pruebas');

/** «1 vehículo» / «3 vehículos». */
export const vehiclesCount = (value: number): string => `${formatCount(value)} ${value === 1 ? 'vehículo' : 'vehículos'}`;

/** «2 vehículos nuevos · 1 con cambios», con las cifras que entrega el servidor. */
export const vehiclesSummary = (counts: VehiclesDetected): string => `${counts.new} ${counts.new === 1 ? 'vehículo nuevo' : 'vehículos nuevos'} · ${counts.changed} con cambios`;

/** `true` si la carga propone vehículos nuevos o con cambios y vale la pena ofrecer su revisión. */
export const hasVehiclesToReview = (counts: VehiclesDetected | undefined): counts is VehiclesDetected => !!counts && counts.new + counts.changed > 0;

const COUNT = new Intl.NumberFormat('es-CO');
const SIZE_SHORT = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });
const SIZE_WHOLE = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });

/** Cifra con separador de miles (512.340): las cargas pueden tener cientos de miles de filas. */
export const formatCount = (value: number): string => COUNT.format(value);

/** Porcentaje entero de una parte sobre el total; nunca redondea a 0 % una parte que existe ni a 100 % una que no es todo. */
export function share(part: number, total: number): number {
  if (total <= 0 || part <= 0) return 0;

  if (part >= total) return 100;

  return Math.min(99, Math.max(1, Math.round((part / total) * 100)));
}

/** Lo que muestra el resultado de una carga: viajes con CO₂ calculado, de ellos los de rendimiento estimado, por completar y los que no entran al inventario. */
export interface ImportResult {
  readonly calculated: number;
  readonly estimated: number;
  readonly pending: number;
  readonly retained: number;
  /** Viajes que pueden entrar al inventario (calculados + por completar): el denominador del porcentaje. */
  readonly total: number;
}

/**
 * Resultado de una carga. Con `outcome` (los viajes ya calculados) es el real: calculados ÷ (calculados + por completar), igual que la cobertura del Resumen; los duplicados y
 * retenidos quedan fuera del denominador y se muestran aparte. Sin él (la carga aún no tiene viajes) es la foto de la revisión: consumo real + estimado sobre las filas leídas.
 */
export function importResult(headline: ImportHeadline, outcome?: ImportOutcome): ImportResult {
  if (outcome && outcome.calculated + outcome.pending + outcome.blocked > 0) {
    const pending = outcome.pending + outcome.blocked;

    return { calculated: outcome.calculated, estimated: outcome.referenceEstimated, pending, retained: outcome.held + outcome.duplicate, total: outcome.calculated + pending };
  }

  return { calculated: headline.realConsumption + headline.estimatedConsumption, estimated: 0, pending: headline.pending, retained: 0, total: headline.rowsRead };
}

const SIZE_UNITS = ['KB', 'MB', 'GB'] as const;

/** Tamaño de un archivo legible («20 KB», «3,4 MB»). */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${formatCount(bytes)} B`;

  let value = bytes / 1024;
  let unit = 0;

  while (value >= 1024 && unit < SIZE_UNITS.length - 1) {
    value /= 1024;
    unit++;
  }

  return `${(value < 10 ? SIZE_SHORT : SIZE_WHOLE).format(value)} ${SIZE_UNITS[unit]}`;
}

/** Conflictos de propiedad y proveedor (el servidor no propone ninguno de los dos valores): se dice qué hacer. Otro campo usa la frase genérica. */
const OWNERSHIP_CONFLICTS: Readonly<Record<string, string>> = {
  ownership: 'El archivo trae propiedades distintas para esta placa; no se propone ninguna. Declárala en Mis vehículos.',
  provider_tax_id: 'El archivo trae NIT de proveedor distintos para esta placa; no se propone ninguno. Decláralo en Mis vehículos.',
  provider_name: 'El archivo trae nombres de proveedor distintos para esta placa; no se propone ninguno. Decláralo en Mis vehículos.',
};

export const conflictText = (conflict: { readonly field: string; readonly label: string }): string =>
  OWNERSHIP_CONFLICTS[conflict.field] ?? `El archivo trae valores distintos para ${conflict.label}. Revisa este vehículo para mantener limpio tu inventario; tus viajes se calculan igual con los datos de cada fila.`;

/** Regla de la carga: completa lo que falta, nunca pisa lo ya declarado. */
export const COMPLETES_ONLY_NOTE = 'Esta carga solo completa los datos sin declarar; no cambia lo que ya declaraste. Para corregirlo, edita el vehículo en Mis vehículos.';

/** Explicación en lenguaje llano de los avisos de propiedad y proveedor (no frenan el cálculo: no son «por resolver»). */
const ISSUE_HINTS: Readonly<Record<string, string>> = {
  UNKNOWN_OWNERSHIP: 'No reconocimos el valor de propiedad: el vehículo queda sin declarar y sus viajes, sin clasificar por alcance. Usa Propio, Contratado, Tercero o Subcontratado. Los viajes se calculan igual.',
  PROVIDER_WITHOUT_OWNERSHIP: 'El proveedor solo se guarda si la propiedad es contratado, tercero o subcontratado; en esta fila no se guardó. Los viajes se calculan igual.',
  INVALID_PROVIDER_TAX_ID: 'El NIT no tiene dígitos o letras útiles; no se guardó. Los viajes se calculan igual.',
};

export const issueHint = (code: string): string | null => ISSUE_HINTS[code] ?? null;

/** Acción concreta, en lenguaje llano, para cada motivo por el que un viaje queda pendiente; el motivo mismo lo redacta el servidor. */
const PENDING_ACTIONS: Readonly<Record<string, string>> = {
  DISTANCE_REQUIRED_INTRAMUNICIPAL: 'Declara los km recorridos del viaje (mismo municipio): la plataforma no calcula ni supone una distancia dentro de un municipio.',
  MISSING_DISTANCE_WITH_ROUTE: 'Revisa el municipio de origen y destino, o agrega la distancia en km del viaje.',
  DISTANCE_WITHOUT_EFFICIENCY: 'Agrega el rendimiento del vehículo (km/gal, km/l o km/m³ en gas natural).',
  MISSING_ENERGY_DATA: 'Agrega el consumo de combustible, o la distancia y el rendimiento.',
  MISSING_UNIT: 'Indica la unidad correcta (gal, l, m3 o kWh).',
  UNSUPPORTED_UNIT: 'Indica la unidad correcta (gal, l, m3 o kWh).',
  ELECTRIC_NEEDS_KWH: 'Registra el consumo eléctrico en kWh.',
  NO_EMISSION_FACTOR: 'Este combustible aún no tiene factor de emisión verificado: no se puede calcular por ahora.',
  INVALID_VALUES: 'Corrige los valores que no son números o están fuera de rango.',
  // Hoy el vehículo no frena ningún cálculo; el motivo lo usa una metodología futura que dependa de un dato del vehículo en conflicto, y las filas guardadas antes.
  VEHICLE_CONFLICT: 'El cálculo de este viaje depende de un dato del vehículo que está en conflicto: confirma el vehículo en Vehículos y el viaje se recalcula.',
  // Hallazgos (no motivos pendientes) del cálculo de distancias por ruta.
  PLACE_NOT_RECOGNIZED: 'Revisa el nombre del municipio y del departamento.',
  SAME_PLACE: 'Si el viaje fue dentro del municipio, agrega la distancia en km; si no, revisa el origen y el destino.',
  ROUTES_UNAVAILABLE: 'No pudimos calcular algunas rutas ahora. Vuelve a subir el archivo más tarde o agrega la distancia en km.',
  ROUTE_LIMIT: 'Había más rutas distintas de las que se calculan por carga; agrega la distancia en km a los viajes restantes.',
};

/** Cuántos ejemplos de un hallazgo se muestran bajo su motivo. */
export const MAX_EXAMPLES = 5;

/** «Ej.: Origen: Villa Fantasma, Valle del Cauca». */
export const exampleText = (example: string): string => `Ej.: ${example}`;

/** Atribución obligatoria de los datos de rutas (OpenStreetMap, ODbL) y de municipios (DANE, DIVIPOLA, CC BY-SA 4.0). */
export const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';
export const DIVIPOLA_URL = 'https://www.datos.gov.co/d/gdxc-w37w';
export const ROUTES_ATTRIBUTION = 'Distancias por carretera © colaboradores de OpenStreetMap · DANE DIVIPOLA';

/** Qué hacer para resolver un motivo pendiente; `null` si el cliente no conoce el código (no se inventa una acción). */
export const pendingAction = (code: string): string | null => PENDING_ACTIONS[code] ?? null;

/** «Ej.: filas 4 y 9» (singular: «Ej.: fila 4»); con más de dos, «Ej.: filas 4, 9 y 12». */
export function sampleRowsShort(rows: readonly number[]): string {
  if (rows.length === 0) return '';

  if (rows.length === 1) return `Ej.: fila ${rows[0]}`;

  return `Ej.: filas ${rows.slice(0, -1).join(', ')} y ${rows[rows.length - 1]}`;
}

/** «1 viaje» / «2.645.000 viajes». */
export const tripsCount = (value: number): string => `${formatCount(value)} ${value === 1 ? 'viaje' : 'viajes'}`;

/** «12 rutas por municipio» / «1 ruta por municipio». */
export const routesCount = (pairs: number): string => `${formatCount(pairs)} ${pairs === 1 ? 'ruta' : 'rutas'} por municipio`;

const LONG_DATE = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });

/** «22 de noviembre de 2026»; `null` si no hay fecha o no es válida. */
export function longDate(iso: string | null): string | null {
  const time = iso ? Date.parse(iso) : Number.NaN;

  return Number.isNaN(time) ? null : LONG_DATE.format(time);
}
