import { CompletionGroup, CompletionGroupKind, CompletionGroupsPage, CompletionSuggestedAction, EstimationMode, MunicipalityApplyResult, MunicipalityDistanceScope, MunicipalityPreview, VehicleCompletionInput, VehicleCompletionResult } from '../../domain/models/completion-groups';
import { BulkApplyResult, BulkPreview, BulkScope, CappedCount, CompletionPlatesPage, DISTANCE_SOURCE_FIELD, CompletionField, CompletionInput, CompletionOutcome, CompletionState, ExportJob, OperationTrip, OperationsPage, SharedState, SharedStateCode, TabCounts, TripDetail, TripPlace, TripQuantity, TripStatus } from '../../domain/models/operations';
import { toEvidence } from './duplicates.mappers';
import { parseGranularity } from '../../domain/models/granularity';
import { efficiencyBasis, efficiencyOrigin } from './vehicle-efficiency.mappers';
import { CompletionGroupDto, CompletionGroupsPageDto, MunicipalityApplyDto, MunicipalityDistanceBodyDto, MunicipalityPreviewDto, VehicleCompletionBodyDto, VehicleCompletionDto } from '../dto/operations.dto';
import { BulkApplyDto, BulkPreviewDto, BulkScopeDto, CappedCountDto, CompletionPlatesPageDto, CompletionFieldDto, CompletionBodyDto, CompletionOutDto, CompletionStateDto, ExportJobDto, OperationPlaceDto, OperationQuantityDto, OperationSharedDto, OperationTripDto, OperationsPageDto, TabCountsDto, TripDetailDto } from '../dto/operations.dto';

/** Un decimal que llega como texto («300.0000»); vacío o no numérico es «sin dato», nunca 0. */
const decimal = (value: string | number | null | undefined): number | null => {
  if (value === null || value === undefined || value === '') return null;

  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : null;
};

const place = (dto: OperationPlaceDto): TripPlace => ({ code: dto.code ?? null, label: dto.label ?? null });
const quantity = (dto: OperationQuantityDto): TripQuantity => ({ quantity: decimal(dto.quantity), unit: dto.unit ?? null });
const shared = (dto: OperationSharedDto | null | undefined): SharedState | null => (dto ? { state: dto.state as SharedStateCode, label: dto.label } : null);
const capped = (dto: CappedCountDto): CappedCount => ({ value: dto.value, capped: dto.capped === true });

export const toOperationTrip = (dto: OperationTripDto): OperationTrip => ({
  id: dto.id,
  tripId: dto.trip_id ?? null,
  tripDate: dto.trip_date ?? null,
  plate: dto.plate ?? null,
  origin: place(dto.origin),
  destination: place(dto.destination),
  distanceKm: decimal(dto.distance_km),
  cargoTon: decimal(dto.cargo_ton),
  cargoConvertedFromKg: dto.cargo_converted_from_kg === true,
  fuelType: dto.fuel_type ?? null,
  kgCo2: decimal(dto.kg_co2),
  status: dto.status as TripStatus,
  stateLabel: dto.state_label,
  reason: dto.reason ?? null,
  reasonLabel: dto.reason_label ?? null,
  dedupStatus: dto.dedup_status,
  dedupRule: dto.dedup_rule ?? null,
  autoResolved: dto.auto_resolved === true,
  importFileId: dto.import_file_id,
  fileName: dto.file_name,
  rowNumber: dto.row_number,
  configurationCode: dto.vehicle?.configuration_code ?? null,
  shared: shared(dto.shared),
  corrected: dto.corrected === true,
  source: dto.source === 'MANUAL' ? 'MANUAL' : 'FILE',
});

export const toOperationsPage = (dto: OperationsPageDto): OperationsPage => ({
  items: dto.data.map(toOperationTrip),
  limit: dto.meta.limit,
  nextCursor: dto.meta.next_cursor ?? null,
  total: dto.meta.total_capped ? capped(dto.meta.total_capped) : null,
});

export const toTabCounts = (dto: TabCountsDto): TabCounts => ({
  all: capped(dto.all),
  calculated: capped(dto.calculated),
  pending: capped(dto.pending),
  issues: capped(dto.issues),
  shared: capped(dto.shared),
});

