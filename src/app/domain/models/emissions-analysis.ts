import { ScopeBreakdown } from './ghg-scope';
import { PeriodRange } from './period';

/** «Análisis de emisiones»: de dónde provienen las emisiones y qué las impulsa. Todo en kg de CO₂ (TTW, no CO₂e). Un valor sin dato es `null`, nunca 0. */

export type CompareMode = 'previous' | 'none' | 'year_ago' | 'custom';
export type ContributorDimension = 'route' | 'configuration' | 'fuel';

/** Lo que se pide al servidor: periodo, filtros de combustible y configuración, comparación y dimensión de «Top contribuyentes». */
export interface EmissionsAnalysisQuery {
  /** Sin periodo se pide todo el historial (sin comparación posible). */
  readonly period?: PeriodRange;
  readonly fuelCode?: string | null;
  readonly configurationCode?: string | null;
  readonly compare: CompareMode;
  /** Solo con `compare = 'custom'`. */
  readonly compareRange?: PeriodRange;
  readonly by: ContributorDimension;
  readonly top?: number;
}

/** Fila común de combustible, configuración, ruta o contribuyente. */
export interface AnalysisRow {
  /** Identificador estable (código de combustible o configuración, `origen-destino` de una ruta). */
  readonly key: string;
  readonly name: string;
  readonly shortName: string | null;
  readonly kgCo2: number;
  /** Participación sobre el TOTAL FILTRADO (1 decimal; el servidor garantiza que suman 100,0). */
  readonly sharePct: number | null;
  readonly trips: number;
  readonly distanceKm: number | null;
  readonly kgPerKm: number | null;
  readonly comparisonKgCo2: number | null;
  readonly deltaKgCo2: number | null;
  /** `null` si no hay comparación o la fila es nueva (sin base). */
  readonly deltaPct: number | null;
  /** La fila agrupa el resto («Otras»). */
  readonly isOther: boolean;
  /** Código de combustible o de configuración (`null` en «Sin configuración» y en las rutas). */
  readonly code: string | null;
  readonly originCode: string | null;
  readonly destinationCode: string | null;
  readonly intramunicipal: boolean;
}

export interface AnalysisRest {
  /** Cuántas rutas/elementos agrupa (`0` si no se sabe). */
  readonly count: number;
  readonly kgCo2: number;
  readonly sharePct: number | null;
  readonly trips: number;
}

export interface AnalysisComparison {
  readonly mode: CompareMode;
  readonly period: PeriodRange | null;
  readonly available: boolean;
  readonly reasonCode: string | null;
  readonly reason: string | null;
}

export interface AnalysisIntensity {
  readonly perKm: number | null;
  readonly perTrip: number | null;
  readonly perTonneKm: number | null;
}

export interface AnalysisTotals {
  readonly kgCo2: number;
  readonly tCo2: number;
  readonly trips: number;
  readonly distanceKm: number | null;
  readonly tripsWithDistance: number;
  readonly cargoT: number | null;
  readonly tripsWithCargo: number;
  readonly tonneKm: number | null;
  readonly tripsWithTonneKm: number;
  readonly intensity: AnalysisIntensity;
  readonly comparison: {
    readonly kgCo2: number;
    readonly trips: number;
    readonly distanceKm: number | null;
    readonly perKm: number | null;
    readonly deltaKgCo2: number | null;
    readonly deltaPct: number | null;
    readonly deltaTripsPct: number | null;
    readonly deltaDistancePct: number | null;
    readonly deltaPerKmPct: number | null;
  } | null;
}

export interface AnalysisHeadline {
  readonly topFuel: AnalysisRow | null;
  readonly topRoute: AnalysisRow | null;
  readonly topConfiguration: AnalysisRow | null;
}

export interface AnalysisRoutes {
  readonly rows: readonly AnalysisRow[];
  readonly others: AnalysisRest | null;
  readonly unassigned: AnalysisRest | null;
  readonly routesTotal: number;
}

export interface AnalysisContributors {
  readonly by: ContributorDimension;
  readonly rows: readonly AnalysisRow[];
  readonly others: AnalysisRest | null;
}

export interface MonthPoint {
  /** `YYYY-MM`. */
  readonly month: string;
  readonly label: string;
  readonly kgCo2: number;
  readonly trips: number;
  readonly distanceKm: number | null;
  /** El mes cubre solo parte de su periodo. */
  readonly partial: boolean;
}

