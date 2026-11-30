import {
  baselineBriefDto,
  baselineDriftDto,
  baselineFiguresDto,
  baselinePreviewDto,
  baselineVersionsDto,
  estimateDto,
  initiativeDetailDto,
  initiativeDto,
  leverDto,
  pathwayDto,
  pathwayReferenceDto,
  planBaselineDto,
  planDto,
  planSummaryDto,
  progressDto,
  recalculatedDto,
  scenariosDto,
} from '../../../testing/reduction';
import {
  toBaselinePreview,
  toBaselineRecalculated,
  toBaselineVersions,
  toEstimate,
  toEstimateBody,
  toInitiative,
  toInitiativeChangesBody,
  toInitiativeDetail,
  toInitiativeDraftBody,
  toLever,
  toPathway,
  toPathwayReference,
  toPlan,
  toPlanBaseline,
  toPlanChangesBody,
  toPlanDraftBody,
  toPlanSummary,
  toProgress,
  toRecalculationBody,
  toScenarios,
  toTransitionBody,
} from './reduction.mappers';

describe('reduction mappers (respuesta)', () => {
  it('vista previa: cifras numéricas de B4, razones de confianza como texto y la configuración sin código se conserva como null', () => {
    const preview = toBaselinePreview(baselinePreviewDto());
    const baseline = preview.baseline!;

    expect(baseline.kgCo2).toBe(1000000.5);
    expect(baseline.tCo2).toBe(1000.0005);
    expect(baseline.byOrigin.referenceEstimated).toEqual({ kgCo2: 1000000.5, trips: 500, pct: 100 });
    expect(baseline.monthly[0]).toEqual({ month: 1, kgCo2: 500000.25, share: 0.5 });
    expect(baseline.byConfiguration[1].configurationCode).toBeNull();
    expect(preview.availableYears[1]).toEqual({ year: 2026, trips: 400, monthsWithData: 10, coveragePct: 90, closed: false });
    expect([baseline.pendingTrips, baseline.blockedTrips, preview.suggestedYear, preview.hasData, preview.closed]).toEqual([21, 0, 2025, true, true]);
    expect([preview.efficiencyBlindSpot, preview.undatedTrips]).toEqual([true, 0]);
    expect(preview.confidence).toEqual({ level: 'MEDIUM', reasons: ['Todos tus viajes usan rendimiento de referencia.'] });
    expect(preview.warnings).toEqual([{ code: 'EFFICIENCY_BLIND_SPOT', message: 'Casi todo tu año usa rendimiento de referencia.', cta: 'vehicles' }]);
    expect(preview.methodology.scopeLabel).toContain('TTW');
  });

  it('intensidad, cobertura y porcentajes nulos siguen siendo null (sin dato), nunca cero', () => {
    const preview = toBaselinePreview(
      baselinePreviewDto({
        baseline: baselineFiguresDto({ kg_per_tkm: null, coverage_pct: null, monthly: [{ month: 1, kg_co2: 0, share: null }], by_fuel: [{ fuel_code: 'DIESEL_B2', name: 'Diésel B2', kg_co2: 0, pct: null }] }),
        suggested_year: null,
      }),
    );

    expect([preview.baseline?.kgPerTkm, preview.baseline?.coveragePct, preview.suggestedYear]).toEqual([null, null, null]);
    expect([preview.baseline?.monthly[0].share, preview.baseline?.byFuel[0].pct]).toEqual([null, null]);
  });

  it('empresa sin años con datos: año y línea base en null', () => {
    const preview = toBaselinePreview(baselinePreviewDto({ year: null, closed: null, has_data: false, baseline: null, available_years: [], suggested_year: null, warnings: [{ code: 'NO_DATA', message: 'Sin datos.', cta: null }] }));

    expect([preview.year, preview.closed, preview.baseline, preview.hasData, preview.availableYears]).toEqual([null, null, null, false, []]);
  });

  it('versión congelada: las cifras salen de `figures`; versión, motivo, factores y quién la aprobó', () => {
    const baseline = toPlanBaseline(planBaselineDto({ version: 2, reason: 'DATA_COMPLETION', note: 'Se completaron viajes', is_current: false, approved_by: 'user-1' }));

    expect(baseline).toEqual(jasmine.objectContaining({ version: 2, reason: 'DATA_COMPLETION', note: 'Se completaron viajes', isCurrent: false, approvedBy: 'user-1', kgPerTkm: 0.3333, kgCo2: 1000000.5, year: 2025 }));
    expect([baseline.pendingTrips, baseline.blockedTrips]).toEqual([null, null]);
    expect(baseline.factors).toEqual([{ fuelCode: 'DIESEL_B2', value: 10.18, unit: 'kg_CO2/gal', source: 'UPME FECOC 2016', trips: 500, kgCo2: 1000000.5 }]);
  });

  it('versiones y recálculo: deriva con causas como texto, la versión nueva y cuántas estimaciones quedaron por actualizar', () => {
    const versions = toBaselineVersions(baselineVersionsDto({ drift: baselineDriftDto() }));

    expect(versions.versions.map((v) => v.version)).toEqual([1]);
    expect(versions.drift).toEqual({
      baselineVersion: 1, liveKg: 1062000, frozenKg: 1000000, driftPct: 6.2, direction: 'UP', thresholdPct: 5, aboveThreshold: true, recommendRecalculation: true, suggestedReason: 'DATA_COMPLETION',
      probableCauses: ['Viajes completados'],
    });
    expect(toBaselineVersions(baselineVersionsDto()).drift).toBeNull();

    const done = toBaselineRecalculated(recalculatedDto());

    expect([done.previousVersion, done.version.version, done.version.reason, done.initiativesMarkedStale, done.driftBefore.aboveThreshold]).toEqual([1, 2, 'METHOD', 2, true]);
  });

  it('listado: resumen con meta (null en hitos) y estado de avance (null si aún no hay)', () => {
    expect(toPlanSummary(planSummaryDto())).toEqual({
      id: 'plan-1', name: 'Plan 2025-2030', status: 'ACTIVE', targetKind: 'ABSOLUTE', pathwayKind: 'LINEAR', baselineYear: 2025, targetYear: 2030, targetReductionPct: 21, progressStatus: 'ON_TRACK',
      rowVersion: 3, updatedAt: '2026-11-01T10:00:00Z',
    });
    expect(toPlanSummary(planSummaryDto({ progress_status: null })).progressStatus).toBeNull();
    expect(toPlanSummary(planSummaryDto({ pathway_kind: 'CUSTOM', target_reduction_pct: null })).targetReductionPct).toBeNull();
  });

  it('plan activo: umbrales numéricos, versión vigente completa, hitos, tasa implícita y conteo por estado', () => {
    const plan = toPlan(planDto({ milestones: [{ year: 2028, target_value: '900000.5' }], warnings: ['VERY_DEMANDING'] }), toBaselineVersions(baselineVersionsDto({ drift: baselineDriftDto() })));

    expect([plan.targetReductionPct, plan.impliedAnnualRatePct, plan.significanceThresholdPct, plan.tolOkPct, plan.tolRiskPct, plan.minCoveragePct, plan.bauGrowthPct]).toEqual([21, 4.2, 5, 2, 10, 50, null]);
    expect(plan.milestones).toEqual([{ year: 2028, targetValue: 900000.5 }]);
    expect([plan.baseline?.version, plan.baseline?.kgCo2, plan.baseline?.computedAt]).toEqual([1, 1000000.5, '2026-03-02T10:00:00Z']);
    expect(plan.baselinePreview).toBeNull();
    expect(plan.drift?.driftPct).toBe(6.2);
    expect(plan.initiativeCounts.PLANNED).toBe(2);
    expect([plan.rowVersion, plan.warnings, plan.createdAt]).toEqual([3, ['VERY_DEMANDING'], '2026-03-01T10:00:00Z']);
  });

  it('plan activo sin las versiones a mano: el resumen no se inventa como línea base completa', () => {
    const plan = toPlan(planDto());

    expect([plan.baseline, plan.drift]).toEqual([null, null]);
  });

  it('plan por hitos: el porcentaje y la tasa son null (no cero)', () => {
    const plan = toPlan(planDto({ pathway_kind: 'CUSTOM', target_reduction_pct: null, implied_annual_rate_pct: null, milestones: [{ year: 2030, target_value: '800000' }] }));

    expect([plan.targetReductionPct, plan.impliedAnnualRatePct, plan.pathwayKind]).toEqual([null, null, 'CUSTOM']);
  });

  it('plan en borrador: sin línea base congelada y con el resumen de la línea base en vivo', () => {
    const plan = toPlan(planDto({ status: 'DRAFT', baseline: null, baseline_preview: baselineBriefDto({ version: null }), drift: null, activated_at: null, progress_status: null }));

    expect(plan.baseline).toBeNull();
    expect(plan.baselinePreview).toEqual({ version: null, year: 2025, kgCo2: 1000000.5, tkm: 3000000, kgPerTkm: 0.3333 });
    expect([plan.drift, plan.activatedAt, plan.progressStatus]).toEqual([null, null, null]);
  });

  it('palanca: la clave canónica es `key` (el `name` del servidor es el mismo valor); referencias con rango parcial', () => {
    const lever = toLever(leverDto());

    expect(lever.inputFields).toEqual([
      { key: 'saving_pct', label: 'Consumo evitado', type: 'percent', unit: '%', min: 0, minExclusive: true, max: 100, required: true, defaultValue: null, help: null },
      { key: 'fleet_share_pct', label: 'Flota alcanzada', type: 'percent', unit: '%', min: 0, minExclusive: true, max: 100, required: false, defaultValue: 100, help: 'Si no la indicas, se asume todo el alcance.' },
    ]);
    expect(lever.references[0]).toEqual(jasmine.objectContaining({ low: 3.5, typical: 5, high: null, sourceShortName: 'ICCT 2021', referenceYear: 2021 }));
    expect([lever.formulaType, lever.computable]).toEqual(['PCT_OF_SCOPE', true]);
  });

  it('plantilla de trayectoria: valor numérico y años opcionales', () => {
    expect(toPathwayReference(pathwayReferenceDto())).toEqual(jasmine.objectContaining({ code: 'SBTI_15C', value: 4.2, baseYear: null, targetYear: null, appliesTo: 'ABSOLUTE' }));
  });

  it('iniciativa: costos en texto a número y ausentes en null; alcance y entradas se conservan', () => {
    const initiative = toInitiative(initiativeDto());

    expect([initiative.capexCop, initiative.opexAnnualCop, initiative.priceOverrideCop, initiative.usefulLifeYears]).toEqual([1500000, null, null, 5]);
    expect(initiative.scopeFilter).toEqual({ fuelCodes: ['DIESEL'], configurationCodes: [], vehicleIds: [], modelYearMax: null });
    expect(initiative.inputs).toEqual({ saving_pct: '5' });
    expect(initiative.estimate?.deltaKg).toBe(45000.75);
    expect([initiative.estimateStale, initiative.evidenceKind, initiative.rowVersion]).toEqual([false, 'ASSUMED', 1]);
  });

  it('iniciativa sin estimación guardada y detalle con lo observado en el alcance', () => {
    expect(toInitiative(initiativeDto({ estimate: null, estimate_baseline_version: null })).estimate).toBeNull();
    expect(toInitiativeDetail(initiativeDetailDto({ observed_scope_delta_kg: '1200.5' })).observedScopeDeltaKg).toBe(1200.5);
    expect(toInitiativeDetail(initiativeDetailDto()).observedScopeDeltaKg).toBeNull();
  });

  it('estimación: reducción esperada con su fórmula, volumen opcional y avisos', () => {
    expect(toEstimate(estimateDto())).toEqual({
      formulaType: 'PCT_OF_SCOPE', deltaKg: 45000.75, deltaVolume: 4400.5, deltaKm: null, newVolume: null, vehicles: 12, baselineVersion: 1, formulaText: 'ΔK = K_S × p', formulaSteps: ['K_S = 900000 kg', 'p = 5 %'],
      inputsResolved: { saving_pct: '5' }, scopeBaselineKg: 900000, evidenceKind: 'ASSUMED', warnings: [{ code: 'REFERENCE_ONLY', message: 'Tu rendimiento es de referencia.' }],
    });
    expect(toEstimate(estimateDto({ delta_volume: null })).deltaVolume).toBeNull();
  });

  it('trayectoria: «plan» del servidor es «planned» y los huecos siguen siendo null', () => {
    const pathway = toPathway(pathwayDto());

    expect(pathway.points[0]).toEqual({ period: '2025', baseline: 1000000, target: 1000000, planned: 1000000, actual: 1000000, partial: false });
    expect(pathway.points[1]).toEqual({ period: '2026', baseline: 1000000, target: 958000, planned: 955000, actual: null, partial: true });
  });

  it('seguimiento: cifras numéricas, mes en curso sin real y avisos con su acción', () => {
    const progress = toProgress(progressDto());

    expect([progress.gapPct, progress.expectedYtdKg, progress.actualYtdKg, progress.projectionYearEndKg]).toEqual([1.2, 800000, 809600, 971520]);
    expect(progress.rule).toEqual({ tolOkPct: 2, tolRiskPct: 10, minCoveragePct: 50, text: 'Brecha frente al esperado acumulado.' });
    expect(progress.months[1]).toEqual({ month: 11, expected: 80000, actual: null, complete: false, partial: true });
    expect(progress.drift?.aboveThreshold).toBeTrue();
    expect(progress.initiatives[0].observedScopeDeltaKg).toBeNull();
    expect(progress.readinessWarnings[0]).toEqual({ code: 'EFFICIENCY_BLIND_SPOT', message: 'Tu rendimiento es de referencia.', cta: 'vehicles' });
    expect(progress.confidence).toEqual({ level: 'LOW', reasons: ['100 % de viajes con rendimiento de referencia.'] });
  });

  it('seguimiento sin datos suficientes: estado y cifras en null, no en cero', () => {
    const progress = toProgress(progressDto({ status: 'INSUFFICIENT_DATA', gap_pct: null, expected_ytd_kg: null, actual_ytd_kg: null, projection_year_end_kg: null, drift: null, as_of: null, complete_months: 0 }));

    expect([progress.gapPct, progress.expectedYtdKg, progress.actualYtdKg, progress.projectionYearEndKg, progress.drift, progress.asOf]).toEqual([null, null, null, null, null, null]);
  });

  it('escenarios: costo-beneficio con «n/d» como null y rango de precio de referencia', () => {
    const scenarios = toScenarios(scenariosDto());

    expect(scenarios.years[0]).toEqual({ year: 2026, withoutMeasures: 1000000, committed: 990000, plan: 955000, target: 958000, actual: null });
    expect(scenarios.waterfall).toEqual([{ initiativeId: 'ini-1', name: 'Capacitación de conductores', deltaKg: 45000, status: 'IN_PROGRESS', evidenceKind: 'ASSUMED' }]);
    expect(scenarios.ambitionGapKg).toBeNull();
    expect([scenarios.cost.annualSavingCop, scenarios.cost.investmentCop, scenarios.cost.paybackYears, scenarios.cost.costPerTco2Cop]).toEqual([12000000.5, null, null, null]);
    expect(scenarios.cost.priceReference).toEqual({ validOn: '2026-11-01', minCop: 7089, maxCop: 11800, averageCop: 9300, indicator: 'FUEL_ACPM_PRICE', unit: 'COP/gal', source: 'MinEnergía', areas: 12 });
  });

  it('escenarios sin precio de referencia: priceReference null', () => {
    expect(toScenarios(scenariosDto({ cost: { annual_saving_cop: null, investment_cop: null, payback_years: null, cost_per_tco2_cop: null, price_reference: null } })).cost.priceReference).toBeNull();
  });
});

