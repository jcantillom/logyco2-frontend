import {
  BaselineReason,
  ConfidenceLevel,
  EvidenceKind,
  FormulaType,
  InitiativeStatus,
  LeverCategory,
  LeverFieldType,
  RecalculationReason,
  PathwayGranularity,
  PathwayKind,
  PlanStatus,
  ProgressStatus,
  TargetKind,
} from '../../domain/models/reduction';

/**
 * Contratos JSON del módulo de reducción (`/reduction/…` y `/organizations/{id}/reduction/…`), verificados contra el backend (B4 línea base, B5 planes e iniciativas).
 * Planes, iniciativas, estimaciones y catálogo traen los decimales como texto (`Decimal`); la línea base (B4) trae las cifras como número JSON (`Figure`).
 * Los mapeadores aceptan ambos. `null` es «sin dato» y nunca se lee como cero.
 */
export type Decimal = string;
/** Cifra numérica JSON de la línea base (B4); un `Decimal` de B5 también se convierte con `Number`. */
export type Figure = number;

export interface ReasonDto {
  readonly code: string;
  readonly message: string;
}

/** B4 trae los motivos como `{code, message}`; B6 (seguimiento) como texto. El mapeador acepta ambos. */
export type ReasonLike = ReasonDto | string;

export interface ConfidenceDto {
  readonly level: ConfidenceLevel;
  readonly reasons: readonly ReasonLike[];
  /** Solo B6: los códigos estables de `reasons`, en el mismo orden. */
  readonly reason_codes?: readonly string[];
}

export interface ReadinessWarningDto {
  readonly code: string;
  readonly message: string;
  readonly cta: string | null;
}

export interface DataOriginDto {
  readonly kg_co2: Figure;
  readonly trips: number;
  readonly pct: Figure | null;
}

/** Cifras de una línea base (`BaselineFigures` del backend): las de «Mis emisiones» del mismo año. `pending_trips` y `blocked_trips` solo existen en vivo. */
export interface BaselineFiguresDto {
  readonly kg_co2: Figure;
  readonly t_co2: Figure;
  readonly trips: number;
  readonly distance_km: Figure;
  readonly trips_with_distance: number;
  readonly tkm: Figure;
  readonly trips_with_tkm: number;
  readonly kg_per_tkm: Figure | null;
  readonly coverage_pct: Figure | null;
  readonly pending_trips: number | null;
  readonly blocked_trips: number | null;
  readonly by_origin: {
    readonly real_consumption: DataOriginDto;
    readonly declared_efficiency: DataOriginDto;
    readonly reference_estimated: DataOriginDto;
  };
  readonly monthly: readonly { readonly month: number; readonly kg_co2: Figure; readonly share: Figure | null }[];
  readonly by_fuel: readonly { readonly fuel_code: string; readonly name: string; readonly kg_co2: Figure; readonly pct: Figure | null }[];
  readonly by_configuration: readonly { readonly configuration_code: string | null; readonly name: string; readonly kg_co2: Figure; readonly pct: Figure | null }[];
}

export interface BaselinePreviewDto {
  /** `null` si la empresa no tiene años con datos y no se pidió uno. */
  readonly year: number | null;
  readonly closed: boolean | null;
  readonly has_data: boolean;
  readonly available_years: readonly { readonly year: number; readonly trips: number; readonly months_with_data: number; readonly coverage_pct: Figure | null; readonly closed: boolean }[];
  readonly suggested_year: number | null;
  readonly baseline: BaselineFiguresDto | null;
  readonly efficiency_blind_spot: boolean;
  readonly undated_trips: number;
  readonly confidence: ConfidenceDto;
  readonly warnings: readonly ReadinessWarningDto[];
  readonly methodology: { readonly version: string; readonly scope_label: string; readonly unit: string };
}

export interface FactorUsedDto {
  readonly fuel_code: string;
  readonly value: Decimal;
  readonly unit: string | null;
  readonly source_name: string | null;
  readonly source_document: string | null;
  readonly reference_year: number | null;
  readonly trips: number;
  readonly kg_co2: Figure;
}

/** Una versión congelada (`BaselineVersion`): las cifras viajan dentro de `figures`. */
export interface PlanBaselineDto {
  readonly id: string;
  readonly version: number;
  readonly is_current: boolean;
  readonly year: number;
  readonly reason: BaselineReason;
  readonly note: string | null;
  readonly computed_at: string;
  readonly approved_by: string | null;
  readonly figures: BaselineFiguresDto;
  readonly methodology_version: string;
  readonly inventory_rule_hash: string;
  readonly factors: readonly FactorUsedDto[];
}

