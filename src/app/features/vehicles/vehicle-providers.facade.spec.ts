import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { buildUser, membership, ORG_COORDINADORA, ORG_ENVIA } from '../../../testing/builders';
import { switchCompany } from '../../../testing/switch-company';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { pagedBody, vehicleDto, VEHICLES_ORG_URL } from '../../../testing/vehicles';
import { SessionStore } from '../../core/auth/session.store';
import { VehicleProviderDto } from '../../infrastructure/dto/vehicles.dto';
import { VehicleProvidersFacade } from './vehicle-providers.facade';
import { VehiclesFacade } from './vehicles.facade';

const URL = `${VEHICLES_ORG_URL}/vehicles/providers`;

const providerDto = (over: Partial<VehicleProviderDto> = {}): VehicleProviderDto => ({
  provider_tax_id: '900123456',
  provider_tax_id_normalized: '900123456',
  provider_name: 'Transportes Sur',
  vehicles: 3,
  active_vehicles: 2,
  provider_status: 'REGISTERED_NOT_LINKED',
  kg_co2: 1234.5,
  trips: 40,
  ...over,
});

describe('VehicleProvidersFacade', () => {
  let facade: VehicleProvidersFacade;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN']), membership(ORG_COORDINADORA, ['ORG_VIEWER'])] }), TestBed.inject(SessionStore));
    facade = TestBed.inject(VehicleProvidersFacade);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('abre en «Todo el historial»: pide con emisiones y sin from/to', () => {
    facade.load();

    const req = http.expectOne((r) => r.url === URL);
    expect(req.request.params.get('include_emissions')).toBe('true');
    expect(req.request.params.has('from')).toBeFalse();
    expect(req.request.params.has('to')).toBeFalse();
    expect(req.request.params.get('page')).toBe('1');
    req.flush(pagedBody([providerDto()]));

    expect(facade.providers.status()).toBe('ready');
    expect(facade.providers.data()?.items[0].name).toBe('Transportes Sur');
  });

  it('un atajo de periodo envía from y to juntos; un rango a mano inválido no pide nada y uno válido sí', () => {
    facade.selectPreset('year');
    const year = http.expectOne((r) => r.url === URL);
    expect(year.request.params.get('from')).toMatch(/^\d{4}-01-01$/);
    expect(year.request.params.get('to')).toMatch(/^\d{4}-12-31$/);
    year.flush(pagedBody([]));

    facade.selectPreset('custom');
    expect(facade.customInvalid()).toBeTrue();
    http.expectNone((r) => r.url === URL);

    facade.setCustomRange('2026-02-01', '2026-02-28');
    const custom = http.expectOne((r) => r.url === URL);
    expect(custom.request.params.get('from')).toBe('2026-02-01');
    expect(custom.request.params.get('to')).toBe('2026-02-28');
    custom.flush(pagedBody([]));

    facade.selectPreset('all');
    const all = http.expectOne((r) => r.url === URL);
    expect(all.request.params.has('from')).toBeFalse();
    all.flush(pagedBody([]));
  });

  it('cambiar de página conserva el periodo; cambiar de periodo vuelve a la primera', () => {
    facade.selectPreset('year');
    http.expectOne((r) => r.url === URL).flush(pagedBody([providerDto()], 25));

    facade.load({ page: 2 });
    const next = http.expectOne((r) => r.url === URL);
    expect(next.request.params.get('page')).toBe('2');
    expect(next.request.params.has('from')).toBeTrue();
    next.flush(pagedBody([providerDto()], 25, 10, 2));

    facade.selectPreset('month');
    const month = http.expectOne((r) => r.url === URL);
    expect(month.request.params.get('page')).toBe('1');
    month.flush(pagedBody([]));
  });

  it('setPageSize vuelve a pedir la primera página con el nuevo tamaño solo si ya hay lista', () => {
    facade.setPageSize(7);
    http.expectNone((r) => r.url === URL);

    facade.load();
    http.expectOne((r) => r.url === URL).flush(pagedBody([providerDto()]));
    facade.setPageSize(12);
    const req = http.expectOne((r) => r.url === URL);
    expect(req.request.params.get('page_size')).toBe('12');
    req.flush(pagedBody([]));
  });

  it('un error del servidor deja el recurso en error y reintentar vuelve a pedir', () => {
    facade.load();
    http.expectOne((r) => r.url === URL).flush({ error: { code: 'INTERNAL_ERROR' } }, { status: 500, statusText: 'x' });

    expect(facade.providers.status()).toBe('error');
    facade.load();
    http.expectOne((r) => r.url === URL).flush(pagedBody([]));
    expect(facade.providers.status()).toBe('ready');
  });

  it('al cambiar de empresa descarta datos, periodo y página, y descarta la respuesta tardía', () => {
    facade.selectPreset('year');
    const late = http.expectOne((r) => r.url === URL);

    switchCompany(ORG_COORDINADORA.id);

    expect(facade.providers.status()).toBe('idle');
    expect(facade.preset()).toBe('all');
    expect(facade.page()).toBe(1);
    expect(late.cancelled).toBeTrue();
    expect(facade.providers.data()).toBeNull();
  });

  it('crear o editar un vehículo refresca los proveedores ya cargados, y no pide nada si nunca se abrieron', () => {
    const vehicles = TestBed.inject(VehiclesFacade);

    vehicles.create({ plate: 'ABC123' }).subscribe();
    http.expectOne({ method: 'POST', url: `${VEHICLES_ORG_URL}/vehicles` }).flush({ data: vehicleDto() });
    http.expectOne(`${VEHICLES_ORG_URL}/vehicles/summary`).flush({ data: { registered: 1, inactive: 0 } });
    http.expectOne((r) => r.url === `${VEHICLES_ORG_URL}/vehicles`).flush(pagedBody([vehicleDto()]));
    http.expectNone((r) => r.url === URL);

    facade.load();
    http.expectOne((r) => r.url === URL).flush(pagedBody([providerDto()]));
    vehicles.update('veh-1', { ownership: 'OWN' }).subscribe();
    http.expectOne({ method: 'PATCH', url: `${VEHICLES_ORG_URL}/vehicles/veh-1` }).flush({ data: vehicleDto() });
    http.expectOne(`${VEHICLES_ORG_URL}/vehicles/summary`).flush({ data: { registered: 1, inactive: 0 } });
    http.expectOne((r) => r.url === `${VEHICLES_ORG_URL}/vehicles`).flush(pagedBody([vehicleDto()]));
    http.expectOne((r) => r.url === URL).flush(pagedBody([providerDto()]));
  });
});
