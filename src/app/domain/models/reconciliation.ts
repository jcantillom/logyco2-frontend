/** Conciliación de viajes entre empresas vinculadas: autorizaciones por vínculo y bandeja de operaciones compartidas. */

/** Lado del par canónico (`A`/`B`): `mySide` de cada candidato dice cuál es el de la propia empresa. */
export type Side = 'A' | 'B';

export type ReconciliationLinkStatus = 'ACTIVE' | 'ENDED';

/** Lo que la empresa propia permitió. Cambia solo quien administra los vínculos de esa empresa. */
export interface OwnConsent {
  readonly matchingEnabled: boolean;
  readonly shareResults: boolean;
  /** Última vez que se cambió; `null` si nunca se ha tocado. */
  readonly updatedAt: string | null;
}

/** De la otra empresa solo se conocen los dos interruptores, nada más. */
export interface CounterpartConsent {
  readonly matchingEnabled: boolean;
  readonly shareResults: boolean;
}

export interface ReconciliationLink {
  readonly relationshipId: string;
  readonly status: ReconciliationLinkStatus;
  readonly relationshipType: string;
  readonly ourRole: 'CONTRACTOR' | 'PROVIDER';
  readonly counterpart: { readonly id: string; readonly name: string };
  readonly myConsent: OwnConsent;
  readonly counterpartConsent: CounterpartConsent;
  /** Vínculo vigente y ambas empresas permitieron buscar coincidencias. */
  readonly matchingActive: boolean;
  /** Ambas empresas permitieron compartir los resultados. */
  readonly resultsShared: boolean;
  readonly canScan: boolean;
  /** Solo en la respuesta de cambiar una autorización: la búsqueda quedó activa y conviene lanzarla. */
  readonly rescanRecommended: boolean;
}

export interface ConsentChange {
  readonly matchingEnabled: boolean;
  readonly shareResults: boolean;
}

export interface RescanResult {
  readonly candidatesCreated: number;
  /** `false` si se agotó el tiempo: repetir continúa donde quedó. */
  readonly completed: boolean;
}

export type CandidateStatus = 'POSSIBLE_MATCH' | 'CONFIRMED_MATCH' | 'CONFLICTING_DATA' | 'DISTINCT';
export type CandidateRule = 'M1' | 'M2';
export type CandidateStrength = 'STRONG' | 'WEAK';

/** Qué decide la empresa propia sobre un posible viaje compartido. */
export type SharedDecision = 'SAME' | 'DISTINCT' | 'NEEDS_INFO' | 'KEEP_PENDING';

/** Nombres de campo que el servidor usa en la evidencia y en los conflictos (nunca valores). */
export type EvidenceField = 'service_id' | 'origin' | 'destination' | 'weight' | 'fuel' | 'consumption' | 'distance' | 'kg_co2';

export interface SharedPlace {
  readonly code: string | null;
  readonly label: string | null;
}

export interface SharedQuantity {
  readonly quantity: number | null;
  readonly unit: string | null;
}

/** La declaración propia, completa. Los decimales llegan como texto y se convierten una sola vez; `null` si el dato no existe. */
export interface OwnDeclaration {
  readonly tripId: string;
  readonly importFileId: string;
  readonly rowNumber: number;
  readonly serviceId: string | null;
  readonly cargoTon: number | null;
  readonly tripDate: string | null;
  readonly plate: string | null;
  readonly origin: SharedPlace;
  readonly destination: SharedPlace;
  readonly fuelType: string | null;
  readonly consumption: SharedQuantity;
  readonly distanceKm: number | null;
  readonly kgCo2: number | null;
}

/** Lo que la otra empresa dejó ver. Existe solo si ambas permitieron compartir resultados; la placa viene enmascarada. */
export interface CounterpartDeclaration {
  readonly tripDate: string | null;
  readonly origin: SharedPlace;
  readonly destination: SharedPlace;
  readonly fuelType: string | null;
  readonly consumption: SharedQuantity;
  readonly distanceKm: number | null;
  readonly kgCo2: number | null;
  readonly plateMasked: string | null;
}

export interface SharedOperation {
  readonly id: string;
  readonly policy: string;
  readonly mySelection: Side | null;
  readonly counterpartSelection: Side | null;
  readonly effectiveSelection: Side | null;
  readonly state: 'PENDING' | 'EFFECTIVE';
}

/**
 * Qué se sabe de las cifras de un par confirmado: `identical` coinciden, `conflict` difieren, `not_shared` no se comparan porque las dos
 * empresas no comparten resultados, `null` el par sigue pendiente.
 */
export type DataComparison = 'identical' | 'conflict' | 'not_shared';

export interface SharedCandidate {
  readonly id: string;
  readonly relationshipId: string;
  readonly status: CandidateStatus;
  readonly rule: CandidateRule;
  readonly strength: CandidateStrength;
  readonly disagreement: boolean;
  readonly mySide: Side;
  readonly counterpartName: string;
  readonly matches: readonly string[];
  readonly differs: readonly string[];
  readonly conflictFields: readonly string[];
  readonly myDecision: SharedDecision | null;
  readonly counterpartDecision: SharedDecision | null;
  readonly own: OwnDeclaration;
  readonly counterpart: CounterpartDeclaration | null;
  readonly operation: SharedOperation | null;
  readonly dataComparison: DataComparison | null;
  /** Otro par con uno de estos viajes ya se decidió: este queda de solo lectura. */
  readonly superseded: boolean;
}

