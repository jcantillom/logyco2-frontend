/**
 * Plan de reducción: línea base congelada, objetivo, trayectoria, iniciativas, escenarios y seguimiento.
 * Toda cifra es un número ya convertido; `null` significa «sin dato» y nunca se lee como cero.
 */

export type PlanStatus = 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
export type TargetKind = 'ABSOLUTE' | 'INTENSITY_TKM';
export type PathwayKind = 'LINEAR' | 'CUSTOM';
export type BaselineReason = 'INITIAL' | 'STRUCTURAL' | 'METHOD' | 'ERROR' | 'DATA_COMPLETION';
/** Motivos que el responsable puede elegir al recalcular (`INITIAL` solo lo pone el sistema al activar). */
export type RecalculationReason = Exclude<BaselineReason, 'INITIAL'>;
export type InitiativeStatus = 'IDEA' | 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
/** `COMPUTED`: sale de datos y referencias; `ASSUMED`: fórmula sobre tus datos con tu supuesto; `DECLARED`: kg que tú declaras. */
export type EvidenceKind = 'COMPUTED' | 'ASSUMED' | 'DECLARED';
/** Tipo de un campo de entrada de palanca (`input_schema`). */
export type LeverFieldType = 'percent' | 'ratio' | 'kg_co2_per_year' | 'number' | 'text' | 'fuel_code';
export type LeverCategory = 'EFFICIENCY' | 'OPERATIONS' | 'FLEET' | 'ENERGY' | 'MODAL' | 'OTHER';
export type FormulaType = 'PCT_OF_SCOPE' | 'KM_REDUCTION_PCT' | 'LOAD_FACTOR' | 'FUEL_SWITCH' | 'MANUAL_KG' | 'NOT_COMPUTABLE_V1';
export type ProgressStatus = 'AHEAD' | 'ON_TRACK' | 'AT_RISK' | 'OFF_TRACK' | 'INSUFFICIENT_DATA';
export type ConfidenceLevel = 'HIGH' | 'MEDIUM' | 'LOW';
export type PathwayGranularity = 'year' | 'month';

export interface Confidence {
  readonly level: ConfidenceLevel;
  readonly reasons: readonly string[];
}

export interface DataOrigin {
  readonly kgCo2: number;
  readonly trips: number;
  /** `null` si el año no tiene emisiones (no hay a qué repartir). */
  readonly pct: number | null;
}

export interface BaselineByOrigin {
  readonly realConsumption: DataOrigin;
  readonly declaredEfficiency: DataOrigin;
  readonly referenceEstimated: DataOrigin;
}

export interface MonthShare {
  readonly month: number;
  readonly kgCo2: number;
  readonly share: number | null;
}

export interface FuelShare {
  readonly fuelCode: string;
  readonly name: string;
  readonly kgCo2: number;
  readonly pct: number | null;
}

export interface ConfigurationShare {
  readonly configurationCode: string | null;
  readonly name: string;
  readonly kgCo2: number;
  readonly pct: number | null;
}

/** Cifras de una línea base (en vivo o congelada), por la misma regla de inventario del resto de la plataforma. */
export interface BaselineFigures {
  readonly kgCo2: number;
  readonly tCo2: number;
  readonly trips: number;
  readonly distanceKm: number;
  readonly tripsWithDistance: number;
  readonly tkm: number;
  readonly tripsWithTkm: number;
  readonly kgPerTkm: number | null;
  readonly coveragePct: number | null;
  /** Solo en la línea base en vivo; `null` en una versión congelada. */
  readonly pendingTrips: number | null;
  readonly blockedTrips: number | null;
  readonly byOrigin: BaselineByOrigin;
  readonly monthly: readonly MonthShare[];
  readonly byFuel: readonly FuelShare[];
  readonly byConfiguration: readonly ConfigurationShare[];
}

export interface AvailableYear {
  readonly year: number;
  readonly trips: number;
  readonly monthsWithData: number;
  readonly coveragePct: number | null;
  readonly closed: boolean;
}

export interface Methodology {
  readonly version: string;
  readonly scopeLabel: string;
  readonly unit: string;
}

