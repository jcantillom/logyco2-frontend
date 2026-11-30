import { EmissionsAnalysis, AnalysisOptions } from '../app/domain/models/emissions-analysis';
import { AnalysisDto, AnalysisOptionsDto, AnalysisRowDto } from '../app/infrastructure/dto/emissions-analysis.dto';
import { toAnalysisOptions, toEmissionsAnalysis } from '../app/infrastructure/mappers/emissions-analysis.mappers';
import { ORG_ENVIA } from './builders';

export const ANALYSIS_URL = `http://api.test/api/v1/organizations/${ORG_ENVIA.id}/emissions/analysis`;
export const ANALYSIS_OPTIONS_URL = `${ANALYSIS_URL}/options`;

const row = (name: string, kg: number, share: number, extra: Partial<AnalysisRowDto> = {}): AnalysisRowDto => ({
  name,
  kg_co2: kg,
  share_pct: share,
  trips: Math.round(kg / 40),
  distance_km: kg / 1.2,
  kg_per_km: 1.2,
  comparison_kg_co2: Math.round(kg / 1.05),
  delta_kg_co2: kg - Math.round(kg / 1.05),
  delta_pct: 5,
  ...extra,
});

const route = (o: string, on: string, d: string, dn: string, kg: number, share: number, extra: Partial<AnalysisRowDto> = {}): AnalysisRowDto =>
  row(`${on} – ${dn}`, kg, share, { origin_code: o, origin_name: on, destination_code: d, destination_name: dn, intramunicipal: false, ...extra });

const month = (m: string, label: string, kg: number, km: number | null, extra: object = {}): object => ({ month: m, label, kg_co2: kg, trips: 400, distance_km: km, partial: false, ...extra });

