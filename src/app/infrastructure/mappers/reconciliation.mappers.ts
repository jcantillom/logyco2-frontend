import {
  CandidateStatus,
  CompanyFigure,
  Consolidation,
  ConsolidatedDeclaration,
  ConsolidatedOperation,
  ConsolidationExcluded,
  CounterpartDeclaration,
  DataComparison,
  DecidedItem,
  OwnDeclaration,
  ReconciliationLink,
  RescanResult,
  SelectionResult,
  SharedCandidate,
  SharedDecision,
  SharedDecisionResult,
  SharedOperation,
  SharedPlace,
  SharedQuantity,
  Side,
} from '../../domain/models/reconciliation';
import {
  CompanyFigureDto,
  ConsolidatedDeclarationDto,
  ConsolidatedOperationDto,
  ConsolidationDto,
  CounterpartDeclarationDto,
  DecideResultDto,
  OwnDeclarationDto,
  ReconciliationLinkDto,
  RescanResultDto,
  SelectResultDto,
  SharedCandidateDto,
  SharedOperationDto,
  SharedPlaceDto,
  SharedQuantityDto,
} from '../dto/reconciliation.dto';

/** Un decimal que llega como texto («415.5000»); vacío o no numérico es «sin dato», nunca 0. */
const decimal = (value: string | number | null | undefined): number | null => {
  if (value === null || value === undefined || value === '') return null;

  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : null;
};

const side = (value: string | null): Side | null => (value === 'A' || value === 'B' ? value : null);

const STATUSES: readonly CandidateStatus[] = ['POSSIBLE_MATCH', 'CONFIRMED_MATCH', 'CONFLICTING_DATA', 'DISTINCT'];
const DECISIONS: readonly SharedDecision[] = ['SAME', 'DISTINCT', 'NEEDS_INFO', 'KEEP_PENDING'];

/** Un estado que el cliente no conoce se trata como «posible coincidencia»: es el único que se puede decidir y no afirma nada resuelto. */
const status = (value: string): CandidateStatus => STATUSES.find((option) => option === value) ?? 'POSSIBLE_MATCH';
const decision = (value: string | null): SharedDecision | null => DECISIONS.find((option) => option === value) ?? null;

const COMPARISONS: readonly DataComparison[] = ['identical', 'conflict', 'not_shared'];

/** Un valor que el cliente no conoce es «sin dato»: nunca se afirma que las cifras coinciden ni que difieren. */
const comparison = (value: string | null): DataComparison | null => COMPARISONS.find((option) => option === value) ?? null;

const place = (dto: SharedPlaceDto): SharedPlace => ({ code: dto.code ?? null, label: dto.label ?? null });
const quantity = (dto: SharedQuantityDto): SharedQuantity => ({ quantity: decimal(dto.quantity), unit: dto.unit ?? null });

export const toReconciliationLink = (dto: ReconciliationLinkDto): ReconciliationLink => ({
  relationshipId: dto.relationship_id,
  status: dto.status === 'ENDED' ? 'ENDED' : 'ACTIVE',
  relationshipType: dto.relationship_type,
  ourRole: dto.our_role === 'PROVIDER' ? 'PROVIDER' : 'CONTRACTOR',
  counterpart: { id: dto.counterpart.id, name: dto.counterpart.name },
  myConsent: { matchingEnabled: dto.my_consent.matching_enabled, shareResults: dto.my_consent.share_results, updatedAt: dto.my_consent.updated_at ?? null },
  counterpartConsent: { matchingEnabled: dto.counterpart_consent.matching_enabled, shareResults: dto.counterpart_consent.share_results },
  matchingActive: dto.matching_active,
  resultsShared: dto.results_shared,
  canScan: dto.can_scan,
  rescanRecommended: dto.rescan_recommended ?? false,
});

export const toRescanResult = (dto: RescanResultDto): RescanResult => ({ candidatesCreated: dto.candidates_created, completed: dto.completed });

const toOwn = (dto: OwnDeclarationDto): OwnDeclaration => ({
  tripId: dto.trip_id,
  importFileId: dto.import_file_id,
  rowNumber: dto.row_number,
  serviceId: dto.service_id ?? null,
  cargoTon: decimal(dto.cargo_ton),
  tripDate: dto.trip_date ?? null,
  plate: dto.plate ?? null,
  origin: place(dto.origin),
  destination: place(dto.destination),
  fuelType: dto.fuel_type ?? null,
  consumption: quantity(dto.consumption),
  distanceKm: decimal(dto.distance_km),
  kgCo2: decimal(dto.kg_co2),
});

const toCounterpart = (dto: CounterpartDeclarationDto): CounterpartDeclaration => ({
  tripDate: dto.trip_date ?? null,
  origin: place(dto.origin),
  destination: place(dto.destination),
  fuelType: dto.fuel_type ?? null,
  consumption: quantity(dto.consumption),
  distanceKm: decimal(dto.distance_km),
  kgCo2: decimal(dto.kg_co2),
  plateMasked: dto.plate_masked ?? null,
});

export const toSharedOperation = (dto: SharedOperationDto): SharedOperation => ({
  id: dto.id,
  policy: dto.policy,
  mySelection: side(dto.my_selection),
  counterpartSelection: side(dto.counterpart_selection),
  effectiveSelection: side(dto.effective_selection),
  state: dto.state === 'EFFECTIVE' ? 'EFFECTIVE' : 'PENDING',
});

