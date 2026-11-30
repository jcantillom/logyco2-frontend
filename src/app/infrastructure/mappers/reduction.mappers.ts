import {
  BaselineByOrigin,
  BaselineBrief,
  BaselineDrift,
  BaselineFigures,
  BaselinePreview,
  BaselineRecalculated,
  BaselineRecalculation,
  BaselineVersions,
  Confidence,
  DataOrigin,
  Estimate,
  EstimateRequest,
  Initiative,
  InitiativeChanges,
  InitiativeDetail,
  InitiativeDraft,
  InitiativeTransition,
  Lever,
  LeverReference,
  ReferenceSource,
  Milestone,
  FuelPriceReference,
  Pathway,
  PathwayReference,
  PlanBaseline,
  PlanChanges,
  PlanDraft,
  PlanSummary,
  Progress,
  ReadinessWarning,
  ReductionPlan,
  ScopeFilter,
  Scenarios,
} from '../../domain/models/reduction';
import {
  BaselineBriefDto,
  BaselineDriftDto,
  BaselineFiguresDto,
  BaselinePreviewDto,
  BaselineVersionsDto,
  ConfidenceDto,
  PriceReferenceDto,
  ReasonLike,
  DataOriginDto,
  Decimal,
  EstimateDto,
  InitiativeDetailDto,
  InitiativeDto,
  LeverDto,
  LeverReferenceDto,
  ReferenceSourceDto,
  PathwayDto,
  PathwayReferenceDto,
  PlanBaselineDto,
  PlanDto,
  PlanSummaryDto,
  ProgressDto,
  ReadinessWarningDto,
  RecalculatedDto,
  ScenariosDto,
  ScopeFilterDto,
} from '../dto/reduction.dto';

/** Decimal del servidor (texto) a número; `null` o ausente se queda en `null` («sin dato»), nunca en cero. */
const num = (value: Decimal | number | null | undefined): number | null => (value === null || value === undefined ? null : Number(value));
const req = (value: Decimal | number): number => Number(value);

const toDataOrigin = (dto: DataOriginDto): DataOrigin => ({ kgCo2: req(dto.kg_co2), trips: dto.trips, pct: num(dto.pct) });

const toByOrigin = (dto: BaselineFiguresDto['by_origin']): BaselineByOrigin => ({
  realConsumption: toDataOrigin(dto.real_consumption),
  declaredEfficiency: toDataOrigin(dto.declared_efficiency),
  referenceEstimated: toDataOrigin(dto.reference_estimated),
});

function toFigures(dto: BaselineFiguresDto): BaselineFigures {
  return {
    kgCo2: req(dto.kg_co2),
    tCo2: req(dto.t_co2),
    trips: dto.trips,
    distanceKm: req(dto.distance_km),
    tripsWithDistance: dto.trips_with_distance,
    tkm: req(dto.tkm),
    tripsWithTkm: dto.trips_with_tkm,
    kgPerTkm: num(dto.kg_per_tkm),
    coveragePct: num(dto.coverage_pct),
    pendingTrips: dto.pending_trips,
    blockedTrips: dto.blocked_trips,
    byOrigin: toByOrigin(dto.by_origin),
    monthly: dto.monthly.map((m) => ({ month: m.month, kgCo2: req(m.kg_co2), share: num(m.share) })),
    byFuel: dto.by_fuel.map((f) => ({ fuelCode: f.fuel_code, name: f.name, kgCo2: req(f.kg_co2), pct: num(f.pct) })),
    byConfiguration: dto.by_configuration.map((c) => ({ configurationCode: c.configuration_code, name: c.name, kgCo2: req(c.kg_co2), pct: num(c.pct) })),
  };
}

/** B4 manda `{code, message}` y B6 el texto: ambos quedan como texto legible. */
const reasonText = (reason: ReasonLike): string => (typeof reason === 'string' ? reason : reason.message);

export const toConfidence = (dto: ConfidenceDto): Confidence => ({ level: dto.level, reasons: dto.reasons.map(reasonText) });

