import { MethodologyRefDto } from './methodology.dto';
import { ScopeBreakdownDto } from './scope.dto';

export interface ReportOriginShareDto {
  readonly key: string;
  readonly label: string;
  readonly kg_co2: number;
  readonly trips: number;
  readonly pct: number | null;
}

export interface ReportCoverageDto {
  readonly calculated_trips: number;
  readonly pending_trips: number;
  readonly blocked_trips: number;
  readonly eligible_trips: number;
  readonly coverage_pct: number | null;
  readonly held_trips: number;
  readonly duplicate_trips: number;
  readonly voided_trips: number;
}

export interface ReportMeasuresDto {
  readonly kg_co2: number;
  readonly t_co2: number;
  readonly trips: number;
  readonly t_co2_per_trip: number | null;
  readonly distance_km: number;
  readonly trips_with_distance: number;
  readonly cargo_t: number;
  readonly trips_with_cargo: number;
  readonly kg_co2_per_tkm: number | null;
  readonly tkm_trips: number;
  readonly by_origin: readonly ReportOriginShareDto[];
  readonly coverage: ReportCoverageDto;
  readonly by_scope?: ScopeBreakdownDto;
}

export interface ReportGroupDto extends ReportMeasuresDto {
  readonly key: string;
  readonly label: string;
}

export interface ReportRowDto extends ReportMeasuresDto {
  readonly key: string;
  readonly label: string;
  readonly start: string;
  readonly end: string;
  readonly partial: boolean;
  readonly empty: boolean;
  readonly groups: readonly ReportGroupDto[] | null;
}

export interface ReportPeriodsDto {
  readonly granularity: string;
  readonly group_by: string | null;
  readonly period: { readonly from: string | null; readonly to: string | null; readonly derived: boolean };
  readonly scope: string;
  readonly methodology: MethodologyRefDto;
  readonly rows: readonly ReportRowDto[];
  readonly totals: ReportMeasuresDto;
  readonly undated: { readonly trips: number; readonly kg_co2: number } | null;
}
