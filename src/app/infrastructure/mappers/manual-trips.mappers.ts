import { messageFor } from '../../core/errors/error-catalog';
import { BatchItem, BatchPreviewOutcome, BatchSaveOutcome, ManualFuel, ManualOptions, ManualPlace, ManualResult, ManualTemplate, ManualTripInput, ManualTripOutcome, ManualVehicle, NewManualVehicle, PreviewDistanceSource, RecentPlace, RepeatedTrip, ReplaceInput, ReplaceOutcome, UsedRoute, TripPreview, VoidInput, VoidOutcome } from '../../domain/models/manual-trips';
import { TripPlace, TripStatus } from '../../domain/models/operations';
import { BatchBodyDto, BatchPreviewOutDto, BatchPreviewRowDto, BatchSaveOutDto, BatchSavedRowDto, ManualOptionsDto, ManualPlaceDto, ManualResultDto, ManualTemplateDto, ManualTripBodyDto, ManualTripOutDto, ManualVehicleDto, QuickVehicleBodyDto, RecentPlaceDto, ReplaceBodyDto, ReplaceOutDto, RepeatedDataDto, TripPreviewDto, UsedRouteDto, VoidBodyDto, VoidOutDto } from '../dto/manual-trips.dto';
import { OperationPlaceDto } from '../dto/operations.dto';
import { toTripDetail } from './operations.mappers';
import { efficiencyBasis, efficiencyOrigin } from './vehicle-efficiency.mappers';

/** Un decimal que llega como texto («412.3»); vacío o no numérico es «sin dato», nunca 0. */
const decimal = (value: string | null | undefined): number | null => {
  if (value === null || value === undefined || value === '') return null;

  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : null;
};

const place = (dto: OperationPlaceDto): TripPlace => ({ code: dto.code ?? null, label: dto.label ?? null });

export const toManualOptions = (dto: ManualOptionsDto): ManualOptions => ({
  minDate: dto.dates.min,
  maxDate: dto.dates.max,
  fuels: dto.fuels.map(
    (fuel): ManualFuel => ({ value: fuel.value, label: fuel.label, hasFactor: fuel.has_factor, consumptionUnits: fuel.consumption_units, efficiencyUnits: fuel.efficiency_units }),
  ),
});

export const toManualVehicle = (dto: ManualVehicleDto): ManualVehicle => ({
  plate: dto.plate,
  configuration: dto.configuration ?? null,
  vehicleType: dto.vehicle_type ?? null,
  fuelType: dto.fuel_type ?? null,
  fuelLabel: dto.fuel_label ?? null,
  active: dto.status === 'ACTIVE',
  lastEfficiency: dto.last_efficiency ? { value: dto.last_efficiency.value, unit: dto.last_efficiency.unit, tripDate: dto.last_efficiency.trip_date ?? null } : null,
  capacityTons: decimal(dto.capacity_tons),
  lastTrip: dto.last_trip
    ? { tripDate: dto.last_trip.trip_date ?? null, origin: place(dto.last_trip.origin), destination: place(dto.last_trip.destination), cargoTon: decimal(dto.last_trip.cargo_ton), distanceKm: decimal(dto.last_trip.distance_km), kgCo2: decimal(dto.last_trip.kg_co2) }
    : null,
  vehicleEfficiency: dto.vehicle_efficiency
    ? { value: dto.vehicle_efficiency.value, unit: dto.vehicle_efficiency.unit, origin: efficiencyOrigin(dto.vehicle_efficiency.origin), basis: efficiencyBasis(dto.vehicle_efficiency.basis), declaredAt: dto.vehicle_efficiency.declared_at }
    : null,
});

export const toManualPlace = (dto: ManualPlaceDto): ManualPlace => ({ code: dto.code, label: dto.label });

export const toRecentPlace = (dto: RecentPlaceDto): RecentPlace => ({ code: dto.code, label: dto.label, uses: dto.uses, lastUsed: dto.last_used });