export const toReadinessWarning = (dto: ReadinessWarningDto): ReadinessWarning => ({ code: dto.code, message: dto.message, cta: dto.cta });

export function toBaselinePreview(dto: BaselinePreviewDto): BaselinePreview {
  return {
    year: dto.year,
    closed: dto.closed,
    hasData: dto.has_data,
    availableYears: dto.available_years.map((y) => ({ year: y.year, trips: y.trips, monthsWithData: y.months_with_data, coveragePct: num(y.coverage_pct), closed: y.closed })),
    suggestedYear: dto.suggested_year,
    baseline: dto.baseline ? toFigures(dto.baseline) : null,
    efficiencyBlindSpot: dto.efficiency_blind_spot,
    undatedTrips: dto.undated_trips,
    confidence: toConfidence(dto.confidence),
    warnings: dto.warnings.map(toReadinessWarning),
    methodology: { version: dto.methodology.version, scopeLabel: dto.methodology.scope_label, unit: dto.methodology.unit },
  };
}

export function toPlanBaseline(dto: PlanBaselineDto): PlanBaseline {
  return {
    ...toFigures(dto.figures),
    version: dto.version,
    isCurrent: dto.is_current,
    year: dto.year,
    reason: dto.reason,
    note: dto.note,
    methodologyVersion: dto.methodology_version,
    factors: dto.factors.map((f) => ({ fuelCode: f.fuel_code, value: req(f.value), unit: f.unit, source: f.source_name, trips: f.trips, kgCo2: req(f.kg_co2) })),
    computedAt: dto.computed_at,
    approvedBy: dto.approved_by,
  };
}

export function toDrift(dto: BaselineDriftDto): BaselineDrift {
  return {
    baselineVersion: dto.baseline_version,
    liveKg: req(dto.live_kg),
    frozenKg: req(dto.frozen_kg),
    driftPct: req(dto.drift_pct),
    direction: dto.direction,
    thresholdPct: req(dto.threshold_pct),
    aboveThreshold: dto.above_threshold,
    recommendRecalculation: dto.recommend_recalculation,
    suggestedReason: dto.suggested_reason,
    probableCauses: dto.probable_causes.map(reasonText),
  };
}

export function toBaselineVersions(dto: BaselineVersionsDto): BaselineVersions {
  return {
    baselineYear: dto.baseline_year,
    significanceThresholdPct: req(dto.significance_threshold_pct),
    versions: dto.versions.map(toPlanBaseline),
    drift: dto.drift ? toDrift(dto.drift) : null,
  };
}

export function toBaselineRecalculated(dto: RecalculatedDto): BaselineRecalculated {
  return { previousVersion: dto.previous_version, version: toPlanBaseline(dto.version), driftBefore: toDrift(dto.drift_before), initiativesMarkedStale: dto.initiatives_marked_stale };
}

const toBrief = (dto: BaselineBriefDto): BaselineBrief => ({ version: dto.version, year: dto.year, kgCo2: req(dto.kg_co2), tkm: num(dto.tkm), kgPerTkm: num(dto.kg_per_tkm) });

export function toPlanSummary(dto: PlanSummaryDto): PlanSummary {
  return {
    id: dto.id,
    name: dto.name,
    status: dto.status,
    targetKind: dto.target_kind,
    pathwayKind: dto.pathway_kind,
    baselineYear: dto.baseline_year,
    targetYear: dto.target_year,
    targetReductionPct: num(dto.target_reduction_pct),
    progressStatus: dto.progress_status,
    rowVersion: dto.row_version,
    updatedAt: dto.updated_at,
  };
}

/**
 * El detalle del plan trae solo un RESUMEN de la línea base. `current` es la versión vigente completa (de `baseline/versions`), que el repositorio pide cuando el plan
 * ya tiene una congelada; sin ella (borrador) el plan muestra `baselinePreview`. La deriva del plan, si el servidor la envía, manda sobre la de las versiones.
 */
