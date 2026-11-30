import { AppliedFactor, AppliedFactors, DistanceBasis, IntensityIndicator, IntensityReport } from '../../domain/models/my-emissions';
import { toScopeBreakdown } from './scope.mappers';
import { AppliedFactorDto, AppliedFactorsDto, IntensityDto, IntensityIndicatorDto } from '../dto/my-emissions.dto';

/** `DECLARED` / `COMPUTED` tal cual; cualquier otro valor (o su ausencia, en respuestas anteriores) queda sin clasificar. */
const toBasis = (basis: string | null | undefined): DistanceBasis => (basis === 'DECLARED' || basis === 'COMPUTED' ? basis : 'UNKNOWN');

const toIndicator = (dto: IntensityIndicatorDto): IntensityIndicator => ({
  value: dto.value ?? null,
  unit: dto.unit,
  qualifyingTrips: dto.qualifying_trips ?? 0,
  qualifyingTripsPct: dto.qualifying_trips_pct ?? null,
  qualifyingKgCo2: dto.qualifying_kg_co2 ?? 0,
  qualifyingKgPct: dto.qualifying_kg_pct ?? null,
  reason: dto.reason ?? null,
});

export const toIntensityReport = (dto: IntensityDto): IntensityReport => ({
  period: { from: dto.period?.from ?? null, to: dto.period?.to ?? null },
  unit: dto.unit,
  methodologyVersion: dto.methodology_version ?? '',
  totals: {
    kgCo2: dto.totals.kg_co2,
    tCo2: dto.totals.t_co2,
    trips: dto.totals.trips,
    distanceKm: dto.totals.distance_km ?? 0,
    tripsWithDistance: dto.totals.trips_with_distance ?? 0,
    cargoT: dto.totals.cargo_t ?? 0,
    tripsWithCargo: dto.totals.trips_with_cargo ?? 0,
  },
  intensity: {
    perKm: toIndicator(dto.intensity.per_km),
    perTrip: toIndicator(dto.intensity.per_trip),
    perTonneKm: toIndicator(dto.intensity.per_tonne_km),
    definitions: dto.intensity.definitions ?? {},
  },
  byFuel: (dto.by_fuel ?? []).map((f) => ({ fuelCode: f.fuel_code, name: f.name, kgCo2: f.kg_co2, pct: f.pct ?? null, trips: f.trips ?? 0, distanceKm: f.distance_km ?? 0, kgPerKm: f.kg_per_km ?? null })),
  byConfiguration: (dto.by_configuration ?? []).map((c) => ({
    configurationCode: c.configuration_code ?? null,
    name: c.name,
    shortName: c.short_name ?? null,
    kgCo2: c.kg_co2,
    pct: c.pct ?? null,
    trips: c.trips ?? 0,
    distanceKm: c.distance_km ?? 0,
    kgPerKm: c.kg_per_km ?? null,
  })),
  distanceSources: (dto.distance_sources ?? []).map((s) => ({ source: s.source, label: s.label ?? s.source, basis: toBasis(s.basis), trips: s.trips ?? 0, distanceKm: s.distance_km ?? 0, pct: s.pct ?? null })),
  comparison: {
    available: dto.comparison?.available === true,
    reason: dto.comparison?.reason ?? null,
    previousPeriod: dto.comparison?.previous_period ?? null,
    previousKgPerKm: dto.comparison?.previous_kg_per_km ?? null,
    deltaAbs: dto.comparison?.delta_abs ?? null,
    deltaPct: dto.comparison?.delta_pct ?? null,
    previousCoveragePct: dto.comparison?.previous_qualifying_trips_pct ?? null,
  },
  byScope: toScopeBreakdown(dto.by_scope),
});

const toAppliedFactor = (dto: AppliedFactorDto): AppliedFactor => ({
  fuelCode: dto.fuel_code,
  fuelName: dto.fuel_name,
  value: dto.value,
  unit: dto.unit ?? null,
  unitLabel: dto.unit_label ?? null,
  sourceName: dto.source_name ?? null,
  sourceDocument: dto.source_document ?? null,
  referenceYear: dto.reference_year ?? null,
  version: dto.version ?? null,
  table: dto.table ?? null,
  page: dto.page ?? null,
  sourceUrl: dto.source_url ?? null,
  validFrom: dto.valid_from ?? null,
  status: dto.status ?? null,
  statusLabel: dto.status_label ?? null,
  matched: dto.matched === true,
  trips: dto.trips ?? 0,
  tripsPct: dto.trips_pct ?? null,
  kgCo2: dto.kg_co2 ?? 0,
  kgPct: dto.kg_pct ?? null,
});

export const toAppliedFactors = (dto: AppliedFactorsDto): AppliedFactors => ({
  period: { from: dto.period?.from ?? null, to: dto.period?.to ?? null },
  totalTrips: dto.total_trips ?? 0,
  totalKgCo2: dto.total_kg_co2 ?? 0,
  scope: dto.scope ?? '',
  factors: (dto.factors ?? []).map(toAppliedFactor),
});