export interface BaselineDriftDto {
  readonly baseline_version: number;
  readonly live_kg: Figure;
  readonly frozen_kg: Figure;
  readonly drift_pct: Figure;
  readonly direction: 'UP' | 'DOWN' | 'NONE';
  readonly threshold_pct: Figure;
  readonly above_threshold: boolean;
  readonly recommend_recalculation: boolean;
  readonly suggested_reason: RecalculationReason | null;
  readonly probable_causes: readonly ReasonLike[];
}

/** `GET …/plans/{id}/baseline/versions`: la más reciente primero; `drift` solo con `include_drift=true`. */
export interface BaselineVersionsDto {
  readonly plan_id: string;
  readonly baseline_year: number;
  readonly significance_threshold_pct: Figure;
  readonly versions: readonly PlanBaselineDto[];
  readonly drift: BaselineDriftDto | null;
  readonly methodology: { readonly version: string; readonly scope_label: string; readonly unit: string };
}

/** `POST …/baseline/recalculate` (201). */
export interface RecalculatedDto {
  readonly plan_id: string;
  readonly previous_version: number;
  readonly version: PlanBaselineDto;
  readonly drift_before: BaselineDriftDto;
  readonly initiatives_marked_stale: number;
}

/** Resumen de la línea base que el plan usa: la vigente si está activo, la EN VIVO si es borrador. El detalle completo sale de `baseline/versions` y `baseline-preview`. */
export interface BaselineBriefDto {
  readonly version: number | null;
  readonly year: number;
  readonly kg_co2: Decimal;
  readonly tkm: Decimal | null;
  readonly kg_per_tkm: Decimal | null;
}

export interface PlanSummaryDto {
  readonly id: string;
  readonly name: string;
  readonly status: PlanStatus;
  readonly target_kind: TargetKind;
  readonly pathway_kind: PathwayKind;
  readonly baseline_year: number;
  readonly target_year: number;
  /** `null` en una trayectoria por hitos (`CUSTOM`). */
  readonly target_reduction_pct: Decimal | null;
  readonly progress_status: ProgressStatus | null;
  readonly row_version: number;
  readonly updated_at: string;
}

export interface PlanDto {
  readonly id: string;
  readonly name: string;
  readonly status: PlanStatus;
  readonly target_kind: TargetKind;
  readonly pathway_kind: PathwayKind;
  readonly baseline_year: number;
  readonly target_year: number;
  /** `null` en una trayectoria por hitos (`CUSTOM`): la meta son sus hitos. */
  readonly target_reduction_pct: Decimal | null;
  readonly implied_annual_rate_pct: Decimal | null;
  readonly pathway_reference_id: string | null;
  readonly significance_threshold_pct: Decimal;
  readonly tol_ok_pct: Decimal;
  readonly tol_risk_pct: Decimal;
  readonly min_coverage_pct: Decimal;
  readonly bau_growth_pct: Decimal | null;
  readonly milestones: readonly { readonly year: number; readonly target_value: Decimal }[];
  readonly row_version: number;
  readonly activated_at: string | null;
  readonly archived_at: string | null;
  readonly created_at: string;
  readonly updated_at: string;
  readonly baseline: BaselineBriefDto | null;
  readonly baseline_preview: BaselineBriefDto | null;
  readonly drift: BaselineDriftDto | null;
  readonly initiative_counts: Readonly<Record<InitiativeStatus, number>>;
  readonly progress_status: ProgressStatus | null;
  /** Avisos del servidor, p. ej. `VERY_DEMANDING` o `BASELINE_NOT_AVAILABLE`. */
  readonly warnings: readonly string[];
}

export interface ReferenceSourceDto {
  readonly code: string;
  readonly institution: string;
  readonly title: string;
  readonly short_name: string | null;
  readonly publication_year: number | null;
  readonly document_url: string | null;
  readonly licence_verified: boolean;
}

export interface LeverReferenceDto {
  readonly id: string;
  readonly metric: string;
  readonly low: Decimal | null;
  readonly typical: Decimal | null;
  readonly high: Decimal | null;
  readonly unit: string;
  readonly scope_text: string | null;
  readonly caveats: string | null;
  readonly source_short_name: string | null;
  readonly reference_year: number | null;
  readonly table_ref?: string | null;
  readonly page_ref?: string | null;
  readonly source?: ReferenceSourceDto | null;
}

