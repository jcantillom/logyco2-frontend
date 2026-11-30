import { AnalysisFinding, AnalysisOptions, AnalysisRest, AnalysisRow, CompareMode, ContributorDimension, EmissionsAnalysis, FindingSeverity, MonthPoint } from '../../domain/models/emissions-analysis';
import { toScopeBreakdown } from './scope.mappers';
import { AnalysisDto, AnalysisOptionsDto, AnalysisRestDto, AnalysisRowDto, Dec, DecOrNull, MonthPointDto } from '../dto/emissions-analysis.dto';

/** Número del servidor: acepta número o cadena decimal; lo que no es un número finito es `null` (sin dato), nunca 0. */
export function num(value: DecOrNull): number | null {
  if (value === null || value === undefined || value === '') return null;

  const parsed = typeof value === 'number' ? value : Number(value);

  return Number.isFinite(parsed) ? parsed : null;
}

/** Como `num`, pero un valor ausente es 0 (solo para conteos y sumas donde 0 es un hecho). */
const n0 = (value: DecOrNull): number => num(value) ?? 0;

const MODES: readonly CompareMode[] = ['previous', 'none', 'year_ago', 'custom'];
const BY: readonly ContributorDimension[] = ['route', 'configuration', 'fuel'];
const SEVERITIES: readonly FindingSeverity[] = ['info', 'warning', 'critical'];

function toRow(dto: AnalysisRowDto): AnalysisRow {
  const route = dto.origin_code !== undefined && dto.destination_code !== undefined;

  return {
    key: dto.key ?? dto.fuel_code ?? (route ? `${dto.origin_code}-${dto.destination_code}` : (dto.configuration_code ?? (dto.is_other ? 'OTHERS' : 'NONE'))),
    name: dto.name,
    shortName: dto.short_name ?? null,
    kgCo2: n0(dto.kg_co2),
    sharePct: num(dto.share_pct),
    trips: n0(dto.trips),
    distanceKm: num(dto.distance_km),
    kgPerKm: num(dto.kg_per_km),
    comparisonKgCo2: num(dto.comparison_kg_co2),
    deltaKgCo2: num(dto.delta_kg_co2),
    deltaPct: num(dto.delta_pct),
    isOther: dto.is_other === true,
    code: dto.fuel_code ?? dto.configuration_code ?? null,
    originCode: dto.origin_code ?? null,
    destinationCode: dto.destination_code ?? null,
    intramunicipal: dto.intramunicipal === true,
  };
}

const toRest = (dto: AnalysisRestDto | null | undefined): AnalysisRest | null => (dto ? { count: n0(dto.routes ?? dto.count), kgCo2: n0(dto.kg_co2), sharePct: num(dto.share_pct), trips: n0(dto.trips) } : null);

const toPoint = (dto: MonthPointDto): MonthPoint => ({ month: dto.month, label: dto.label, kgCo2: n0(dto.kg_co2), trips: n0(dto.trips), distanceKm: num(dto.distance_km), partial: dto.partial === true });