export interface MonthlySeries {
  readonly points: readonly MonthPoint[];
  /** Alineada con `points` por POSICIÓN; `null` si no hay comparación o el número de meses difiere. */
  readonly comparisonPoints: readonly MonthPoint[] | null;
  readonly comparisonPointsReason: string | null;
  readonly undated: { readonly kgCo2: number; readonly trips: number } | null;
}

export interface OriginBucket {
  /** `REAL_CONSUMPTION` | `DECLARED_EFFICIENCY` | `MEASURED_EFFICIENCY` | `REFERENCE_ESTIMATE`. */
  readonly key: string;
  readonly label: string;
  readonly kgCo2: number;
  readonly trips: number;
  readonly sharePct: number | null;
  readonly tripsSharePct: number | null;
}

export interface AnalysisDataQuality {
  readonly coverage: {
    readonly eligibleTrips: number;
    readonly calculatedTrips: number;
    readonly pendingTrips: number;
    readonly blockedTrips: number;
    readonly completenessPct: number | null;
    readonly openReasons: readonly { readonly reason: string; readonly label: string; readonly trips: number }[];
    /** ≥ 90 % de los kg con rendimiento de referencia. */
    readonly blindSpot: boolean;
  };
  readonly origin: {
    readonly buckets: readonly OriginBucket[];
    readonly measuredPct: number | null;
    readonly declaredPct: number | null;
    readonly estimatedPct: number | null;
    readonly verification: string;
  };
  readonly distanceBasis: readonly { readonly basis: string; readonly label: string; readonly trips: number; readonly distanceKm: number; readonly sharePct: number | null }[];
}

export type FindingSeverity = 'info' | 'warning' | 'critical';

export interface AnalysisFinding {
  readonly code: string;
  readonly severity: FindingSeverity;
  readonly priority: number;
  readonly titleKey: string;
  readonly title: string;
  readonly message: string;
  readonly params: Readonly<Record<string, unknown>>;
  /** Tipo de acción (`route`, `configuration`, `vehicles`, `loads`, `efficiency`…): lo desconocido no lleva botón. */
  readonly ctaKind: string;
  readonly ctaParams: Readonly<Record<string, unknown>>;
}

export interface AnalysisMethodology {
  readonly version: string;
  readonly scope: string;
  readonly unit: string;
  readonly factorSources: readonly { readonly fuelCode: string; readonly sourceName: string; readonly sourceDocument: string | null; readonly referenceYear: number | null; readonly trips: number; readonly kgCo2: number }[];
}

export interface EmissionsAnalysis {
  readonly filters: { readonly fuelCode: string | null; readonly fuelName: string | null; readonly configurationCode: string | null; readonly configurationName: string | null };
  readonly period: { readonly from: string | null; readonly to: string | null };
  readonly comparison: AnalysisComparison;
  readonly totals: AnalysisTotals;
  readonly headline: AnalysisHeadline;
  readonly byFuel: readonly AnalysisRow[];
  readonly byConfiguration: readonly AnalysisRow[];
  readonly byRoute: AnalysisRoutes;
  readonly contributors: AnalysisContributors;
  readonly monthly: MonthlySeries;
  readonly quality: AnalysisDataQuality;
  readonly findings: readonly AnalysisFinding[];
  readonly methodology: AnalysisMethodology;
  /** Reparto por alcance GHG del periodo y los filtros pedidos (sin comparación); `null` si el servidor no lo envía. */
  readonly byScope?: ScopeBreakdown | null;
}

export interface AnalysisFuelOption {
  readonly code: string;
  readonly name: string;
  readonly trips: number;
  readonly kgCo2: number;
}

export interface AnalysisConfigurationOption {
  readonly code: string | null;
  readonly name: string;
  readonly shortName: string | null;
  readonly trips: number;
  readonly kgCo2: number;
}

/** Opciones de los desplegables: lo que EXISTE en los viajes contabilizados de la empresa. */
export interface AnalysisOptions {
  readonly dateRange: PeriodRange | null;
  readonly fuels: readonly AnalysisFuelOption[];
  readonly configurations: readonly AnalysisConfigurationOption[];
}