describe('reduction mappers (solicitud)', () => {
  it('crear plan: nombres del contrato en snake_case y sin campos no definidos', () => {
    expect(toPlanDraftBody({ name: 'Plan', baselineYear: 2025, targetKind: 'ABSOLUTE', pathwayKind: 'LINEAR', targetYear: 2030, targetReductionPct: 21 })).toEqual({
      name: 'Plan', baseline_year: 2025, target_kind: 'ABSOLUTE', pathway_kind: 'LINEAR', target_year: 2030, target_reduction_pct: 21,
    });
  });

  it('crear plan con hitos y plantilla: los hitos viajan como year/target_value', () => {
    const body = toPlanDraftBody({
      name: 'Plan', baselineYear: 2025, targetKind: 'INTENSITY_TKM', pathwayKind: 'CUSTOM', targetYear: 2030, pathwayReferenceId: 'pw-1', bauGrowthPct: 0, milestones: [{ year: 2028, targetValue: 0.3 }],
    });

    expect(body['pathway_reference_id']).toBe('pw-1');
    expect(body['bau_growth_pct']).toBe(0);
    expect(body['milestones']).toEqual([{ year: 2028, target_value: 0.3 }]);
    expect('target_reduction_pct' in body).toBeFalse();
  });

  it('editar plan: solo lo cambiado más row_version y motivo; el año base no se envía', () => {
    expect(toPlanChangesBody({ rowVersion: 3, targetYear: 2031, reason: 'Nueva meta' })).toEqual({ target_year: 2031, reason: 'Nueva meta', row_version: 3 });
  });

  it('recalcular y transicionar: motivo y nota; la nota de la transición es opcional', () => {
    expect(toRecalculationBody({ reason: 'DATA_COMPLETION', note: 'Se completaron viajes' })).toEqual({ reason: 'DATA_COMPLETION', note: 'Se completaron viajes' });
    expect(toTransitionBody({ status: 'IN_PROGRESS' })).toEqual({ status: 'IN_PROGRESS' });
    expect(toTransitionBody({ status: 'CANCELLED', note: 'Ya no aplica' })).toEqual({ status: 'CANCELLED', note: 'Ya no aplica' });
    expect(toTransitionBody({ status: 'IN_PROGRESS', rowVersion: 4 })).toEqual({ status: 'IN_PROGRESS', row_version: 4 });
  });

  it('estimar: alcance en snake_case y precio propio null cuando no se envía', () => {
    const request = { leverCode: 'ECO_DRIVING', scopeFilter: { fuelCodes: ['DIESEL'], configurationCodes: [], vehicleIds: [], modelYearMax: 2020 }, inputs: { p: 5 } };

    expect(toEstimateBody(request)).toEqual({
      lever_code: 'ECO_DRIVING', scope_filter: { fuel_codes: ['DIESEL'], configuration_codes: [], vehicle_ids: [], model_year_max: 2020 }, inputs: { p: 5 }, price_override_cop: null,
    });
    expect(toEstimateBody({ ...request, priceOverrideCop: 9000 })['price_override_cop']).toBe(9000);
  });

  it('crear y editar iniciativa: null explícito viaja (borra el valor) y lo no definido no', () => {
    const scope = { fuelCodes: [], configurationCodes: [], vehicleIds: [], modelYearMax: null };
    const create = toInitiativeDraftBody({ leverCode: 'CUSTOM', name: 'Medida', scopeFilter: scope, inputs: { kg: '1000' }, ownerLabel: null, capexCop: 5000 });

    expect(create).toEqual({
      lever_code: 'CUSTOM', name: 'Medida', owner_label: null, capex_cop: 5000, scope_filter: { fuel_codes: [], configuration_codes: [], vehicle_ids: [], model_year_max: null }, inputs: { kg: '1000' },
    });
    expect(toInitiativeChangesBody({ rowVersion: 2, priority: 3, endDate: null })).toEqual({ priority: 3, end_date: null, row_version: 2 });
  });
});