/** Línea base en vivo de un año (todavía sin plan). `baseline` es `null` si la empresa no tiene un año con datos que mostrar. */
export interface BaselinePreview {
  readonly year: number | null;
  readonly closed: boolean | null;
  readonly hasData: boolean;
  readonly availableYears: readonly AvailableYear[];
  readonly suggestedYear: number | null;
  readonly baseline: BaselineFigures | null;
  /** Casi todo el año con rendimiento de referencia: las medidas de eficiencia no se verían en el seguimiento. */
  readonly efficiencyBlindSpot: boolean;
  readonly undatedTrips: number;
  readonly confidence: Confidence;
  readonly warnings: readonly ReadinessWarning[];
  readonly methodology: Methodology;
}

export interface FactorUsed {
  readonly fuelCode: string;
  readonly value: number;
  readonly unit: string | null;
  /** Nombre de la fuente del factor tal como se guardó en los viajes; `null` si no se registró. */
  readonly source: string | null;
  readonly trips: number;
  readonly kgCo2: number;
}

/** Versión congelada de la línea base de un plan: solo se inserta, nunca se edita. */
export interface PlanBaseline extends BaselineFigures {
  readonly version: number;
  readonly isCurrent: boolean;
  readonly reason: BaselineReason;
  readonly note: string | null;
  readonly methodologyVersion: string;
  readonly factors: readonly FactorUsed[];
  readonly computedAt: string;
  /** Id de la persona que aprobó la versión (`null` en la inicial, que pone el sistema al activar). */
  readonly approvedBy: string | null;
  readonly year: number;
}

/** Diferencia entre la línea base en vivo del mismo año y la congelada. */
export interface BaselineDrift {
  readonly baselineVersion: number;
  readonly liveKg: number;
  readonly frozenKg: number;
  readonly driftPct: number;
  readonly direction: 'UP' | 'DOWN' | 'NONE';
  readonly thresholdPct: number;
  readonly aboveThreshold: boolean;
  readonly recommendRecalculation: boolean;
  readonly suggestedReason: RecalculationReason | null;
  /** Mensajes de las causas probables, en el orden del servidor. */
  readonly probableCauses: readonly string[];
}

/** Versiones congeladas de un plan (la más reciente primero) y, si se pidió, la deriva de la vigente. */
export interface BaselineVersions {
  readonly baselineYear: number;
  readonly significanceThresholdPct: number;
  readonly versions: readonly PlanBaseline[];
  readonly drift: BaselineDrift | null;
}

/** Resultado de recalcular: la versión nueva, la deriva que la motivó y cuántas estimaciones quedaron por actualizar. */
export interface BaselineRecalculated {
  readonly previousVersion: number;
  readonly version: PlanBaseline;
  readonly driftBefore: BaselineDrift;
  readonly initiativesMarkedStale: number;
}

/** Resumen de la línea base del plan: `version` es `null` cuando es la EN VIVO (borrador). */
export interface BaselineBrief {
  readonly version: number | null;
  readonly year: number;
  readonly kgCo2: number;
  readonly tkm: number | null;
  readonly kgPerTkm: number | null;
}

export interface Milestone {
  readonly year: number;
  readonly targetValue: number;
}

export interface PlanSummary {
  readonly id: string;
  readonly name: string;
  readonly status: PlanStatus;
  readonly targetKind: TargetKind;
  readonly pathwayKind: PathwayKind;
  readonly baselineYear: number;
  readonly targetYear: number;
  /** `null` en una trayectoria por hitos (`CUSTOM`). */
  readonly targetReductionPct: number | null;
  readonly progressStatus: ProgressStatus | null;
  readonly rowVersion: number;
  readonly updatedAt: string;
}

export type InitiativeCounts = Readonly<Record<InitiativeStatus, number>>;