/** Una respuesta completa y coherente (3.448.900 kg, comparación disponible, rendimiento 100 % de referencia) para probar cada bloque. */
export const analysisDto = (overrides: Partial<AnalysisDto> = {}): AnalysisDto =>
  ({
    filters_applied: { fuel_code: null, fuel_name: null, configuration_code: null, configuration_name: null, share_basis: 'FILTERED_TOTAL' },
    period: { from: '2025-01-01', to: '2025-03-31' },
    comparison: { mode: 'previous', period: { from: '2024-10-03', to: '2024-12-31' }, available: true, reason_code: null, reason: null },
    totals: {
      kg_co2: 3448900,
      t_co2: 3448.9,
      trips: 1200,
      distance_km: 2874083.3,
      trips_with_distance: 1100,
      cargo_t: 9000.5,
      trips_with_cargo: 900,
      tonne_km: 1000,
      trips_with_tonne_km: 800,
      intensity: { per_km: 1.2, per_trip: 2874.1, per_tonne_km: 0.05 },
      comparison: { kg_co2: 3266000, trips: 1150, distance_km: 2700000, per_km: 1.21, delta_kg_co2: 182900, delta_pct: 5.6, delta_trips_pct: 4.3, delta_distance_pct: 6.4, delta_per_km_pct: -0.8 },
    },
    headline: {
      top_fuel: { fuel_code: 'DIESEL_B2', name: 'Diésel', kg_co2: 2847300, share_pct: 82.6, trips: 1000, distance_km: 2400000, kg_per_km: 1.19, comparison_kg_co2: 2716000, delta_kg_co2: 131300, delta_pct: 4.8 },
      top_route: route('11001', 'Bogotá, D.C.', '05001', 'Medellín', 412500, 12, { delta_pct: 7.1 }),
      top_configuration: row('Tractocamión de tres ejes con semirremolque de tres ejes', 1203900, 35, { configuration_code: 'C3S3', short_name: 'Tractocamión C3S3', is_other: false, delta_pct: 5.2 }),
    },
    by_fuel: [
      { fuel_code: 'DIESEL_B2', name: 'Diésel', kg_co2: 2847300, share_pct: 82.6, trips: 1000, distance_km: 2400000, kg_per_km: 1.19, comparison_kg_co2: 2716000, delta_kg_co2: 131300, delta_pct: 4.8 },
      { fuel_code: 'NATURAL_GAS', name: 'Gas natural', kg_co2: 601600, share_pct: 17.4, trips: 200, distance_km: 474083.3, kg_per_km: 1.27, comparison_kg_co2: null, delta_kg_co2: null, delta_pct: null },
    ],
    by_configuration: [
      row('Tractocamión de tres ejes con semirremolque de tres ejes', 1203900, 35, { configuration_code: 'C3S3', short_name: 'Tractocamión C3S3', is_other: false }),
      row('Camión rígido de dos ejes', 794500, 23, { configuration_code: 'C2', short_name: 'Camión rígido C2', is_other: false }),
      row('Camión rígido de tres ejes', 621800, 18, { configuration_code: 'C3', short_name: null, is_other: false }),
      row('Tractocamión de dos ejes con semirremolque de dos ejes', 482900, 14, { configuration_code: 'C2S2', short_name: null, is_other: false }),
      row('Otras', 345800, 10, { configuration_code: null, short_name: null, is_other: true, delta_pct: null }),
    ],
    by_route: {
      rows: [
        route('11001', 'Bogotá, D.C.', '05001', 'Medellín', 412500, 12, { delta_pct: 7.1 }),
        route('05001', 'Medellín', '76001', 'Santiago de Cali', 318400, 9.2),
        route('11001', 'Bogotá, D.C.', '68001', 'Bucaramanga', 276700, 8),
        route('76001', 'Santiago de Cali', '13001', 'Cartagena de Indias', 198500, 5.8),
        route('11001', 'Bogotá, D.C.', '11001', 'Bogotá, D.C.', 176300, 5.1, { intramunicipal: true }),
      ],
      others: { routes: 30, kg_co2: 1800000, share_pct: 52.2, trips: 600 },
      unassigned: { kg_co2: 266500, share_pct: 7.7, trips: 120 },
      routes_total: 35,
    },
    contributors: {
      by: 'route',
      rows: [
        { key: '11001-05001', name: 'Bogotá, D.C. – Medellín', kg_co2: 412500, share_pct: 12, trips: 100, distance_km: 40000, kg_per_km: 1.1, comparison_kg_co2: 385000, delta_kg_co2: 27500, delta_pct: 7.1 },
        { key: '05001-76001', name: 'Medellín – Santiago de Cali', kg_co2: 318400, share_pct: 9.2, trips: 80, distance_km: 30000, kg_per_km: 1.2, comparison_kg_co2: null, delta_kg_co2: null, delta_pct: null },
        { key: '11001-68001', name: 'Bogotá, D.C. – Bucaramanga', kg_co2: 276700, share_pct: 8, trips: 70, distance_km: 20000, kg_per_km: 1.3, comparison_kg_co2: 270000, delta_kg_co2: 6700, delta_pct: 2.5 },
        { key: '76001-13001', name: 'Santiago de Cali – Cartagena de Indias', kg_co2: 198500, share_pct: 5.8, trips: 50, distance_km: 15000, kg_per_km: 1.3, comparison_kg_co2: 190000, delta_kg_co2: 8500, delta_pct: 4.5 },
        { key: '11001-11001', name: 'Bogotá, D.C. – Bogotá, D.C.', kg_co2: 176300, share_pct: 5.1, trips: 60, distance_km: 9000, kg_per_km: 1.4, comparison_kg_co2: 180000, delta_kg_co2: -3700, delta_pct: -2.1 },
      ],
      others: { count: 31, kg_co2: 2066500, share_pct: 59.9, trips: 840 },
    },
    monthly_series: {
      granularity: 'month',
      points: [month('2025-01', 'ene 2025', 1102400, 900000), month('2025-02', 'feb 2025', 1148700, 950000), month('2025-03', 'mar 2025', 1197800, 1000000, { partial: false })],
      comparison_points: [month('2024-10', 'oct 2024', 1050000, 850000), month('2024-11', 'nov 2024', 1090000, 880000), month('2024-12', 'dic 2024', 1126000, 920000)],
      comparison_points_reason: null,
      undated: null,
    },
    data_quality: {
      coverage: { eligible_trips: 1250, calculated_trips: 1200, pending_trips: 30, blocked_trips: 20, completeness_pct: 96, open_reasons: [{ reason: 'NO_VEHICLE', label: 'Sin vehículo', trips: 50 }], blind_spot: true },
      origin_shares: {
        basis: 'kg_co2',
        buckets: [
          { key: 'REAL_CONSUMPTION', label: 'Consumo real', kg_co2: 0, trips: 0, share_pct: 0, trips_share_pct: 0 },
          { key: 'MEASURED_EFFICIENCY', label: 'Rendimiento medido', kg_co2: 0, trips: 0, share_pct: 0, trips_share_pct: 0 },
          { key: 'DECLARED_EFFICIENCY', label: 'Rendimiento declarado', kg_co2: 100000, trips: 40, share_pct: 2.9, trips_share_pct: 3.3 },
          { key: 'REFERENCE_ESTIMATE', label: 'Estimado por referencia', kg_co2: 3348900, trips: 1160, share_pct: 97.1, trips_share_pct: 96.7 },
        ],
        groups: { measured_pct: 0, declared_pct: 2.9, estimated_pct: 97.1, verification: 'Dato declarado por la empresa; no verificado por un tercero' },
      },
      distance_basis: [
        { basis: 'DECLARED', label: 'Declarada', trips: 800, distance_km: 2000000, share_pct: 69.6 },
        { basis: 'COMPUTED', label: 'Calculada por rutas', trips: 300, distance_km: 874083.3, share_pct: 30.4 },
      ],
    },
    findings: [
      { code: 'DATA_COMPLETENESS', severity: 'warning', priority: 5, title_key: 'finding.data_completeness', title: 'Completa los viajes pendientes', message: 'Hay 50 viajes sin calcular (4,0 % de los elegibles).', params: { open_trips: 50 }, cta: { kind: 'loads', params: {} } },
      { code: 'ROUTE_CONCENTRATION', severity: 'warning', priority: 1, title_key: 'finding.route', title: 'Optimiza rutas de alto impacto', message: 'Bogotá – Medellín concentra el 12,0 % de las emisiones.', params: { share_pct: 12 }, cta: { kind: 'route', params: { origin_code: '11001', destination_code: '05001' } } },
      { code: 'CONFIGURATION_CONCENTRATION', severity: 'info', priority: 2, title_key: 'finding.config', title: 'Mejora la eficiencia de la flota', message: 'Tractocamión C3S3 aporta el 35,0 % de las emisiones.', params: {}, cta: { kind: 'configuration', params: { configuration_code: 'C3S3' } } },
      { code: 'REFERENCE_ESTIMATE', severity: 'warning', priority: 6, title_key: 'finding.estimate', title: 'Declara el rendimiento de tus vehículos', message: 'El 97,1 % de las emisiones usa rendimiento de referencia.', params: {}, cta: { kind: 'efficiency', params: {} } },
      { code: 'EXTRA', severity: 'info', priority: 9, title_key: 'finding.extra', title: 'Hallazgo extra', message: 'No debe verse: solo se muestran los primeros cuatro.', params: {}, cta: { kind: 'mystery', params: {} } },
    ],
    methodology: {
      version: '1.0.0',
      scope: 'TTW: CO₂ en kg (no CO₂e)',
      unit: 'kg CO₂',
      factor_sources: [{ fuel_code: 'DIESEL_B2', source_name: 'UPME', source_document: 'Factores de emisión de combustibles', reference_year: 2024, trips: 1000, kg_co2: 2847300 }],
    },
    ...overrides,
  }) as AnalysisDto;

