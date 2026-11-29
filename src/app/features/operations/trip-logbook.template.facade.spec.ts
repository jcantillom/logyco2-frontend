import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { MANUAL_URLS, manualOptionsDto, manualTemplateDto, manualTripOutDto, manualVehicleDto, tripPreviewDto } from '../../../testing/manual-trips';
import { OPERATIONS_URL } from '../../../testing/operations';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { draftKey, writeDraft } from './trip-logbook.draft';
import { PREVIEW_DEBOUNCE_MS, TripLogbookFacade } from './trip-logbook.facade';
import { todayIso } from './trip-logbook.view';

/** «Duplicar» y «Viaje de regreso» en «Registrar viaje» (historia: vivían en la spec del diálogo antiguo, ya retirado). */
describe('TripLogbookFacade: «Duplicar» y «Viaje de regreso»', () => {
  let http: HttpTestingController;
  let facade: TripLogbookFacade;

  const previews = (): TestRequest[] => http.match((r) => r.url === MANUAL_URLS.preview);
  const templates = (): TestRequest[] => http.match((r) => r.url === MANUAL_URLS.template('trip-1'));
  const background = (): void => {
    http.match((r) => r.url === OPERATIONS_URL && r.method === 'GET');
    http.match(`${OPERATIONS_URL}/summary`);
    http.match((r) => r.url === MANUAL_URLS.vehicles);
    previews().forEach((request) => request.flush({ data: tripPreviewDto(), meta: {} }));
  };

  function setup(roles: string[] = ['ORG_ANALYST']): void {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles)] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    facade = TestBed.inject(TripLogbookFacade);
    facade.enter();
    http.expectOne(MANUAL_URLS.options).flush({ data: manualOptionsDto(), meta: {} });
  }

  beforeEach(() => localStorage.clear());
  afterEach(() => {
    background();
    http.verify();
    localStorage.clear();
  });

  it('Duplicar: pide la estructura con mode=duplicate y llena vehículo, ruta y unidades del viaje original SIN valores de energía; la fecha es hoy y la vista previa se pide sola', fakeAsync(() => {
    setup();
    facade.startFrom('trip-1', 'duplicate');

    expect(facade.templateStatus()).toBe('loading');
    const template = http.expectOne((r) => r.url === MANUAL_URLS.template('trip-1'));

    expect(template.request.params.get('mode')).toBe('duplicate');
    template.flush({ data: manualTemplateDto(), meta: {} });
    http.expectOne((r) => r.url === MANUAL_URLS.vehicles && r.params.get('q') === 'ABC123').flush({ data: [manualVehicleDto()], meta: {} });

    expect(facade.templateStatus()).toBe('idle');
    expect(facade.banner()).toBe('Copiado del viaje M-000123');
    expect(facade.vehicle()?.plate).toBe('ABC123');
    expect(facade.origin()).toEqual({ code: '05001', label: 'Medellín, Antioquia' });
    expect(facade.destination()?.code).toBe('11001');
    expect(facade.date()).toBe(todayIso());
    expect(facade.consumption()).toBe('');
    expect(facade.efficiency()).toBe('');
    expect(facade.distance()).toBe('');
    expect(facade.consumptionUnit()).toBe('gal');
    expect(facade.efficiencyUnit()).toBe('km/gal');
    expect(facade.notice()).toBeNull();
    expect(facade.focusFirst()).toBeGreaterThan(0);

    TestBed.tick();
    tick(PREVIEW_DEBOUNCE_MS);

    const [preview] = previews();

    expect(preview.request.body).toEqual(jasmine.objectContaining({ plate: 'ABC123', origin: '05001', destination: '11001' }));
    preview.flush({ data: tripPreviewDto(), meta: {} });
  }));

  it('Viaje de regreso: el aviso lo dice; un vehículo ya no registrado o un lugar sin código se avisan y se eligen de nuevo', fakeAsync(() => {
    setup();
    facade.startFrom('trip-1', 'return');
    const template = http.expectOne((r) => r.url === MANUAL_URLS.template('trip-1'));

    expect(template.request.params.get('mode')).toBe('return');
    template.flush({ data: manualTemplateDto({ mode: 'return', plate_registered: false, origin: { code: null, label: 'BODEGA NORTE' }, destination: { code: '05001', label: 'Medellín, Antioquia' } }), meta: {} });

    expect(facade.banner()).toBe('Viaje de regreso de M-000123');
    expect(facade.vehicle()).toBeNull();
    expect(facade.origin()).toBeNull();
    expect(facade.destination()?.code).toBe('05001');
    expect(facade.notice()).toContain('ABC123 ya no está registrado');
    expect(facade.notice()).toContain('El origen del viaje original no tiene municipio');
  }));

  it('las unidades del viaje original solo se ofrecen si el combustible actual las admite', fakeAsync(() => {
    setup();
    facade.startFrom('trip-1', 'duplicate');
    templates()[0].flush({ data: manualTemplateDto({ consumption_unit: 'm3', efficiency_unit: 'km/m3' }), meta: {} });
    http.expectOne((r) => r.url === MANUAL_URLS.vehicles).flush({ data: [manualVehicleDto({ fuel_type: 'DIESEL' })], meta: {} });

    expect(facade.consumptionUnit()).toBe('');
    expect(facade.efficiencyUnit()).toBe('');
  }));

  it('un error al pedir la estructura deja el formulario con el error y sin datos', fakeAsync(() => {
    setup();
    facade.startFrom('trip-1', 'duplicate');
    http.expectOne((r) => r.url === MANUAL_URLS.template('trip-1')).flush({ error: { code: 'TRIP_NOT_FOUND' } }, { status: 404, statusText: 'Not Found' });

    expect(facade.templateStatus()).toBe('error');
    expect(facade.templateError()?.code).toBe('TRIP_NOT_FOUND');
    expect(facade.vehicle()).toBeNull();
    expect(facade.banner()).toBeNull();
  }));

  it('sin imports:create no se pide nada', fakeAsync(() => {
    setup(['ORG_VIEWER']);
    facade.startFrom('trip-1', 'duplicate');

    http.expectNone((r) => r.url === MANUAL_URLS.template('trip-1'));
    expect(facade.templateStatus()).toBe('idle');
  }));

  it('el borrador guardado de un viaje nuevo se conserva mientras dura «Duplicar» y al guardar el duplicado', fakeAsync(() => {
    setup();
    const key = draftKey(ORG_ENVIA.id, TestBed.inject(SessionStore).user()!.id);

    writeDraft(key, { version: 1, date: '2026-11-01', plate: 'XYZ987', origin: { code: '05001', label: 'Medellín' }, destination: null, cargo: '7', consumption: '', consumptionUnit: '', fuel: '', distance: '', distanceSource: 'USER' });
    facade.startFrom('trip-1', 'duplicate');
    templates()[0].flush({ data: manualTemplateDto(), meta: {} });
    http.expectOne((r) => r.url === MANUAL_URLS.vehicles).flush({ data: [manualVehicleDto()], meta: {} });
    tick(1000);
    TestBed.tick();
    tick(PREVIEW_DEBOUNCE_MS);
    previews().forEach((request) => request.flush({ data: tripPreviewDto(), meta: {} }));

    expect(JSON.parse(localStorage.getItem(key)!).plate).toBe('XYZ987');
    expect(facade.draftSaved()).toBeFalse();
  }));

  it('guardar el duplicado envía su cuerpo con vehículo, ruta y fecha de hoy; «Guardar y registrar otro» quita el aviso de lo copiado y conserva vehículo y fecha', fakeAsync(() => {
    setup();
    facade.startFrom('trip-1', 'duplicate');
    templates()[0].flush({ data: manualTemplateDto(), meta: {} });
    http.expectOne((r) => r.url === MANUAL_URLS.vehicles).flush({ data: [manualVehicleDto()], meta: {} });
    TestBed.tick();
    tick(PREVIEW_DEBOUNCE_MS);
    previews().forEach((request) => request.flush({ data: tripPreviewDto(), meta: {} }));

    facade.save(true);
    const register = http.expectOne((r) => r.url === MANUAL_URLS.register && r.method === 'POST');

    expect(register.request.body).toEqual(jasmine.objectContaining({ trip_date: todayIso(), plate: 'ABC123', origin: '05001', destination: '11001' }));
    register.flush({ data: manualTripOutDto(), meta: {} });

    expect(facade.banner()).toBeNull();
    expect(facade.vehicle()?.plate).toBe('ABC123');
    expect(facade.origin()).toBeNull();
    expect(facade.date()).toBe(todayIso());
  }));
});
