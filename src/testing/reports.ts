import { ReportGroupDto, ReportMeasuresDto, ReportPeriodsDto, ReportRowDto } from '../app/infrastructure/dto/reports.dto';
import { ORG_ENVIA } from './builders';

/** URL del listado de «Reportes» de la empresa de pruebas (sin query). */
export const REPORTS_URL = `http://api.test/api/v1/organizations/${ORG_ENVIA.id}/reports/periods`;
export const REPORTS_DOWNLOAD_URL = `${REPORTS_URL}/download`;

const ORIGINS = [
  { key: 'REAL_CONSUMPTION', label: 'Consumo real' },
  { key: 'DECLARED_EFFICIENCY', label: 'Rendimiento declarado' },
  { key: 'MEASURED_EFFICIENCY', label: 'Rendimiento medido' },
  { key: 'REFERENCE_ESTIMATE', label: 'Estimado por referencia' },
] as const;

/** Medidas de un cubo con viajes; `overrides` cambia lo que cada prueba necesita. */
export const measuresDto = (overrides: Partial<ReportMeasuresDto> = {}): ReportMeasuresDto => ({
  kg_co2: 1500.25,
  t_co2: 1.50025,
  trips: 10,
  t_co2_per_trip: 0.150025,
  distance_km: 4200.5,
  trips_with_distance: 9,
  cargo_t: 180,
  trips_with_cargo: 8,
  kg_co2_per_tkm: 0.0612,
  tkm_trips: 8,
  by_origin: ORIGINS.map((o, i) => ({ ...o, kg_co2: [900, 300, 200, 100.25][i], trips: [6, 2, 1, 1][i], pct: [60, 20, 13.3, 6.7][i] })),
  coverage: { calculated_trips: 10, pending_trips: 2, blocked_trips: 1, eligible_trips: 13, coverage_pct: 76.9, held_trips: 1, duplicate_trips: 0, voided_trips: 1 },
  ...overrides,
});

/** Medidas de un cubo sin viajes (relleno con ceros): intensidades nulas y cobertura nula. */
export const emptyMeasuresDto = (): ReportMeasuresDto =>
  measuresDto({
    kg_co2: 0, t_co2: 0, trips: 0, t_co2_per_trip: null, distance_km: 0, trips_with_distance: 0, cargo_t: 0, trips_with_cargo: 0, kg_co2_per_tkm: null, tkm_trips: 0,
    by_origin: ORIGINS.map((o) => ({ ...o, kg_co2: 0, trips: 0, pct: null })),
    coverage: { calculated_trips: 0, pending_trips: 0, blocked_trips: 0, eligible_trips: 0, coverage_pct: null, held_trips: 0, duplicate_trips: 0, voided_trips: 0 },
  });

export const groupDto = (overrides: Partial<ReportGroupDto> = {}): ReportGroupDto => ({ key: 'DIESEL', label: 'Diésel', ...measuresDto(), ...overrides });

export const rowDto = (overrides: Partial<ReportRowDto> = {}): ReportRowDto => ({
  key: '2026-03', label: 'mar 2026', start: '2026-03-01', end: '2026-03-31', partial: false, empty: false, groups: null, ...measuresDto(), ...overrides,
});

export const emptyRowDto = (overrides: Partial<ReportRowDto> = {}): ReportRowDto => rowDto({ key: '2026-04', label: 'abr 2026', start: '2026-04-01', end: '2026-04-30', empty: true, ...emptyMeasuresDto(), ...overrides });

/** Respuesta del servidor: enero parcial, marzo con viajes y abril vacío (tres cubetas mensuales contiguas). */
export const reportPeriodsDto = (overrides: Partial<ReportPeriodsDto> = {}): ReportPeriodsDto => ({
  granularity: 'month',
  group_by: null,
  period: { from: '2026-01-15', to: '2026-04-30', derived: false },
  scope: 'CO₂ por combustión en el vehículo (TTW), en kilogramos de CO₂ (no CO₂e)',
  methodology: { id: 'LOGYCO2-TTW', version: '1.0.1', scope_label: 'TTW', unit: 'kg CO₂', has_estimates: true },
  rows: [
    rowDto({ key: '2026-01', label: 'ene 2026', start: '2026-01-15', end: '2026-01-31', partial: true, kg_co2: 500, t_co2: 0.5, trips: 4 }),
    rowDto({ kg_co2: 1000.25, t_co2: 1.00025, trips: 6 }),
    emptyRowDto(),
  ],
  totals: measuresDto({ kg_co2: 1500.25, t_co2: 1.50025, trips: 10 }),
  undated: null,
  ...overrides,
});
