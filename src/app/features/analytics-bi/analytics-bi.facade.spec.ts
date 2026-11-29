import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { BI_URL, biCompanyDto, biDashboardDto } from '../../../testing/analytics-bi';
import { buildUser, membership, ORG_COORDINADORA, ORG_ENVIA } from '../../../testing/builders';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { switchCompany } from '../../../testing/switch-company';
import { SessionStore } from '../../core/auth/session.store';
import { BiAvailabilityStore } from '../../core/org/bi-availability.store';
import { AnalyticsBiFacade } from './analytics-bi.facade';

describe('AnalyticsBiFacade (empresa)', () => {
  let facade: AnalyticsBiFacade;
  let http: HttpTestingController;

  function setup(roles: string[] = ['ORG_VIEWER']): void {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles), membership(ORG_COORDINADORA, ['ORG_VIEWER'])] }), TestBed.inject(SessionStore));
    facade = TestBed.inject(AnalyticsBiFacade);
    http = TestBed.inject(HttpTestingController);
  }

  afterEach(() => http.match(() => true));

  it('pide SOLO los tableros de la empresa activa y elige el primero', () => {
    setup();
    facade.load();
    http.expectOne(`${BI_URL}/dashboards`).flush({ data: biCompanyDto([biDashboardDto(), biDashboardDto({ id: 'dash-2', name: 'Segundo', embed_url: 'https://app.powerbi.com/view?r=FAKE-2' })]), meta: {} });
    expect(facade.dashboards().map((d) => d.id)).toEqual(['dash-1', 'dash-2']);
    expect(facade.selected()?.id).toBe('dash-1');
    facade.select('dash-2');
    expect(facade.embedUrl()).toBe('https://app.powerbi.com/view?r=FAKE-2');
    facade.select('ya-no-existe');
    expect(facade.selected()?.id).toBe('dash-1'); // si lo quitaron, el primero
  });

  it('una dirección que no pasa la validación del cliente nunca llega al marco', () => {
    setup();
    facade.load();
    http.expectOne(`${BI_URL}/dashboards`).flush({ data: biCompanyDto([biDashboardDto({ embed_url: 'https://evil.example/view?r=X' })]), meta: {} });
    expect([facade.embedUrl(), facade.embedRejected()]).toEqual([null, true]);
  });

  it('sin tableros no hay marco ni rechazo: es un estado vacío', () => {
    setup();
    facade.load();
    http.expectOne(`${BI_URL}/dashboards`).flush({ data: biCompanyDto([]), meta: {} });
    expect([facade.embedUrl(), facade.embedRejected(), facade.selected()]).toEqual([null, false, null]);
    expect(TestBed.inject(BiAvailabilityStore).available()).toBeFalse();
  });

  it('sin bi:read no se pide nada y el módulo no está disponible', () => {
    setup(['GUILD_VIEWER']);
    facade.load();
    http.expectNone(() => true);
    expect(facade.status()).toBe('idle');
    expect(TestBed.inject(BiAvailabilityStore).available()).toBeFalse();
  });

  it('la disponibilidad exige bi:read Y al menos un tablero; al cambiar de empresa se descarta lo de la anterior', () => {
    setup();
    const store = TestBed.inject(BiAvailabilityStore);

    store.load();
    http.expectOne(`${BI_URL}/dashboards`).flush({ data: biCompanyDto(), meta: {} });
    expect(store.available()).toBeTrue();
    switchCompany(ORG_COORDINADORA.id);
    expect(store.dashboards()).toEqual([]);
    expect(store.available()).toBeFalse();
  });

  it('la frescura llega solo cuando el servidor la informa (conexión de datos con clave vigente)', () => {
    setup();
    facade.load();
    http.expectOne(`${BI_URL}/dashboards`).flush({ data: biCompanyDto(undefined, '2026-11-28T15:00:00Z'), meta: {} });
    expect(facade.lastDataChange()).toBe('2026-11-28T15:00:00Z');
  });
});
