export type NotificationKind = 'VEHICLES_NEW' | 'VEHICLES_CHANGED' | 'POSSIBLE_DUPLICATES' | 'SHARED_OPERATIONS' | 'EFFICIENCY_ESTIMATED' | 'PENDING_TRIPS';

/** A qué carga apuntan todos los avisos. */
interface PayloadBase {
  readonly importId: string;
  /** `MANUAL`: el aviso viene de un viaje registrado a mano, que no es una carga de archivo (no tiene revisión en «Cargas»): el aviso lleva a la revisión de viajes por confirmar en «Cargar información». */
  readonly importKind: 'MANUAL' | null;
}

/** Avisos de vehículos y de posibles duplicados (el texto del servidor ya incluye la cantidad de duplicados). */
export interface VehiclesPayload extends PayloadBase {
  readonly new: number;
  readonly changed: number;
}

/** Aviso agrupado de posibles viajes compartidos con una empresa vinculada: solo la carga y cuántos esperan revisión; nada de la otra empresa. */
export interface SharedOperationsPayload extends PayloadBase {
  readonly possibleShared: number;
}

/** Aviso de que una carga quedó con viajes calculados con rendimiento estimado (teórico): cuántos y cuántos siguen pendientes. */
export interface EfficiencyEstimatedPayload extends PayloadBase {
  readonly estimatedTrips: number;
  readonly pendingTrips: number;
}

/** Aviso diario de viajes pendientes de completar: solo conteos; no apunta a una carga. */
export interface PendingTripsPayload {
  readonly pendingTrips: number;
  /** Desde hace cuántos días están pendientes. */
  readonly days: number;
  /** Pestaña de Viajes a la que lleva el aviso. */
  readonly view: 'pending';
}

export type NotificationPayload = VehiclesPayload | SharedOperationsPayload | EfficiencyEstimatedPayload | PendingTripsPayload;

interface NotificationBase {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly createdAt: string;
  /** `null` mientras no se ha leído. */
  readonly readAt: string | null;
}

/** Aviso de la campana: el título y el texto vienen del servidor, ya en español. El tipo decide la forma de su `payload`. */
export type NotificationItem =
  | (NotificationBase & { readonly kind: 'VEHICLES_NEW' | 'VEHICLES_CHANGED' | 'POSSIBLE_DUPLICATES'; readonly payload: VehiclesPayload })
  | (NotificationBase & { readonly kind: 'SHARED_OPERATIONS'; readonly payload: SharedOperationsPayload })
  | (NotificationBase & { readonly kind: 'EFFICIENCY_ESTIMATED'; readonly payload: EfficiencyEstimatedPayload })
  | (NotificationBase & { readonly kind: 'PENDING_TRIPS'; readonly payload: PendingTripsPayload });