export const toTripDetail = (dto: TripDetailDto): TripDetail => ({
  id: dto.identity.id,
  tripId: dto.identity.trip_id ?? null,
  serviceId: dto.identity.service_id ?? null,
  rowNumber: dto.identity.row_number,
  importFileId: dto.identity.import_file_id,
  fileName: dto.identity.file_name,
  createdAt: dto.identity.created_at,
  calculatedAt: dto.identity.calculated_at ?? null,
  tripDate: dto.trip_date ?? null,
  cargoTon: decimal(dto.cargo_ton),
  cargoConvertedFromKg: dto.cargo_converted_from_kg === true,
  fuelType: dto.fuel_type ?? null,
  status: dto.status as TripStatus,
  stateLabel: dto.state_label,
  reason: dto.reason ?? null,
  reasonLabel: dto.reason_label ?? null,
  plate: dto.plate ?? null,
  vehicle: dto.vehicle
    ? {
        plate: dto.vehicle.plate ?? null,
        configurationCode: dto.vehicle.configuration_code ?? null,
        vehicleType: dto.vehicle.vehicle_type ?? null,
        modelYear: dto.vehicle.model_year ?? null,
        fuelType: dto.vehicle.fuel_type ?? null,
        capacityTons: decimal(dto.vehicle.capacity_tons),
      }
    : null,
  origin: place(dto.route.origin),
  destination: place(dto.route.destination),
  distanceKm: decimal(dto.route.distance_km),
  distanceSourceLabel: dto.route.distance_source_label ?? null,
  methodLabel: dto.energy.method_label ?? null,
  consumption: quantity(dto.energy.consumption),
  volumeNormalized: quantity(dto.energy.volume_normalized),
  efficiency: quantity(dto.energy.efficiency),
  efficiencyLabel: dto.energy.efficiency_label ?? null,
  vehicleEfficiency: dto.energy.vehicle_efficiency
    ? {
        value: Number(dto.energy.vehicle_efficiency.value),
        unit: dto.energy.vehicle_efficiency.unit,
        origin: efficiencyOrigin(dto.energy.vehicle_efficiency.origin),
        basis: efficiencyBasis(dto.energy.vehicle_efficiency.basis),
        note: dto.energy.vehicle_efficiency.note ?? null,
        measuredOn: dto.energy.vehicle_efficiency.measured_on ?? null,
        declaredByName: dto.energy.vehicle_efficiency.declared_by_name ?? null,
        declaredAt: dto.energy.vehicle_efficiency.declared_at,
        isCurrent: dto.energy.vehicle_efficiency.is_current,
      }
    : null,
  emissions: dto.emissions
    ? {
        kgCo2: Number(dto.emissions.kg_co2),
        method: dto.emissions.method,
        factor: {
          value: decimal(dto.emissions.factor.value),
          unit: dto.emissions.factor.unit ?? null,
          fuelCode: dto.emissions.factor.fuel_code ?? null,
          sourceName: dto.emissions.factor.source_name ?? null,
          sourceDocument: dto.emissions.factor.source_document ?? null,
          referenceYear: dto.emissions.factor.reference_year ?? null,
        },
      }
    : null,
  dedup: {
    status: dto.dedup.status,
    statusLabel: dto.dedup.status_label,
    ruleLabel: dto.dedup.rule_label ?? null,
    evidence: dto.dedup.evidence ? toEvidence(dto.dedup.evidence) : null,
    resolvedByName: dto.dedup.resolved_by_name ?? null,
    resolvedAt: dto.dedup.resolved_at ?? null,
    duplicateOf: dto.dedup.duplicate_of
      ? { id: dto.dedup.duplicate_of.id, tripDate: dto.dedup.duplicate_of.trip_date ?? null, plate: dto.dedup.duplicate_of.plate ?? null, fileName: dto.dedup.duplicate_of.file_name }
      : null,
  },
  shared: shared(dto.shared),
  history: dto.history.map((event) => ({ event: event.event, label: event.label, at: event.at })),
  completable: dto.completable === true,
  missingFields: dto.missing_fields ?? [],
  correctionVersion: dto.correction_version ?? 0,
  corrected: dto.corrected ? { at: dto.corrected.at, byName: dto.corrected.by_name ?? null } : null,
  source: dto.identity.source === 'MANUAL' ? 'MANUAL' : 'FILE',
  supersedes: dto.identity.supersedes ? { id: dto.identity.supersedes.id, tripId: dto.identity.supersedes.trip_id ?? null } : null,
  supersededBy: dto.identity.superseded_by ? { id: dto.identity.superseded_by.id, tripId: dto.identity.superseded_by.trip_id ?? null } : null,
  registeredByName: dto.identity.registered_by_name ?? null,
  voidable: dto.voidable === true,
  voidBlockedReason: dto.void_blocked_reason ?? null,
  quality: dto.quality ? { code: dto.quality.code, level: dto.quality.level, reasons: dto.quality.reasons ?? [] } : null,
  declared: dto.declared
    ? { fields: dto.declared.fields, fuelType: dto.declared.fuel_type ?? null, consumption: quantity(dto.declared.consumption), efficiency: quantity(dto.declared.efficiency), distanceKm: decimal(dto.declared.distance_km) }
    : null,
});

