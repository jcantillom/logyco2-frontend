import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { PLATFORM_BI_URL, FAKE_REPORT_URL, biAdminDto, biCatalogDto, biConnectionsDto, biCreatedDto, biTokenDto } from '../../../../testing/analytics-bi';
import { ORG_ENVIA } from '../../../../testing/builders';
import { provideTestApp } from '../../../../testing/providers';
import { ConfirmService } from '../../../core/notifications/confirm.service';
import { ToastService } from '../../../core/notifications/toast.service';
import { ContextResetRegistry } from '../../../core/org/context-reset';
import { PlatformBiFacade } from './platform-bi.facade';

const ORG = `${PLATFORM_BI_URL}/organizations/${ORG_ENVIA.id}`;

describe('PlatformBiFacade', () => {
  let facade: PlatformBiFacade;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    facade = TestBed.inject(PlatformBiFacade);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.match(() => true));

  function openConnection(tokens = [biTokenDto()]): void {
    facade.loadOrganizations('');
    http.expectOne((r) => r.url === `${PLATFORM_BI_URL}/organizations`).flush({ data: biConnectionsDto(), meta: {} });
    facade.selectOrganization(ORG_ENVIA.id);
    http.expectOne(`${ORG}/datasets`).flush({ data: biCatalogDto(), meta: {} });
    http.expectOne(`${ORG}/tokens`).flush({ data: tokens, meta: {} });
  }

  it('carga el catálogo y las claves de la empresa elegida y arma la dirección del feed con el origen de la API', () => {
    openConnection();
    expect(facade.selectedOrganizationName()).toBe(ORG_ENVIA.name);
    expect(facade.feedUrl()).toBe('http://api.test/api/bi/v1/feed');
    expect(facade.feedState()).toBe('waiting');
  });

  it('el script sale del catálogo con el marcador del token, nunca un secreto', () => {
    openConnection();
    expect(facade.scriptFor('viajes')).toContain('PEGA_AQUI_TU_TOKEN');
    expect(facade.scriptFor('no-existe')).toBeNull();
  });

  it('crear una clave muestra el secreto UNA vez, lo agrega a la lista sin él y se descarta al cerrar el aviso', () => {
    openConnection();
    facade.create({ name: 'Nuevo', expiresInDays: 90 });
    const request = http.expectOne(`${ORG}/tokens`);

    expect(request.request.method).toBe('POST');
    request.flush({ data: biCreatedDto({ id: 'tok-2', name: 'Nuevo' }), meta: {} });
    http.match((r) => r.url === `${PLATFORM_BI_URL}/organizations`);
    expect(facade.revealed()?.secret).toBe('lgc_bi_SECRETO-DE-PRUEBA-NO-REAL');
    expect(facade.tokens.data()?.map((t) => t.id)).toEqual(['tok-2', 'tok-1']);
    expect(JSON.stringify(facade.tokens.data())).not.toContain('SECRETO');
    facade.dismissSecret();
    expect(facade.revealed()).toBeNull();
  });

  it('el secreto no sobrevive a salir de la pantalla, a elegir otra empresa ni a cerrar sesión', () => {
    openConnection();
    facade.create({ name: 'Nuevo' });
    http.expectOne(`${ORG}/tokens`).flush({ data: biCreatedDto(), meta: {} });
    http.match((r) => r.url === `${PLATFORM_BI_URL}/organizations`);
    facade.stop();
    expect(facade.revealed()).toBeNull();

    facade.create({ name: 'Otro' });
    http.expectOne(`${ORG}/tokens`).flush({ data: biCreatedDto(), meta: {} });
    http.match((r) => r.url === `${PLATFORM_BI_URL}/organizations`);
    facade.selectOrganization('org-2');
    expect(facade.revealed()).toBeNull();
    http.match(() => true);

    facade.create({ name: 'Tercero' });
    http.expectOne(`${PLATFORM_BI_URL}/organizations/org-2/tokens`).flush({ data: biCreatedDto(), meta: {} });
    http.match((r) => r.url === `${PLATFORM_BI_URL}/organizations`);
    TestBed.inject(ContextResetRegistry).resetAll();
    expect(facade.revealed()).toBeNull();
  });

  it('un error al crear queda en createError sin mostrar ningún secreto', () => {
    openConnection();
    facade.create({ name: 'Nuevo' });
    http.expectOne(`${ORG}/tokens`).flush({ error: { code: 'BI_TOKEN_LIMIT', message: 'x' } }, { status: 409, statusText: 'Conflict' });
    expect(facade.createError()).not.toBeNull();
    expect([facade.revealed(), facade.creating()]).toEqual([null, false]);
  });

  it('revocar reemplaza la clave con su respuesta y avisa', () => {
    openConnection();
    const toast = spyOn(TestBed.inject(ToastService), 'success');

    facade.revoke(facade.tokens.data()![0]);
    const request = http.expectOne(`${ORG}/tokens/tok-1`);

    expect(request.request.method).toBe('DELETE');
    request.flush({ data: biTokenDto({ status: 'revoked', revoked_at: '2026-11-03T00:00:00Z' }), meta: {} });
    http.match((r) => r.url === `${PLATFORM_BI_URL}/organizations`);
    expect(facade.tokens.data()![0].status).toBe('revoked');
    expect(facade.feedState()).toBe('no-token');
    expect(toast).toHaveBeenCalled();
  });

  it('registrar un tablero lo agrega SIN empresas y avisa que aún nadie lo ve; asignar reemplaza la lista', () => {
    const toast = spyOn(TestBed.inject(ToastService), 'success');

    facade.loadDashboards();
    http.expectOne(`${PLATFORM_BI_URL}/dashboards`).flush({ data: [], meta: {} });
    facade.saveDashboard(null, { name: 'Nuevo', description: null, embedUrl: FAKE_REPORT_URL, isActive: true });
    http.expectOne(`${PLATFORM_BI_URL}/dashboards`).flush({ data: biAdminDto({ organizations: [] }), meta: {} });
    expect(facade.dashboards.data()?.length).toBe(1);
    expect(toast.calls.mostRecent().args[0]).toContain('Aún no lo ve ninguna empresa');

    facade.assign(facade.dashboards.data()![0], [ORG_ENVIA.id]);
    http.expectOne(`${PLATFORM_BI_URL}/dashboards/dash-1/organizations`).flush({ data: biAdminDto(), meta: {} });
    expect(facade.dashboards.data()![0].organizations.map((o) => o.id)).toEqual([ORG_ENVIA.id]);
  });

  it('un error al guardar (dirección rechazada por el servidor) queda en saveError', () => {
    facade.saveDashboard(null, { name: 'Nuevo', description: null, embedUrl: FAKE_REPORT_URL, isActive: true });
    http.expectOne(`${PLATFORM_BI_URL}/dashboards`).flush({ error: { code: 'VALIDATION_ERROR', message: 'dirección inválida' } }, { status: 422, statusText: 'Unprocessable' });
    expect(facade.saveError()).not.toBeNull();
    expect(facade.saving()).toBeFalse();
  });

  it('eliminar pide confirmación (dice cuántas empresas lo pierden) y solo al aceptar llama al servidor', async () => {
    facade.loadDashboards();
    http.expectOne(`${PLATFORM_BI_URL}/dashboards`).flush({ data: [biAdminDto()], meta: {} });
    const confirm = spyOn(TestBed.inject(ConfirmService), 'confirm').and.resolveTo(false);

    await facade.remove(facade.dashboards.data()![0]);
    http.expectNone(`${PLATFORM_BI_URL}/dashboards/dash-1`);
    expect(confirm.calls.mostRecent().args[0].message).toContain('1 empresa');

    confirm.and.resolveTo(true);
    await facade.remove(facade.dashboards.data()![0]);
    http.expectOne(`${PLATFORM_BI_URL}/dashboards/dash-1`).flush(null, { status: 204, statusText: 'No Content' });
    expect(facade.dashboards.data()).toEqual([]);
  });

  it('subir y bajar un tablero manda el orden completo; en los extremos no hace nada', () => {
    facade.loadDashboards();
    http.expectOne(`${PLATFORM_BI_URL}/dashboards`).flush({ data: [biAdminDto({ id: 'a' }), biAdminDto({ id: 'b' })], meta: {} });
    facade.move(facade.dashboards.data()![0], -1);
    http.expectNone(`${PLATFORM_BI_URL}/dashboards/order`);
    facade.move(facade.dashboards.data()![0], 1);
    const request = http.expectOne(`${PLATFORM_BI_URL}/dashboards/order`);

    expect(request.request.body).toEqual({ ids: ['b', 'a'] });
    request.flush({ data: [biAdminDto({ id: 'b' }), biAdminDto({ id: 'a' })], meta: {} });
    expect(facade.dashboards.data()!.map((d) => d.id)).toEqual(['b', 'a']);
  });
});
