import {
  BaselineBriefDto,
  BaselineDriftDto,
  BaselineFiguresDto,
  BaselinePreviewDto,
  BaselineVersionsDto,
  EstimateDto,
  InitiativeDetailDto,
  InitiativeDto,
  LeverDto,
  PathwayDto,
  PathwayReferenceDto,
  PlanBaselineDto,
  PlanDto,
  PlanSummaryDto,
  ProgressDto,
  RecalculatedDto,
  ScenariosDto,
} from '../app/infrastructure/dto/reduction.dto';
import { ORG_ENVIA } from './builders';

/** Base de las rutas del módulo para la empresa de pruebas, y del catálogo (sin empresa). */
export const REDUCTION_URL = `http://api.test/api/v1/organizations/${ORG_ENVIA.id}/reduction`;
export const REDUCTION_CATALOG_URL = 'http://api.test/api/v1/reduction';
export const PLAN_ID = 'plan-1';
export const PLAN_URL = `${REDUCTION_URL}/plans/${PLAN_ID}`;

export function baselineFiguresDto(overrides: Partial<BaselineFiguresDto> = {}): BaselineFiguresDto {
  return {
    kg_co2: 1000000.5, t_co2: 1000.0005, trips: 500, distance_km: 250000, trips_with_distance: 480, tkm: 3000000, trips_with_tkm: 470, kg_per_tkm: 0.3333, coverage_pct: 95.9,
    pending_trips: 21, blocked_trips: 0,
    by_origin: {
      real_consumption: { kg_co2: 0, trips: 0, pct: 0 },
      declared_efficiency: { kg_co2: 0, trips: 0, pct: 0 },
      reference_estimated: { kg_co2: 1000000.5, trips: 500, pct: 100 },
    },
    monthly: [{ month: 1, kg_co2: 500000.25, share: 0.5 }, { month: 2, kg_co2: 500000.25, share: 0.5 }],
    by_fuel: [{ fuel_code: 'DIESEL_B2', name: 'Diésel B2', kg_co2: 900000, pct: 90 }],
    by_configuration: [{ configuration_code: '3S3', name: 'Tractocamión 3S3', kg_co2: 600000, pct: 60 }, { configuration_code: null, name: 'Sin configuración', kg_co2: 400000.5, pct: 40 }],
    ...overrides,
  };
}

export function baselinePreviewDto(overrides: Partial<BaselinePreviewDto> = {}): BaselinePreviewDto {
  return {
    year: 2025, closed: true, has_data: true,
    available_years: [{ year: 2025, trips: 500, months_with_data: 12, coverage_pct: 95.9, closed: true }, { year: 2026, trips: 400, months_with_data: 10, coverage_pct: 90, closed: false }],
    suggested_year: 2025,
    baseline: baselineFiguresDto(),
    efficiency_blind_spot: true, undated_trips: 0,
    confidence: { level: 'MEDIUM', reasons: [{ code: 'REFERENCE_ONLY', message: 'Todos tus viajes usan rendimiento de referencia.' }] },
    warnings: [{ code: 'EFFICIENCY_BLIND_SPOT', message: 'Casi todo tu año usa rendimiento de referencia.', cta: 'vehicles' }],
    methodology: { version: 'v1', scope_label: 'kg CO₂ por combustión en el vehículo (TTW), sin CH₄ ni N₂O (no es CO₂e)', unit: 'kg CO₂' },
    ...overrides,
  };
}

export function planBaselineDto(overrides: Partial<PlanBaselineDto> = {}): PlanBaselineDto {
  return {
    id: 'bl-1', version: 1, is_current: true, year: 2025, reason: 'INITIAL', note: null, computed_at: '2026-03-02T10:00:00Z', approved_by: null,
    figures: baselineFiguresDto({ pending_trips: null, blocked_trips: null }), methodology_version: 'v1', inventory_rule_hash: 'abc123',
    factors: [{ fuel_code: 'DIESEL_B2', value: '10.1800', unit: 'kg_CO2/gal', source_name: 'UPME FECOC 2016', source_document: 'Informe final', reference_year: 2016, trips: 500, kg_co2: 1000000.5 }],
    ...overrides,
  };
}

