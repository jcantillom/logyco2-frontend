import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { MANUAL_URLS, manualOptionsDto, manualPlaceDto, manualTripOutDto, manualVehicleDto, tripPreviewDto } from '../../../testing/manual-trips';
import { OPERATIONS_URL, operationTripDto, operationsPageBody, tabCountsDto } from '../../../testing/operations';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { toOperationTrip } from '../../infrastructure/mappers/operations.mappers';
import { OperationsFacade } from './operations.facade';
import { PREVIEW_DEBOUNCE_MS, TripLogbookFacade } from './trip-logbook.facade';

/** Guardar y la lista de Viajes (historia: estas pruebas vivían en la spec del diálogo antiguo, ya retirado). */
describe('TripLogbookFacade: guardar y refrescar la lista de Viajes', () => {
  let http: HttpTestingController;
  let facade: TripLogbookFacade;
  let ops: OperationsFacade;

  const previews = (): TestRequest[] => http.match((r) => r.url === MANUAL_URLS.preview);
  const listCalls = (): TestRequest[] => http.match((r) => r.url === OPERATIONS_URL && r.method === 'GET');
  const summaryCalls = (): TestRequest[] => http.match(`${OPERATIONS_URL}/summary`);

  /** Vehículo, origen y destino elegidos y la primera vista previa respondida. */
  function ready(): void {
    facade.typeVehicle('ABC');
    tick(250);
    http.expectOne((r) => r.url === MANUAL_URLS.vehicles).flush({ data: [manualVehicleDto()], meta: {} });
    facade.pickVehicle('ABC123');

    for (const [kind, place] of [['origin', manualPlaceDto()], ['destination', manualPlaceDto({ code: '11001', municipality: 'Bogotá D.C.', department: 'Bogotá D.C.', label: 'Bogotá D.C., Bogotá D.C.' })]] as const) {
      facade.typePlace(kind, place.municipality.slice(0, 3));
      tick(250);
      http.expectOne((r) => r.url === MANUAL_URLS.recentPlaces).flush({ data: [], meta: {} });
      http.expectOne((r) => r.url === MANUAL_URLS.places).flush({ data: [place], meta: {} });
      facade.pickPlace(kind, place.code);
    }

    TestBed.tick();
    tick(PREVIEW_DEBOUNCE_MS);
    previews().at(-1)!.flush({ data: tripPreviewDto(), meta: {} });
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ANALYST'])] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    facade = TestBed.inject(TripLogbookFacade);
    ops = TestBed.inject(OperationsFacade);
    facade.enter();
    http.expectOne(MANUAL_URLS.options).flush({ data: manualOptionsDto(), meta: {} });
  });

  afterEach(() => {
    http.match((r) => r.url === MANUAL_URLS.vehicles);
    previews().forEach((request) => request.flush({ data: tripPreviewDto(), meta: {} }));
    http.verify();
    localStorage.clear();
  });

  it('guardar envía una Idempotency-Key válida y el resultado es el del servidor; la lista de Viajes se refresca SIN perder la pila de cursores', fakeAsync(() => {
    ops.list.replace({ items: [toOperationTrip(operationTripDto())], limit: 8, nextCursor: 'cur-3', total: null });
    ops.cursors.set([null, 'cur-2']);
    ready();
    facade.setDate('2026-11-24');
    facade.setConsumption('40');
    facade.setConsumptionUnit('gal');
    facade.setCargo(' 18 ');

    facade.save();
    const request = http.expectOne((r) => r.url === MANUAL_URLS.register && r.method === 'POST');

    expect(request.request.headers.get('Idempotency-Key')).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(request.request.body).toEqual(jasmine.objectContaining({ trip_date: '2026-11-24', plate: 'ABC123', origin: '05001', destination: '11001', consumption: '40', consumption_unit: 'gal', cargo_ton: '18' }));
    expect(facade.saving()).toBeTrue();
    request.flush({ data: manualTripOutDto(), meta: {} }, { status: 201, statusText: 'Created' });

    expect(facade.lastSaved()?.result.kgCo2).toBe(128.4);
    expect(facade.announcement()).toBe('Viaje registrado. Emisiones del viaje: 128,4 kg CO₂');
    const list = listCalls();

    expect(list.length).toBe(1);
    expect(list[0].request.params.get('cursor')).toBe('cur-2');
    expect(ops.cursors()).toEqual([null, 'cur-2']);
    list[0].flush(operationsPageBody([operationTripDto()], { next: 'cur-3' }));
    summaryCalls().forEach((r) => r.flush({ data: tabCountsDto(), meta: {} }));
    flush();
  }));

  it('un reenvío idempotente (created false) muestra el viaje original sin crear otro', fakeAsync(() => {
    ready();
    facade.save();

    http.expectOne((r) => r.url === MANUAL_URLS.register && r.method === 'POST').flush({ data: manualTripOutDto({ created: false }) }, { status: 200, statusText: 'OK' });
    listCalls().forEach((r) => r.flush(operationsPageBody([])));
    summaryCalls().forEach((r) => r.flush({ data: tabCountsDto(), meta: {} }));

    expect(facade.lastSaved()?.created).toBeFalse();
    expect(facade.announcement()).toContain('ya estaba registrado');
    flush();
  }));
});
