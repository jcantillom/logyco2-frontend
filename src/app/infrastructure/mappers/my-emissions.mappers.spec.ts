import { appliedFactorDto, appliedFactorsDto, indicatorDto, intensityDto } from '../../../testing/my-emissions';
import { toAppliedFactors, toIntensityReport } from './my-emissions.mappers';

describe('my-emissions mappers', () => {
  it('la intensidad pasa a camelCase con totales, indicadores, desgloses, fuentes de distancia y comparación', () => {
    const r = toIntensityReport(intensityDto());

    expect(r.totals).toEqual({ kgCo2: 5250, tCo2: 5.25, trips: 10, distanceKm: 3888.5, tripsWithDistance: 9, cargoT: 74.25, tripsWithCargo: 6 });
    expect(r.intensity.perKm).toEqual({ value: 1.2345, unit: 'kg CO₂/km', qualifyingTrips: 9, qualifyingTripsPct: 90, qualifyingKgCo2: 4800, qualifyingKgPct: 91.5, reason: null });
    expect(r.intensity.definitions['per_km']).toContain('Σ kg CO₂');
    expect(r.byFuel[0]).toEqual({ fuelCode: 'DIESEL_B2', name: 'Diésel', kgCo2: 4200, pct: 80, trips: 8, distanceKm: 3000, kgPerKm: 1.4 });
    expect(r.byConfiguration.at(-1)).toEqual(jasmine.objectContaining({ configurationCode: null, name: 'Sin configuración', shortName: null }));
    expect(r.distanceSources.map((s) => s.source)).toEqual(['FILE', 'USER', 'ODOMETER', 'USER_AVERAGE', 'ROUTE']);
    expect(r.distanceSources.map((s) => s.basis)).toEqual(['DECLARED', 'DECLARED', 'DECLARED', 'DECLARED', 'COMPUTED']);
    expect(r.comparison).toEqual({ available: true, reason: null, previousPeriod: { from: '2025-01-01', to: '2025-12-31' }, previousKgPerKm: 1.3, deltaAbs: -0.0655, deltaPct: -5, previousCoveragePct: null });
  });

  it('un indicador sin valor conserva el motivo del servidor y no inventa cifras', () => {
    const none = indicatorDto({ value: null, qualifying_trips: 0, qualifying_trips_pct: 0, qualifying_kg_co2: 0, qualifying_kg_pct: 0, reason: 'Ningún viaje del periodo tiene distancia válida.' });
    const r = toIntensityReport(intensityDto({ intensity: { ...intensityDto().intensity, per_km: none } }));

    expect(r.intensity.perKm.value).toBeNull();
    expect(r.intensity.perKm.reason).toBe('Ningún viaje del periodo tiene distancia válida.');
  });

  it('un servidor que omite campos opcionales no rompe: definiciones vacías y cobertura previa nula', () => {
    const dto = intensityDto();
    const sparse = toIntensityReport({ ...dto, intensity: { per_km: dto.intensity.per_km, per_trip: dto.intensity.per_trip, per_tonne_km: dto.intensity.per_tonne_km }, comparison: { available: false, reason: 'No comparable.', previous_period: null, previous_kg_per_km: null, delta_abs: null, delta_pct: null } });

    expect(sparse.intensity.definitions).toEqual({});
    expect(sparse.comparison.previousCoveragePct).toBeNull();
  });

  it('los factores aplicados conservan el valor exacto como texto y los campos sin cruzar en null', () => {
    const r = toAppliedFactors(appliedFactorsDto());

    expect(r.totalTrips).toBe(10);
    expect(r.scope).toBe('TTW: CO₂ en kg (no CO₂e)');
    expect(r.factors[0].value).toBe('10.1800');
    expect(r.factors[0]).toEqual(jasmine.objectContaining({ fuelName: 'Diésel', unitLabel: 'kg CO₂/gal', version: 'FECOC-2016-v1', table: 'Tabla 6', page: '41', status: 'ACTIVE', statusLabel: 'Vigente', matched: true }));

    const unmatched = r.factors[2];

    expect([unmatched.matched, unmatched.version, unmatched.table, unmatched.page, unmatched.status, unmatched.statusLabel]).toEqual([false, null, null, null, null, null]);
  });

  it('una fuente de distancia sin `basis` (o con un valor desconocido) queda UNKNOWN y GPS/ESTIMATED se conservan tal cual', () => {
    const r = toIntensityReport({
      ...intensityDto(),
      distance_sources: [
        { source: 'GPS', label: 'Distancia medida por GPS', basis: 'COMPUTED', trips: 1, distance_km: 10, pct: 50 },
        { source: 'ESTIMATED', label: 'Distancia estimada', basis: 'ALGO_NUEVO', trips: 1, distance_km: 10, pct: 50 },
        { source: 'FILE', label: 'Del archivo', trips: 1, distance_km: 10, pct: null },
      ],
    });

    expect(r.distanceSources.map((s) => [s.source, s.basis])).toEqual([['GPS', 'COMPUTED'], ['ESTIMATED', 'UNKNOWN'], ['FILE', 'UNKNOWN']]);
  });

  it('un factor con campos ausentes se mapea con null, nunca con valores inventados', () => {
    const bare = { ...appliedFactorDto(), source_name: undefined, source_document: undefined, reference_year: undefined, version: undefined, status_label: undefined, matched: false } as never;
    const r = toAppliedFactors({ ...appliedFactorsDto(), factors: [bare] });

    expect([r.factors[0].sourceName, r.factors[0].sourceDocument, r.factors[0].referenceYear, r.factors[0].version, r.factors[0].statusLabel]).toEqual([null, null, null, null, null]);
  });
});
