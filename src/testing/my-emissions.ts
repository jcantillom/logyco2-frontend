import { AppliedFactors, IntensityReport } from '../app/domain/models/my-emissions';
import { AppliedFactorDto, AppliedFactorsDto, IntensityDto, IntensityIndicatorDto } from '../app/infrastructure/dto/my-emissions.dto';
import { toAppliedFactors, toIntensityReport } from '../app/infrastructure/mappers/my-emissions.mappers';
import { ORG_ENVIA } from './builders';

export const INTENSITY_URL = `http://api.test/api/v1/organizations/${ORG_ENVIA.id}/emissions/intensity`;
export const APPLIED_FACTORS_URL = `http://api.test/api/v1/organizations/${ORG_ENVIA.id}/emissions/applied-factors`;

export const indicatorDto = (overrides: Partial<IntensityIndicatorDto> = {}): IntensityIndicatorDto => ({
  value: 1.2345,
  unit: 'kg CO₂/km',
  qualifying_trips: 9,
  qualifying_trips_pct: 90,
  qualifying_kg_co2: 4800,
  qualifying_kg_pct: 91.5,
  reason: null,
  ...overrides,
});

/** Intensidad de 10 viajes contabilizados (5.250 kg): 9 con distancia, 6 con carga; ocho configuraciones para probar el «6 + Otras». */
export const intensityDto = (overrides: Partial<IntensityDto> = {}): IntensityDto => ({
  period: { from: '2026-01-01', to: '2026-12-31' },
  unit: 'kg CO₂',
  methodology_version: '1.0.0',
  totals: { kg_co2: 5250, t_co2: 5.25, trips: 10, distance_km: 3888.5, trips_with_distance: 9, cargo_t: 74.25, trips_with_cargo: 6 },
  intensity: {
    per_km: indicatorDto(),
    per_trip: indicatorDto({ value: 525, unit: 'kg CO₂/viaje', qualifying_trips: 10, qualifying_trips_pct: 100, qualifying_kg_co2: 5250, qualifying_kg_pct: 100 }),
    per_tonne_km: indicatorDto({ value: 0.0321, unit: 'kg CO₂/t·km', qualifying_trips: 6, qualifying_trips_pct: 60, qualifying_kg_co2: 3000, qualifying_kg_pct: 57.1 }),
    definitions: { per_km: 'Σ kg CO₂ ÷ Σ km de los viajes con distancia válida.', per_trip: 'Σ kg CO₂ ÷ viajes contabilizados.', per_tonne_km: 'Σ kg CO₂ ÷ Σ (km × t) de los viajes con distancia y carga válidas.' },
  },
  by_fuel: [
    { fuel_code: 'DIESEL_B2', name: 'Diésel', kg_co2: 4200, pct: 80, trips: 8, distance_km: 3000, kg_per_km: 1.4 },
    { fuel_code: 'NATURAL_GAS', name: 'Gas natural', kg_co2: 1050, pct: 20, trips: 2, distance_km: 888.5, kg_per_km: 1.1817 },
  ],
  by_configuration: [
    { configuration_code: 'C3S3', name: 'Tractocamión de tres ejes con semirremolque de tres ejes', short_name: 'Tractocamión 3S3', kg_co2: 1500, pct: 28.6, trips: 2, distance_km: 1000, kg_per_km: 1.5 },
    { configuration_code: 'C2', name: 'Camión rígido de dos ejes. Camión sencillo.', short_name: 'Camión rígido', kg_co2: 1100, pct: 21, trips: 2, distance_km: 900, kg_per_km: 1.2222 },
    { configuration_code: 'C3', name: 'Camión rígido de tres ejes', short_name: null, kg_co2: 900, pct: 17.1, trips: 1, distance_km: 500, kg_per_km: 1.8 },
    { configuration_code: 'C2S2', name: 'Tractocamión de dos ejes con semirremolque de dos ejes', short_name: 'Tractocamión 2S2', kg_co2: 700, pct: 13.3, trips: 1, distance_km: 600, kg_per_km: 1.1667 },
    { configuration_code: 'C2S1', name: 'Tractocamión de dos ejes con semirremolque de un eje', short_name: null, kg_co2: 400, pct: 7.6, trips: 1, distance_km: 300, kg_per_km: 1.3333 },
    { configuration_code: 'C4', name: 'Camión rígido de cuatro ejes', short_name: null, kg_co2: 300, pct: 5.7, trips: 1, distance_km: 200, kg_per_km: 1.5 },
    { configuration_code: 'C2S3', name: 'Tractocamión de dos ejes con semirremolque de tres ejes', short_name: null, kg_co2: 200, pct: 3.8, trips: 1, distance_km: 150, kg_per_km: 1.3333 },
    { configuration_code: null, name: 'Sin configuración', short_name: null, kg_co2: 150, pct: 2.9, trips: 1, distance_km: 238.5, kg_per_km: 0.6289 },
  ],
  distance_sources: [
    { source: 'FILE', label: 'Del archivo', basis: 'DECLARED', trips: 3, distance_km: 2000, pct: 51.4 },
    { source: 'USER', label: 'Declarada por la empresa', basis: 'DECLARED', trips: 1, distance_km: 188.5, pct: 4.8 },
    { source: 'ODOMETER', label: 'Distancia declarada a partir del odómetro', basis: 'DECLARED', trips: 1, distance_km: 300, pct: 7.7 },
    { source: 'USER_AVERAGE', label: 'Promedio declarado por la empresa', basis: 'DECLARED', trips: 1, distance_km: 400, pct: 10.3 },
    { source: 'ROUTE', label: 'Calculada por ruta', basis: 'COMPUTED', trips: 3, distance_km: 1000, pct: 25.7 },
  ],
  comparison: { available: true, reason: null, previous_period: { from: '2025-01-01', to: '2025-12-31' }, previous_kg_per_km: 1.3, delta_abs: -0.0655, delta_pct: -5, previous_qualifying_trips_pct: null },
  ...overrides,
});