export interface ReductionPlan {
  readonly id: string;
  readonly name: string;
  readonly status: PlanStatus;
  readonly targetKind: TargetKind;
  readonly pathwayKind: PathwayKind;
  readonly baselineYear: number;
  readonly targetYear: number;
  /** `null` en una trayectoria por hitos (`CUSTOM`): la meta son sus hitos. */
  readonly targetReductionPct: number | null;
  readonly impliedAnnualRatePct: number | null;
  readonly pathwayReferenceId: string | null;
  readonly significanceThresholdPct: number;
  readonly tolOkPct: number;
  readonly tolRiskPct: number;
  readonly minCoveragePct: number;
  readonly bauGrowthPct: number | null;
  readonly milestones: readonly Milestone[];
  readonly rowVersion: number;
  readonly activatedAt: string | null;
  readonly archivedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  /** Versión vigente congelada (completa) si el plan está activo; `null` en borrador (ahí se ve `baselinePreview`). */
  readonly baseline: PlanBaseline | null;
  /** Resumen de la línea base EN VIVO del año base (solo borrador). */
  readonly baselinePreview: BaselineBrief | null;
  readonly drift: BaselineDrift | null;
  readonly initiativeCounts: InitiativeCounts;
  readonly progressStatus: ProgressStatus | null;
  /** Avisos del servidor: `VERY_DEMANDING` (tasa > 15 %/año) o `BASELINE_NOT_AVAILABLE`. */
  readonly warnings: readonly string[];
}

/** Lo que se envía al crear un borrador. Los umbrales opcionales los fija el servidor con su valor por defecto. */
export interface PlanDraft {
  readonly name: string;
  readonly baselineYear: number;
  readonly targetKind: TargetKind;
  readonly pathwayKind: PathwayKind;
  readonly targetYear: number;
  readonly targetReductionPct?: number;
  readonly pathwayReferenceId?: string;
  readonly significanceThresholdPct?: number;
  readonly tolOkPct?: number;
  readonly tolRiskPct?: number;
  readonly minCoveragePct?: number;
  readonly bauGrowthPct?: number;
  readonly milestones?: readonly Milestone[];
}

/** Cambios de un plan con la versión que se leyó; un plan activo exige `reason` (la edición queda auditada). */
export interface PlanChanges extends Partial<Omit<PlanDraft, 'baselineYear'>> {
  readonly rowVersion: number;
  readonly reason?: string;
}

export interface BaselineRecalculation {
  readonly reason: RecalculationReason;
  readonly note: string;
}

/** Fuente de una referencia del catálogo: documento, año y si su licencia de uso está verificada (dato del servidor, nunca fijo en el cliente). */
export interface ReferenceSource {
  readonly code: string;
  readonly institution: string;
  readonly title: string;
  readonly shortName: string | null;
  readonly publicationYear: number | null;
  readonly documentUrl: string | null;
  readonly licenceVerified: boolean;
}

export interface LeverReference {
  readonly id: string;
  readonly metric: string;
  readonly low: number | null;
  readonly typical: number | null;
  readonly high: number | null;
  readonly unit: string;
  readonly scopeText: string | null;
  readonly caveats: string | null;
  readonly sourceShortName: string | null;
  readonly referenceYear: number | null;
  /** Tabla y página del documento donde se leyó el rango. */
  readonly tableRef?: string | null;
  readonly pageRef?: string | null;
  readonly source?: ReferenceSource | null;
}

/** Campo de entrada de una palanca, tal como lo define su `input_schema`. */
export interface LeverInputField {
  /** Identificador canónico del campo (el servidor también lo envía como `name`). */
  readonly key: string;
  readonly label: string;
  readonly type: LeverFieldType;
  readonly unit: string | null;
  readonly min: number | null;
  /** El mínimo es estricto (`> min`). */
  readonly minExclusive: boolean;
  readonly max: number | null;
  readonly required: boolean;
  readonly defaultValue: string | number | null;
  readonly help: string | null;
}

export interface Lever {
  readonly code: string;
  readonly category: LeverCategory;
  readonly name: string;
  readonly description: string | null;
  readonly formulaType: FormulaType;
  readonly computable: boolean;
  readonly inputFields: readonly LeverInputField[];
  readonly references: readonly LeverReference[];
}