export const toQuickVehicleBody = (input: NewManualVehicle): QuickVehicleBodyDto => ({
  plate: input.plate,
  configuration_code: input.configurationCode,
  fuel_type: input.fuelType,
  ...(input.capacityTons ? { capacity_tons: input.capacityTons } : {}),
});

export const toManualTemplate = (dto: ManualTemplateDto): ManualTemplate => ({
  mode: dto.mode,
  sourceTripRef: dto.source_trip_ref ?? null,
  plate: dto.plate ?? null,
  plateRegistered: dto.plate_registered,
  origin: place(dto.origin),
  destination: place(dto.destination),
  fuelType: dto.fuel_type ?? null,
  consumptionUnit: dto.consumption_unit ?? null,
  efficiencyUnit: dto.efficiency_unit ?? null,
});

/** El cuerpo del registro: solo viaja lo escrito; el valor por ruta nunca (el servidor lo vuelve a resolver). */
export const toManualTripBody = (input: ManualTripInput): ManualTripBodyDto => ({
  trip_date: input.tripDate,
  plate: input.plate,
  ...(input.origin ? { origin: input.origin } : {}),
  ...(input.destination ? { destination: input.destination } : {}),
  ...(input.routeId ? { route_id: input.routeId } : {}),
  ...(input.distanceKm ? { distance_km: input.distanceKm, ...(input.distanceSource ? { distance_source: input.distanceSource } : {}) } : {}),
  ...(input.consumption ? { consumption: input.consumption.value, consumption_unit: input.consumption.unit } : {}),
  ...(input.efficiency ? { efficiency: input.efficiency.value, efficiency_unit: input.efficiency.unit } : {}),
  ...(input.fuelType ? { fuel_type: input.fuelType } : {}),
  ...(input.cargoTon ? { cargo_ton: input.cargoTon } : {}),
  ...(input.confirmDistinct ? { confirm_distinct: true } : {}),
});

const toManualResult = (dto: ManualResultDto): ManualResult => ({
  status: dto.status as TripStatus,
  reasonLabel: dto.reason_label ?? null,
  methodLabel: dto.method_label ?? null,
  kgCo2: decimal(dto.kg_co2),
  counted: dto.counted,
  countedNote: dto.counted_note ?? null,
  completable: dto.completable,
});

export const toManualTripOutcome = (dto: ManualTripOutDto): ManualTripOutcome => ({ created: dto.created, trip: toTripDetail(dto.trip), result: toManualResult(dto.result) });

const SOURCES: readonly PreviewDistanceSource[] = ['FILE', 'USER', 'ODOMETER', 'ROUTE', 'USER_AVERAGE'];

export const toTripPreview = (dto: TripPreviewDto): TripPreview => ({
  result: { ...toManualResult(dto.result), reason: dto.result.reason ?? null, missingFields: dto.result.missing_fields ?? [] },
  distance: {
    km: decimal(dto.distance.km),
    source: SOURCES.find((source) => source === dto.distance.source) ?? null,
    sourceLabel: dto.distance.source_label ?? null,
    routeCached: dto.distance.route_cached === true,
  },
  efficiency: { value: decimal(dto.efficiency.value), unit: dto.efficiency.unit ?? null, origin: dto.efficiency.origin ? efficiencyOrigin(dto.efficiency.origin) : null, label: dto.efficiency.label ?? null },
  quality: { code: dto.quality.code, level: dto.quality.level, reasons: dto.quality.reasons ?? [] },
  missing: dto.missing ?? [],
  repeatCandidates: toRepeatedTrips({ candidates: dto.repeat_candidates }),
  factor: dto.factor
    ? { value: decimal(dto.factor.value), unit: dto.factor.unit ?? null, fuelCode: dto.factor.fuel_code ?? null, sourceName: dto.factor.source_name ?? null, sourceDocument: dto.factor.source_document ?? null, referenceYear: dto.factor.reference_year ?? null }
    : null,
  pendingRoute: dto.pending_route === true,
});

