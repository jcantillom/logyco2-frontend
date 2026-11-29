import { Observable } from 'rxjs';
import { BatchItem, BatchPreviewOutcome, BatchSaveOutcome, ManualOptions, ManualPlace, ManualTemplate, ManualTripInput, ManualTripOutcome, ManualVehicle, NewManualVehicle, PlaceRole, RecentPlace, ReplaceInput, ReplaceOutcome, TemplateMode, TripPreview, VoidInput, VoidOutcome } from '../models/manual-trips';

/** Puerto de «registrar viajes uno a uno» y «anular» (`/organizations/{id}/operations/…`, permiso `imports:create`). */
export abstract class ManualTripsRepository {
  /** Fechas admitidas y combustibles con sus unidades. */
  abstract options(organizationId: string): Observable<ManualOptions>;
  /** Vehículos de la empresa por prefijo de placa (activos primero). */
  abstract vehicles(organizationId: string, query: string, limit: number): Observable<ManualVehicle[]>;
  /** Municipios del catálogo (sin tildes). */
  abstract places(organizationId: string, query: string, limit: number): Observable<ManualPlace[]>;
  /** Los municipios que más usa la empresa (últimos 12 meses); lista vacía si aún no tiene historial. */
  abstract recentPlaces(organizationId: string, query: string, role: PlaceRole, limit: number): Observable<RecentPlace[]>;
  /** Alta rápida de un vehículo (`vehicles:manage`). 409 `VEHICLE_ALREADY_REGISTERED`, 422 `INVALID_PLATE` o de configuración, 403 sin permiso. */
  abstract createVehicle(organizationId: string, input: NewManualVehicle): Observable<ManualVehicle>;
  /** Distancia por ruta entre dos municipios; nunca falla por falta de ruta (`available: false`). */
  /**
   * Registra un viaje con su `Idempotency-Key`: reenviar la misma clave y el mismo cuerpo devuelve el original (`created: false`).
   * 409 `MANUAL_TRIP_REPEATED` trae los candidatos en `AppError.data` (ya como `RepeatedTrip[]`).
   */
  abstract register(organizationId: string, input: ManualTripInput, idempotencyKey: string): Observable<ManualTripOutcome>;
  /** Vista previa: lo que `register` guardaría con el mismo cuerpo, sin escribir nada. Un cuerpo incompleto no es error (queda pendiente y dice qué falta). */
  abstract preview(organizationId: string, input: ManualTripInput): Observable<TripPreview>;
  /** Anula un viaje manual (nunca se borra). */
  abstract voidTrip(organizationId: string, tripId: string, input: VoidInput): Observable<VoidOutcome>;
  /** Estructura para duplicar un viaje o registrar el de regreso. */
  abstract template(organizationId: string, tripId: string, mode: TemplateMode): Observable<ManualTemplate>;
  /** Corrige un viaje manual (anula y registra el corregido en una transacción). La clave es obligatoria; 409 `MANUAL_TRIP_REPEATED` trae los candidatos en `AppError.data`. */
  abstract replace(organizationId: string, tripId: string, input: ReplaceInput, idempotencyKey: string): Observable<ReplaceOutcome>;
  /** Guarda hasta 25 viajes; cada `clientRef` hace de clave de idempotencia de su fila. Siempre responde fila por fila (salvo 409 `COMPANY_BUSY`: no se guardó nada). */
  abstract registerBatch(organizationId: string, items: readonly BatchItem[]): Observable<BatchSaveOutcome>;
  /** Lo que `registerBatch` haría con estas filas, sin escribir nada. */
  abstract previewBatch(organizationId: string, items: readonly BatchItem[]): Observable<BatchPreviewOutcome>;
}