export interface LeverDto {
  readonly code: string;
  readonly category: LeverCategory;
  readonly name: string;
  readonly description: string | null;
  readonly formula_type: FormulaType;
  readonly computable: boolean;
  /**
   * Cada campo trae `key` (identificador canónico) y `name` (el mismo valor, convención del catálogo sembrado); la interfaz usa siempre `key`.
   * `min`/`max` llegan como número JSON y `default` según el tipo del campo.
   */
  readonly input_schema: {
    readonly fields: readonly {
      readonly key: string;
      readonly name: string;
      readonly label: string;
      readonly type: LeverFieldType;
      readonly unit: string | null;
      readonly min: number | null;
      readonly min_exclusive?: boolean;
      readonly max: number | null;
      readonly required: boolean;
      readonly default?: string | number | null;
      readonly help?: string | null;
    }[];
  };
  readonly references: readonly LeverReferenceDto[];
}

export interface PathwayReferenceDto {
  readonly id: string;
  readonly code: string;
  readonly label: string;
  readonly kind: 'LINEAR_ANNUAL_PCT' | 'TOTAL_PCT_BY_YEAR' | 'CONTEXT_NATIONAL';
  readonly value: Decimal;
  readonly unit: string;
  readonly base_year: number | null;
  readonly target_year: number | null;
  readonly applies_to: 'ABSOLUTE' | 'INTENSITY' | 'BOTH';
  readonly scope_text: string | null;
  readonly caveats: string | null;
  readonly source_short_name: string | null;
  readonly table_ref?: string | null;
  readonly page_ref?: string | null;
  readonly source?: ReferenceSourceDto | null;
}

export interface ScopeFilterDto {
  readonly fuel_codes: readonly string[];
  readonly configuration_codes: readonly string[];
  readonly vehicle_ids: readonly string[];
  readonly model_year_max: number | null;
}

export type InitiativeInputsDto = Readonly<Record<string, string | number>>;

/** La misma forma en la estimación en seco y en la guardada de cada iniciativa. */
export interface EstimateDto {
  readonly formula_type: FormulaType;
  readonly delta_kg: Decimal;
  readonly delta_volume: Decimal | null;
  readonly delta_km: Decimal | null;
  readonly new_volume: Decimal | null;
  /** Vehículos del alcance que entraron al cálculo. */
  readonly vehicles: number;
  /** `null` si se calculó sobre la línea base en vivo (plan en borrador). */
  readonly baseline_version: number | null;
  readonly formula: { readonly text: string; readonly steps: readonly string[] };
  readonly inputs_resolved: InitiativeInputsDto;
  readonly scope_baseline: { readonly kg_co2: Decimal };
  readonly evidence_kind: EvidenceKind;
  readonly warnings: readonly { readonly code: string; readonly message: string }[];
}

