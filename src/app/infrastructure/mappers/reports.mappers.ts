import { parseGranularity } from '../../domain/models/granularity';
import { ReportCoverage, ReportGroup, ReportGroupBy, ReportMeasures, ReportOriginShare, ReportPeriods, ReportRow } from '../../domain/models/reports';
import { toScopeBreakdown } from './scope.mappers';
import { ReportCoverageDto, ReportGroupDto, ReportMeasuresDto, ReportOriginShareDto, ReportPeriodsDto, ReportRowDto } from '../dto/reports.dto';

const toOrigin = (dto: ReportOriginShareDto): ReportOriginShare => ({ key: dto.key, label: dto.label, kgCo2: dto.kg_co2, trips: dto.trips, pct: dto.pct ?? null });

const toCoverage = (dto: ReportCoverageDto): ReportCoverage => ({
  calculatedTrips: dto.calculated_trips,
  pendingTrips: dto.pending_trips,
  blockedTrips: dto.blocked_trips,
  eligibleTrips: dto.eligible_trips,
  coveragePct: dto.coverage_pct ?? null,
  heldTrips: dto.held_trips,
  duplicateTrips: dto.duplicate_trips,
  voidedTrips: dto.voided_trips,
});

/** Las medidas son las mismas en fila, grupo y total: se traducen una sola vez. */
function toMeasures(dto: ReportMeasuresDto): ReportMeasures {
  return {
    kgCo2: dto.kg_co2,
    tCo2: dto.t_co2,
    trips: dto.trips,
    tCo2PerTrip: dto.t_co2_per_trip ?? null,
    distanceKm: dto.distance_km,
    tripsWithDistance: dto.trips_with_distance,
    cargoT: dto.cargo_t,
    tripsWithCargo: dto.trips_with_cargo,
    kgCo2PerTkm: dto.kg_co2_per_tkm ?? null,
    tkmTrips: dto.tkm_trips,
    byOrigin: (dto.by_origin ?? []).map(toOrigin),
    coverage: toCoverage(dto.coverage),
    byScope: toScopeBreakdown(dto.by_scope),
  };
}

const toGroup = (dto: ReportGroupDto): ReportGroup => ({ key: dto.key, label: dto.label, ...toMeasures(dto) });

const toRow = (dto: ReportRowDto): ReportRow => ({
  key: dto.key,
  label: dto.label,
  start: dto.start,
  end: dto.end,
  partial: dto.partial,
  empty: dto.empty,
  groups: dto.groups ? dto.groups.map(toGroup) : null,
  ...toMeasures(dto),
});

const GROUP_BYS: readonly string[] = ['fuel', 'vehicle_configuration'];

/** Listado del servidor al dominio: solo traduce nombres; ninguna cifra se recalcula ni se redondea aquí. */
export function toReportPeriods(dto: ReportPeriodsDto): ReportPeriods {
  return {
    granularity: parseGranularity(dto.granularity),
    groupBy: dto.group_by && GROUP_BYS.includes(dto.group_by) ? (dto.group_by as ReportGroupBy) : null,
    period: { from: dto.period?.from ?? null, to: dto.period?.to ?? null, derived: dto.period?.derived ?? false },
    scope: dto.scope,
    methodology: { id: dto.methodology.id, version: dto.methodology.version, scopeLabel: dto.methodology.scope_label, unit: dto.methodology.unit, hasEstimates: dto.methodology.has_estimates ?? false },
    rows: (dto.rows ?? []).map(toRow),
    totals: toMeasures(dto.totals),
    undated: dto.undated ? { trips: dto.undated.trips, kgCo2: dto.undated.kg_co2 } : null,
  };
}
