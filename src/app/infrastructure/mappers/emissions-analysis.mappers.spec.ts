import { analysisDto, emptyAnalysisDto, optionsDto } from '../../../testing/emissions-analysis';
import { AnalysisDto } from '../dto/emissions-analysis.dto';
import { num, toAnalysisOptions, toEmissionsAnalysis } from './emissions-analysis.mappers';

describe('emissions-analysis mappers', () => {
  describe('num', () => {
    it('acepta número y cadena decimal; lo ausente o no numérico es null, nunca 0', () => {
      expect(num(12.5)).toBe(12.5);
      expect(num('12.50')).toBe(12.5);
      expect(num('0')).toBe(0);
      expect(num(null)).toBeNull();
      expect(num(undefined)).toBeNull();
      expect(num('')).toBeNull();
      expect(num('abc')).toBeNull();
      expect(num(Number.NaN)).toBeNull();
    });
  });

  it('mapea totales, titulares, bloques y calidad de una respuesta completa', () => {
    const a = toEmissionsAnalysis(analysisDto());

    expect([a.totals.kgCo2, a.totals.tCo2, a.totals.trips, a.totals.distanceKm]).toEqual([3448900, 3448.9, 1200, 2874083.3]);
    expect(a.totals.comparison?.deltaPct).toBe(5.6);
    expect([a.headline.topFuel?.name, a.headline.topRoute?.name, a.headline.topConfiguration?.shortName]).toEqual(['Diésel', 'Bogotá, D.C. – Medellín', 'Tractocamión C3S3']);
    expect(a.headline.topRoute?.key).toBe('11001-05001');
    expect(a.byFuel.map((f) => f.key)).toEqual(['DIESEL_B2', 'NATURAL_GAS']);
    expect(a.byConfiguration.at(-1)).toEqual(jasmine.objectContaining({ isOther: true, name: 'Otras', key: 'OTHERS' }));
    expect(a.byRoute.rows[4].intramunicipal).toBeTrue();
    expect(a.byRoute.others).toEqual({ count: 30, kgCo2: 1800000, sharePct: 52.2, trips: 600 });
    expect(a.byRoute.unassigned?.trips).toBe(120);
    expect(a.contributors.by).toBe('route');
    expect(a.contributors.others?.count).toBe(31);
    expect(a.monthly.points.length).toBe(3);
    expect(a.monthly.comparisonPoints?.length).toBe(3);
    expect([a.quality.coverage.completenessPct, a.quality.coverage.blindSpot, a.quality.origin.estimatedPct]).toEqual([96, true, 97.1]);
    expect(a.comparison).toEqual({ mode: 'previous', period: { from: '2024-10-03', to: '2024-12-31' }, available: true, reasonCode: null, reason: null });
    expect(a.methodology.factorSources[0]).toEqual(jasmine.objectContaining({ sourceName: 'UPME', referenceYear: 2024 }));
  });

  it('acepta decimales como cadena en todos los bloques', () => {
    const base = analysisDto();
    const str = toEmissionsAnalysis({
      ...base,
      totals: { ...base.totals, kg_co2: '3448900.00', t_co2: '3448.90', distance_km: '2874083.30', comparison: { ...base.totals.comparison!, kg_co2: '3266000.00', delta_pct: '5.6' } },
      by_fuel: [{ fuel_code: 'DIESEL_B2', name: 'Diésel', kg_co2: '2847300.00', share_pct: '82.6', trips: '1000', distance_km: '2400000', kg_per_km: '1.19', comparison_kg_co2: '2716000', delta_kg_co2: '131300', delta_pct: '4.8' }],
      monthly_series: { points: [{ month: '2025-01', label: 'ene 2025', kg_co2: '1102400.00', trips: '400', distance_km: '900000.0' }] },
    });

    expect(str.totals.kgCo2).toBe(3448900);
    expect(str.totals.distanceKm).toBe(2874083.3);
    expect(str.totals.comparison?.deltaPct).toBe(5.6);
    expect([str.byFuel[0].kgCo2, str.byFuel[0].sharePct, str.byFuel[0].deltaPct]).toEqual([2847300, 82.6, 4.8]);
    expect(str.monthly.points[0]).toEqual(jasmine.objectContaining({ kgCo2: 1102400, trips: 400, distanceKm: 900000 }));
  });

  it('un valor sin dato queda en null (no en 0) y sin comparación no hay deltas', () => {
    const a = toEmissionsAnalysis(emptyAnalysisDto());

    expect([a.totals.distanceKm, a.totals.cargoT, a.totals.tonneKm, a.totals.intensity.perKm, a.totals.comparison]).toEqual([null, null, null, null, null]);
    expect(a.comparison).toEqual(jasmine.objectContaining({ available: false, reasonCode: 'NO_COMPARISON_DATA', period: null }));
    expect([a.headline.topFuel, a.headline.topRoute, a.headline.topConfiguration]).toEqual([null, null, null]);
    expect(a.monthly.comparisonPoints).toBeNull();
    expect(a.byRoute.others).toBeNull();
  });

  it('una fila nueva (sin base) conserva sus deltas en null y un mes sin distancia no cae a 0', () => {
    const a = toEmissionsAnalysis(analysisDto());

    expect([a.byFuel[1].comparisonKgCo2, a.byFuel[1].deltaKgCo2, a.byFuel[1].deltaPct]).toEqual([null, null, null]);

    const gap = toEmissionsAnalysis({ ...analysisDto(), monthly_series: { points: [{ month: '2025-01', label: 'ene 2025', kg_co2: 0, trips: 0, distance_km: null }], comparison_points: null, comparison_points_reason: 'Los periodos no alinean' } } as AnalysisDto);

    expect(gap.monthly.points[0]).toEqual(jasmine.objectContaining({ kgCo2: 0, distanceKm: null }));
    expect(gap.monthly.comparisonPointsReason).toBe('Los periodos no alinean');
  });

  it('modos y dimensiones desconocidos caen al valor por defecto; la severidad también', () => {
    const a = toEmissionsAnalysis({ ...analysisDto(), comparison: { mode: 'raro', available: false }, contributors: { by: 'vehiculo', rows: [] }, findings: [{ code: 'X', severity: 'grave', title: 't', message: 'm' }] } as AnalysisDto);

    expect([a.comparison.mode, a.contributors.by, a.findings[0].severity, a.findings[0].ctaKind]).toEqual(['previous', 'route', 'info', '']);
  });

  it('hallazgos: conserva prioridad, parámetros y la acción (tipo y parámetros)', () => {
    const f = toEmissionsAnalysis(analysisDto()).findings.find((x) => x.code === 'ROUTE_CONCENTRATION')!;

    expect(f).toEqual(jasmine.objectContaining({ severity: 'warning', priority: 1, ctaKind: 'route', ctaParams: { origin_code: '11001', destination_code: '05001' } }));
    expect(f.params['share_pct']).toBe(12);
  });

  it('opciones: combustibles, configuraciones (con y sin código) y rango de fechas', () => {
    const o = toAnalysisOptions(optionsDto());

    expect(o.dateRange).toEqual({ from: '2024-01-02', to: '2025-03-31' });
    expect(o.fuels.map((f) => f.code)).toEqual(['DIESEL_B2', 'NATURAL_GAS']);
    expect(o.configurations.map((c) => c.code)).toEqual(['C3S3', 'C2', null]);
    expect(toAnalysisOptions({}).fuels).toEqual([]);
    expect(toAnalysisOptions({ date_range: null }).dateRange).toBeNull();
  });
});