export interface PathwayReference {
  readonly id: string;
  readonly code: string;
  readonly label: string;
  /** `CONTEXT_NATIONAL` se muestra como contexto y nunca como plantilla de objetivo. */
  readonly kind: 'LINEAR_ANNUAL_PCT' | 'TOTAL_PCT_BY_YEAR' | 'CONTEXT_NATIONAL';
  readonly value: number;
  readonly unit: string;
  readonly baseYear: number | null;
  readonly targetYear: number | null;
  readonly appliesTo: 'ABSOLUTE' | 'INTENSITY' | 'BOTH';
  readonly scopeText: string | null;
  readonly caveats: string | null;
  readonly sourceShortName: string | null;
  readonly tableRef?: string | null;
  readonly pageRef?: string | null;
  readonly source?: ReferenceSource | null;
}

export interface ScopeFilter {
  readonly fuelCodes: readonly string[];
  readonly configurationCodes: readonly string[];
  readonly vehicleIds: readonly string[];
  readonly modelYearMax: number | null;
}

/** Entradas de la palanca (según su `input_schema`); se envían tal cual las escribe la persona. */
export type InitiativeInputs = Readonly<Record<string, string | number>>;

export interface EstimateWarning {
  readonly code: string;
  readonly message: string;
}

/** Estimación de una iniciativa: reducción ESPERADA con su fórmula visible (nunca una reducción lograda). */
export interface Estimate {
  readonly formulaType: FormulaType;
  readonly deltaKg: number;
  readonly deltaVolume: number | null;
  readonly deltaKm: number | null;
  readonly newVolume: number | null;
  /** Vehículos del alcance que entraron al cálculo. */
  readonly vehicles: number;
  /** `null`: se calculó sobre la línea base en vivo (plan en borrador). */
  readonly baselineVersion: number | null;
  readonly formulaText: string;
  readonly formulaSteps: readonly string[];
  readonly inputsResolved: InitiativeInputs;
  readonly scopeBaselineKg: number;
  readonly evidenceKind: EvidenceKind;
  readonly warnings: readonly EstimateWarning[];
}

export interface EstimateRequest {
  readonly leverCode: string;
  readonly scopeFilter: ScopeFilter;
  readonly inputs: InitiativeInputs;
  readonly priceOverrideCop?: number | null;
}