export function toPlan(dto: PlanDto, current: BaselineVersions | null = null): ReductionPlan {
  const frozen = dto.baseline ? current?.versions.find((v) => v.isCurrent) ?? null : null;

  return {
    id: dto.id,
    name: dto.name,
    status: dto.status,
    targetKind: dto.target_kind,
    pathwayKind: dto.pathway_kind,
    baselineYear: dto.baseline_year,
    targetYear: dto.target_year,
    targetReductionPct: num(dto.target_reduction_pct),
    impliedAnnualRatePct: num(dto.implied_annual_rate_pct),
    pathwayReferenceId: dto.pathway_reference_id,
    significanceThresholdPct: req(dto.significance_threshold_pct),
    tolOkPct: req(dto.tol_ok_pct),
    tolRiskPct: req(dto.tol_risk_pct),
    minCoveragePct: req(dto.min_coverage_pct),
    bauGrowthPct: num(dto.bau_growth_pct),
    milestones: dto.milestones.map((m) => ({ year: m.year, targetValue: req(m.target_value) })),
    rowVersion: dto.row_version,
    activatedAt: dto.activated_at,
    archivedAt: dto.archived_at,
    createdAt: dto.created_at,
    updatedAt: dto.updated_at,
    baseline: frozen,
    baselinePreview: dto.baseline_preview ? toBrief(dto.baseline_preview) : null,
    drift: dto.drift ? toDrift(dto.drift) : (current?.drift ?? null),
    initiativeCounts: dto.initiative_counts,
    progressStatus: dto.progress_status,
    warnings: dto.warnings,
  };
}

const toReferenceSource = (dto: ReferenceSourceDto | null | undefined): ReferenceSource | null =>
  dto
    ? { code: dto.code, institution: dto.institution, title: dto.title, shortName: dto.short_name, publicationYear: dto.publication_year, documentUrl: dto.document_url, licenceVerified: dto.licence_verified }
    : null;

const toLeverReference = (dto: LeverReferenceDto): LeverReference => ({
  id: dto.id,
  metric: dto.metric,
  low: num(dto.low),
  typical: num(dto.typical),
  high: num(dto.high),
  unit: dto.unit,
  scopeText: dto.scope_text,
  caveats: dto.caveats,
  sourceShortName: dto.source_short_name,
  referenceYear: dto.reference_year,
  tableRef: dto.table_ref ?? null,
  pageRef: dto.page_ref ?? null,
  source: toReferenceSource(dto.source),
});

export function toLever(dto: LeverDto): Lever {
  return {
    code: dto.code,
    category: dto.category,
    name: dto.name,
    description: dto.description,
    formulaType: dto.formula_type,
    computable: dto.computable,
    inputFields: dto.input_schema.fields.map((f) => ({
      key: f.key,
      label: f.label,
      type: f.type,
      unit: f.unit,
      min: num(f.min),
      minExclusive: f.min_exclusive ?? false,
      max: num(f.max),
      required: f.required,
      defaultValue: f.default ?? null,
      help: f.help ?? null,
    })),
    references: dto.references.map(toLeverReference),
  };
}

export function toPathwayReference(dto: PathwayReferenceDto): PathwayReference {
  return {
    id: dto.id,
    code: dto.code,
    label: dto.label,
    kind: dto.kind,
    value: req(dto.value),
    unit: dto.unit,
    baseYear: dto.base_year,
    targetYear: dto.target_year,
    appliesTo: dto.applies_to,
    scopeText: dto.scope_text,
    caveats: dto.caveats,
    sourceShortName: dto.source_short_name,
    tableRef: dto.table_ref ?? null,
    pageRef: dto.page_ref ?? null,
    source: toReferenceSource(dto.source),
  };
}

const toScopeFilter = (dto: ScopeFilterDto): ScopeFilter => ({
  fuelCodes: dto.fuel_codes,
  configurationCodes: dto.configuration_codes,
  vehicleIds: dto.vehicle_ids,
  modelYearMax: dto.model_year_max,
});