export function baselineDriftDto(overrides: Partial<BaselineDriftDto> = {}): BaselineDriftDto {
  return {
    baseline_version: 1, live_kg: 1062000, frozen_kg: 1000000, drift_pct: 6.2, direction: 'UP', threshold_pct: 5, above_threshold: true, recommend_recalculation: true, suggested_reason: 'DATA_COMPLETION',
    probable_causes: [{ code: 'TRIPS_ADDED', message: 'Viajes completados' }], ...overrides,
  };
}

export function baselineVersionsDto(overrides: Partial<BaselineVersionsDto> = {}): BaselineVersionsDto {
  return {
    plan_id: PLAN_ID, baseline_year: 2025, significance_threshold_pct: 5, versions: [planBaselineDto()], drift: null,
    methodology: { version: 'v1', scope_label: 'kg CO₂ por combustión en el vehículo (TTW)', unit: 'kg CO₂' }, ...overrides,
  };
}

export function recalculatedDto(overrides: Partial<RecalculatedDto> = {}): RecalculatedDto {
  return {
    plan_id: PLAN_ID, previous_version: 1, version: planBaselineDto({ version: 2, reason: 'METHOD', note: 'Ajuste de metodología verificado' }), drift_before: baselineDriftDto(), initiatives_marked_stale: 2, ...overrides,
  };
}

export function baselineBriefDto(overrides: Partial<BaselineBriefDto> = {}): BaselineBriefDto {
  return { version: 1, year: 2025, kg_co2: '1000000.5000', tkm: '3000000.0000', kg_per_tkm: '0.333300000', ...overrides };
}

export function planSummaryDto(overrides: Partial<PlanSummaryDto> = {}): PlanSummaryDto {
  return {
    id: PLAN_ID, name: 'Plan 2025-2030', status: 'ACTIVE', target_kind: 'ABSOLUTE', pathway_kind: 'LINEAR', baseline_year: 2025, target_year: 2030, target_reduction_pct: '21.000', progress_status: 'ON_TRACK',
    row_version: 3, updated_at: '2026-11-01T10:00:00Z', ...overrides,
  };
}

/** Un borrador no tiene línea base congelada: trae el resumen EN VIVO (`baseline_preview`); un plan activo o archivado, el de la versión vigente. */
export function planDto(overrides: Partial<PlanDto> = {}): PlanDto {
  const draft = overrides.status === 'DRAFT';

  return {
    id: PLAN_ID, name: 'Plan 2025-2030', status: 'ACTIVE', target_kind: 'ABSOLUTE', pathway_kind: 'LINEAR', baseline_year: 2025, target_year: 2030, target_reduction_pct: '21.000', implied_annual_rate_pct: '4.200',
    pathway_reference_id: null, significance_threshold_pct: '5.000', tol_ok_pct: '2.000', tol_risk_pct: '10.000', min_coverage_pct: '50.000', bau_growth_pct: null,
    milestones: [], row_version: 3, activated_at: '2026-03-02T10:00:00Z', archived_at: null, created_at: '2026-03-01T10:00:00Z', updated_at: '2026-11-01T10:00:00Z',
    baseline: draft ? null : baselineBriefDto(), baseline_preview: draft ? baselineBriefDto({ version: null }) : null, drift: null,
    initiative_counts: { IDEA: 1, PLANNED: 2, IN_PROGRESS: 0, COMPLETED: 0, CANCELLED: 0 }, progress_status: 'ON_TRACK', warnings: [], ...overrides,
  };
}

