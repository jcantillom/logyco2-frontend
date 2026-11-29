import { emptyRowDto, groupDto, reportPeriodsDto, rowDto } from '../../../testing/reports';
import { toReportPeriods } from './reports.mappers';

describe('reports.mappers', () => {
  it('toReportPeriods pasa de snake_case a camelCase sin recalcular ni redondear ninguna cifra', () => {
    const r = toReportPeriods(reportPeriodsDto());

    expect(r.granularity).toBe('month');
    expect(r.groupBy).toBeNull();
    expect(r.period).toEqual({ from: '2026-01-15', to: '2026-04-30', derived: false });
    expect(r.scope).toContain('no CO₂e');
    expect(r.methodology).toEqual({ id: 'LOGYCO2-TTW', version: '1.0.1', scopeLabel: 'TTW', unit: 'kg CO₂', hasEstimates: true });
    expect(r.rows.map((x) => [x.key, x.partial, x.empty])).toEqual([['2026-01', true, false], ['2026-03', false, false], ['2026-04', false, true]]);
    expect(r.rows[1].kgCo2).toBe(1000.25);
    expect(r.rows[1].tCo2).toBe(1.00025);
    expect(r.rows[1].byOrigin.map((o) => o.pct)).toEqual([60, 20, 13.3, 6.7]);
    expect(r.rows[1].coverage).toEqual({ calculatedTrips: 10, pendingTrips: 2, blockedTrips: 1, eligibleTrips: 13, coveragePct: 76.9, heldTrips: 1, duplicateTrips: 0, voidedTrips: 1 });
    expect(r.totals.trips).toBe(10);
    expect(r.undated).toBeNull();
  });

  it('un cubo vacío conserva intensidades y cobertura nulas (no se convierten en cero)', () => {
    const empty = toReportPeriods(reportPeriodsDto({ rows: [emptyRowDto()] })).rows[0];

    expect(empty.empty).toBeTrue();
    expect([empty.tCo2PerTrip, empty.kgCo2PerTkm, empty.coverage.coveragePct]).toEqual([null, null, null]);
    expect(empty.byOrigin.every((o) => o.pct === null)).toBeTrue();
  });

  it('con desglose traduce los grupos (en el orden del servidor) y `groupBy`; sin él, `groups` es null', () => {
    const r = toReportPeriods(reportPeriodsDto({ group_by: 'fuel', rows: [rowDto({ groups: [groupDto({ key: 'DIESEL', label: 'Diésel' }), groupDto({ key: '', label: 'Sin combustible' })] }), rowDto({ key: '2026-05' })] }));

    expect(r.groupBy).toBe('fuel');
    expect(r.rows[0].groups?.map((g) => [g.key, g.label])).toEqual([['DIESEL', 'Diésel'], ['', 'Sin combustible']]);
    expect(r.rows[1].groups).toBeNull();
  });

  it('los viajes sin fecha y un rango derivado llegan tal cual; un `group_by` o una granularidad desconocidos no pasan', () => {
    const r = toReportPeriods(reportPeriodsDto({ granularity: 'hostil', group_by: 'plate', period: { from: null, to: null, derived: true }, undated: { trips: 3, kg_co2: 12.5 } }));

    expect(r.undated).toEqual({ trips: 3, kgCo2: 12.5 });
    expect(r.period).toEqual({ from: null, to: null, derived: true });
    expect(r.groupBy).toBeNull();
    expect(r.granularity).toBe('month');
  });
});
