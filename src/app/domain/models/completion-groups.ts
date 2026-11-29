// Completar pendientes por grupo (`/operations/completions/groups`): grupos de viajes que falta completar con un mismo dato.
// Las distancias las declara la empresa; el sistema nunca propone ni precarga un valor.

export type CompletionGroupKind = 'municipality' | 'vehicle';

export type CompletionSuggestedAction = 'DECLARE_DISTANCE_BY_MUNICIPALITY' | 'SET_VEHICLE_CONFIGURATION' | 'SET_VEHICLE_FUEL' | 'DECLARE_VEHICLE_EFFICIENCY';

/** Cómo se completa un grupo: lo dice el servidor (rango y unidad, o lo que le falta al vehículo). */
export interface CompletionGroupForm {
  readonly field: string | null;
  readonly unit: string | null;
  readonly minExclusive: number | null;
  readonly max: number | null;
  readonly vehicleId: string | null;
  /** Subconjunto de `vehicle`, `configuration_code`, `fuel_type`, `efficiency`. */
  readonly missing: readonly string[];
  readonly fuelType: string | null;
  readonly configurationCode: string | null;
  readonly basisNote: string | null;
}

export interface CompletionGroup {
  readonly key: string;
  readonly kind: CompletionGroupKind;
  readonly reason: string;
  readonly reasonLabel: string | null;
  readonly label: string;
  readonly trips: number;
  readonly plates: number;
  readonly suggestedAction: CompletionSuggestedAction | null;
  readonly form: CompletionGroupForm;
  /** Código del municipio (la parte de `key` tras los dos puntos); `null` en grupos de vehículos. */
  readonly municipalityCode: string | null;
}

export interface GroupTotals {
  readonly groups: number;
  readonly trips: number;
}

export interface CompletionGroupsPage {
  readonly items: readonly CompletionGroup[];
  readonly kind: CompletionGroupKind;
  readonly page: number;
  readonly pageSize: number;
  readonly totalPages: number;
  readonly totals: Readonly<Record<CompletionGroupKind, GroupTotals>>;
  /** Viajes sin un grupo en el que completarlos, por motivo (p. ej. inter-municipales sin ruta). */
  readonly ungrouped: Readonly<Record<string, number>>;
}

export interface CompletionGroupsRequest {
  readonly kind: CompletionGroupKind;
  readonly page: number;
  readonly pageSize: number;
  readonly importFileId: string | null;
}

/** Un km por viaje declarado por la empresa para un municipio (texto con punto decimal, ya normalizado). */
export interface MunicipalityDistanceItem {
  readonly municipalityCode: string;
  readonly distanceKm: string;
}

export interface MunicipalityDistanceScope {
  readonly importFileId: string | null;
  readonly items: readonly MunicipalityDistanceItem[];
}

export interface MunicipalityPreviewRow {
  readonly municipalityCode: string;
  readonly label: string;
  readonly distanceKm: number | null;
  readonly affected: number;
  readonly wouldCalculate: number;
  readonly wouldRemainPending: number;
  readonly held: number;
  readonly skippedIncompatible: number;
}

export interface MunicipalityPreview {
  /** Confirmación opaca que `apply` exige: vive solo en memoria. */
  readonly token: string;
  readonly expiresAt: string;
  readonly cap: number;
  readonly perMunicipality: readonly MunicipalityPreviewRow[];
  readonly totals: {
    readonly affected: number;
    readonly wouldCalculate: number;
    readonly wouldRemainPending: number;
    readonly held: number;
    readonly skippedIncompatible: number;
    readonly expectedKgCo2: number;
  };
}

export interface MunicipalityApplyRow {
  readonly municipalityCode: string;
  readonly label: string;
  readonly applied: number;
  readonly nowCalculated: number;
  readonly stillPending: number;
  readonly held: number;
}

export interface MunicipalityApplyResult {
  readonly applied: number;
  readonly alreadyCompleted: number;
  readonly nowCalculated: number;
  readonly stillPending: number;
  readonly held: number;
  readonly skippedIncompatible: number;
  readonly perMunicipality: readonly MunicipalityApplyRow[];
}

export interface VehicleCompletionInput {
  readonly vehicleId: string;
  readonly fuelType: string | null;
  readonly configurationCode: string | null;
  readonly confirmStructural: boolean;
}

export type EstimationMode = 'OFF' | 'ASK' | 'AUTO';

export interface VehicleCompletionResult {
  readonly changed: boolean;
  readonly plate: string | null;
  readonly reevaluated: number;
  readonly stillPending: number;
  readonly estimation: { readonly mode: EstimationMode | null; readonly applied: number; readonly canEstimate: boolean } | null;
}
