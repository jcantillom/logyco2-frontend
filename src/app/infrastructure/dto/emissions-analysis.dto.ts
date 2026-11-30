import { ScopeBreakdownDto } from './scope.dto';
/** Contrato de `GET /organizations/{org}/emissions/analysis[/options]`. Los decimales pueden llegar como número o como cadena: el mapeador acepta ambos. */
export type Dec = number | string;
export type DecOrNull = Dec | null | undefined;

export interface AnalysisRowDto {
  readonly fuel_code?: string;
  readonly configuration_code?: string | null;
  readonly key?: string;
  readonly name: string;
  readonly short_name?: string | null;
  readonly is_other?: boolean;
  readonly origin_code?: string;
  readonly origin_name?: string | null;
  readonly destination_code?: string;
  readonly destination_name?: string | null;
  readonly intramunicipal?: boolean;
  readonly kg_co2: Dec;
  readonly share_pct?: DecOrNull;
  readonly trips?: Dec;
  readonly distance_km?: DecOrNull;
  readonly kg_per_km?: DecOrNull;
  readonly comparison_kg_co2?: DecOrNull;
  readonly delta_kg_co2?: DecOrNull;
  readonly delta_pct?: DecOrNull;
}

export interface AnalysisRestDto {
  readonly routes?: Dec;
  readonly count?: Dec;
  readonly kg_co2: Dec;
  readonly share_pct?: DecOrNull;
  readonly trips?: Dec;
}

export interface MonthPointDto {
  readonly month: string;
  readonly label: string;
  readonly kg_co2: Dec;
  readonly trips?: Dec;
  readonly distance_km?: DecOrNull;
  readonly partial?: boolean;
}

export interface AnalysisDto {
  readonly filters_applied?: { readonly fuel_code?: string | null; readonly fuel_name?: string | null; readonly configuration_code?: string | null; readonly configuration_name?: string | null };
  readonly period?: { readonly from?: string | null; readonly to?: string | null };
  readonly comparison?: { readonly mode?: string; readonly period?: { readonly from: string; readonly to: string } | null; readonly available?: boolean; readonly reason_code?: string | null; readonly reason?: string | null };
  readonly totals: {
    readonly kg_co2: Dec;
    readonly t_co2?: Dec;
    readonly trips?: Dec;
    readonly distance_km?: DecOrNull;
    readonly trips_with_distance?: Dec;
    readonly cargo_t?: DecOrNull;
    readonly trips_with_cargo?: Dec;
    readonly tonne_km?: DecOrNull;
    readonly trips_with_tonne_km?: Dec;
    readonly intensity?: { readonly per_km?: DecOrNull; readonly per_trip?: DecOrNull; readonly per_tonne_km?: DecOrNull };
    readonly comparison?: {
      readonly kg_co2: Dec;
      readonly trips?: Dec;
      readonly distance_km?: DecOrNull;
      readonly per_km?: DecOrNull;
      readonly delta_kg_co2?: DecOrNull;
      readonly delta_pct?: DecOrNull;
      readonly delta_trips_pct?: DecOrNull;
      readonly delta_distance_pct?: DecOrNull;
      readonly delta_per_km_pct?: DecOrNull;
    } | null;
  };
  readonly headline?: { readonly top_fuel?: AnalysisRowDto | null; readonly top_route?: AnalysisRowDto | null; readonly top_configuration?: AnalysisRowDto | null };
  readonly by_fuel?: readonly AnalysisRowDto[];
  readonly by_configuration?: readonly AnalysisRowDto[];
  readonly by_route?: { readonly rows?: readonly AnalysisRowDto[]; readonly others?: AnalysisRestDto | null; readonly unassigned?: AnalysisRestDto | null; readonly routes_total?: Dec };
  readonly contributors?: { readonly by?: string; readonly rows?: readonly AnalysisRowDto[]; readonly others?: AnalysisRestDto | null };
  readonly monthly_series?: {
    readonly points?: readonly MonthPointDto[];
    readonly comparison_points?: readonly MonthPointDto[] | null;
    readonly comparison_points_reason?: string | null;
    readonly undated?: { readonly kg_co2: Dec; readonly trips?: Dec } | null;
  };
  readonly data_quality?: {
    readonly coverage?: {
      readonly eligible_trips?: Dec;
      readonly calculated_trips?: Dec;
      readonly pending_trips?: Dec;
      readonly blocked_trips?: Dec;
      readonly completeness_pct?: DecOrNull;
      readonly open_reasons?: readonly { readonly reason: string; readonly label?: string; readonly trips?: Dec }[];
      readonly blind_spot?: boolean;
    };
    readonly origin_shares?: {
      readonly buckets?: readonly { readonly key: string; readonly label?: string; readonly kg_co2?: Dec; readonly trips?: Dec; readonly share_pct?: DecOrNull; readonly trips_share_pct?: DecOrNull }[];
      readonly groups?: { readonly measured_pct?: DecOrNull; readonly declared_pct?: DecOrNull; readonly estimated_pct?: DecOrNull; readonly verification?: string };
    };
    readonly distance_basis?: readonly { readonly basis: string; readonly label?: string; readonly trips?: Dec; readonly distance_km?: Dec; readonly share_pct?: DecOrNull }[];
  };
  readonly findings?: readonly {
    readonly code: string;
    readonly severity?: string;
    readonly priority?: Dec;
    readonly title_key?: string;
    readonly title: string;
    readonly message: string;
    readonly params?: Readonly<Record<string, unknown>>;
    readonly cta?: { readonly kind?: string; readonly params?: Readonly<Record<string, unknown>> } | null;
  }[];
  readonly by_scope?: ScopeBreakdownDto;
  readonly methodology?: {
    readonly version?: string;
    readonly scope?: string;
    readonly unit?: string;
    readonly factor_sources?: readonly { readonly fuel_code: string; readonly source_name: string; readonly source_document?: string | null; readonly reference_year?: Dec | null; readonly trips?: Dec; readonly kg_co2?: Dec }[];
  };
}

export interface AnalysisOptionsDto {
  readonly date_range?: { readonly from: string; readonly to: string } | null;
  readonly fuels?: readonly { readonly fuel_code: string; readonly name: string; readonly trips?: Dec; readonly kg_co2?: Dec }[];
  readonly configurations?: readonly { readonly configuration_code?: string | null; readonly name: string; readonly short_name?: string | null; readonly trips?: Dec; readonly kg_co2?: Dec }[];
}