export const toRepeatedTrips = (dto: RepeatedDataDto): readonly RepeatedTrip[] =>
  (dto.candidates ?? []).map((c) => ({
    id: c.id,
    tripId: c.trip_id ?? null,
    tripDate: c.trip_date ?? null,
    plate: c.plate ?? null,
    origin: place(c.origin),
    destination: place(c.destination),
    stateLabel: c.state_label,
    source: c.source === 'MANUAL' ? 'MANUAL' : 'FILE',
    kgCo2: decimal(c.kg_co2),
  }));

export const toVoidBody = (input: VoidInput): VoidBodyDto => ({
  ...(input.reason ? { reason: input.reason } : {}),
  ...(input.expectedVersion !== undefined ? { expected_version: input.expectedVersion } : {}),
});

export const toVoidOutcome = (dto: VoidOutDto): VoidOutcome => ({ alreadyVoided: dto.already_voided, trip: toTripDetail(dto.trip), kgCo2Removed: decimal(dto.effect.kg_co2_removed) });

const usedRoute = (dto: UsedRouteDto | null | undefined): UsedRoute | null => (dto ? { id: dto.id, name: dto.name, distanceApplied: dto.distance_applied === true } : null);

export const toReplaceBody = (input: ReplaceInput): ReplaceBodyDto => ({
  ...toManualTripBody(input.trip),
  ...(input.reason ? { reason: input.reason } : {}),
  ...(input.expectedVersion !== undefined ? { expected_version: input.expectedVersion } : {}),
});

export const toReplaceOutcome = (dto: ReplaceOutDto): ReplaceOutcome => ({
  created: dto.created,
  trip: toTripDetail(dto.trip),
  result: toManualResult(dto.result),
  voided: toTripDetail(dto.voided),
  effect: { kgBefore: decimal(dto.effect.kg_before), kgAfter: decimal(dto.effect.kg_after) },
  route: usedRoute(dto.route),
});

export const toBatchBody = (items: readonly BatchItem[]): BatchBodyDto => ({ items: items.map((item) => ({ ...toManualTripBody(item.trip), client_ref: item.clientRef })) });

const batchBase = (dto: BatchSavedRowDto | BatchPreviewRowDto) => ({
  index: dto.index,
  clientRef: dto.client_ref ?? null,
  status: dto.status === 'CREATED' ? ('CREATED' as const) : dto.status === 'REPEATED' ? ('REPEATED' as const) : ('REJECTED' as const),
  errorCode: dto.error_code ?? null,
  /** Siempre del catálogo (por código), nunca el texto del servidor. */
  errorMessage: dto.error_code ? messageFor(dto.error_code, 422) : null,
  errors: (dto.errors ?? []).map((issue) => ({ field: issue.field, message: issue.message })),
  repeatCandidates: toRepeatedTrips({ candidates: dto.repeat_candidates ?? [] }),
  route: usedRoute(dto.route),
  result: dto.result ? toManualResult(dto.result) : null,
});

export const toBatchSaveOutcome = (dto: BatchSaveOutDto): BatchSaveOutcome => ({
  rows: dto.rows.map((row) => ({ ...batchBase(row), tripId: row.trip_id ?? null, tripRef: row.trip_ref ?? null, replayed: row.replayed === true })),
  summary: { total: dto.summary.total, created: dto.summary.created, replayed: dto.summary.replayed, repeated: dto.summary.repeated, rejected: dto.summary.rejected, kgCo2: decimal(dto.summary.kg_co2) },
});

export const toBatchPreviewOutcome = (dto: BatchPreviewOutDto): BatchPreviewOutcome => ({
  rows: dto.rows.map((row) => ({ ...batchBase(row), preview: row.preview ? toTripPreview(row.preview) : null, repeatedInBatchWith: row.repeated_in_batch_with ?? null })),
  summary: { total: dto.summary.total, ready: dto.summary.ready, repeated: dto.summary.repeated, rejected: dto.summary.rejected, kgCo2: decimal(dto.summary.kg_co2) },
});
