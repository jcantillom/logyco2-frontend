import { FrequentRouteDto, FrequentRoutesDto, RouteSuggestionDto } from '../app/infrastructure/dto/frequent-routes.dto';
import { BatchPreviewOutDto, BatchPreviewRowDto, BatchSaveOutDto, BatchSavedRowDto, ManualOptionsDto, ManualPlaceDto, ManualTemplateDto, ManualTripOutDto, ManualVehicleDto, RecentPlaceDto, ReplaceOutDto, RepeatedDataDto, TripPreviewDto, VoidOutDto } from '../app/infrastructure/dto/manual-trips.dto';
import { ORG_ENVIA } from './builders';
import { tripDetailDto } from './operations';

/** Base de las rutas de Operaciones de la empresa de pruebas (sin query). */
export const OPS = `http://api.test/api/v1/organizations/${ORG_ENVIA.id}/operations`;
export const MANUAL_URLS = {
  options: `${OPS}/manual/options`,
  vehicles: `${OPS}/manual/vehicles`,
  places: `${OPS}/manual/places`,
  recentPlaces: `${OPS}/manual/places/recent`,
  preview: `${OPS}/trips/preview`,
  register: `${OPS}/trips`,
  voidOf: (id: string): string => `${OPS}/trips/${id}/void`,
  template: (id: string): string => `${OPS}/manual/trips/${id}/template`,
  replaceOf: (id: string): string => `${OPS}/trips/${id}/replace`,
  batch: `${OPS}/trips/batch`,
  batchPreview: `${OPS}/trips/batch/preview`,
  routes: `${OPS}/routes`,
  routeSuggestions: `${OPS}/routes/suggestions`,
  routeOf: (id: string): string => `${OPS}/routes/${id}`,
} as const;

export const manualOptionsDto = (overrides: Partial<ManualOptionsDto> = {}): ManualOptionsDto => ({
  dates: { min: '2000-01-01', max: '2026-11-25' },
  fuels: [
    { value: 'DIESEL', label: 'Diésel', has_factor: true, consumption_units: [{ value: 'gal', label: 'Galones (gal)' }, { value: 'l', label: 'Litros (l)' }], efficiency_units: [{ value: 'km/gal', label: 'km/gal' }, { value: 'km/l', label: 'km/l' }] },
    { value: 'GASOLINE', label: 'Gasolina', has_factor: true, consumption_units: [{ value: 'gal', label: 'Galones (gal)' }], efficiency_units: [{ value: 'km/gal', label: 'km/gal' }] },
    { value: 'ELECTRIC', label: 'Eléctrico', has_factor: false, consumption_units: [{ value: 'kwh', label: 'kWh' }], efficiency_units: [{ value: 'km/kwh', label: 'km/kWh' }] },
  ],
  ...overrides,
});

export const manualVehicleDto = (overrides: Partial<ManualVehicleDto> = {}): ManualVehicleDto => ({
  plate: 'ABC123',
  configuration: 'C3S3',
  vehicle_type: 'Tractocamión',
  fuel_type: 'DIESEL',
  fuel_label: 'Diésel',
  status: 'ACTIVE',
  last_efficiency: { value: '8.5000', unit: 'km/gal', trip_date: '2026-11-12' },
  ...overrides,
});

export const manualPlaceDto = (overrides: Partial<ManualPlaceDto> = {}): ManualPlaceDto => ({ code: '05001', municipality: 'Medellín', department: 'Antioquia', label: 'Medellín, Antioquia', ...overrides });

export const manualTemplateDto = (overrides: Partial<ManualTemplateDto> = {}): ManualTemplateDto => ({
  mode: 'duplicate',
  source_trip_id: 'trip-1',
  source_trip_ref: 'M-000123',
  plate: 'ABC123',
  plate_registered: true,
  origin: { code: '05001', label: 'Medellín, Antioquia' },
  destination: { code: '11001', label: 'Bogotá D.C., Bogotá D.C.' },
  fuel_type: 'DIESEL',
  consumption_unit: 'gal',
  efficiency_unit: 'km/gal',
  ...overrides,
});