export const toExportJob = (dto: ExportJobDto): ExportJob => ({
  id: dto.id,
  status: dto.status,
  rowsTotal: dto.rows_total,
  rowsDone: dto.rows_done,
  progress: dto.progress ?? null,
  sizeBytes: dto.size_bytes ?? null,
  requestedByName: dto.requested_by_name ?? null,
  createdAt: dto.created_at,
  finishedAt: dto.finished_at ?? null,
  expiresAt: dto.expires_at ?? null,
  errorCode: dto.error_code ?? null,
  downloadable: dto.downloadable,
  granularity: parseGranularity(dto.filters?.['granularity']),
});

const toCompletionField = (dto: CompletionFieldDto): CompletionField => ({
  name: dto.name,
  label: dto.label,
  kind: dto.kind,
  group: dto.group,
  options: dto.options ?? null,
  range: dto.range ? { minExclusive: dto.range.min_exclusive, max: dto.range.max } : null,
  hint: dto.hint ?? null,
  sourceOptions: dto.source_options?.length ? dto.source_options : null,
});

export const toCompletionState = (dto: CompletionStateDto): CompletionState => ({
  tripId: dto.trip_id,
  version: dto.version,
  status: dto.status as TripStatus,
  reasonLabel: dto.reason_label ?? null,
  completable: dto.completable === true,
  refusal: dto.refusal?.message ?? null,
  missing: dto.missing ?? [],
  fields: (dto.fields ?? []).map(toCompletionField),
});

/** Arma el cuerpo anidado del PATCH con lo escrito (rutas con punto); lo vacío no se envía y el texto viaja tal cual (el servidor admite la coma decimal). */
export const toCompletionBody = (input: CompletionInput): CompletionBodyDto => {
  const value = (name: string): string | undefined => input.values[name]?.trim() || undefined;
  const pair = <K extends string>(entries: readonly (readonly [K, string | undefined])[]): Partial<Record<K, string>> | undefined => {
    const present = entries.filter((entry): entry is readonly [K, string] => entry[1] !== undefined);

    return present.length ? (Object.fromEntries(present) as Partial<Record<K, string>>) : undefined;
  };
  const consumption = pair([['quantity', value('consumption.quantity')], ['unit', value('consumption.unit')]] as const);
  const efficiency = pair([['value', value('efficiency.value')], ['unit', value('efficiency.unit')]] as const);

  return {
    expected_version: input.expectedVersion,
    ...(value('fuel_type') ? { fuel_type: value('fuel_type') } : {}),
    ...(consumption ? { consumption } : {}),
    ...(efficiency ? { efficiency } : {}),
    // La procedencia solo viaja junto con la distancia: sin ella el servidor responde 422.
    ...(value('distance_km') ? { distance_km: value('distance_km'), ...(value(DISTANCE_SOURCE_FIELD) ? { distance_source: value(DISTANCE_SOURCE_FIELD) } : {}) } : {}),
  };
};