export function leverDto(overrides: Partial<LeverDto> = {}): LeverDto {
  return {
    code: 'ECO_DRIVING', category: 'EFFICIENCY', name: 'Conducción eficiente', description: 'Reduce el consumo con capacitación y seguimiento.', formula_type: 'PCT_OF_SCOPE', computable: true,
    input_schema: {
      fields: [
        { key: 'saving_pct', name: 'saving_pct', label: 'Consumo evitado', type: 'percent', unit: '%', min: 0, min_exclusive: true, max: 100, required: true },
        { key: 'fleet_share_pct', name: 'fleet_share_pct', label: 'Flota alcanzada', type: 'percent', unit: '%', min: 0, min_exclusive: true, max: 100, required: false, default: 100, help: 'Si no la indicas, se asume todo el alcance.' },
      ],
    },
    references: [{ id: 'ref-1', metric: 'FUEL_SAVING_PCT', low: '3.5', typical: '5', high: null, unit: '%', scope_text: 'Flotas de carga', caveats: 'Estudios no comparables', source_short_name: 'ICCT 2021', reference_year: 2021 }],
    ...overrides,
  };
}

export function pathwayReferenceDto(overrides: Partial<PathwayReferenceDto> = {}): PathwayReferenceDto {
  return {
    id: 'pw-1', code: 'SBTI_15C', label: 'SBTi 1,5 °C', kind: 'LINEAR_ANNUAL_PCT', value: '4.200', unit: '%/año', base_year: null, target_year: null, applies_to: 'ABSOLUTE',
    scope_text: 'Alcance 1+2', caveats: null, source_short_name: 'SBTi CNZS V1.3', ...overrides,
  };
}

export function estimateDto(overrides: Partial<EstimateDto> = {}): EstimateDto {
  return {
    formula_type: 'PCT_OF_SCOPE', delta_kg: '45000.750', delta_volume: '4400.5', delta_km: null, new_volume: null, vehicles: 12, baseline_version: 1, formula: { text: 'ΔK = K_S × p', steps: ['K_S = 900000 kg', 'p = 5 %'] }, inputs_resolved: { saving_pct: '5' },
    scope_baseline: { kg_co2: '900000.000' }, evidence_kind: 'ASSUMED', warnings: [{ code: 'REFERENCE_ONLY', message: 'Tu rendimiento es de referencia.' }], ...overrides,
  };
}

export function initiativeDto(overrides: Partial<InitiativeDto> = {}): InitiativeDto {
  return {
    id: 'ini-1', lever_code: 'ECO_DRIVING', name: 'Capacitación de conductores', description: null, owner_user_id: null, owner_label: 'Ana', status: 'PLANNED',
    start_date: '2026-04-01', end_date: null, effect_end_date: null, ramp_months: 0, priority: 1,
    scope_filter: { fuel_codes: ['DIESEL'], configuration_codes: [], vehicle_ids: [], model_year_max: null }, inputs: { saving_pct: '5' }, adopted_reference_id: null,
    estimate: estimateDto(), estimate_baseline_version: 1, estimate_computed_at: '2026-03-03T10:00:00Z', estimate_stale: false, evidence_kind: 'ASSUMED', declared_accepted_at: null,
    capex_cop: '1500000', opex_annual_cop: null, useful_life_years: 5, price_override_cop: null, row_version: 1, created_at: '2026-03-03T10:00:00Z', updated_at: '2026-03-03T10:00:00Z', ...overrides,
  };
}

export function initiativeDetailDto(overrides: Partial<InitiativeDetailDto> = {}): InitiativeDetailDto {
  return { ...initiativeDto(), observed_scope_delta_kg: null, observed_note: 'Observado en el alcance, no atribuido a la iniciativa.', ...overrides };
}

export function pathwayDto(overrides: Partial<PathwayDto> = {}): PathwayDto {
  return {
    granularity: 'year', unit: 'kg CO₂', target_kind: 'ABSOLUTE', plan_status: 'ACTIVE', baseline_version: 1, baseline_year: 2025, target_year: 2030, tracking_year: 2026, as_of: '2026-10-31',
    points: [
      { period: '2025', baseline: '1000000', target: '1000000', plan: '1000000', real: '1000000', partial: false },
      { period: '2026', baseline: '1000000', target: '958000', plan: '955000', real: null, partial: true },
    ],
    milestones: [{ year: 2030, value: '790000', kind: 'TARGET' }],
    projection: { year: 2026, value: '971520', method: 'Ritmo actual: real a la fecha más lo esperado de los meses que faltan, al ritmo de hoy.' },
    warnings: [],
    ...overrides,
  };
}