/** Un viaje manual con su detalle: `identity.source = MANUAL` y anulable. */
export const manualTripDetailDto = (overrides: Parameters<typeof tripDetailDto>[0] = {}): ReturnType<typeof tripDetailDto> => {
  const base = tripDetailDto();

  return tripDetailDto({
    identity: { ...base.identity, id: 'trip-m1', trip_id: 'M-000123', file_name: 'Registros manuales', source: 'MANUAL', registered_by_name: 'Laura Gómez' },
    voidable: true,
    void_blocked_reason: null,
    ...overrides,
  });
};

export const manualTripOutDto = (overrides: Partial<ManualTripOutDto> = {}): ManualTripOutDto => ({
  created: true,
  trip: manualTripDetailDto(),
  result: { status: 'CALCULATED', reason: null, reason_label: null, method_label: 'Estimado', kg_co2: '128.4000', counted: true, counted_note: null, completable: false, missing_fields: [] },
  ...overrides,
});

export const repeatedDataDto = (overrides: Partial<RepeatedDataDto> = {}): RepeatedDataDto => ({
  candidates: [
    {
      id: 'trip-9',
      trip_id: 'M-000099',
      trip_date: '2026-11-20',
      plate: 'ABC123',
      origin: { code: '05001', label: 'MEDELLÍN, ANTIOQUIA' },
      destination: { code: '11001', label: 'BOGOTÁ D.C., BOGOTÁ D.C.' },
      status: 'CALCULATED',
      state_label: 'Calculado',
      source: 'MANUAL',
      kg_co2: '100.0000',
    },
  ],
  ...overrides,
});

export const voidOutDto = (overrides: Partial<VoidOutDto> = {}): VoidOutDto => ({
  already_voided: false,
  trip: manualTripDetailDto({ state_label: 'Anulado', voidable: false, dedup: { status: 'VOIDED', status_label: 'Anulado', rule: 'VOID', rule_label: 'Anulado por la empresa', resolved_by_name: 'Laura Gómez', resolved_at: '2026-11-24T10:00:00Z', duplicate_of: null } }),
  effect: { counted_before: true, counted_after: false, kg_co2_removed: '100.0000' },
  ...overrides,
});

export const recentPlaceDto = (overrides: Partial<RecentPlaceDto> = {}): RecentPlaceDto => ({ ...manualPlaceDto({ code: '76892', municipality: 'Yumbo', department: 'Valle del Cauca', label: 'Yumbo, Valle del Cauca' }), uses: 14, last_used: '2026-11-20', ...overrides });

/** El último viaje calculado de la placa, tal como lo manda `GET manual/vehicles`. */
export const lastTripDto = (): NonNullable<ManualVehicleDto['last_trip']> => ({
  trip_date: '2026-03-15',
  origin: { code: '76892', label: 'Yumbo, Valle del Cauca' },
  destination: { code: '76147', label: 'Cartago, Valle del Cauca' },
  cargo_ton: '28.000',
  distance_km: '218.0',
  kg_co2: '128.4000',
});

/** Una vista previa calculada (consumo real no, rendimiento declarado del vehículo y ruta). */
export const tripPreviewDto = (overrides: Partial<TripPreviewDto> = {}): TripPreviewDto => ({
  result: { status: 'CALCULATED', reason: null, reason_label: null, method_label: 'Rendimiento declarado', kg_co2: '128.4000', counted: true, counted_note: null, completable: false, missing_fields: [] },
  distance: { km: '218.0', source: 'ROUTE', source_label: 'Por ruta', route_cached: true },
  efficiency: { value: '6.9', unit: 'km/gal', origin: 'DECLARED', label: 'Declarado para el vehículo' },
  quality: { code: 'MEDIUM', level: 'Media', reasons: ['Rendimiento declarado del vehículo', 'Distancia por ruta'] },
  missing: [],
  repeat_candidates: [],
  factor: { value: '10.15', unit: 'kg CO₂/gal', fuel_code: 'DIESEL', source_name: 'UPME', source_document: 'Factores de emisión de combustibles', reference_year: 2016 },
  pending_route: false,
  ...overrides,
});

const CALCULATED_RESULT = { status: 'CALCULATED', reason: null, reason_label: null, method_label: 'Estimado', kg_co2: '128.4000', counted: true, counted_note: null, completable: false, missing_fields: [] } as const;

