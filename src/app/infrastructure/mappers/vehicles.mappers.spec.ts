import { summaryDto, vehicleDetailDto, vehicleDto } from '../../../testing/vehicles';
import { toVehicle, toVehicleDetail, toVehicleProvider, toVehicleSummary, vehicleBody, vehiclePatchBody } from './vehicles.mappers';

describe('vehicles.mappers', () => {
  it('toVehicle pasa a camelCase y conserva la placa original y la normalizada', () => {
    expect(toVehicle(vehicleDto())).toEqual({
      id: 'veh-1', plate: 'ABC123', plateOriginal: 'abc 123', country: 'CO', configurationCode: 'C2', configurationRecognized: true, vehicleType: 'Camión',
      fuelType: 'DIESEL', modelYear: 2018, technology: null, technologyOriginal: null, capacityTons: 8, ownership: 'UNKNOWN', ghgScope: 'UNCLASSIFIED', providerTaxId: null, providerName: null, providerStatus: null, status: 'ACTIVE', source: 'MANUAL',
      createdAt: '2026-03-02T10:00:00Z', efficiency: null,
    });
  });

  it('la propiedad nunca se infiere: un valor desconocido queda «sin declarar» y un estado desconocido, inactivo', () => {
    const vehicle = toVehicle(vehicleDto({ ownership: 'ALGO_NUEVO', status: 'ALGO_NUEVO' }));

    expect(vehicle.ownership).toBe('UNKNOWN');
    expect(vehicle.status).toBe('INACTIVE');
    expect(toVehicle(vehicleDto({ ownership: 'OWN' }))).toEqual(jasmine.objectContaining({ ownership: 'OWN', source: 'MANUAL' }));
  });

  it('el alcance y el proveedor salen del servidor; un alcance o estado desconocido nunca se vuelve propio ni vinculado', () => {
    const third = toVehicle(vehicleDto({ ownership: 'THIRD_PARTY', ghg_scope: 'SCOPE_3_CAT4', provider_tax_id: '900.123.456', provider_name: 'Transportes Sur', provider_status: 'REGISTERED_NOT_LINKED' }));

    expect(third).toEqual(jasmine.objectContaining({ ghgScope: 'SCOPE_3_CAT4', providerTaxId: '900.123.456', providerName: 'Transportes Sur', providerStatus: 'REGISTERED_NOT_LINKED' }));
    expect(toVehicle(vehicleDto({ ghg_scope: 'SCOPE_9', provider_tax_id: '1', provider_status: 'NUEVO' }))).toEqual(jasmine.objectContaining({ ghgScope: 'UNCLASSIFIED', providerStatus: 'UNKNOWN_PROVIDER' }));
    // La consola de plataforma no trae el estado del proveedor: no se inventa.
    expect(toVehicle(vehicleDto({ provider_tax_id: '1', provider_name: 'X' })).providerStatus).toBeNull();
  });

  it('toVehicleProvider conserva kg y viajes nulos (no se piden o no hay dato) en lugar de 0', () => {
    const dto = { provider_tax_id: '900123456', provider_tax_id_normalized: '900123456', provider_name: null, vehicles: 3, active_vehicles: 2, provider_status: 'REGISTERED_LINKED', kg_co2: null, trips: null };

    expect(toVehicleProvider(dto)).toEqual({ taxId: '900123456', taxIdNormalized: '900123456', name: null, vehicles: 3, activeVehicles: 2, status: 'REGISTERED_LINKED', kgCo2: null, trips: null });
    expect(toVehicleProvider({ ...dto, kg_co2: 12.5, trips: 4, provider_status: 'OTRO' })).toEqual(jasmine.objectContaining({ kgCo2: 12.5, trips: 4, status: 'UNKNOWN_PROVIDER' }));
  });

  it('toVehicleDetail mapea el historial (valores a texto o null) y el actor', () => {
    const detail = toVehicleDetail(vehicleDetailDto({ history: [{ id: 'h', event: 'UPDATED', at: 'x', actor_name: null, changes: [{ field: 'model_year', before: 2017, after: null }] }] }));

    expect(detail.history).toEqual([{ id: 'h', event: 'UPDATED', at: 'x', actorName: null, changes: [{ field: 'model_year', before: '2017', after: null }]}]);
    expect('runs' in detail).toBeFalse();
  });

  it('toVehicleSummary entrega los conteos del servidor', () => {
    expect(toVehicleSummary(summaryDto)).toEqual({ registered: 12, inactive: 1 });
  });

  it('vehicleBody recorta la placa y omite lo que no se informó', () => {
    expect(vehicleBody({ plate: ' abc123 ', configurationCode: 'C2', modelYear: 2020 })).toEqual({ plate: 'abc123', configuration_code: 'C2', model_year: 2020 });
    expect('ownership' in vehicleBody({ plate: 'ABC123' })).toBeFalse();
    expect(vehicleBody({ plate: 'ABC123', ownership: 'CONTRACTED', providerTaxId: '900123456', providerName: 'Transportes Sur' })).toEqual({ plate: 'ABC123', ownership: 'CONTRACTED', provider_tax_id: '900123456', provider_name: 'Transportes Sur' });
    expect(vehicleBody({ plate: 'ABC123', country: 'EC' }).country).toBe('EC');
  });

  it('vehiclePatchBody envía solo los cambios y confirm_structural cuando se pide', () => {
    expect(vehiclePatchBody({ fuelType: 'DIESEL' })).toEqual({ fuel_type: 'DIESEL' });
    expect(vehiclePatchBody({ status: 'INACTIVE', ownership: 'OWN' })).toEqual({ status: 'INACTIVE', ownership: 'OWN' });
    // `null` explícito limpia el proveedor; ausente lo conserva.
    expect(vehiclePatchBody({ ownership: 'OWN', providerTaxId: null, providerName: null })).toEqual({ ownership: 'OWN', provider_tax_id: null, provider_name: null });
    expect('provider_tax_id' in vehiclePatchBody({ providerName: 'X' })).toBeFalse();
    expect(vehiclePatchBody({ configurationCode: 'C3', confirmStructural: true })).toEqual({ configuration_code: 'C3', confirm_structural: true });
  });
});