export interface SharedCandidateFilter {
  readonly status?: CandidateStatus;
  readonly relationshipId?: string;
}

export interface DecidedItem {
  readonly id: string;
  readonly status: CandidateStatus;
  readonly myDecision: SharedDecision | null;
  readonly disagreement: boolean;
  readonly conflictFields: readonly string[];
}

export interface SharedDecisionResult {
  readonly updated: number;
  readonly unchanged: number;
  /** Pares que pasaron a coincidencia confirmada con esta decisión (porque la otra empresa ya había confirmado). */
  readonly confirmed: number;
  /** De esos, los que quedaron con datos en conflicto. */
  readonly conflicting: number;
  readonly items: readonly DecidedItem[];
}

export interface SelectionResult {
  readonly updated: number;
  readonly unchanged: number;
  /** Operaciones cuya declaración vigente quedó acordada por ambas empresas. */
  readonly effective: number;
}

/** Máximo de candidatos que admite una decisión. */
export const MAX_SHARED_DECISIONS = 500;

/** Método con el que el servidor arma el consolidado: nunca una suma directa entre empresas. */
export type ConsolidationMethod = 'UNA_CONTRIBUCION_POR_OPERACION_FISICA';

export interface ConsolidationScope {
  /** Las dos empresas del vínculo. */
  readonly organizations: readonly { readonly id: string; readonly name: string }[];
  readonly periodFrom: string | null;
  readonly periodTo: string | null;
  readonly method: ConsolidationMethod;
  /** `ENDED`: solo lo ya acordado más lo independiente de la empresa que consulta. */
  readonly linkStatus: ReconciliationLinkStatus;
}

export interface ConsolidationTotals {
  readonly kgCo2: number;
  readonly independentKgCo2: number;
  readonly operationsKgCo2: number;
  readonly operationsCounted: number;
  /** Hay algo excluido o pendiente: el total no es el resultado completo. */
  readonly partial: boolean;
}

/** Lo declarado por una empresa (viajes y kg CO₂): se informa por empresa, nunca sumado entre empresas. */
export interface CompanyFigure {
  readonly organizationId: string;
  readonly name: string;
  readonly trips: number;
  readonly kgCo2: number;
}

/** Una de las declaraciones de una operación. De la otra empresa solo llegan lado, nombre y kg acordados: los identificadores vienen `null`. */
export interface ConsolidatedDeclaration {
  readonly side: Side;
  readonly organizationName: string;
  readonly mine: boolean;
  readonly tripId: string | null;
  readonly importFileId: string | null;
  readonly rowNumber: number | null;
  readonly kgCo2: number;
}

export type ConsolidatedOperationState = 'CONFIRMED' | 'CONFLICT_RESOLVED';

export interface ConsolidatedOperation {
  readonly operationId: string;
  readonly tripDate: string;
  readonly state: ConsolidatedOperationState;
  /** Solo una de las dos declaraciones sigue en el inventario: cuenta una vez con la que queda. */
  readonly singleDeclaration: boolean;
  /** Lo que aporta la operación al total (UNA vez). */
  readonly kgCo2: number;
  readonly selectedSide: Side | null;
  readonly declarations: readonly ConsolidatedDeclaration[];
}

export interface OperationCounts {
  readonly confirmed: number;
  readonly conflictResolved: number;
  readonly conflictPending: number;
  readonly possiblePending: number;
  readonly distinct: number;
}

/** Cobertura por NÚMERO DE OPERACIONES conciliadas; no es la proporción de emisiones cubiertas. */
export interface ConsolidationCoverage {
  readonly reconciled: number;
  readonly unresolved: number;
  /** `null` si no hay operaciones por conciliar. */
  readonly pct: number | null;
}

export interface ConsolidationExcluded {
  readonly possiblePending: readonly CompanyFigure[];
  readonly possiblePendingPairs: number;
  readonly conflictsWithoutSelection: readonly CompanyFigure[];
  readonly conflictsWithoutSelectionOperations: number;
  readonly operationsWithoutInventoryDeclaration: number;
  readonly pairsWithMissingSide: number;
  readonly operationsSingleDeclaration: number;
}

export interface MonthFigure {
  /** Mes `YYYY-MM`. */
  readonly month: string;
  readonly kgCo2: number;
}

export interface FuelFigure {
  readonly fuelType: string;
  readonly kgCo2: number;
}

/** Consolidado físico de un vínculo. Todas las cifras las calcula el servidor; el cliente no suma ni reparte nada. */
export interface Consolidation {
  readonly scope: ConsolidationScope;
  readonly totals: ConsolidationTotals;
  /** Lo independiente de cada empresa (con el vínculo finalizado, solo la de quien consulta). */
  readonly independent: readonly CompanyFigure[];
  /** Hasta 200 contribuciones (las primeras por fecha); el total de operaciones va en `totals.operationsCounted`. */
  readonly operations: readonly ConsolidatedOperation[];
  readonly operationsByState: OperationCounts;
  readonly coverage: ConsolidationCoverage;
  /** `null` si el vínculo finalizó: no se muestra nada vivo de la otra empresa. */
  readonly excluded: ConsolidationExcluded | null;
  readonly byMonth: readonly MonthFigure[];
  readonly byFuel: readonly FuelFigure[];
}

/** Máximo de operaciones que lista el servidor en el consolidado. */
export const MAX_CONSOLIDATED_OPERATIONS = 200;