export interface Initiative {
  readonly id: string;
  readonly leverCode: string;
  readonly name: string;
  readonly description: string | null;
  readonly ownerUserId: string | null;
  readonly ownerLabel: string | null;
  readonly status: InitiativeStatus;
  readonly startDate: string | null;
  readonly endDate: string | null;
  readonly effectEndDate: string | null;
  readonly rampMonths: number;
  readonly priority: number | null;
  readonly scopeFilter: ScopeFilter;
  readonly inputs: InitiativeInputs;
  readonly adoptedReferenceId: string | null;
  readonly estimate: Estimate | null;
  readonly estimateBaselineVersion: number | null;
  readonly estimateComputedAt: string | null;
  /** La línea base cambió después de estimar: hay que reestimar. */
  readonly estimateStale: boolean;
  readonly evidenceKind: EvidenceKind;
  readonly declaredAcceptedAt: string | null;
  readonly capexCop: number | null;
  readonly opexAnnualCop: number | null;
  readonly usefulLifeYears: number | null;
  readonly priceOverrideCop: number | null;
  readonly rowVersion: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Cambio observado en el alcance de una iniciativa: «observado, no atribuido». */
export interface InitiativeDetail extends Initiative {
  readonly observedScopeDeltaKg: number | null;
  readonly observedNote: string;
}

/** Lo que se envía al crear una iniciativa; el servidor calcula y guarda la estimación. */
export interface InitiativeDraft {
  readonly leverCode: string;
  readonly name: string;
  readonly description?: string | null;
  readonly ownerUserId?: string | null;
  readonly ownerLabel?: string | null;
  readonly startDate?: string | null;
  readonly endDate?: string | null;
  readonly effectEndDate?: string | null;
  readonly rampMonths?: number;
  readonly priority?: number;
  readonly scopeFilter: ScopeFilter;
  readonly inputs: InitiativeInputs;
  readonly adoptedReferenceId?: string | null;
  readonly capexCop?: number | null;
  readonly opexAnnualCop?: number | null;
  readonly usefulLifeYears?: number | null;
  readonly priceOverrideCop?: number | null;
}

/** Cambios de una iniciativa con la versión que se leyó (el servidor reestima). */
export interface InitiativeChanges extends Partial<Omit<InitiativeDraft, 'leverCode'>> {
  readonly rowVersion: number;
}

export interface InitiativeTransition {
  readonly status: InitiativeStatus;
  readonly note?: string;
  /** Versión de la fila que se vio; si cambió, el servidor responde `ROW_VERSION_CONFLICT`. Sin ella no se compara. */
  readonly rowVersion?: number;
}

export interface PathwayPoint {
  /** `AAAA` (año) o `AAAA-MM` (mes). */
  readonly period: string;
  readonly baseline: number | null;
  readonly target: number | null;
  readonly planned: number | null;
  readonly actual: number | null;
  /** `actual` es de un mes en curso o de un año sin terminar: no entra al estado ni se suma a un trimestre. */
  readonly partial: boolean;
}

/** Hito de la trayectoria que devuelve el servidor (`MILESTONE` propio del plan o la `TARGET` final). */
export interface PathwayMilestone {
  readonly year: number;
  readonly value: number;
  readonly kind: 'MILESTONE' | 'TARGET';
}

export interface Projection {
  readonly year: number;
  readonly value: number;
  readonly method: string;
}

export interface ReadinessWarning {
  readonly code: string;
  readonly message: string;
  /** Destino sugerido por el servidor: `vehicles`, `operations`, `baseline` o `initiatives`. */
  readonly cta: string | null;
}

export interface Pathway {
  readonly granularity: PathwayGranularity;
  readonly unit: string;
  readonly targetKind: TargetKind;
  readonly planStatus: PlanStatus;
  /** `null`: la línea base EN VIVO (borrador). */
  readonly baselineVersion: number | null;
  readonly baselineYear: number | null;
  readonly targetYear: number | null;
  readonly trackingYear: number | null;
  readonly asOf: string | null;
  readonly points: readonly PathwayPoint[];
  readonly milestones: readonly PathwayMilestone[];
  readonly projection: Projection | null;
  readonly warnings: readonly ReadinessWarning[];
}

export interface ProgressMonth {
  readonly month: number;
  readonly expected: number;
  readonly actual: number | null;
  readonly complete: boolean;
  readonly partial: boolean;
}

export interface ProgressInitiative {
  readonly id: string;
  readonly name: string;
  /** Reducción ESPERADA (cálculo de la iniciativa) del año de seguimiento, en kg. */
  readonly expectedDeltaKg: number;
  /** Cambio OBSERVADO en el alcance, en kg: correlación, no atribución; `null` si no se puede afirmar. */
  readonly observedScopeDeltaKg: number | null;
  readonly observedNote: string;
  readonly status: InitiativeStatus | null;
  readonly leverCode: string | null;
}

export interface ProgressRule {
  readonly tolOkPct: number;
  readonly tolRiskPct: number;
  readonly minCoveragePct: number;
  readonly text: string;
}

export interface NextMilestone {
  readonly year: number;
  readonly value: number;
  readonly kind: 'MILESTONE' | 'TARGET' | 'PATHWAY';
}

export interface Progress {
  readonly asOf: string | null;
  readonly trackingYear: number;
  readonly completeMonths: number;
  readonly status: ProgressStatus;
  readonly statusLabel: string;
  readonly gapPct: number | null;
  /** En un plan de intensidad (`unit` en kg CO₂/t·km) estas cifras son intensidades (media ponderada por t·km), no kg. */
  readonly expectedYtdKg: number | null;
  readonly actualYtdKg: number | null;
  readonly projectionYearEndKg: number | null;
  readonly rule: ProgressRule;
  readonly confidence: Confidence;
  readonly drift: BaselineDrift | null;
  readonly months: readonly ProgressMonth[];
  readonly initiatives: readonly ProgressInitiative[];
  readonly readinessWarnings: readonly ReadinessWarning[];
  readonly unit: string | null;
  readonly targetKind: TargetKind | null;
  readonly planStatus: PlanStatus | null;
  /** Cobertura entre el mínimo y 90 %: el estado se calcula pero es indicativo. */
  readonly indicative: boolean;
  /** Meses completos con dato que entraron al estado. */
  readonly usedMonths: readonly number[];
  /** Línea base − real de los meses usados (observada; incluye actividad y mezcla, no se atribuye). */
  readonly observedReductionKg: number | null;
  /** Observada − esperada: lo que las iniciativas no explican. */
  readonly unexplainedKg: number | null;
  readonly observedText: string | null;
  readonly nextMilestone: NextMilestone | null;
  readonly baselineVersion: number | null;
}

export interface ScenarioYear {
  readonly year: number;
  readonly withoutMeasures: number;
  readonly committed: number;
  readonly plan: number;
  readonly target: number;
  readonly actual: number | null;
}

export interface WaterfallStep {
  readonly initiativeId: string;
  readonly name: string;
  /** Lo que RESTA la iniciativa en el año de la cascada: positivo = reduce, siempre en kg (también en un plan de intensidad). */
  readonly deltaKg: number;
  readonly status: InitiativeStatus | null;
  readonly evidenceKind: EvidenceKind | null;
}

/** Cascada completa: del «sin medidas» al plan, con la meta como referencia. `unit` es la del plan (en intensidad, kg CO₂/t·km); `start`/`end`/`target` van en esa unidad. */
export interface WaterfallSummary {
  readonly year: number;
  readonly unit: string;
  readonly start: number;
  readonly end: number;
  readonly target: number;
  readonly stepsTotalKg: number;
}

export interface FuelPriceReference {
  readonly validOn: string;
  readonly minCop: number;
  readonly maxCop: number;
  readonly averageCop: number | null;
  readonly indicator: string | null;
  readonly unit: string | null;
  readonly source: string | null;
  /** Ciudades que entraron al promedio. */
  readonly areas: number | null;
}

export interface InitiativeCost {
  readonly initiativeId: string;
  readonly name: string;
  readonly annualSavingCop: number | null;
  readonly netAnnualSavingCop: number | null;
  readonly investmentCop: number | null;
  readonly paybackYears: number | null;
  readonly costPerTco2Cop: number | null;
  readonly priceSource: 'USER' | 'REFERENCE' | 'NONE';
  /** Qué entrada falta para cada «n/d». */
  readonly missing: readonly string[];
}

/** Costo-beneficio: cada cifra es `null` («n/d») cuando falta un precio, una inversión o una vida útil; nunca cero. */
export interface CostBenefit {
  readonly annualSavingCop: number | null;
  readonly investmentCop: number | null;
  readonly paybackYears: number | null;
  readonly costPerTco2Cop: number | null;
  readonly priceReference: FuelPriceReference | null;
  readonly priceReferences: readonly FuelPriceReference[];
  /** Todas las iniciativas del plan traen precio, inversión y vida útil. */
  readonly complete: boolean;
  readonly perInitiative: readonly InitiativeCost[];
  readonly notes: readonly string[];
}

export interface ExcludedInitiative {
  readonly initiativeId: string;
  readonly name: string;
  readonly code: string;
  readonly message: string;
}

export interface Scenarios {
  readonly years: readonly ScenarioYear[];
  readonly waterfall: readonly WaterfallStep[];
  /** `Plan(T) − Meta(T)` en kg: positivo = te falta; negativo = el plan supera la meta. */
  readonly ambitionGapKg: number | null;
  readonly cost: CostBenefit;
  readonly unit: string | null;
  readonly targetKind: TargetKind | null;
  readonly planStatus: PlanStatus | null;
  readonly baselineVersion: number | null;
  readonly baselineYear: number | null;
  readonly targetYear: number | null;
  readonly waterfallSummary: WaterfallSummary | null;
  readonly ambitionMet: boolean | null;
  readonly growthPct: number | null;
  readonly excludedInitiatives: readonly ExcludedInitiative[];
  /** Los nombres honestos de cada escenario, tal como los fija el servidor. */
  readonly labels: Readonly<Record<string, string>>;
  readonly warnings: readonly ReadinessWarning[];
}

/** Archivo descargado; `fileName` es `null` si el navegador no pudo leer `Content-Disposition`. */
export interface PlanExportFile {
  readonly blob: Blob;
  readonly fileName: string | null;
}
