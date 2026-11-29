import { OperationPlaceDto, TripDetailDto, TripQualityDto } from './operations.dto';

/** Contratos JSON de `/organizations/{id}/operations/manual/…`, `POST …/trips` y `POST …/trips/{id}/void`. Los decimales viajan como texto. */
export interface ManualUnitDto {
  readonly value: string;
  readonly label: string;
}

export interface ManualOptionsDto {
  readonly dates: { readonly min: string; readonly max: string };
  readonly fuels: readonly {
    readonly value: string;
    readonly label: string;
    readonly has_factor: boolean;
    readonly consumption_units: readonly ManualUnitDto[];
    readonly efficiency_units: readonly ManualUnitDto[];
  }[];
}

export interface ManualVehicleDto {
  readonly plate: string;
  readonly configuration: string | null;
  readonly vehicle_type: string | null;
  readonly fuel_type: string | null;
  readonly fuel_label: string | null;
  readonly status: 'ACTIVE' | 'INACTIVE';
  readonly last_efficiency: { readonly value: string; readonly unit: string; readonly trip_date: string | null } | null;
  readonly capacity_tons?: string | null;
  readonly last_trip?: {
    readonly trip_date: string | null;
    readonly origin: OperationPlaceDto;
    readonly destination: OperationPlaceDto;
    readonly cargo_ton: string | null;
    readonly distance_km: string | null;
    readonly kg_co2: string | null;
  } | null;
  readonly vehicle_efficiency?: { readonly value: string; readonly unit: string; readonly origin: string; readonly basis: string | null; readonly declared_at: string } | null;
}

export interface ManualPlaceDto {
  readonly code: string;
  readonly municipality: string;
  readonly department: string;
  readonly label: string;
}

export interface RecentPlaceDto extends ManualPlaceDto {
  readonly uses: number;
  readonly last_used: string;
}

export interface QuickVehicleBodyDto {
  readonly plate: string;
  readonly configuration_code: string;
  readonly fuel_type: string;
  readonly capacity_tons?: string;
}

export interface ManualTemplateDto {
  readonly mode: 'duplicate' | 'return';
  readonly source_trip_id: string;
  readonly source_trip_ref: string | null;
  readonly plate: string | null;
  readonly plate_registered: boolean;
  readonly origin: OperationPlaceDto;
  readonly destination: OperationPlaceDto;
  readonly fuel_type: string | null;
  readonly consumption_unit: string | null;
  readonly efficiency_unit: string | null;
}

export interface ManualTripBodyDto {
  readonly trip_date: string;
  readonly plate: string;
  readonly origin?: string;
  readonly destination?: string;
  readonly distance_km?: string;
  readonly distance_source?: 'USER' | 'ODOMETER';
  readonly consumption?: string;
  readonly consumption_unit?: string;
  readonly efficiency?: string;
  readonly efficiency_unit?: string;
  readonly fuel_type?: string;
  readonly cargo_ton?: string;
  readonly confirm_distinct?: boolean;
  readonly route_id?: string;
}

export interface ManualResultDto {
  readonly status: string;
  readonly reason: string | null;
  readonly reason_label: string | null;
  readonly method_label: string | null;
  readonly kg_co2: string | null;
  readonly counted: boolean;
  readonly counted_note: string | null;
  readonly completable: boolean;
  readonly missing_fields: readonly string[];
}

export interface ManualTripOutDto {
  readonly created: boolean;
  readonly trip: TripDetailDto;
  readonly result: ManualResultDto;
}

export interface TripPreviewDto {
  readonly result: ManualResultDto;
  readonly distance: { readonly km: string | null; readonly source: string | null; readonly source_label: string | null; readonly route_cached: boolean };
  readonly efficiency: { readonly value: string | null; readonly unit: string | null; readonly origin: string | null; readonly label: string | null };
  readonly quality: TripQualityDto;
  readonly missing: readonly { readonly code: string; readonly message: string }[];
  readonly repeat_candidates: RepeatedDataDto['candidates'];
  readonly factor: {
    readonly value: string | null;
    readonly unit: string | null;
    readonly fuel_code: string | null;
    readonly source_name: string | null;
    readonly source_document: string | null;
    readonly reference_year: number | null;
  } | null;
  readonly pending_route: boolean;
}

export interface RepeatedDataDto {
  readonly candidates: readonly {
    readonly id: string;
    readonly trip_id: string | null;
    readonly trip_date: string | null;
    readonly plate: string | null;
    readonly origin: OperationPlaceDto;
    readonly destination: OperationPlaceDto;
    readonly status: string;
    readonly state_label: string;
    readonly source: 'FILE' | 'MANUAL';
    readonly kg_co2: string | null;
  }[];
}

export interface VoidBodyDto {
  readonly reason?: string;
  readonly expected_version?: number;
}

export interface VoidOutDto {
  readonly already_voided: boolean;
  readonly trip: TripDetailDto;
  readonly effect: { readonly counted_before: boolean; readonly counted_after: boolean; readonly kg_co2_removed: string | null };
}

export interface UsedRouteDto {
  readonly id: string;
  readonly name: string;
  readonly distance_applied: boolean;
}

export interface ReplaceBodyDto extends ManualTripBodyDto {
  readonly reason?: string;
  readonly expected_version?: number;
}

export interface ReplaceOutDto {
  readonly created: boolean;
  readonly trip: TripDetailDto;
  readonly result: ManualResultDto;
  readonly voided: TripDetailDto;
  readonly effect: { readonly kg_before: string | null; readonly kg_after: string | null };
  readonly route?: UsedRouteDto | null;
}

export interface BatchBodyDto {
  readonly items: readonly (ManualTripBodyDto & { readonly client_ref: string })[];
}

interface BatchRowBaseDto {
  readonly index: number;
  readonly client_ref?: string | null;
  readonly status: string;
  readonly result?: ManualResultDto | null;
  readonly error_code?: string | null;
  readonly error_message?: string | null;
  readonly errors?: readonly { readonly field: string; readonly message: string; readonly type?: string | null }[];
  readonly repeat_candidates?: RepeatedDataDto['candidates'];
  readonly route?: UsedRouteDto | null;
}

export interface BatchSavedRowDto extends BatchRowBaseDto {
  readonly trip_id?: string | null;
  readonly trip_ref?: string | null;
  readonly replayed?: boolean;
}

export interface BatchPreviewRowDto extends BatchRowBaseDto {
  readonly preview?: TripPreviewDto | null;
  readonly repeated_in_batch_with?: number | null;
}

export interface BatchSaveOutDto {
  readonly rows: readonly BatchSavedRowDto[];
  readonly summary: { readonly total: number; readonly created: number; readonly replayed: number; readonly repeated: number; readonly rejected: number; readonly kg_co2: string | null };
}

export interface BatchPreviewOutDto {
  readonly rows: readonly BatchPreviewRowDto[];
  readonly summary: { readonly total: number; readonly ready: number; readonly repeated: number; readonly rejected: number; readonly kg_co2: string | null };
}
