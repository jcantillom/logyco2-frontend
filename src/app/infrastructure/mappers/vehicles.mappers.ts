import { GhgScope } from '../../domain/models/ghg-scope';
import { VehicleProvider } from '../../domain/models/vehicle-providers';
import {
  NewVehicle,
  ProviderStatus,
  Vehicle,
  VehicleChange,
  VehicleChanges,
  VehicleDetail,
  VehicleHistoryEntry,
  VehicleOwnership,
  VehicleStatus,
  VehicleSummary,
} from '../../domain/models/vehicles';
import {
  VehicleChangeDto,
  VehicleCreateDto,
  VehicleDetailDto,
  VehicleDto,
  VehicleHistoryEntryDto,
  VehiclePatchDto,
  VehicleProviderDto,
  VehicleSummaryDto,
} from '../dto/vehicles.dto';
import { toVehicleEfficiency } from './vehicle-efficiency.mappers';

const OWNERSHIPS: readonly VehicleOwnership[] = ['UNKNOWN', 'OWN', 'CONTRACTED', 'THIRD_PARTY', 'SUBCONTRACTED'];

const SCOPES: readonly GhgScope[] = ['SCOPE_1', 'SCOPE_3_CAT4', 'UNCLASSIFIED'];
const PROVIDER_STATUSES: readonly ProviderStatus[] = ['REGISTERED_LINKED', 'REGISTERED_NOT_LINKED', 'EXTERNAL_COUNTERPART', 'UNKNOWN_PROVIDER'];

const known = <T extends string>(options: readonly T[], value: string, fallback: T): T => options.find((option) => option === value) ?? fallback;

/** Cuerpo JSON solo con los campos informados (el servidor distingue «no enviado» de «vacío»); un `null` explícito se conserva porque limpia el dato. */
const defined = <T extends object>(body: T): T => Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined)) as T;

/** Valor de un campo en el historial: siempre texto o `null`, venga como venga del servidor. */
const text = (value: unknown): string | null => (value === null || value === undefined || value === '' ? null : String(value));

/** La propiedad nunca se infiere: un valor fuera del catálogo se trata como «sin declarar». */
const ownership = (value: string): VehicleOwnership => known(OWNERSHIPS, value, 'UNKNOWN');

/** Un estado desconocido se trata como el más restrictivo (inactivo), nunca como activo. */
const vehicleStatus = (value: string): VehicleStatus => (value === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE');

/** El alcance nunca se supone: uno que el cliente no conoce (o ausente) es «sin clasificar», jamás propio. */
const ghgScope = (value: string | undefined): GhgScope => known(SCOPES, value ?? '', 'UNCLASSIFIED');

/** Sin proveedor no hay estado; con proveedor, uno desconocido se trata como «no reconocido» (el más conservador). */
const providerStatus = (value: string | null | undefined): ProviderStatus | null => (value === null || value === undefined ? null : known(PROVIDER_STATUSES, value, 'UNKNOWN_PROVIDER'));

export function toVehicle(dto: VehicleDto): Vehicle {
  return {
    id: dto.id,
    plate: dto.plate,
    plateOriginal: dto.plate_original,
    country: dto.country,
    configurationCode: dto.configuration_code,
    configurationRecognized: dto.configuration_recognized,
    vehicleType: dto.vehicle_type,
    fuelType: dto.fuel_type,
    modelYear: dto.model_year,
    technology: dto.technology,
    technologyOriginal: dto.technology_original ?? null,
    capacityTons: dto.capacity_tons,
    ownership: ownership(dto.ownership),
    ghgScope: ghgScope(dto.ghg_scope),
    providerTaxId: dto.provider_tax_id ?? null,
    providerName: dto.provider_name ?? null,
    providerStatus: providerStatus(dto.provider_status),
    status: vehicleStatus(dto.status),
    // Un origen que el cliente no conoce se muestra como registro manual, el de siempre.
    source: dto.source === 'IMPORT' ? 'IMPORT' : 'MANUAL',
    createdAt: dto.created_at,
    efficiency: toVehicleEfficiency(dto.efficiency),
  };
}

const toChange = (dto: VehicleChangeDto): VehicleChange => ({ field: dto.field, before: text(dto.before), after: text(dto.after) });

const toHistoryEntry = (dto: VehicleHistoryEntryDto): VehicleHistoryEntry => ({
  id: dto.id,
  event: dto.event,
  at: dto.at,
  actorName: dto.actor_name,
  changes: dto.changes.map(toChange),
});

export function toVehicleDetail(dto: VehicleDetailDto): VehicleDetail {
  return { ...toVehicle(dto), history: dto.history.map(toHistoryEntry) };
}

export const toVehicleSummary = (dto: VehicleSummaryDto): VehicleSummary => ({
  registered: dto.registered,
  inactive: dto.inactive,
});

/** La placa se envía tal como se escribió (recortada): el servidor la normaliza y valida. */
export function vehicleBody(vehicle: NewVehicle): VehicleCreateDto {
  return defined({
    plate: vehicle.plate.trim(),
    country: vehicle.country,
    configuration_code: vehicle.configurationCode,
    vehicle_type: vehicle.vehicleType,
    fuel_type: vehicle.fuelType,
    model_year: vehicle.modelYear,
    technology: vehicle.technology,
    capacity_tons: vehicle.capacityTons,
    ownership: vehicle.ownership,
    provider_tax_id: vehicle.providerTaxId,
    provider_name: vehicle.providerName,
  });
}

export function vehiclePatchBody(changes: VehicleChanges): VehiclePatchDto {
  return defined({
    configuration_code: changes.configurationCode,
    vehicle_type: changes.vehicleType,
    fuel_type: changes.fuelType,
    model_year: changes.modelYear,
    technology: changes.technology,
    capacity_tons: changes.capacityTons,
    ownership: changes.ownership,
    provider_tax_id: changes.providerTaxId,
    provider_name: changes.providerName,
    status: changes.status,
    confirm_structural: changes.confirmStructural,
  });
}

export const toVehicleProvider = (dto: VehicleProviderDto): VehicleProvider => ({
  taxId: dto.provider_tax_id ?? null,
  taxIdNormalized: dto.provider_tax_id_normalized ?? null,
  name: dto.provider_name ?? null,
  vehicles: dto.vehicles,
  activeVehicles: dto.active_vehicles,
  status: providerStatus(dto.provider_status) ?? 'UNKNOWN_PROVIDER',
  kgCo2: dto.kg_co2 ?? null,
  trips: dto.trips ?? null,
});