export function toEstimate(dto: EstimateDto): Estimate {
  return {
    formulaType: dto.formula_type,
    deltaKg: req(dto.delta_kg),
    deltaVolume: num(dto.delta_volume),
    deltaKm: num(dto.delta_km),
    newVolume: num(dto.new_volume),
    vehicles: dto.vehicles,
    baselineVersion: dto.baseline_version,
    formulaText: dto.formula.text,
    formulaSteps: dto.formula.steps,
    inputsResolved: dto.inputs_resolved,
    scopeBaselineKg: req(dto.scope_baseline.kg_co2),
    evidenceKind: dto.evidence_kind,
    warnings: dto.warnings,
  };
}

export function toInitiative(dto: InitiativeDto): Initiative {
  return {
    id: dto.id,
    leverCode: dto.lever_code,
    name: dto.name,
    description: dto.description,
    ownerUserId: dto.owner_user_id,
    ownerLabel: dto.owner_label,
    status: dto.status,
    startDate: dto.start_date,
    endDate: dto.end_date,
    effectEndDate: dto.effect_end_date,
    rampMonths: dto.ramp_months,
    priority: dto.priority,
    scopeFilter: toScopeFilter(dto.scope_filter),
    inputs: dto.inputs,
    adoptedReferenceId: dto.adopted_reference_id,
    estimate: dto.estimate ? toEstimate(dto.estimate) : null,
    estimateBaselineVersion: dto.estimate_baseline_version,
    estimateComputedAt: dto.estimate_computed_at,
    estimateStale: dto.estimate_stale,
    evidenceKind: dto.evidence_kind,
    declaredAcceptedAt: dto.declared_accepted_at,
    capexCop: num(dto.capex_cop),
    opexAnnualCop: num(dto.opex_annual_cop),
    usefulLifeYears: dto.useful_life_years,
    priceOverrideCop: num(dto.price_override_cop),
    rowVersion: dto.row_version,
    createdAt: dto.created_at,
    updatedAt: dto.updated_at,
  };
}

export function toInitiativeDetail(dto: InitiativeDetailDto): InitiativeDetail {
  return { ...toInitiative(dto), observedScopeDeltaKg: num(dto.observed_scope_delta_kg), observedNote: dto.observed_note };
}

export function toPathway(dto: PathwayDto): Pathway {
  return {
    granularity: dto.granularity,
    unit: dto.unit,
    targetKind: dto.target_kind ?? 'ABSOLUTE',
    planStatus: dto.plan_status ?? 'ACTIVE',
    baselineVersion: dto.baseline_version ?? null,
    baselineYear: dto.baseline_year ?? null,
    targetYear: dto.target_year ?? null,
    trackingYear: dto.tracking_year ?? null,
    asOf: dto.as_of ?? null,
    points: dto.points.map((p) => ({ period: p.period, baseline: num(p.baseline), target: num(p.target), planned: num(p.plan), actual: num(p.real), partial: p.partial ?? false })),
    milestones: (dto.milestones ?? []).map((m) => ({ year: m.year, value: req(m.value), kind: m.kind })),
    projection: dto.projection ? { year: dto.projection.year, value: req(dto.projection.value), method: dto.projection.method } : null,
    warnings: (dto.warnings ?? []).map(toReadinessWarning),
  };
}

