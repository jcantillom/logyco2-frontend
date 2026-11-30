import { ScopeBreakdownDto } from './scope.dto';

export interface IntensityIndicatorDto {
  readonly value: number | null;
  readonly unit: string;
  readonly qualifying_trips: number;
  readonly qualifying_trips_pct: number | null;
  readonly qualifying_kg_co2: number;
  readonly qualifying_kg_pct: number | null;
  readonly reason: string | null;
}

export interface IntensityDto {
  readonly period: { readonly from: string | null; readonly to: string | null };
  readonly unit: string;
  readonly methodology_version: string;
  readonly totals: {
    readonly kg_co2: number;
    readonly t_co2: number;
    readonly trips: number;
    readonly distance_km: number;
    readonly trips_with_distance: number;
    readonly cargo_t: number;
    readonly trips_with_cargo: number;
  };
  readonly intensity: {
    readonly per_km: IntensityIndicatorDto;
    readonly per_trip: IntensityIndicatorDto;
    readonly per_tonne_km: IntensityIndicatorDto;
    readonly definitions?: Readonly<Record<string, string>>;
  };
  readonly by_fuel: readonly { readonly fuel_code: string; readonly name: string; readonly kg_co2: number; readonly pct: number | null; readonly trips: number; readonly distance_km: number; readonly kg_per_km: number | null }[];
  readonly by_configuration: readonly {
    readonly configuration_code: string | null;
    readonly name: string;
    readonly short_name: string | null;
    readonly kg_co2: number;
    readonly pct: number | null;
    readonly trips: number;
    readonly distance_km: number;
    readonly kg_per_km: number | null;
  }[];
  readonly distance_sources: readonly { readonly source: string; readonly label: string; readonly basis?: string | null; readonly trips: number; readonly distance_km: number; readonly pct: number | null }[];
  readonly comparison: {
    readonly available: boolean;
    readonly reason: string | null;
    readonly previous_period: { readonly from: string; readonly to: string } | null;
    readonly previous_kg_per_km: number | null;
    readonly delta_abs: number | null;
    readonly delta_pct: number | null;
    readonly previous_qualifying_trips_pct?: number | null;
  };
  readonly by_scope?: ScopeBreakdownDto;
}

export interface AppliedFactorDto {
  readonly fuel_code: string;
  readonly fuel_name: string;
  readonly value: string;
  readonly unit: string | null;
  readonly unit_label: string | null;
  readonly source_name: string | null;
  readonly source_document: string | null;
  readonly reference_year: number | null;
  readonly version: string | null;
  readonly table: string | null;
  readonly page: string | null;
  readonly source_url: string | null;
  readonly valid_from: string | null;
  readonly status: string | null;
  readonly status_label: string | null;
  readonly matched: boolean;
  readonly trips: number;
  readonly trips_pct: number | null;
  readonly kg_co2: number;
  readonly kg_pct: number | null;
}

export interface AppliedFactorsDto {
  readonly period: { readonly from: string | null; readonly to: string | null };
  readonly total_trips: number;
  readonly total_kg_co2: number;
  readonly scope: string;
  readonly factors: readonly AppliedFactorDto[];
}
