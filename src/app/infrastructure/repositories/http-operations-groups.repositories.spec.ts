import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ORG_ENVIA } from '../../../testing/builders';
import { COMPLETIONS_URL, groupsBody, municipalityApplyDto, municipalityGroupDto, municipalityPreviewDto, vehicleCompletionDto } from '../../../testing/operations';
import { provideTestApp } from '../../../testing/providers';
import { AppError } from '../../core/errors/app-error';
import { toAppError } from '../../core/errors/http-error-mapper';
import { OperationsRepository } from '../../domain/repositories/operations.repositories';

describe('HttpOperationsRepository: completar por grupo', () => {
  let http: HttpTestingController;
  let repository: OperationsRepository;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    http = TestBed.inject(HttpTestingController);
    repository = TestBed.inject(OperationsRepository);
  });
  afterEach(() => http.verify());

  it('GET .../completions/groups pide el tipo, la página, el tamaño y la carga, y entrega el dominio', () => {
    let total = 0;

    repository.completionGroups(ORG_ENVIA.id, { kind: 'municipality', page: 2, pageSize: 8, importFileId: 'f-1' }).subscribe((page) => (total = page.totals.municipality.groups));

    const request = http.expectOne((r) => r.url === `${COMPLETIONS_URL}/groups`);

    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('kind')).toBe('municipality');
    expect(request.request.params.get('page')).toBe('2');
    expect(request.request.params.get('page_size')).toBe('8');
    expect(request.request.params.get('import_file_id')).toBe('f-1');
    request.flush(groupsBody([municipalityGroupDto('13001')]));
    expect(total).toBe(20);
  });

  it('sin carga elegida no se envía import_file_id', () => {
    repository.completionGroups(ORG_ENVIA.id, { kind: 'vehicle', page: 1, pageSize: 8, importFileId: null }).subscribe();

    const request = http.expectOne((r) => r.url === `${COMPLETIONS_URL}/groups`);

    expect(request.request.params.has('import_file_id')).toBeFalse();
    request.flush(groupsBody([], { kind: 'vehicle' }));
  });

  it('POST .../municipality-distance/preview envía lo escrito y entrega la vista previa', () => {
    let kg = 0;

    repository.previewMunicipalityDistance(ORG_ENVIA.id, { importFileId: null, items: [{ municipalityCode: '00001', distanceKm: '12.5' }] }).subscribe((p) => (kg = p.totals.expectedKgCo2));

    const request = http.expectOne(`${COMPLETIONS_URL}/municipality-distance/preview`);

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ municipalities: [{ municipality_code: '00001', distance_km: '12.5' }] });
    request.flush({ data: municipalityPreviewDto() });
    expect(kg).toBe(81250);
  });

  it('POST .../municipality-distance/apply envía lo revisado más el token', () => {
    let applied = 0;

    repository.applyMunicipalityDistance(ORG_ENVIA.id, { importFileId: 'f-1', items: [{ municipalityCode: '00001', distanceKm: '12.5' }] }, 'tok-1').subscribe((r) => (applied = r.applied));

    const request = http.expectOne(`${COMPLETIONS_URL}/municipality-distance/apply`);

    expect(request.request.body).toEqual({ municipalities: [{ municipality_code: '00001', distance_km: '12.5' }], import_file_id: 'f-1', token: 'tok-1' });
    request.flush({ data: municipalityApplyDto() });
    expect(applied).toBe(100);
  });

  it('POST .../completions/vehicle envía el vehículo, el dato elegido y confirm_structural', () => {
    let changed = false;

    repository.completeVehicle(ORG_ENVIA.id, { vehicleId: 'v1', fuelType: 'DIESEL', configurationCode: null, confirmStructural: false }).subscribe((r) => (changed = r.changed));

    const request = http.expectOne(`${COMPLETIONS_URL}/vehicle`);

    expect(request.request.body).toEqual({ vehicle_id: 'v1', fuel_type: 'DIESEL', confirm_structural: false });
    request.flush({ data: vehicleCompletionDto() });
    expect(changed).toBeTrue();
  });

  it('un 422 INVALID_FIELD_VALUE conserva la fila (municipalities.N.distance_km) en los detalles', () => {
    let failure: AppError | null = null;

    repository.previewMunicipalityDistance(ORG_ENVIA.id, { importFileId: null, items: [{ municipalityCode: '00001', distanceKm: '900' }] }).subscribe({ error: (e: unknown) => (failure = toAppError(e)) });
    http.expectOne(`${COMPLETIONS_URL}/municipality-distance/preview`).flush({ error: { code: 'INVALID_FIELD_VALUE', message: 'x', details: [{ field: 'municipalities.0.distance_km', message: 'Debe ser mayor que 0 y hasta 500', type: 'value_error' }] } }, { status: 422, statusText: 'Unprocessable' });

    expect(failure!.code).toBe('INVALID_FIELD_VALUE');
    expect(failure!.details[0].field).toBe('municipalities.0.distance_km');
  });
});