export function toProgress(dto: ProgressDto): Progress {
  return {
    asOf: dto.as_of,
    trackingYear: dto.tracking_year,
    completeMonths: dto.complete_months,
    status: dto.status,
    statusLabel: dto.status_label,
    gapPct: num(dto.gap_pct),
    expectedYtdKg: num(dto.expected_ytd_kg),
    actualYtdKg: num(dto.actual_ytd_kg),
    projectionYearEndKg: num(dto.projection_year_end_kg),
    rule: { tolOkPct: req(dto.rule.tol_ok_pct), tolRiskPct: req(dto.rule.tol_risk_pct), minCoveragePct: req(dto.rule.min_coverage_pct), text: dto.rule.text },
    confidence: toConfidence(dto.confidence),
    drift: dto.drift ? toDrift(dto.drift) : null,
    months: dto.months.map((m) => ({ month: m.month, expected: req(m.expected), actual: num(m.actual), complete: m.complete, partial: m.partial })),
    initiatives: dto.initiatives.map((i) => ({
      id: i.id,
      name: i.name,
      expectedDeltaKg: req(i.expected_delta_kg),
      observedScopeDeltaKg: num(i.observed_scope_delta_kg),
      observedNote: i.observed_note,
      status: i.status ?? null,
      leverCode: i.lever_code ?? null,
    })),
    readinessWarnings: dto.readiness_warnings.map(toReadinessWarning),
    unit: dto.unit ?? null,
    targetKind: dto.target_kind ?? null,
    planStatus: dto.plan_status ?? null,
    indicative: dto.indicative ?? false,
    usedMonths: dto.used_months ?? [],
    observedReductionKg: num(dto.observed_reduction_kg),
    unexplainedKg: num(dto.unexplained_kg),
    observedText: dto.observed_text ?? null,
    nextMilestone: dto.next_milestone ? { year: dto.next_milestone.year, value: req(dto.next_milestone.value), kind: dto.next_milestone.kind } : null,
    baselineVersion: dto.baseline_version ?? null,
  };
}

const toPriceReference = (dto: PriceReferenceDto): FuelPriceReference => ({
  validOn: dto.valid_on,
  minCop: req(dto.min_cop),
  maxCop: req(dto.max_cop),
  averageCop: num(dto.average_cop),
  indicator: dto.indicator ?? null,
  unit: dto.unit ?? null,
  source: dto.source ?? null,
  areas: dto.areas ?? null,
});

export function toScenarios(dto: ScenariosDto): Scenarios {
  const summary = dto.waterfall_summary;

  return {
    years: dto.years.map((y) => ({ year: y.year, withoutMeasures: req(y.without_measures), committed: req(y.committed), plan: req(y.plan), target: req(y.target), actual: num(y.actual) })),
    waterfall: dto.waterfall.map((w) => ({ initiativeId: w.initiative_id, name: w.name, deltaKg: req(w.delta_kg), status: w.status ?? null, evidenceKind: w.evidence_kind ?? null })),
    ambitionGapKg: num(dto.ambition_gap_kg),
    cost: {
      annualSavingCop: num(dto.cost.annual_saving_cop),
      investmentCop: num(dto.cost.investment_cop),
      paybackYears: num(dto.cost.payback_years),
      costPerTco2Cop: num(dto.cost.cost_per_tco2_cop),
      priceReference: dto.cost.price_reference ? toPriceReference(dto.cost.price_reference) : null,
      priceReferences: (dto.cost.price_references ?? []).map(toPriceReference),
      complete: dto.cost.complete ?? false,
      perInitiative: (dto.cost.per_initiative ?? []).map((c) => ({
        initiativeId: c.initiative_id,
        name: c.name,
        annualSavingCop: num(c.annual_saving_cop),
        netAnnualSavingCop: num(c.net_annual_saving_cop),
        investmentCop: num(c.investment_cop),
        paybackYears: num(c.payback_years),
        costPerTco2Cop: num(c.cost_per_tco2_cop),
        priceSource: c.price_source,
        missing: c.missing,
      })),
      notes: dto.cost.notes ?? [],
    },
    unit: dto.unit ?? null,
    targetKind: dto.target_kind ?? null,
    planStatus: dto.plan_status ?? null,
    baselineVersion: dto.baseline_version ?? null,
    baselineYear: dto.baseline_year ?? null,
    targetYear: dto.target_year ?? null,
    waterfallSummary: summary ? { year: summary.year, unit: summary.unit, start: req(summary.start), end: req(summary.end), target: req(summary.target), stepsTotalKg: req(summary.steps_total_kg) } : null,
    ambitionMet: dto.ambition_met ?? null,
    growthPct: num(dto.growth_pct),
    excludedInitiatives: (dto.excluded_initiatives ?? []).map((e) => ({ initiativeId: e.initiative_id, name: e.name, code: e.code, message: e.message })),
    labels: dto.labels ?? {},
    warnings: (dto.warnings ?? []).map(toReadinessWarning),
  };
}