/** Deriva tal como la devuelve B6 (motivos de las causas como texto, con sus códigos aparte). */
export function progressDriftDto(overrides: Partial<BaselineDriftDto> = {}): BaselineDriftDto {
  return baselineDriftDto({ probable_causes: ['Viajes completados después de congelar la línea base.'], ...overrides });
}

export function progressDto(overrides: Partial<ProgressDto> = {}): ProgressDto {
  return {
    as_of: '2026-10-31', tracking_year: 2026, complete_months: 10, status: 'ON_TRACK', status_label: 'Vas al ritmo', gap_pct: '1.2', expected_ytd_kg: '800000', actual_ytd_kg: '809600',
    projection_year_end_kg: '971520', rule: { tol_ok_pct: '2', tol_risk_pct: '10', min_coverage_pct: '50', text: 'Brecha frente al esperado acumulado.' },
    confidence: { level: 'LOW', reasons: ['100 % de viajes con rendimiento de referencia.'], reason_codes: ['REFERENCE_ONLY'] },
    drift: progressDriftDto(),
    months: [{ month: 1, expected: '80000', actual: '81000.5', complete: true, partial: false }, { month: 11, expected: '80000', actual: null, complete: false, partial: true }],
    initiatives: [{ id: 'ini-1', name: 'Capacitación de conductores', expected_delta_kg: '45000', observed_scope_delta_kg: null, observed_note: 'No atribuido.', status: 'IN_PROGRESS', lever_code: 'ECO_DRIVING' }],
    readiness_warnings: [{ code: 'EFFICIENCY_BLIND_SPOT', message: 'Tu rendimiento es de referencia.', cta: 'vehicles' }],
    unit: 'kg CO₂', target_kind: 'ABSOLUTE', plan_status: 'ACTIVE', indicative: false, used_months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], observed_reduction_kg: '40000', unexplained_kg: '-5000',
    observed_text: 'La reducción observada incluye cambios de actividad y de mezcla de la flota; no se atribuye a una iniciativa concreta.',
    next_milestone: { year: 2027, value: '916000', kind: 'PATHWAY' }, baseline_version: 1,
    ...overrides,
  };
}

export function scenariosDto(overrides: Partial<ScenariosDto> = {}): ScenariosDto {
  return {
    years: [{ year: 2026, without_measures: '1000000', committed: '990000', plan: '955000', target: '958000', actual: null }],
    waterfall: [{ initiative_id: 'ini-1', name: 'Capacitación de conductores', delta_kg: '45000', status: 'IN_PROGRESS', evidence_kind: 'ASSUMED' }],
    ambition_gap_kg: null,
    cost: {
      annual_saving_cop: '12000000.50', investment_cop: null, payback_years: null, cost_per_tco2_cop: null,
      price_reference: { valid_on: '2026-11-01', min_cop: '7089', max_cop: '11800', average_cop: '9300', indicator: 'FUEL_ACPM_PRICE', unit: 'COP/gal', source: 'MinEnergía', areas: 12 },
      price_references: [], complete: false, per_initiative: [], notes: ['Precio de referencia, no tu precio de compra.'],
    },
    unit: 'kg CO₂', target_kind: 'ABSOLUTE', plan_status: 'ACTIVE', baseline_version: 1, baseline_year: 2025, target_year: 2030,
    waterfall_summary: { year: 2026, unit: 'kg CO₂', start: '1000000', end: '955000', target: '958000', steps_total_kg: '45000' },
    ambition_met: true, growth_pct: '0', excluded_initiatives: [], labels: { without_measures: 'Sin medidas', committed: 'Solo comprometidas', plan: 'Plan completo', target: 'Meta' }, warnings: [],
    ...overrides,
  };
}
