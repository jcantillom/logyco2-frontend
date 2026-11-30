import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { pagedBody, summaryDto, vehicleDetailDto, vehicleDto, VEHICLES_ORG_URL } from '../../../testing/vehicles';
import { ORG_ENVIA } from '../../../testing/builders';
import { provideTestApp } from '../../../testing/providers';
import { toAppError } from '../../core/errors/http-error-mapper';
import { PlatformVehiclesRepository, VehiclesRepository } from '../../domain/repositories/vehicles.repositories';

const ORG = ORG_ENVIA.id;

describe('HttpVehiclesRepository', () => {
  let repo: VehiclesRepository;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    repo = TestBed.inject(VehiclesRepository);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('el origen IMPORT se conserva y uno desconocido se trata como registro manual', () => {
    const sources: string[] = [];
    repo.get(ORG, 'a').subscribe((v) => sources.push(v.source));
    repo.get(ORG, 'b').subscribe((v) => sources.push(v.source));

    http.expectOne(`${VEHICLES_ORG_URL}/vehicles/a`).flush({ data: vehicleDetailDto({ source: 'IMPORT' }) });
    http.expectOne(`${VEHICLES_ORG_URL}/vehicles/b`).flush({ data: vehicleDetailDto({ source: 'OTRO' }) });

    expect(sources).toEqual(['IMPORT', 'MANUAL']);
  });

  it('summary: GET con la empresa en la ruta', () => {
    let result: unknown;
    repo.summary(ORG).subscribe((v) => (result = v));

    const req = http.expectOne(`${VEHICLES_ORG_URL}/vehicles/summary`);
    expect(req.request.method).toBe('GET');
    req.flush({ data: summaryDto });

    expect(result).toEqual({ registered: 12, inactive: 1 });
  });

  it('list: envía página, tamaño y filtros; omite los vacíos y mapea la página', () => {
    let total = 0;
    repo.list(ORG, { page: 2, pageSize: 10 }, { search: ' abc ', status: 'ACTIVE', configuration: 'C2', fuel: '' }).subscribe((p) => (total = p.total));

    const req = http.expectOne((r) => r.url === `${VEHICLES_ORG_URL}/vehicles`);
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('page_size')).toBe('10');
    expect(req.request.params.get('search')).toBe('abc');
    expect(req.request.params.get('status')).toBe('ACTIVE');
    expect(req.request.params.get('configuration')).toBe('C2');
    expect(req.request.params.has('fuel')).toBeFalse();
    req.flush(pagedBody([vehicleDto()], 21, 10, 2));

    expect(total).toBe(21);
  });

  it('list: el filtro de propiedad viaja como ownership y el de plataforma no lo envía', () => {
    repo.list(ORG, { page: 1, pageSize: 10 }, { ownership: 'THIRD_PARTY' }).subscribe();

    const req = http.expectOne((r) => r.url === `${VEHICLES_ORG_URL}/vehicles`);
    expect(req.request.params.get('ownership')).toBe('THIRD_PARTY');
    req.flush(pagedBody([vehicleDto()]));

    TestBed.inject(PlatformVehiclesRepository).list(ORG, { page: 1, pageSize: 10 }, { ownership: 'OWN' }).subscribe();
    const platform = http.expectOne((r) => r.url.endsWith(`/platform/organizations/${ORG}/vehicles`));
    expect(platform.request.params.has('ownership')).toBeFalse();
    platform.flush(pagedBody([vehicleDto()]));
  });

  it('create y update: el proveedor viaja en el cuerpo y un null explícito lo limpia', () => {
    repo.create(ORG, { plate: 'ABC123', ownership: 'CONTRACTED', providerTaxId: '900123456', providerName: 'Transportes Sur' }).subscribe();
    const post = http.expectOne(`${VEHICLES_ORG_URL}/vehicles`);
    expect(post.request.body).toEqual({ plate: 'ABC123', ownership: 'CONTRACTED', provider_tax_id: '900123456', provider_name: 'Transportes Sur' });
    post.flush({ data: vehicleDto() });

    repo.update(ORG, 'veh-1', { ownership: 'OWN', providerTaxId: null, providerName: null }).subscribe();
    const patch = http.expectOne(`${VEHICLES_ORG_URL}/vehicles/veh-1`);
    expect(patch.request.method).toBe('PATCH');
    expect(patch.request.body).toEqual({ ownership: 'OWN', provider_tax_id: null, provider_name: null });
    patch.flush({ data: vehicleDto() });
  });

  it('create: un 422 del proveedor conserva su código estable', () => {
    let code = '';
    repo.create(ORG, { plate: 'ABC123', ownership: 'OWN', providerTaxId: '1' }).subscribe({ error: (e: unknown) => (code = toAppError(e).code) });

    http.expectOne(`${VEHICLES_ORG_URL}/vehicles`).flush({ error: { code: 'PROVIDER_REQUIRES_THIRD_PARTY_OWNERSHIP', details: [{ field: 'ownership' }] } }, { status: 422, statusText: 'x' });

    expect(code).toBe('PROVIDER_REQUIRES_THIRD_PARTY_OWNERSHIP');
  });

  it('providers: GET con periodo, include_emissions y paginación; sin periodo no envía from ni to', () => {
    let kg: number | null = -1;
    repo.providers(ORG, { page: 2, pageSize: 10 }, { period: { from: '2026-01-01', to: '2026-12-31' }, includeEmissions: true }).subscribe((p) => (kg = p.items[0].kgCo2));

    const req = http.expectOne((r) => r.url === `${VEHICLES_ORG_URL}/vehicles/providers`);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('from')).toBe('2026-01-01');
    expect(req.request.params.get('to')).toBe('2026-12-31');
    expect(req.request.params.get('include_emissions')).toBe('true');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('page_size')).toBe('10');
    req.flush(pagedBody([{ provider_tax_id: '9', provider_tax_id_normalized: '9', provider_name: 'A', vehicles: 1, active_vehicles: 1, provider_status: 'UNKNOWN_PROVIDER', kg_co2: 10.5, trips: 2 }], 11, 10, 2));
    expect(kg).toBe(10.5);

    repo.providers(ORG, { page: 1, pageSize: 10 }, { period: null, includeEmissions: false }).subscribe();
    const open = http.expectOne((r) => r.url === `${VEHICLES_ORG_URL}/vehicles/providers`);
    expect(open.request.params.has('from')).toBeFalse();
    expect(open.request.params.has('to')).toBeFalse();
    expect(open.request.params.has('include_emissions')).toBeFalse();
    open.flush(pagedBody([]));
  });

  it('get: detalle con historial y archivos', () => {
    let history = 0;
    repo.get(ORG, 'veh-1').subscribe((d) => (history = d.history.length));

    http.expectOne(`${VEHICLES_ORG_URL}/vehicles/veh-1`).flush({ data: vehicleDetailDto() });

    expect(history).toBe(2);
  });

  it('create: POST /vehicles con el cuerpo del contrato', () => {
    repo.create(ORG, { plate: ' abc123 ', configurationCode: 'C2', capacityTons: 8 }).subscribe();

    const req = http.expectOne(`${VEHICLES_ORG_URL}/vehicles`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ plate: 'abc123', configuration_code: 'C2', capacity_tons: 8 });
    req.flush({ data: vehicleDto() });
  });

  it('update: PATCH con confirm_structural', () => {
    repo.update(ORG, 'veh-1', { configurationCode: 'C3', confirmStructural: true }).subscribe();

    const req = http.expectOne(`${VEHICLES_ORG_URL}/vehicles/veh-1`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ configuration_code: 'C3', confirm_structural: true });
    req.flush({ data: vehicleDto() });
  });

  it('el identificador de la empresa se codifica en la ruta', () => {
    let registered = 0;
    repo.summary('a/b').subscribe((summary) => (registered = summary.registered));

    http.expectOne('http://api.test/api/v1/organizations/a%2Fb/vehicles/summary').flush({ data: summaryDto });
    expect(registered).toBe(12);
  });
});

