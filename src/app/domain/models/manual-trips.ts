import { TripDetail, TripPlace, TripQuality, TripSource, TripStatus } from './operations';
import { EfficiencyBasis, EfficiencyOrigin } from './vehicle-efficiency';

/** Registrar viajes uno a uno (Etapa 2): lo que ofrece el formulario y lo que devuelve el servidor, que es quien calcula todo. */
export interface ManualUnit {
  readonly value: string;
  readonly label: string;
}

export interface ManualFuel {
  readonly value: string;
  readonly label: string;
  /** `false`: el viaje se guarda pero queda sin calcular (sin factor de emisión verificado). */
  readonly hasFactor: boolean;
  readonly consumptionUnits: readonly ManualUnit[];
  readonly efficiencyUnits: readonly ManualUnit[];
}

export interface ManualOptions {
  /** Fechas admitidas (`AAAA-MM-DD`). */
  readonly minDate: string;
  readonly maxDate: string;
  readonly fuels: readonly ManualFuel[];
}

/** Sugerencia explícita: el rendimiento del último viaje calculado de la placa. Nunca se aplica sola. */
export interface ManualLastEfficiency {
  readonly value: string;
  readonly unit: string;
  readonly tripDate: string | null;
}

/** Sugerencia explícita: el rendimiento vigente declarado o medido del vehículo. Se ofrece primero y nunca se aplica sola. */
export interface ManualVehicleEfficiency {
  readonly value: string;
  readonly unit: string;
  readonly origin: EfficiencyOrigin;
  readonly basis: EfficiencyBasis | null;
  readonly declaredAt: string;
}

/** El último viaje calculado de la placa: solo ofrece «Repetir último viaje» (ruta y, si la persona lo pide, carga); nunca fecha, consumo ni rendimiento. */
export interface ManualLastTrip {
  readonly tripDate: string | null;
  /** `code = null`: el lugar del viaje original no tiene código y se elige de nuevo. */
  readonly origin: TripPlace;
  readonly destination: TripPlace;
  readonly cargoTon: number | null;
  readonly distanceKm: number | null;
  readonly kgCo2: number | null;
}

export interface ManualVehicle {
  readonly plate: string;
  readonly configuration: string | null;
  readonly vehicleType: string | null;
  /** `null`: el vehículo no tiene combustible registrado y el viaje debe indicarlo. */
  readonly fuelType: string | null;
  readonly fuelLabel: string | null;
  readonly active: boolean;
  readonly lastEfficiency: ManualLastEfficiency | null;
  readonly vehicleEfficiency: ManualVehicleEfficiency | null;
  /** Capacidad útil en toneladas (`null`: no declarada). */
  readonly capacityTons: number | null;
  readonly lastTrip: ManualLastTrip | null;
}

/** Alta rápida de un vehículo desde el registro (`vehicles:manage`): solo lo indispensable; lo demás se completa en «Mis vehículos». */
export interface NewManualVehicle {
  readonly plate: string;
  readonly configurationCode: string;
  readonly fuelType: string;
  readonly capacityTons?: string;
}

export interface ManualPlace {
  /** Código DIVIPOLA que se envía al registrar. */
  readonly code: string;
  /** «Municipio, Departamento». */
  readonly label: string;
}

/** Un municipio que la empresa usa seguido (últimos 12 meses): se muestra arriba en las listas de origen y destino. */
export interface RecentPlace extends ManualPlace {
  readonly uses: number;
  readonly lastUsed: string;
}

/** Para qué se piden los recientes: como origen, como destino o en cualquiera de los dos. */
export type PlaceRole = 'origin' | 'destination' | 'any';

export type TemplateMode = 'duplicate' | 'return';

/** Estructura para duplicar un viaje o registrar el de regreso: sin fecha, sin energía y sin distancia. */
export interface ManualTemplate {
  readonly mode: TemplateMode;
  readonly sourceTripRef: string | null;
  readonly plate: string | null;
  readonly plateRegistered: boolean;
  /** `code = null`: el lugar del viaje original no tiene código y se elige de nuevo. */
  readonly origin: TripPlace;
  readonly destination: TripPlace;
  readonly fuelType: string | null;
  readonly consumptionUnit: string | null;
  readonly efficiencyUnit: string | null;
}

/** De dónde salió la distancia que la persona escribió: la declara la empresa o la lee del odómetro del vehículo. */
export type DeclaredDistanceSource = 'USER' | 'ODOMETER';

export interface ManualQuantity {
  readonly value: string;
  readonly unit: string;
}

/** Lo que la persona escribió: solo lo no vacío viaja. `distanceKm` únicamente si la escribió ella. */
export interface ManualTripInput {
  readonly tripDate: string;
  readonly plate: string;
  /** Código DIVIPOLA; se omite solo si viaja `routeId`. */
  readonly origin?: string;
  readonly destination?: string;
  readonly distanceKm?: string;
  /** Solo viaja junto con `distanceKm`. */
  readonly distanceSource?: DeclaredDistanceSource;
  readonly consumption?: ManualQuantity;
  readonly efficiency?: ManualQuantity;
  readonly fuelType?: string;
  readonly cargoTon?: string;
  readonly confirmDistinct?: boolean;
  /** Ruta frecuente elegida: origen y destino salen de ella y, si no se escribió distancia, también su distancia declarada. */
  readonly routeId?: string;
}

export interface ManualResult {
  readonly status: TripStatus;
  readonly reasonLabel: string | null;
  readonly methodLabel: string | null;
  readonly kgCo2: number | null;
  readonly counted: boolean;
  readonly countedNote: string | null;
  readonly completable: boolean;
}