export const buildAnalysis = (overrides: Partial<AnalysisDto> = {}): EmissionsAnalysis => toEmissionsAnalysis(analysisDto(overrides));

/** Respuesta sin viajes contabilizados: ceros reales de totales y ningún bloque con filas. */
export const emptyAnalysisDto = (): AnalysisDto =>
  analysisDto({
    totals: { kg_co2: 0, t_co2: 0, trips: 0, distance_km: null, trips_with_distance: 0, cargo_t: null, trips_with_cargo: 0, tonne_km: null, trips_with_tonne_km: 0, intensity: { per_km: null, per_trip: null, per_tonne_km: null }, comparison: null },
    comparison: { mode: 'previous', period: null, available: false, reason_code: 'NO_COMPARISON_DATA', reason: 'El periodo de comparación no tiene viajes contabilizados.' },
    headline: { top_fuel: null, top_route: null, top_configuration: null },
    by_fuel: [],
    by_configuration: [],
    by_route: { rows: [], others: null, unassigned: null, routes_total: 0 },
    contributors: { by: 'route', rows: [], others: null },
    monthly_series: { points: [], comparison_points: null, comparison_points_reason: null, undated: null },
    findings: [],
  } as Partial<AnalysisDto>);

export const optionsDto = (): AnalysisOptionsDto => ({
  date_range: { from: '2024-01-02', to: '2025-03-31' },
  fuels: [
    { fuel_code: 'DIESEL_B2', name: 'Diésel', trips: 1000, kg_co2: 2847300 },
    { fuel_code: 'NATURAL_GAS', name: 'Gas natural', trips: 200, kg_co2: 601600 },
  ],
  configurations: [
    { configuration_code: 'C3S3', name: 'Tractocamión de tres ejes con semirremolque de tres ejes', short_name: 'Tractocamión C3S3', trips: 600, kg_co2: 1203900 },
    { configuration_code: 'C2', name: 'Camión rígido de dos ejes', short_name: null, trips: 300, kg_co2: 794500 },
    { configuration_code: null, name: 'Sin configuración', short_name: null, trips: 10, kg_co2: 1000 },
  ],
});

export const buildOptions = (): AnalysisOptions => toAnalysisOptions(optionsDto());
