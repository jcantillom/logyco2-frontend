import { Granularity } from './granularity';
import { ScopeBreakdown } from './ghg-scope';
import { MethodologyRef } from './methodology';
import { PeriodRange } from './period';

/** Dimensión de desglose de «Reportes» (`group_by`): combustible del viaje o configuración del vehículo. */
export type ReportGroupBy = 'fuel' | 'vehicle_configuration';

/** Formato de la descarga (`format`): Excel o CSV. */
export type ReportFormat = 'xlsx' | 'csv';

/** Un cubo del origen del dato (siempre los cuatro, en orden fijo); `pct` es `null` si no hay kg contabilizados. */
export interface ReportOriginShare {
  readonly key: string;
  readonly label: string;
  readonly kgCo2: number;
  readonly trips: number;
  readonly pct: number | null;
}

/** Cobertura del periodo por cantidad de viajes: retenidos, duplicados y anulados quedan fuera del denominador. */
export interface ReportCoverage {
  readonly calculatedTrips: number;
  readonly pendingTrips: number;
  readonly blockedTrips: number;
  readonly eligibleTrips: number;
  readonly coveragePct: number | null;
  readonly heldTrips: number;
  readonly duplicateTrips: number;
  readonly voidedTrips: number;
}

/** Medidas de una fila, de un grupo o del total. Distancia y carga son parciales (solo los viajes que las traen); la intensidad es `null` si no es válida. */
export interface ReportMeasures {
  readonly kgCo2: number;
  readonly tCo2: number;
  readonly trips: number;
  readonly tCo2PerTrip: number | null;
  readonly distanceKm: number;
  readonly tripsWithDistance: number;
  readonly cargoT: number;
  readonly tripsWithCargo: number;
  readonly kgCo2PerTkm: number | null;
  readonly tkmTrips: number;
  readonly byOrigin: readonly ReportOriginShare[];
  readonly coverage: ReportCoverage;
  /** Reparto por alcance GHG; `null` si el servidor no lo envía (no existe en `undated` ni en las descargas). */
  readonly byScope?: ScopeBreakdown | null;
}

export interface ReportGroup extends ReportMeasures {
  /** Valor de la dimensión (vacío = sin dato). */
  readonly key: string;
  readonly label: string;
}

/** Una cubeta de tiempo. `empty` = ningún viaje de cualquier estado (relleno con ceros); `partial` = recortada al periodo pedido. */
export interface ReportRow extends ReportMeasures {
  readonly key: string;
  readonly label: string;
  readonly start: string;
  readonly end: string;
  readonly partial: boolean;
  readonly empty: boolean;
  readonly groups: readonly ReportGroup[] | null;
}

export interface ReportPeriods {
  readonly granularity: Granularity;
  readonly groupBy: ReportGroupBy | null;
  /** `derived`: el servidor lo calculó (del primer al último viaje con fecha) porque no se pidió. */
  readonly period: { readonly from: string | null; readonly to: string | null; readonly derived: boolean };
  /** Declaración de alcance y unidad que escribe el servidor. */
  readonly scope: string;
  readonly methodology: MethodologyRef;
  readonly rows: readonly ReportRow[];
  readonly totals: ReportMeasures;
  /** Viajes que suman y no tienen fecha: no pertenecen a ningún periodo. */
  readonly undated: { readonly trips: number; readonly kgCo2: number } | null;
}

/** Lo que se pide (listado y descarga comparten parámetros). Sin `period` el servidor lo deriva. */
export interface ReportQuery {
  readonly granularity: Granularity;
  readonly period?: PeriodRange;
  readonly groupBy?: ReportGroupBy;
  readonly fuel?: string;
  readonly vehicleConfiguration?: string;
  readonly plate?: string;
  readonly importFileId?: string;
}

/** Archivo descargado; `fileName` es `null` si el navegador no pudo leer `Content-Disposition`. */
export interface ReportFile {
  readonly blob: Blob;
  readonly fileName: string | null;
}