export interface InitiativeDto {
  readonly id: string;
  readonly lever_code: string;
  readonly name: string;
  readonly description: string | null;
  readonly owner_user_id: string | null;
  readonly owner_label: string | null;
  readonly status: InitiativeStatus;
  readonly start_date: string | null;
  readonly end_date: string | null;
  readonly effect_end_date: string | null;
  readonly ramp_months: number;
  readonly priority: number | null;
  readonly scope_filter: ScopeFilterDto;
  readonly inputs: InitiativeInputsDto;
  readonly adopted_reference_id: string | null;
  readonly estimate: EstimateDto | null;
  readonly estimate_baseline_version: number | null;
  readonly estimate_computed_at: string | null;
  readonly estimate_stale: boolean;
  readonly evidence_kind: EvidenceKind;
  readonly declared_accepted_at: string | null;
  readonly capex_cop: Decimal | null;
  readonly opex_annual_cop: Decimal | null;
  readonly useful_life_years: number | null;
  readonly price_override_cop: Decimal | null;
  readonly row_version: number;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface InitiativeDetailDto extends InitiativeDto {
  readonly observed_scope_delta_kg: Decimal | null;
  readonly observed_note: string;
}

/** Cifra de B6: texto (`Decimal`); B4 (línea base) la trae como número. */
type Amount = Decimal | number;

export interface PathwayDto {
  readonly granularity: PathwayGranularity;
  readonly unit: string;
  readonly target_kind?: TargetKind;
  readonly plan_status?: PlanStatus;
  readonly baseline_version?: number | null;
  readonly baseline_year?: number;
  readonly target_year?: number;
  readonly tracking_year?: number;
  readonly as_of?: string | null;
  readonly points: readonly {
    readonly period: string;
    readonly baseline: Amount | null;
    readonly target: Amount | null;
    readonly plan: Amount | null;
    readonly real: Amount | null;
    readonly partial?: boolean;
  }[];
  readonly milestones?: readonly { readonly year: number; readonly value: Amount; readonly kind: 'MILESTONE' | 'TARGET' }[];
  readonly projection?: { readonly year: number; readonly value: Amount; readonly method: string } | null;
  readonly warnings?: readonly ReadinessWarningDto[];
}

export interface ProgressDto {
  readonly as_of: string | null;
  readonly tracking_year: number;
  readonly complete_months: number;
  readonly status: ProgressStatus;
  readonly status_label: string;
  readonly gap_pct: Amount | null;
  readonly expected_ytd_kg: Amount | null;
  readonly actual_ytd_kg: Amount | null;
  readonly projection_year_end_kg: Amount | null;
  readonly rule: { readonly tol_ok_pct: Amount; readonly tol_risk_pct: Amount; readonly min_coverage_pct: Amount; readonly text: string };
  readonly confidence: ConfidenceDto;
  readonly drift: BaselineDriftDto | null;
  readonly months: readonly { readonly month: number; readonly expected: Amount; readonly actual: Amount | null; readonly complete: boolean; readonly partial: boolean }[];
  readonly initiatives: readonly {
    readonly id: string;
    readonly name: string;
    readonly expected_delta_kg: Amount;
    readonly observed_scope_delta_kg: Amount | null;
    readonly observed_note: string;
    readonly status?: InitiativeStatus;
    readonly lever_code?: string;
  }[];
  readonly readiness_warnings: readonly ReadinessWarningDto[];
  readonly unit?: string;
  readonly target_kind?: TargetKind;
  readonly plan_status?: PlanStatus;
  readonly indicative?: boolean;
  readonly used_months?: readonly number[];
  readonly observed_reduction_kg?: Amount | null;
  readonly unexplained_kg?: Amount | null;
  readonly observed_text?: string;
  readonly next_milestone?: { readonly year: number; readonly value: Amount; readonly kind: 'MILESTONE' | 'TARGET' | 'PATHWAY' } | null;
  readonly baseline_version?: number | null;
}

export interface PriceReferenceDto {
  readonly valid_on: string;
  readonly min_cop: Amount;
  readonly max_cop: Amount;
  readonly average_cop?: Amount;
  readonly indicator?: string;
  readonly unit?: string;
  readonly source?: string;
  readonly areas?: number;
}

export interface ScenariosDto {
  readonly years: readonly {
    readonly year: number;
    readonly without_measures: Amount;
    readonly committed: Amount;
    readonly plan: Amount;
    readonly target: Amount;
    readonly actual: Amount | null;
  }[];
  readonly waterfall: readonly {
    readonly initiative_id: string;
    readonly name: string;
    readonly delta_kg: Amount;
    readonly status?: InitiativeStatus;
    readonly evidence_kind?: EvidenceKind;
  }[];
  readonly ambition_gap_kg: Amount | null;
  readonly cost: {
    readonly annual_saving_cop: Amount | null;
    readonly investment_cop: Amount | null;
    readonly payback_years: Amount | null;
    readonly cost_per_tco2_cop: Amount | null;
    readonly price_reference: PriceReferenceDto | null;
    readonly price_references?: readonly PriceReferenceDto[];
    readonly complete?: boolean;
    readonly per_initiative?: readonly {
      readonly initiative_id: string;
      readonly name: string;
      readonly annual_saving_cop: Amount | null;
      readonly net_annual_saving_cop: Amount | null;
      readonly investment_cop: Amount | null;
      readonly payback_years: Amount | null;
      readonly cost_per_tco2_cop: Amount | null;
      readonly price_source: 'USER' | 'REFERENCE' | 'NONE';
      readonly missing: readonly string[];
    }[];
    readonly notes?: readonly string[];
  };
  readonly unit?: string;
  readonly target_kind?: TargetKind;
  readonly plan_status?: PlanStatus;
  readonly baseline_version?: number | null;
  readonly baseline_year?: number;
  readonly target_year?: number;
  readonly waterfall_summary?: { readonly year: number; readonly unit: string; readonly start: Amount; readonly end: Amount; readonly target: Amount; readonly steps_total_kg: Amount };
  readonly ambition_met?: boolean;
  readonly growth_pct?: Amount;
  readonly excluded_initiatives?: readonly { readonly initiative_id: string; readonly name: string; readonly code: string; readonly message: string }[];
  readonly labels?: Readonly<Record<string, string>>;
  readonly warnings?: readonly ReadinessWarningDto[];
}