/** Procedencia de la distancia de la vista previa: del archivo, escrita por la empresa, del odómetro, por ruta o promedio declarado. */
export type PreviewDistanceSource = 'FILE' | 'USER' | 'ODOMETER' | 'ROUTE' | 'USER_AVERAGE';

export interface PreviewDistance {
  readonly km: number | null;
  readonly source: PreviewDistanceSource | null;
  readonly sourceLabel: string | null;
  /** La ruta salió de la caché (respuesta inmediata). */
  readonly routeCached: boolean;
}

export interface PreviewEfficiency {
  readonly value: number | null;
  readonly unit: string | null;
  readonly origin: EfficiencyOrigin | null;
  /** «Declarado para el vehículo», «Medido», «Estimado (referencia UPME)»…: lo dice el servidor. */
  readonly label: string | null;
}

/** Algo que falta para calcular, listo para mostrar: `code` es el motivo del viaje o `ROUTE_PENDING`. */
export interface PreviewMissing {
  readonly code: string;
  readonly message: string;
}

export interface PreviewFactor {
  readonly value: number | null;
  readonly unit: string | null;
  readonly fuelCode: string | null;
  readonly sourceName: string | null;
  readonly sourceDocument: string | null;
  readonly referenceYear: number | null;
}

export interface PreviewResult extends ManualResult {
  readonly reason: string | null;
  readonly missingFields: readonly string[];
}

/** Lo que `POST /trips` guardaría con este cuerpo, sin guardar nada. La pantalla lo muestra tal cual: nunca calcula. */
export interface TripPreview {
  readonly result: PreviewResult;
  readonly distance: PreviewDistance;
  readonly efficiency: PreviewEfficiency;
  readonly quality: TripQuality;
  readonly missing: readonly PreviewMissing[];
  readonly repeatCandidates: readonly RepeatedTrip[];
  readonly factor: PreviewFactor | null;
  /** La ruta aún se está resolviendo: no hay km y conviene reintentar en unos segundos. */
  readonly pendingRoute: boolean;
}

export interface ManualTripOutcome {
  /** `false`: reenvío con la misma clave; es el viaje original, no uno nuevo. */
  readonly created: boolean;
  readonly trip: TripDetail;
  readonly result: ManualResult;
}

/** Un viaje ya registrado con la misma fecha, placa y ruta (`AppError.data` de `MANUAL_TRIP_REPEATED`). */
export interface RepeatedTrip {
  readonly id: string;
  readonly tripId: string | null;
  readonly tripDate: string | null;
  readonly plate: string | null;
  readonly origin: TripPlace;
  readonly destination: TripPlace;
  readonly stateLabel: string;
  readonly source: TripSource;
  readonly kgCo2: number | null;
}

export interface VoidInput {
  readonly reason?: string;
  readonly expectedVersion?: number;
}

export interface VoidOutcome {
  readonly alreadyVoided: boolean;
  readonly trip: TripDetail;
  readonly kgCo2Removed: number | null;
}

/** Lo que el servidor dice de la ruta frecuente usada en un viaje. */
export interface UsedRoute {
  readonly id: string;
  readonly name: string;
  /** `true`: la distancia declarada de la ruta se aplicó al viaje. */
  readonly distanceApplied: boolean;
}

/** Cuánto cambió lo contado al corregir un viaje: lo dice el servidor (la pantalla no calcula). */
export interface ReplaceEffect {
  readonly kgBefore: number | null;
  readonly kgAfter: number | null;
}

export interface ReplaceInput {
  readonly trip: ManualTripInput;
  readonly reason?: string;
  readonly expectedVersion?: number;
}

export interface ReplaceOutcome {
  /** `false`: reenvío con la misma clave; es la corrección original. */
  readonly created: boolean;
  readonly trip: TripDetail;
  readonly result: ManualResult;
  readonly voided: TripDetail;
  readonly effect: ReplaceEffect;
  readonly route: UsedRoute | null;
}

/** Varios viajes a la vez (`POST /trips/batch`): `clientRef` identifica la fila y hace de clave de idempotencia. */
export interface BatchItem {
  readonly clientRef: string;
  readonly trip: ManualTripInput;
}

export type BatchRowStatus = 'CREATED' | 'REPEATED' | 'REJECTED';

export interface BatchFieldIssue {
  readonly field: string;
  readonly message: string;
}

interface BatchRowBase {
  readonly index: number;
  readonly clientRef: string | null;
  readonly status: BatchRowStatus;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
  readonly errors: readonly BatchFieldIssue[];
  readonly repeatCandidates: readonly RepeatedTrip[];
  readonly route: UsedRoute | null;
  /** `null` en filas repetidas o rechazadas. */
  readonly result: ManualResult | null;
}

/** Fila guardada: el viaje creado (o reenviado) con su número. */
export interface BatchSavedRow extends BatchRowBase {
  readonly tripId: string | null;
  readonly tripRef: string | null;
  readonly replayed: boolean;
}

export interface BatchSaveSummary {
  readonly total: number;
  /** Incluye los reenviados. */
  readonly created: number;
  readonly replayed: number;
  readonly repeated: number;
  readonly rejected: number;
  readonly kgCo2: number | null;
}

export interface BatchSaveOutcome {
  readonly rows: readonly BatchSavedRow[];
  readonly summary: BatchSaveSummary;
}

export interface BatchPreviewRow extends BatchRowBase {
  readonly preview: TripPreview | null;
  /** Índice de la fila anterior del mismo envío con la que se parece. */
  readonly repeatedInBatchWith: number | null;
}

export interface BatchPreviewSummary {
  readonly total: number;
  readonly ready: number;
  readonly repeated: number;
  readonly rejected: number;
  readonly kgCo2: number | null;
}

export interface BatchPreviewOutcome {
  readonly rows: readonly BatchPreviewRow[];
  readonly summary: BatchPreviewSummary;
}
