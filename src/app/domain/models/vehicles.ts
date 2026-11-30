import { GhgScope } from './ghg-scope';
import { VehicleEfficiency } from './vehicle-efficiency';

export type VehicleStatus = 'ACTIVE' | 'INACTIVE';
export type VehicleSource = 'MANUAL' | 'IMPORT';
/** Propiedad declarada del vehículo; mientras nadie la declare es `UNKNOWN` (nunca se infiere de que la placa aparezca en un archivo). */
export type VehicleOwnership = 'UNKNOWN' | 'OWN' | 'CONTRACTED' | 'THIRD_PARTY' | 'SUBCONTRACTED';

/**
 * Reconocimiento del proveedor (transportista) desde la empresa que consulta. De una empresa no vinculada solo llega el estado: nunca su nombre, id ni NIT.
 * `REGISTERED_NOT_LINKED`: está en la plataforma pero sin vínculo; `EXTERNAL_COUNTERPART`: contraparte externa de la empresa; `UNKNOWN_PROVIDER`: no se reconoce.
 */
export type ProviderStatus = 'REGISTERED_LINKED' | 'REGISTERED_NOT_LINKED' | 'EXTERNAL_COUNTERPART' | 'UNKNOWN_PROVIDER';

export interface Vehicle {
  readonly id: string;
  /** Placa normalizada (identidad del vehículo dentro de la empresa). */
  readonly plate: string;
  readonly plateOriginal: string;
  readonly country: string;
  readonly configurationCode: string | null;
  /** `false` si el código de configuración no está en el catálogo normativo. */
  readonly configurationRecognized: boolean;
  readonly vehicleType: string | null;
  readonly fuelType: string | null;
  readonly modelYear: number | null;
  readonly technology: string | null;
  /** La tecnología tal como llegó (antes de normalizarla); `null` si no hubo texto original. Informativa. */
  readonly technologyOriginal: string | null;
  readonly capacityTons: number | null;
  readonly ownership: VehicleOwnership;
  /** Alcance GHG derivado de la propiedad por el servidor (no se guarda); `UNCLASSIFIED` mientras la propiedad no se declare. */
  readonly ghgScope: GhgScope;
  /** NIT del proveedor tal como se registró y su nombre; solo con propiedad de transportista. */
  readonly providerTaxId: string | null;
  readonly providerName: string | null;
  /** `null` sin proveedor y en la consola de plataforma (no hay una empresa «desde la cual» reconocerlo). */
  readonly providerStatus: ProviderStatus | null;
  readonly status: VehicleStatus;
  readonly source: VehicleSource;
  readonly createdAt: string;
  /** Rendimiento vigente declarado o medido; `null` si no tiene (la consola de plataforma no lo trae). */
  readonly efficiency: VehicleEfficiency | null;
}

export interface VehicleChange {
  readonly field: string;
  readonly before: string | null;
  readonly after: string | null;
}

export interface VehicleHistoryEntry {
  readonly id: string;
  readonly event: string;
  readonly at: string;
  readonly actorName: string | null;
  readonly changes: readonly VehicleChange[];
}

export interface VehicleDetail extends Vehicle {
  readonly history: readonly VehicleHistoryEntry[];
}

/** Conteos reales del servidor para la empresa. */
export interface VehicleSummary {
  readonly registered: number;
  readonly inactive: number;
}

export interface VehicleFilter {
  readonly search?: string;
  readonly status?: VehicleStatus;
  readonly configuration?: string;
  readonly fuel?: string;
  /** Solo en el inventario de la empresa (`?ownership=`); la consola de plataforma no lo envía. */
  readonly ownership?: VehicleOwnership;
}

export interface NewVehicle {
  readonly plate: string;
  /** ISO 3166-1 alfa-2; el servidor usa `CO` si no se informa. */
  readonly country?: string;
  readonly configurationCode?: string;
  readonly vehicleType?: string;
  readonly fuelType?: string;
  readonly modelYear?: number;
  readonly technology?: string;
  readonly capacityTons?: number;
  readonly ownership?: VehicleOwnership;
  readonly providerTaxId?: string;
  readonly providerName?: string;
}

/** Cambios editables; cambiar configuración o tipo exige `confirmStructural`. */
export interface VehicleChanges {
  readonly configurationCode?: string;
  readonly vehicleType?: string;
  readonly fuelType?: string;
  readonly modelYear?: number;
  readonly technology?: string;
  readonly capacityTons?: number;
  readonly ownership?: VehicleOwnership;
  /** `null` explícito limpia el dato en el servidor; ausente lo conserva. */
  readonly providerTaxId?: string | null;
  readonly providerName?: string | null;
  readonly status?: VehicleStatus;
  readonly confirmStructural?: boolean;
}
