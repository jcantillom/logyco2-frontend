import { ScopeBreakdown } from './ghg-scope';
/**
 * Fuente de la distancia de un viaje: del archivo (`FILE`), declarada en pantalla (`USER`), declarada desde el odómetro (`ODOMETER`), promedio declarado por la empresa (`USER_AVERAGE`, aproximada),
 * calculada por ruta (`ROUTE`, aproximada) y las reservadas `GPS` y `ESTIMATED` (hoy ningún proceso las produce). `source` es abierto: una clave nueva se muestra con su etiqueta.
 */
export type DistanceSourceKey = 'FILE' | 'ROUTE' | 'USER' | 'ODOMETER' | 'USER_AVERAGE' | 'GPS' | 'ESTIMATED' | (string & {});

/** Quién fija la distancia: la empresa la declara (`DECLARED`) o la plataforma la calcula (`COMPUTED`); `UNKNOWN` si el servidor no lo clasifica. */
export type DistanceBasis = 'DECLARED' | 'COMPUTED' | 'UNKNOWN';

/** Lo contabilizado del periodo: `kgCo2` y `trips` son iguales a los de la huella; distancia y carga suman solo viajes con valor válido (> 0). */
export interface IntensityTotals {
  readonly kgCo2: number;
  readonly tCo2: number;
  readonly trips: number;
  readonly distanceKm: number;
  readonly tripsWithDistance: number;
  readonly cargoT: number;
  readonly tripsWithCargo: number;
}

/** Un indicador de intensidad. `value = null` ⇒ no calculable y `reason` lo explica (el servidor nunca imputa ni rellena). */
export interface IntensityIndicator {
  readonly value: number | null;
  readonly unit: string;
  readonly qualifyingTrips: number;
  /** Porcentaje de los viajes contabilizados que cumplen la regla de validez del indicador; `null` sin viajes contabilizados. */
  readonly qualifyingTripsPct: number | null;
  readonly qualifyingKgCo2: number;
  readonly qualifyingKgPct: number | null;
  readonly reason: string | null;
}

export type IntensityKey = 'perKm' | 'perTrip' | 'perTonneKm';

export interface Intensity {
  readonly perKm: IntensityIndicator;
  readonly perTrip: IntensityIndicator;
  readonly perTonneKm: IntensityIndicator;
  /** Fórmula y regla de validez de cada indicador, en español, tal como las envía el servidor (claves `per_km`, `per_trip`, `per_tonne_km`). */
  readonly definitions: Readonly<Record<string, string>>;
}

export interface FuelIntensity {
  readonly fuelCode: string;
  /** Nombre de pantalla («Diésel»): nunca la clave interna. */
  readonly name: string;
  readonly kgCo2: number;
  readonly pct: number | null;
  readonly trips: number;
  readonly distanceKm: number;
  readonly kgPerKm: number | null;
}

export interface ConfigurationIntensity {
  /** `null` = el vehículo no tiene configuración asignada («Sin configuración»). */
  readonly configurationCode: string | null;
  readonly name: string;
  readonly shortName: string | null;
  readonly kgCo2: number;
  readonly pct: number | null;
  readonly trips: number;
  readonly distanceKm: number;
  readonly kgPerKm: number | null;
}

export interface DistanceSourceShare {
  readonly source: DistanceSourceKey;
  readonly label: string;
  /** Declarada por la empresa o calculada por la plataforma (`UNKNOWN` si el servidor no lo dice). */
  readonly basis: DistanceBasis;
  readonly trips: number;
  readonly distanceKm: number;
  /** Sobre la distancia válida; ya redondeado por el servidor. */
  readonly pct: number | null;
}

/** Variación de kg CO₂/km contra el periodo inmediatamente anterior del mismo largo; solo hay cifras con `available`. */
export interface IntensityComparison {
  readonly available: boolean;
  readonly reason: string | null;
  readonly previousPeriod: { readonly from: string; readonly to: string } | null;
  readonly previousKgPerKm: number | null;
  readonly deltaAbs: number | null;
  readonly deltaPct: number | null;
  /** Cobertura de distancia del periodo anterior (% de viajes con distancia válida), si el servidor la entrega; `null` si no. */
  readonly previousCoveragePct: number | null;
}

/** Intensidad de emisiones de la empresa en el periodo (`null` en `from`/`to` = todo el historial). */
export interface IntensityReport {
  readonly period: { readonly from: string | null; readonly to: string | null };
  readonly unit: string;
  readonly methodologyVersion: string;
  readonly totals: IntensityTotals;
  readonly intensity: Intensity;
  readonly byFuel: readonly FuelIntensity[];
  readonly byConfiguration: readonly ConfigurationIntensity[];
  readonly distanceSources: readonly DistanceSourceShare[];
  readonly comparison: IntensityComparison;
  /** Reparto por alcance GHG del periodo; `null` si el servidor no lo envía. */
  readonly byScope?: ScopeBreakdown | null;
}

/** Un factor de emisión realmente aplicado por los viajes del periodo (copia guardada en cada viaje, no el vigente hoy). */
export interface AppliedFactor {
  readonly fuelCode: string;
  readonly fuelName: string;
  /** Decimal exacto en texto: se muestra tal cual, sin redondear. */
  readonly value: string;
  readonly unit: string | null;
  readonly unitLabel: string | null;
  readonly sourceName: string | null;
  readonly sourceDocument: string | null;
  readonly referenceYear: number | null;
  /** `version`, `table`, `page` y `status*` son `null` cuando el viaje no cruza con la tabla de factores (`matched = false`): nunca se inventan. */
  readonly version: string | null;
  readonly table: string | null;
  readonly page: string | null;
  readonly sourceUrl: string | null;
  readonly validFrom: string | null;
  readonly status: string | null;
  readonly statusLabel: string | null;
  readonly matched: boolean;
  readonly trips: number;
  readonly tripsPct: number | null;
  readonly kgCo2: number;
  readonly kgPct: number | null;
}

export interface AppliedFactors {
  readonly period: { readonly from: string | null; readonly to: string | null };
  readonly totalTrips: number;
  readonly totalKgCo2: number;
  /** «TTW: CO₂ en kg (no CO₂e)». */
  readonly scope: string;
  readonly factors: readonly AppliedFactor[];
}

/** Informe PDF del periodo: el archivo y el nombre que dio el servidor (`null` si no lo expuso). */
export interface EmissionsReportFile {
  readonly blob: Blob;
  readonly fileName: string | null;
}