describe('HttpPlatformVehiclesRepository', () => {
  let repo: PlatformVehiclesRepository;
  let http: HttpTestingController;
  const BASE = `http://api.test/api/v1/platform/organizations/${ORG}/vehicles`;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    repo = TestBed.inject(PlatformVehiclesRepository);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('summary: GET /platform/organizations/{id}/vehicles/summary', () => {
    let result: unknown;
    repo.summary(ORG).subscribe((v) => (result = v));

    const req = http.expectOne(`${BASE}/summary`);
    expect(req.request.method).toBe('GET');
    req.flush({ data: summaryDto });
    expect(result).toEqual({ registered: 12, inactive: 1 });
  });

  it('list: la empresa va en la ruta y se envían página, tamaño y filtros', () => {
    let total = 0;
    repo.list(ORG, { page: 3, pageSize: 10 }, { search: ' abc ', status: 'INACTIVE', configuration: 'C2', fuel: 'DIESEL' }).subscribe((p) => (total = p.total));

    const req = http.expectOne((r) => r.url === BASE);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('page')).toBe('3');
    expect(req.request.params.get('page_size')).toBe('10');
    expect(req.request.params.get('search')).toBe('abc');
    expect(req.request.params.get('status')).toBe('INACTIVE');
    expect(req.request.params.get('configuration')).toBe('C2');
    expect(req.request.params.get('fuel')).toBe('DIESEL');
    req.flush(pagedBody([vehicleDto()], 21, 10, 3));
    expect(total).toBe(21);
  });

  it('get: detalle con historial y archivos', () => {
    let entries = 0;
    repo.get(ORG, 'veh-1').subscribe((d) => (entries = d.history.length));

    http.expectOne(`${BASE}/veh-1`).flush({ data: vehicleDetailDto() });
    expect(entries).toBe(2);
  });

  it('solo lee: no expone creación ni edición', () => {
    expect(Object.getOwnPropertyNames(Object.getPrototypeOf(repo)).filter((n) => n !== 'constructor').sort()).toEqual(['get', 'list', 'summary']);
  });
});
