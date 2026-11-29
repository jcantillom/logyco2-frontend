import { groupsBody, municipalityApplyDto, municipalityGroupDto, municipalityPreviewDto, vehicleCompletionDto, vehicleGroupDto } from '../../../testing/operations';
import { toCompletionGroupsPage, toMunicipalityApplyResult, toMunicipalityDistanceBody, toMunicipalityPreview, toVehicleCompletionBody, toVehicleCompletionResult } from './operations.mappers';

describe('operations mappers: completar por grupo', () => {
  it('un grupo de municipio trae su código (de la clave), los topes numéricos del servidor y nunca un km propuesto', () => {
    const page = toCompletionGroupsPage(groupsBody([municipalityGroupDto('13001')]));
    const group = page.items[0];

    expect(group.kind).toBe('municipality');
    expect(group.municipalityCode).toBe('13001');
    expect(group.reason).toBe('DISTANCE_REQUIRED_INTRAMUNICIPAL');
    expect(group.reasonLabel).toBe('Falta la distancia del viaje (mismo municipio)');
    expect(group.suggestedAction).toBe('DECLARE_DISTANCE_BY_MUNICIPALITY');
    expect(group.form).toEqual(jasmine.objectContaining({ unit: 'km', minExclusive: 0, max: 500, vehicleId: null }));
    expect(Object.keys(group.form)).not.toContain('distanceKm');
    expect(page.totals.municipality).toEqual({ groups: 20, trips: 600 });
    expect(page.ungrouped).toEqual({ MISSING_DISTANCE_WITH_ROUTE: 12, DISTANCE_REQUIRED_INTRAMUNICIPAL: 3 });
    expect(page.totalPages).toBe(3);
  });

  it('un grupo de vehículo conserva la acción sugerida y lo que falta; una acción desconocida queda en null', () => {
    const page = toCompletionGroupsPage(groupsBody([vehicleGroupDto('ABC123', 'SET_VEHICLE_FUEL'), vehicleGroupDto('XYZ987', 'ALGO_NUEVO')], { kind: 'vehicle' }));

    expect(page.items[0]).toEqual(jasmine.objectContaining({ kind: 'vehicle', municipalityCode: null, suggestedAction: 'SET_VEHICLE_FUEL' }));
    expect(page.items[0].form).toEqual(jasmine.objectContaining({ vehicleId: 'veh-ABC123', missing: ['fuel_type'], configurationCode: 'C2' }));
    expect(page.items[1].suggestedAction).toBeNull();
  });

  it('el cuerpo de la revisión lleva solo municipio y km (y la carga si hay), sin token', () => {
    expect(toMunicipalityDistanceBody({ importFileId: null, items: [{ municipalityCode: '13001', distanceKm: '12.5' }] })).toEqual({ municipalities: [{ municipality_code: '13001', distance_km: '12.5' }] });
    expect(toMunicipalityDistanceBody({ importFileId: 'f-1', items: [] })).toEqual({ municipalities: [], import_file_id: 'f-1' });
  });

  it('la vista previa y el resultado pasan los decimales de texto a número', () => {
    const preview = toMunicipalityPreview(municipalityPreviewDto());

    expect(preview.token).toBe('tok-1');
    expect(preview.perMunicipality[0]).toEqual(jasmine.objectContaining({ municipalityCode: '00001', distanceKm: 12.5, wouldCalculate: 90, wouldRemainPending: 10 }));
    expect(preview.totals.expectedKgCo2).toBe(81250);

    const result = toMunicipalityApplyResult(municipalityApplyDto());

    expect(result).toEqual(jasmine.objectContaining({ applied: 100, nowCalculated: 90, stillPending: 10, held: 0, alreadyCompleted: 0 }));
    expect(result.perMunicipality[0].municipalityCode).toBe('00001');
  });

  it('la acción de vehículo envía solo lo elegido y la confirmación; el resultado trae la estimación posible', () => {
    expect(toVehicleCompletionBody({ vehicleId: 'v1', fuelType: 'DIESEL', configurationCode: null, confirmStructural: false })).toEqual({ vehicle_id: 'v1', fuel_type: 'DIESEL', confirm_structural: false });
    expect(toVehicleCompletionBody({ vehicleId: 'v1', fuelType: null, configurationCode: 'C3', confirmStructural: true })).toEqual({ vehicle_id: 'v1', configuration_code: 'C3', confirm_structural: true });
    expect(toVehicleCompletionResult(vehicleCompletionDto({ estimation: { mode: 'ASK', applied: 0, can_estimate: true } })).estimation).toEqual({ mode: 'ASK', applied: 0, canEstimate: true });
    expect(toVehicleCompletionResult(vehicleCompletionDto({ estimation: null })).estimation).toBeNull();
  });
});