/** La respuesta de `POST /trips/{id}/replace`: el corregido (`M-000013`) reemplaza al original (`M-000011`, anulado). */
export const replaceOutDto = (overrides: Partial<ReplaceOutDto> = {}): ReplaceOutDto => {
  const base = manualTripDetailDto();

  return {
    created: true,
    trip: manualTripDetailDto({ identity: { ...base.identity, id: 'trip-m3', trip_id: 'M-000013', supersedes: { id: 'trip-m1', trip_id: 'M-000011' } } }),
    result: { ...CALCULATED_RESULT, kg_co2: '98.1000' },
    voided: manualTripDetailDto({ identity: { ...base.identity, trip_id: 'M-000011', superseded_by: { id: 'trip-m3', trip_id: 'M-000013' } }, voidable: false }),
    effect: { kg_before: '128.4000', kg_after: '98.1000' },
    route: null,
    ...overrides,
  };
};

/** Una fila guardada de `POST /trips/batch`. */
export const batchSavedRowDto = (index: number, clientRef: string, overrides: Partial<BatchSavedRowDto> = {}): BatchSavedRowDto => ({
  index,
  client_ref: clientRef,
  status: 'CREATED',
  trip_id: `trip-b${index}`,
  trip_ref: `M-0000${index + 20}`,
  replayed: false,
  result: CALCULATED_RESULT,
  error_code: null,
  error_message: null,
  errors: [],
  repeat_candidates: [],
  route: null,
  ...overrides,
});

export const batchSaveOutDto = (rows: BatchSavedRowDto[], overrides: Partial<BatchSaveOutDto['summary']> = {}): BatchSaveOutDto => ({
  rows,
  summary: {
    total: rows.length,
    created: rows.filter((row) => row.status === 'CREATED').length,
    replayed: rows.filter((row) => row.replayed).length,
    repeated: rows.filter((row) => row.status === 'REPEATED').length,
    rejected: rows.filter((row) => row.status === 'REJECTED').length,
    kg_co2: '128.4000',
    ...overrides,
  },
});

/** Una fila de `POST /trips/batch/preview`. */
export const batchPreviewRowDto = (index: number, clientRef: string, overrides: Partial<BatchPreviewRowDto> = {}): BatchPreviewRowDto => ({
  index,
  client_ref: clientRef,
  status: 'CREATED',
  result: CALCULATED_RESULT,
  preview: tripPreviewDto(),
  repeated_in_batch_with: null,
  error_code: null,
  error_message: null,
  errors: [],
  repeat_candidates: [],
  route: null,
  ...overrides,
});

export const batchPreviewOutDto = (rows: BatchPreviewRowDto[], overrides: Partial<BatchPreviewOutDto['summary']> = {}): BatchPreviewOutDto => ({
  rows,
  summary: {
    total: rows.length,
    ready: rows.filter((row) => row.status === 'CREATED').length,
    repeated: rows.filter((row) => row.status === 'REPEATED').length,
    rejected: rows.filter((row) => row.status === 'REJECTED').length,
    kg_co2: '128.4000',
    ...overrides,
  },
});

export const frequentRouteDto = (overrides: Partial<FrequentRouteDto> = {}): FrequentRouteDto => ({
  id: 'route-1',
  name: 'Bogotá → Medellín',
  origin: { code: '11001', label: 'Bogotá D.C., Bogotá D.C.' },
  destination: { code: '05001', label: 'Medellín, Antioquia' },
  declared_km: null,
  distance_source: null,
  favourite: false,
  uses_count: 5,
  last_used_at: '2026-11-20T10:00:00Z',
  ...overrides,
});

export const frequentRoutesDto = (items: FrequentRouteDto[] = [frequentRouteDto()], overrides: Partial<FrequentRoutesDto> = {}): FrequentRoutesDto => ({ items, total: items.length, max_routes: 200, ...overrides });

export const routeSuggestionDto = (overrides: Partial<RouteSuggestionDto> = {}): RouteSuggestionDto => ({
  origin: { code: '76892', label: 'Yumbo, Valle del Cauca' },
  destination: { code: '76147', label: 'Cartago, Valle del Cauca' },
  uses: 9,
  last_used: '2026-11-18',
  ...overrides,
});