export const toSharedCandidate = (dto: SharedCandidateDto): SharedCandidate => ({
  id: dto.id,
  relationshipId: dto.relationship_id,
  status: status(dto.status),
  rule: dto.rule === 'M1' ? 'M1' : 'M2',
  strength: dto.strength === 'STRONG' ? 'STRONG' : 'WEAK',
  disagreement: dto.disagreement,
  mySide: dto.my_side === 'B' ? 'B' : 'A',
  counterpartName: dto.counterpart_name,
  matches: dto.evidence?.matches ?? [],
  differs: dto.evidence?.differs ?? [],
  conflictFields: dto.conflict_fields ?? [],
  myDecision: decision(dto.my_decision),
  counterpartDecision: decision(dto.counterpart_decision),
  own: toOwn(dto.own),
  counterpart: dto.counterpart ? toCounterpart(dto.counterpart) : null,
  operation: dto.operation ? toSharedOperation(dto.operation) : null,
  dataComparison: comparison(dto.data_comparison ?? null),
  superseded: dto.superseded ?? false,
});

const toDecidedItem = (dto: DecideResultDto['items'][number]): DecidedItem => ({
  id: dto.id,
  status: status(dto.status),
  myDecision: decision(dto.my_decision),
  disagreement: dto.disagreement,
  conflictFields: dto.conflict_fields ?? [],
});

export const toDecisionResult = (dto: DecideResultDto): SharedDecisionResult => ({
  updated: dto.updated,
  unchanged: dto.unchanged,
  confirmed: dto.confirmed,
  conflicting: dto.conflicting,
  items: (dto.items ?? []).map(toDecidedItem),
});

export const toSelectionResult = (dto: SelectResultDto): SelectionResult => ({ updated: dto.updated, unchanged: dto.unchanged, effective: dto.effective });

const toCompanyFigure = (dto: CompanyFigureDto): CompanyFigure => ({ organizationId: dto.organization_id, name: dto.name, trips: dto.trips, kgCo2: dto.kg_co2 });

/** De la otra empresa los identificadores llegan `null` y así se conservan: nada se rellena. */
const toConsolidatedDeclaration = (dto: ConsolidatedDeclarationDto): ConsolidatedDeclaration => ({
  side: dto.side === 'B' ? 'B' : 'A',
  organizationName: dto.organization_name,
  mine: dto.mine,
  tripId: dto.trip_id ?? null,
  importFileId: dto.import_file_id ?? null,
  rowNumber: dto.row_number ?? null,
  kgCo2: dto.kg_co2,
});

const toConsolidatedOperation = (dto: ConsolidatedOperationDto): ConsolidatedOperation => ({
  operationId: dto.operation_id,
  tripDate: dto.trip_date,
  state: dto.state === 'CONFLICT_RESOLVED' ? 'CONFLICT_RESOLVED' : 'CONFIRMED',
  singleDeclaration: dto.single_declaration ?? false,
  kgCo2: dto.kg_co2,
  selectedSide: side(dto.selected_side),
  declarations: dto.declarations.map(toConsolidatedDeclaration),
});

const toExcluded = (dto: NonNullable<ConsolidationDto['excluded']>): ConsolidationExcluded => ({
  possiblePending: dto.possible_pending.map(toCompanyFigure),
  possiblePendingPairs: dto.possible_pending_pairs,
  conflictsWithoutSelection: dto.conflicts_without_selection.map(toCompanyFigure),
  conflictsWithoutSelectionOperations: dto.conflicts_without_selection_operations,
  operationsWithoutInventoryDeclaration: dto.operations_without_inventory_declaration,
  pairsWithMissingSide: dto.pairs_with_missing_side,
  operationsSingleDeclaration: dto.operations_single_declaration,
});

/** Traduce el consolidado tal como lo entrega el servidor (solo cambia el formato de los nombres): ninguna cifra se calcula aquí. */
export const toConsolidation = (dto: ConsolidationDto): Consolidation => ({
  scope: {
    organizations: dto.scope.organizations.map((org) => ({ id: org.id, name: org.name })),
    periodFrom: dto.scope.period_from ?? null,
    periodTo: dto.scope.period_to ?? null,
    method: 'UNA_CONTRIBUCION_POR_OPERACION_FISICA',
    linkStatus: dto.scope.link_status === 'ENDED' ? 'ENDED' : 'ACTIVE',
  },
  totals: {
    kgCo2: dto.totals.kg_co2,
    independentKgCo2: dto.totals.independent_kg_co2,
    operationsKgCo2: dto.totals.operations_kg_co2,
    operationsCounted: dto.totals.operations_counted,
    partial: dto.totals.partial,
  },
  independent: dto.independent.map(toCompanyFigure),
  operations: dto.operations.map(toConsolidatedOperation),
  operationsByState: {
    confirmed: dto.operations_by_state.confirmed,
    conflictResolved: dto.operations_by_state.conflict_resolved,
    conflictPending: dto.operations_by_state.conflict_pending,
    possiblePending: dto.operations_by_state.possible_pending,
    distinct: dto.operations_by_state.distinct,
  },
  coverage: { reconciled: dto.coverage.reconciled, unresolved: dto.coverage.unresolved, pct: dto.coverage.pct ?? null },
  excluded: dto.excluded ? toExcluded(dto.excluded) : null,
  byMonth: dto.by_month.map((item) => ({ month: item.month, kgCo2: item.kg_co2 })),
  byFuel: dto.by_fuel.map((item) => ({ fuelType: item.fuel_type, kgCo2: item.kg_co2 })),
});