export const buildIntensity = (overrides: Partial<IntensityDto> = {}): IntensityReport => toIntensityReport(intensityDto(overrides));

export const appliedFactorDto = (overrides: Partial<AppliedFactorDto> = {}): AppliedFactorDto => ({
  fuel_code: 'DIESEL_B2',
  fuel_name: 'Diésel',
  value: '10.1800',
  unit: 'kg_CO2/gal',
  unit_label: 'kg CO₂/gal',
  source_name: 'FECOC 2016',
  source_document: 'FECOC 2016, tabla 6, p. 41',
  reference_year: 2016,
  version: 'FECOC-2016-v1',
  table: 'Tabla 6',
  page: '41',
  source_url: null,
  valid_from: '2016-01-01',
  status: 'ACTIVE',
  status_label: 'Vigente',
  matched: true,
  trips: 8,
  trips_pct: 80,
  kg_co2: 4200,
  kg_pct: 80,
  ...overrides,
});

export const appliedFactorsDto = (overrides: Partial<AppliedFactorsDto> = {}): AppliedFactorsDto => ({
  period: { from: '2026-01-01', to: '2026-12-31' },
  total_trips: 10,
  total_kg_co2: 5250,
  scope: 'TTW: CO₂ en kg (no CO₂e)',
  factors: [
    appliedFactorDto(),
    appliedFactorDto({ fuel_code: 'NATURAL_GAS', fuel_name: 'Gas natural', value: '1.9600', unit: 'kg_CO2/m3', unit_label: 'kg CO₂/m³', source_name: 'UPME', source_document: 'FECOC 2016, tabla 7, p. 42', version: 'FECOC-2016-v1', table: 'Tabla 7', page: '42', trips: 1, trips_pct: 10, kg_co2: 750, kg_pct: 14.3 }),
    appliedFactorDto({ fuel_code: 'DIESEL_B2', value: '10.0900', version: null, table: null, page: null, valid_from: null, status: null, status_label: null, matched: false, trips: 1, trips_pct: 10, kg_co2: 300, kg_pct: 5.7 }),
  ],
  ...overrides,
});

export const buildAppliedFactors = (overrides: Partial<AppliedFactorsDto> = {}): AppliedFactors => toAppliedFactors(appliedFactorsDto(overrides));
