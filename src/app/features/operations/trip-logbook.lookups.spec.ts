import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { MANUAL_URLS, manualOptionsDto, manualVehicleDto } from '../../../testing/manual-trips';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { TripLogbookFacade } from './trip-logbook.facade';

/** Las búsquedas de vehículo mientras se escribe (historia: vivían en la spec del diálogo antiguo, ya retirado). */
describe('TripLogbookFacade: búsqueda de vehículos', () => {
  let http: HttpTestingController;
  let facade: TripLogbookFacade;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ANALYST'])] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    facade = TestBed.inject(TripLogbookFacade);
    facade.enter();
    http.expectOne(MANUAL_URLS.options).flush({ data: manualOptionsDto(), meta: {} });
  });

  afterEach(() => http.verify());

  it('el type-ahead espera 250 ms, pide solo lo último escrito y cancela la petición anterior en vuelo', fakeAsync(() => {
    facade.typeVehicle('A');
    tick(100);
    facade.typeVehicle('AB');
    tick(249);
    http.expectNone((r) => r.url === MANUAL_URLS.vehicles);
    tick(1);
    const first = http.expectOne((r) => r.url === MANUAL_URLS.vehicles);

    expect(first.request.params.get('q')).toBe('AB');
    expect(first.request.params.get('limit')).toBe('6');

    facade.typeVehicle('ABC');
    tick(250);

    expect(first.cancelled).toBeTrue();
    http.expectOne((r) => r.url === MANUAL_URLS.vehicles && r.params.get('q') === 'ABC').flush({ data: [manualVehicleDto()], meta: {} });

    expect(facade.vehicles.results().map((v) => v.plate)).toEqual(['ABC123']);
    expect(facade.vehicles.loading()).toBeFalse();
  }));

  it('escribir otra placa tras elegir un vehículo descarta la selección (y su combustible y unidades)', fakeAsync(() => {
    facade.typeVehicle('ABC');
    tick(250);
    http.expectOne((r) => r.url === MANUAL_URLS.vehicles).flush({ data: [manualVehicleDto()], meta: {} });
    facade.pickVehicle('ABC123');
    facade.setConsumptionUnit('gal');

    facade.typeVehicle('ABD');
    tick(250);
    http.expectOne((r) => r.url === MANUAL_URLS.vehicles).flush({ data: [], meta: {} });

    expect(facade.vehicle()).toBeNull();
    expect(facade.fuelCode()).toBeNull();
    expect(facade.consumptionUnit()).toBe('');
  }));

  it('al enfocar el campo de vehículo sin sugerencias se piden las primeras sin esperar', fakeAsync(() => {
    facade.openVehicles();
    tick(0);

    expect(http.expectOne((r) => r.url === MANUAL_URLS.vehicles).request.params.has('q')).toBeFalse();
  }));
});