export const toCompletionOutcome = (dto: CompletionOutDto): CompletionOutcome => ({
  changed: dto.changed === true,
  version: dto.version,
  trip: toTripDetail(dto.trip),
  result: {
    previousStatus: dto.result.previous_status,
    status: dto.result.status,
    reasonLabel: dto.result.reason_label ?? null,
    methodLabel: dto.result.method_label ?? null,
    kgCo2: decimal(dto.result.kg_co2),
    counted: dto.result.counted === true,
    countedNote: dto.result.counted_note ?? null,
  },
});

export const toBulkScopeBody = (scope: BulkScope): BulkScopeDto => ({
  reason: 'DISTANCE_WITHOUT_EFFICIENCY',
  ...(scope.importFileId ? { import_file_id: scope.importFileId } : {}),
  items: scope.items.map((item) => ({ plate: item.plate, efficiency_value: item.value.trim(), ...(item.unit ? { efficiency_unit: item.unit } : {}) })),
});

export const toCompletionPlatesPage = (dto: CompletionPlatesPageDto): CompletionPlatesPage => ({
  items: dto.data.map((plate) => ({
    plate: plate.plate,
    trips: plate.trips,
    fuelType: plate.fuel_type ?? null,
    fuelLabel: plate.fuel_label,
    efficiencyUnit: plate.efficiency_unit ?? null,
    unitOptions: (plate.unit_options ?? []).map((option) => ({ value: option.value, label: option.label })),
  })),
  nextCursor: dto.meta.next_cursor ?? null,
  total: dto.meta.total_plates ? capped(dto.meta.total_plates) : null,
});

export const toBulkPreview = (dto: BulkPreviewDto): BulkPreview => ({
  token: dto.token,
  expiresAt: dto.expires_at,
  cap: dto.cap,
  perPlate: dto.per_plate.map((p) => ({ plate: p.plate ?? null, affected: p.affected, wouldCalculate: p.would_calculate, wouldRemainPending: p.would_remain_pending, held: p.held, skippedIncompatible: p.skipped_incompatible })),
  totals: {
    affected: dto.totals.affected,
    wouldCalculate: dto.totals.would_calculate,
    wouldRemainPending: dto.totals.would_remain_pending,
    held: dto.totals.held,
    skippedIncompatible: dto.totals.skipped_incompatible,
    expectedKgCo2: decimal(dto.totals.expected_kg_co2) ?? 0,
  },
});

export const toBulkApplyResult = (dto: BulkApplyDto): BulkApplyResult => ({
  applied: dto.applied,
  alreadyCompleted: dto.already_completed,
  nowCalculated: dto.now_calculated,
  stillPending: dto.still_pending,
  held: dto.held,
  skippedIncompatible: dto.skipped_incompatible,
});

// ------------------------------------------------------------------ completar por grupo

const GROUP_KINDS: readonly CompletionGroupKind[] = ['municipality', 'vehicle'];
const SUGGESTED_ACTIONS: readonly string[] = ['DECLARE_DISTANCE_BY_MUNICIPALITY', 'SET_VEHICLE_CONFIGURATION', 'SET_VEHICLE_FUEL', 'DECLARE_VEHICLE_EFFICIENCY'];
const ESTIMATION_MODES: readonly string[] = ['OFF', 'ASK', 'AUTO'];

const toGroupKind = (value: string): CompletionGroupKind => (GROUP_KINDS.includes(value.toLowerCase() as CompletionGroupKind) ? (value.toLowerCase() as CompletionGroupKind) : 'municipality');