describe('reduction mappers (contrato B6: trayectoria, seguimiento y escenarios)', () => {
  it('trayectoria: campos aditivos de B6 (unidad, tipo, año de seguimiento, hitos, proyección, avisos) y mes en curso parcial', () => {
    const pathway = toPathway(pathwayDto({ granularity: 'month', warnings: [{ code: 'PLAN_NOT_ACTIVE', message: 'Borrador', cta: null }] }));

    expect([pathway.unit, pathway.targetKind, pathway.planStatus, pathway.baselineVersion, pathway.baselineYear, pathway.targetYear, pathway.trackingYear, pathway.asOf]).toEqual(['kg CO₂', 'ABSOLUTE', 'ACTIVE', 1, 2025, 2030, 2026, '2026-10-31']);
    expect(pathway.milestones).toEqual([{ year: 2030, value: 790000, kind: 'TARGET' }]);
    expect(pathway.projection).toEqual({ year: 2026, value: 971520, method: jasmine.any(String) });
    expect(pathway.warnings).toEqual([{ code: 'PLAN_NOT_ACTIVE', message: 'Borrador', cta: null }]);
    expect(pathway.points[1].partial).toBeTrue();
  });

  it('trayectoria sin campos aditivos (servidor anterior): valores por defecto, sin inventar datos', () => {
    const dto = pathwayDto();
    const bare = toPathway({ granularity: dto.granularity, unit: dto.unit, points: dto.points.map((p) => ({ period: p.period, baseline: p.baseline, target: p.target, plan: p.plan, real: p.real })) });

    expect([bare.baselineVersion, bare.trackingYear, bare.projection, bare.milestones, bare.warnings]).toEqual([null, null, null, [], []]);
    expect(bare.points.every((p) => !p.partial)).toBeTrue();
  });

  it('cifras: aceptan texto (B5/B6) y número (B4)', () => {
    const asText = toProgress(progressDto({ gap_pct: '1.2', expected_ytd_kg: '800000.000' }));
    const asNumber = toProgress(progressDto({ gap_pct: 1.2, expected_ytd_kg: 800000 }));

    expect([asText.gapPct, asText.expectedYtdKg]).toEqual([1.2, 800000]);
    expect([asNumber.gapPct, asNumber.expectedYtdKg]).toEqual([1.2, 800000]);
    expect(toPathway(pathwayDto({ points: [{ period: '2025', baseline: 1000, target: 900.5, plan: null, real: null }] })).points[0]).toEqual({ period: '2025', baseline: 1000, target: 900.5, planned: null, actual: null, partial: false });
  });

  it('motivos de la confianza y causas de la deriva: cadenas de B6 y objetos {code, message} de B4 dan el mismo modelo', () => {
    const fromB6 = toProgress(progressDto());
    const fromB4 = toProgress(progressDto({
      confidence: { level: 'LOW', reasons: [{ code: 'REFERENCE_ONLY', message: '100 % de viajes con rendimiento de referencia.' }] },
      drift: baselineDriftDto({ probable_causes: [{ code: 'TRIPS_ADDED', message: 'Viajes completados después de congelar la línea base.' }] }),
    }));

    expect(fromB6.confidence.reasons).toEqual(['100 % de viajes con rendimiento de referencia.']);
    expect(fromB6.confidence).toEqual(fromB4.confidence);
    expect(fromB6.drift?.probableCauses).toEqual(['Viajes completados después de congelar la línea base.']);
    expect(fromB6.drift?.probableCauses).toEqual(fromB4.drift?.probableCauses);
  });

  it('seguimiento: campos aditivos (observada, sin explicar, meses usados, hito, iniciativa con estado y palanca)', () => {
    const progress = toProgress(progressDto());

    expect([progress.unit, progress.targetKind, progress.planStatus, progress.indicative, progress.baselineVersion]).toEqual(['kg CO₂', 'ABSOLUTE', 'ACTIVE', false, 1]);
    expect([progress.observedReductionKg, progress.unexplainedKg]).toEqual([40000, -5000]);
    expect(progress.usedMonths.length).toBe(10);
    expect(progress.nextMilestone).toEqual({ year: 2027, value: 916000, kind: 'PATHWAY' });
    expect(progress.observedText).toContain('no se atribuye');
    expect(progress.initiatives[0]).toEqual(jasmine.objectContaining({ status: 'IN_PROGRESS', leverCode: 'ECO_DRIVING' }));
  });

  it('seguimiento sin datos: observada, sin explicar e hito en null (no cero)', () => {
    const progress = toProgress(progressDto({ status: 'INSUFFICIENT_DATA', observed_reduction_kg: null, unexplained_kg: null, next_milestone: null, used_months: [] }));

    expect([progress.observedReductionKg, progress.unexplainedKg, progress.nextMilestone]).toEqual([null, null, null]);
  });

  it('escenarios: la cascada en kg positivo, la brecha con signo, el resumen, las exclusiones y los nombres', () => {
    const scenarios = toScenarios(scenariosDto({
      ambition_gap_kg: '-3000.000', ambition_met: true, growth_pct: '1.5',
      excluded_initiatives: [{ initiative_id: 'ini-9', name: 'Ruteo', code: 'LEVER_NOT_COMPUTABLE', message: 'Su palanca no se puede cuantificar todavía.' }],
    }));

    expect(scenarios.waterfall[0].deltaKg).toBe(45000);
    expect([scenarios.ambitionGapKg, scenarios.ambitionMet, scenarios.growthPct]).toEqual([-3000, true, 1.5]);
    expect(scenarios.waterfallSummary).toEqual({ year: 2026, unit: 'kg CO₂', start: 1000000, end: 955000, target: 958000, stepsTotalKg: 45000 });
    expect(scenarios.excludedInitiatives).toEqual([{ initiativeId: 'ini-9', name: 'Ruteo', code: 'LEVER_NOT_COMPUTABLE', message: 'Su palanca no se puede cuantificar todavía.' }]);
    expect(scenarios.labels['committed']).toBe('Solo comprometidas');
  });

  it('costo-beneficio: por iniciativa con «n/d» en null, fuente del precio y qué falta', () => {
    const scenarios = toScenarios(scenariosDto({
      cost: {
        annual_saving_cop: null, investment_cop: null, payback_years: null, cost_per_tco2_cop: null, price_reference: null, price_references: [], complete: false, notes: ['Precio de referencia, no tu precio de compra.'],
        per_initiative: [{ initiative_id: 'ini-1', name: 'Capacitación', annual_saving_cop: '9000000', net_annual_saving_cop: null, investment_cop: null, payback_years: null, cost_per_tco2_cop: null, price_source: 'REFERENCE', missing: ['inversión'] }],
      },
    }));

    expect(scenarios.cost.perInitiative[0]).toEqual({
      initiativeId: 'ini-1', name: 'Capacitación', annualSavingCop: 9000000, netAnnualSavingCop: null, investmentCop: null, paybackYears: null, costPerTco2Cop: null, priceSource: 'REFERENCE', missing: ['inversión'],
    });
    expect([scenarios.cost.complete, scenarios.cost.notes.length]).toEqual([false, 1]);
  });
});