/** Solo viajan los campos presentes: así un `PATCH` no pisa lo que la persona no tocó. */
const defined = (entries: Readonly<Record<string, unknown>>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(entries).filter(([, value]) => value !== undefined));

const toMilestoneBody = (milestones: readonly Milestone[] | undefined): readonly { year: number; target_value: number }[] | undefined =>
  milestones?.map((m) => ({ year: m.year, target_value: m.targetValue }));

export function toPlanDraftBody(draft: PlanDraft): Record<string, unknown> {
  return defined({
    name: draft.name,
    baseline_year: draft.baselineYear,
    target_kind: draft.targetKind,
    pathway_kind: draft.pathwayKind,
    target_year: draft.targetYear,
    target_reduction_pct: draft.targetReductionPct,
    pathway_reference_id: draft.pathwayReferenceId,
    significance_threshold_pct: draft.significanceThresholdPct,
    tol_ok_pct: draft.tolOkPct,
    tol_risk_pct: draft.tolRiskPct,
    min_coverage_pct: draft.minCoveragePct,
    bau_growth_pct: draft.bauGrowthPct,
    milestones: toMilestoneBody(draft.milestones),
  });
}

export function toPlanChangesBody(changes: PlanChanges): Record<string, unknown> {
  return defined({
    name: changes.name,
    target_kind: changes.targetKind,
    pathway_kind: changes.pathwayKind,
    target_year: changes.targetYear,
    target_reduction_pct: changes.targetReductionPct,
    pathway_reference_id: changes.pathwayReferenceId,
    significance_threshold_pct: changes.significanceThresholdPct,
    tol_ok_pct: changes.tolOkPct,
    tol_risk_pct: changes.tolRiskPct,
    min_coverage_pct: changes.minCoveragePct,
    bau_growth_pct: changes.bauGrowthPct,
    milestones: toMilestoneBody(changes.milestones),
    reason: changes.reason,
    row_version: changes.rowVersion,
  });
}

export const toRecalculationBody = (request: BaselineRecalculation): Record<string, unknown> => ({ reason: request.reason, note: request.note });

const toScopeFilterBody = (scope: ScopeFilter): ScopeFilterDto => ({
  fuel_codes: scope.fuelCodes,
  configuration_codes: scope.configurationCodes,
  vehicle_ids: scope.vehicleIds,
  model_year_max: scope.modelYearMax,
});

export function toEstimateBody(request: EstimateRequest): Record<string, unknown> {
  return { lever_code: request.leverCode, scope_filter: toScopeFilterBody(request.scopeFilter), inputs: request.inputs, price_override_cop: request.priceOverrideCop ?? null };
}

export function toInitiativeDraftBody(draft: InitiativeDraft): Record<string, unknown> {
  return defined({ lever_code: draft.leverCode, ...toInitiativeFields(draft) });
}

export function toInitiativeChangesBody(changes: InitiativeChanges): Record<string, unknown> {
  return defined({ ...toInitiativeFields(changes), row_version: changes.rowVersion });
}

export const toTransitionBody = (transition: InitiativeTransition): Record<string, unknown> => defined({ status: transition.status, note: transition.note, row_version: transition.rowVersion });

function toInitiativeFields(source: Partial<InitiativeDraft>): Record<string, unknown> {
  return {
    name: source.name,
    description: source.description,
    owner_user_id: source.ownerUserId,
    owner_label: source.ownerLabel,
    start_date: source.startDate,
    end_date: source.endDate,
    effect_end_date: source.effectEndDate,
    ramp_months: source.rampMonths,
    priority: source.priority,
    scope_filter: source.scopeFilter ? toScopeFilterBody(source.scopeFilter) : undefined,
    inputs: source.inputs,
    adopted_reference_id: source.adoptedReferenceId,
    capex_cop: source.capexCop,
    opex_annual_cop: source.opexAnnualCop,
    useful_life_years: source.usefulLifeYears,
    price_override_cop: source.priceOverrideCop,
  };
}