export const toCompletionGroup = (dto: CompletionGroupDto): CompletionGroup => {
  const kind = toGroupKind(dto.kind);
  const form = dto.form ?? {};

  return {
    key: dto.key,
    kind,
    reason: dto.reason,
    reasonLabel: dto.reason_label ?? null,
    label: dto.label,
    trips: dto.trips,
    plates: dto.plates,
    suggestedAction: dto.suggested_action && SUGGESTED_ACTIONS.includes(dto.suggested_action) ? (dto.suggested_action as CompletionSuggestedAction) : null,
    form: {
      field: form.field ?? null,
      unit: form.unit ?? null,
      minExclusive: decimal(form.min_exclusive),
      max: decimal(form.max),
      vehicleId: form.vehicle_id ?? null,
      missing: form.missing ?? [],
      fuelType: form.fuel_type ?? null,
      configurationCode: form.configuration_code ?? null,
      basisNote: form.basis_note ?? null,
    },
    municipalityCode: kind === 'municipality' ? (dto.key.split(':')[1] ?? null) : null,
  };
};

export const toCompletionGroupsPage = (dto: CompletionGroupsPageDto): CompletionGroupsPage => {
  const totals = (kind: CompletionGroupKind): { groups: number; trips: number } => ({ groups: dto.meta.totals?.[kind]?.groups ?? 0, trips: dto.meta.totals?.[kind]?.trips ?? 0 });

  return {
    items: dto.data.map(toCompletionGroup),
    kind: toGroupKind(dto.meta.kind),
    page: dto.meta.page,
    pageSize: dto.meta.page_size,
    totalPages: dto.meta.total_pages,
    totals: { municipality: totals('municipality'), vehicle: totals('vehicle') },
    ungrouped: dto.meta.ungrouped ?? {},
  };
};

export const toMunicipalityDistanceBody = (scope: MunicipalityDistanceScope): MunicipalityDistanceBodyDto => ({
  municipalities: scope.items.map((item) => ({ municipality_code: item.municipalityCode, distance_km: item.distanceKm })),
  ...(scope.importFileId ? { import_file_id: scope.importFileId } : {}),
});

export const toMunicipalityPreview = (dto: MunicipalityPreviewDto): MunicipalityPreview => ({
  token: dto.token,
  expiresAt: dto.expires_at,
  cap: dto.cap,
  perMunicipality: dto.per_municipality.map((row) => ({
    municipalityCode: row.municipality_code,
    label: row.label,
    distanceKm: decimal(row.distance_km),
    affected: row.affected,
    wouldCalculate: row.would_calculate,
    wouldRemainPending: row.would_remain_pending,
    held: row.held,
    skippedIncompatible: row.skipped_incompatible,
  })),
  totals: {
    affected: dto.totals.affected,
    wouldCalculate: dto.totals.would_calculate,
    wouldRemainPending: dto.totals.would_remain_pending,
    held: dto.totals.held,
    skippedIncompatible: dto.totals.skipped_incompatible,
    expectedKgCo2: decimal(dto.totals.expected_kg_co2) ?? 0,
  },
});

export const toMunicipalityApplyResult = (dto: MunicipalityApplyDto): MunicipalityApplyResult => ({
  applied: dto.applied,
  alreadyCompleted: dto.already_completed,
  nowCalculated: dto.now_calculated,
  stillPending: dto.still_pending,
  held: dto.held,
  skippedIncompatible: dto.skipped_incompatible,
  perMunicipality: (dto.per_municipality ?? []).map((row) => ({ municipalityCode: row.municipality_code, label: row.label, applied: row.applied, nowCalculated: row.now_calculated, stillPending: row.still_pending, held: row.held })),
});

export const toVehicleCompletionBody = (input: VehicleCompletionInput): VehicleCompletionBodyDto => ({
  vehicle_id: input.vehicleId,
  ...(input.fuelType ? { fuel_type: input.fuelType } : {}),
  ...(input.configurationCode ? { configuration_code: input.configurationCode } : {}),
  confirm_structural: input.confirmStructural,
});

export const toVehicleCompletionResult = (dto: VehicleCompletionDto): VehicleCompletionResult => ({
  changed: dto.changed === true,
  plate: dto.plate ?? null,
  reevaluated: dto.reevaluated,
  stillPending: dto.still_pending,
  estimation: dto.estimation ? { mode: dto.estimation.mode && ESTIMATION_MODES.includes(dto.estimation.mode) ? (dto.estimation.mode as EstimationMode) : null, applied: dto.estimation.applied ?? 0, canEstimate: dto.estimation.can_estimate === true } : null,
});