export function toEmissionsAnalysis(dto: AnalysisDto): EmissionsAnalysis {
  const totals = dto.totals;
  const cmp = totals.comparison;
  const comparison = dto.comparison;
  const mode = MODES.find((m) => m === comparison?.mode) ?? 'previous';
  const by = BY.find((b) => b === dto.contributors?.by) ?? 'route';
  const coverage = dto.data_quality?.coverage;
  const groups = dto.data_quality?.origin_shares?.groups;
  const rows = (list: readonly AnalysisRowDto[] | undefined): readonly AnalysisRow[] => (list ?? []).map(toRow);

  return {
    filters: { fuelCode: dto.filters_applied?.fuel_code ?? null, fuelName: dto.filters_applied?.fuel_name ?? null, configurationCode: dto.filters_applied?.configuration_code ?? null, configurationName: dto.filters_applied?.configuration_name ?? null },
    period: { from: dto.period?.from ?? null, to: dto.period?.to ?? null },
    // Sin comparación disponible nada se compara: se descarta cualquier delta que llegara de más.
    comparison: { mode, period: comparison?.period ?? null, available: comparison?.available === true, reasonCode: comparison?.reason_code ?? null, reason: comparison?.reason ?? null },
    totals: {
      kgCo2: n0(totals.kg_co2),
      tCo2: num(totals.t_co2) ?? n0(totals.kg_co2) / 1000,
      trips: n0(totals.trips),
      distanceKm: num(totals.distance_km),
      tripsWithDistance: n0(totals.trips_with_distance),
      cargoT: num(totals.cargo_t),
      tripsWithCargo: n0(totals.trips_with_cargo),
      tonneKm: num(totals.tonne_km),
      tripsWithTonneKm: n0(totals.trips_with_tonne_km),
      intensity: { perKm: num(totals.intensity?.per_km), perTrip: num(totals.intensity?.per_trip), perTonneKm: num(totals.intensity?.per_tonne_km) },
      comparison: cmp
        ? { kgCo2: n0(cmp.kg_co2), trips: n0(cmp.trips), distanceKm: num(cmp.distance_km), perKm: num(cmp.per_km), deltaKgCo2: num(cmp.delta_kg_co2), deltaPct: num(cmp.delta_pct), deltaTripsPct: num(cmp.delta_trips_pct), deltaDistancePct: num(cmp.delta_distance_pct), deltaPerKmPct: num(cmp.delta_per_km_pct) }
        : null,
    },
    headline: {
      topFuel: dto.headline?.top_fuel ? toRow(dto.headline.top_fuel) : null,
      topRoute: dto.headline?.top_route ? toRow(dto.headline.top_route) : null,
      topConfiguration: dto.headline?.top_configuration ? toRow(dto.headline.top_configuration) : null,
    },
    byFuel: rows(dto.by_fuel),
    byConfiguration: rows(dto.by_configuration),
    byRoute: { rows: rows(dto.by_route?.rows), others: toRest(dto.by_route?.others), unassigned: toRest(dto.by_route?.unassigned), routesTotal: n0(dto.by_route?.routes_total) },
    contributors: { by, rows: rows(dto.contributors?.rows), others: toRest(dto.contributors?.others) },
    monthly: {
      points: (dto.monthly_series?.points ?? []).map(toPoint),
      comparisonPoints: dto.monthly_series?.comparison_points ? dto.monthly_series.comparison_points.map(toPoint) : null,
      comparisonPointsReason: dto.monthly_series?.comparison_points_reason ?? null,
      undated: dto.monthly_series?.undated ? { kgCo2: n0(dto.monthly_series.undated.kg_co2), trips: n0(dto.monthly_series.undated.trips) } : null,
    },
    quality: {
      coverage: {
        eligibleTrips: n0(coverage?.eligible_trips),
        calculatedTrips: n0(coverage?.calculated_trips),
        pendingTrips: n0(coverage?.pending_trips),
        blockedTrips: n0(coverage?.blocked_trips),
        completenessPct: num(coverage?.completeness_pct),
        openReasons: (coverage?.open_reasons ?? []).map((r) => ({ reason: r.reason, label: r.label ?? r.reason, trips: n0(r.trips) })),
        blindSpot: coverage?.blind_spot === true,
      },
      origin: {
        buckets: (dto.data_quality?.origin_shares?.buckets ?? []).map((b) => ({ key: b.key, label: b.label ?? b.key, kgCo2: n0(b.kg_co2), trips: n0(b.trips), sharePct: num(b.share_pct), tripsSharePct: num(b.trips_share_pct) })),
        measuredPct: num(groups?.measured_pct),
        declaredPct: num(groups?.declared_pct),
        estimatedPct: num(groups?.estimated_pct),
        verification: groups?.verification ?? 'Dato declarado por la empresa; no verificado por un tercero',
      },
      distanceBasis: (dto.data_quality?.distance_basis ?? []).map((d) => ({ basis: d.basis, label: d.label ?? d.basis, trips: n0(d.trips), distanceKm: n0(d.distance_km), sharePct: num(d.share_pct) })),
    },
    findings: (dto.findings ?? []).map(
      (f): AnalysisFinding => ({
        code: f.code,
        severity: SEVERITIES.find((s) => s === f.severity) ?? 'info',
        priority: n0(f.priority as Dec | undefined),
        titleKey: f.title_key ?? f.code,
        title: f.title,
        message: f.message,
        params: f.params ?? {},
        ctaKind: f.cta?.kind ?? '',
        ctaParams: f.cta?.params ?? {},
      }),
    ),
    methodology: {
      version: dto.methodology?.version ?? '',
      scope: dto.methodology?.scope ?? 'TTW: CO₂ en kg (no CO₂e)',
      unit: dto.methodology?.unit ?? 'kg CO₂',
      factorSources: (dto.methodology?.factor_sources ?? []).map((s) => ({ fuelCode: s.fuel_code, sourceName: s.source_name, sourceDocument: s.source_document ?? null, referenceYear: num(s.reference_year), trips: n0(s.trips), kgCo2: n0(s.kg_co2) })),
    },
    byScope: toScopeBreakdown(dto.by_scope),
  };
}

export const toAnalysisOptions = (dto: AnalysisOptionsDto): AnalysisOptions => ({
  dateRange: dto.date_range ? { from: dto.date_range.from, to: dto.date_range.to } : null,
  fuels: (dto.fuels ?? []).map((f) => ({ code: f.fuel_code, name: f.name, trips: n0(f.trips), kgCo2: n0(f.kg_co2) })),
  configurations: (dto.configurations ?? []).map((c) => ({ code: c.configuration_code ?? null, name: c.name, shortName: c.short_name ?? null, trips: n0(c.trips), kgCo2: n0(c.kg_co2) })),
});
