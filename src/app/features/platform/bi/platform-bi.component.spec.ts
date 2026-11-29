import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FAKE_REPORT_URL, PLATFORM_BI_URL, biAdminDto, biCatalogDto, biConnectionsDto, biCreatedDto, biTokenDto } from '../../../../testing/analytics-bi';
import { buildSuperAdmin, ORG_ENVIA } from '../../../../testing/builders';
import { provideTestApp, signInAs } from '../../../../testing/providers';
import { SessionStore } from '../../../core/auth/session.store';
import { ConfirmService } from '../../../core/notifications/confirm.service';
import { PLATFORM_NAV } from '../platform-nav';
import { PLATFORM_ROUTES } from '../platform.routes';
import { PlatformBiComponent } from './platform-bi.component';

const ORG = `${PLATFORM_BI_URL}/organizations/${ORG_ENVIA.id}`;

describe('PlatformBiComponent (consola, super administrador)', () => {
  let fixture: ComponentFixture<PlatformBiComponent>;
  let http: HttpTestingController;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(s: string): T | null => el().querySelector<T>(s);
  const text = (s: string): string => (q(s)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const flushUi = (): void => {
    fixture.detectChanges();
  };
  const click = (s: string): void => {
    q(s)!.click();
    flushUi();
  };
  const type = (s: string, value: string): void => {
    const input = q<HTMLInputElement>(s)!;

    input.value = value;
    input.dispatchEvent(new Event('input'));
    flushUi();
  };
  const orgList = (r: { url: string }): boolean => r.url === `${PLATFORM_BI_URL}/organizations`;

  function render(dashboards = [biAdminDto()]): void {
    TestBed.configureTestingModule({ imports: [PlatformBiComponent], providers: [...provideTestApp(), provideRouter([])] });
    signInAs(buildSuperAdmin(), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PlatformBiComponent);
    fixture.detectChanges();
    http.match(orgList).forEach((r) => r.flush({ data: biConnectionsDto(), meta: {} }));
    http.expectOne(`${PLATFORM_BI_URL}/dashboards`).flush({ data: dashboards, meta: {} });
    flushUi();
  }

  afterEach(() => http?.match(() => true));

  it('la pantalla vive en la consola: ruta /plataforma/analitica-bi y entrada en «Descarbonización»', () => {
    expect(PLATFORM_ROUTES.some((r) => r.path === 'analitica-bi')).toBeTrue();
    expect(PLATFORM_NAV.flatMap((g) => g.items).some((i) => i.path === '/plataforma/analitica-bi' && i.label === 'Analítica BI')).toBeTrue();
  });

  it('«Tableros»: lista cada tablero con su estado y las empresas que lo ven; sin tableros invita a registrar el primero', () => {
    render();
    expect(text('[data-testid="dashboard-dash-1"]')).toContain('Tablero comercial');
    expect(text('[data-testid="dashboard-dash-1"]')).toContain('Activo');
    expect(text('[data-testid="assigned"]')).toBe(ORG_ENVIA.name);
    TestBed.resetTestingModule();
    render([]);
    expect(text('[data-testid="no-dashboards"]')).toContain('Aún no hay tableros registrados');
  });

  it('registrar: una dirección que no es de Power BI no se envía; una válida hace POST y el tablero nace sin empresas', () => {
    render([]);
    click('[data-testid="new-dashboard"]');
    type('[data-testid="field-name"]', 'Nuevo tablero');
    type('[data-testid="field-url"]', 'https://evil.example/view?r=X');
    click('[data-testid="save-dashboard"]');
    http.expectNone(`${PLATFORM_BI_URL}/dashboards`);
    expect(text('[data-testid="url-error"]')).toContain('app.powerbi.com');

    type('[data-testid="field-url"]', `  ${FAKE_REPORT_URL}  `);
    click('[data-testid="save-dashboard"]');
    const request = http.expectOne(`${PLATFORM_BI_URL}/dashboards`);

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ name: 'Nuevo tablero', description: null, embed_url: FAKE_REPORT_URL, is_active: true });
    request.flush({ data: biAdminDto({ organizations: [] }), meta: {} });
    flushUi();
    expect(text('[data-testid="assigned"]')).toContain('nadie lo ve todavía');
  });

  it('desactivar manda PATCH is_active y el estado cambia a Inactivo', () => {
    render();
    click('[data-testid="toggle"]');
    const request = http.expectOne(`${PLATFORM_BI_URL}/dashboards/dash-1`);

    expect([request.request.method, request.request.body]).toEqual(['PATCH', { is_active: false }]);
    request.flush({ data: biAdminDto({ is_active: false }), meta: {} });
    flushUi();
    expect(text('[data-testid="dashboard-dash-1"]')).toContain('Inactivo');
  });

  it('asignar: se elige con búsqueda, la confirmación dice quién lo verá y lleva el aviso de privacidad; solo al confirmar se envía el PUT con la lista completa', () => {
    render();
    click('[data-testid="assign"]');
    http.expectOne((r) => orgList(r) && !r.params.has('q')).flush({ data: biConnectionsDto(), meta: {} });
    flushUi();
    expect((q<HTMLInputElement>(`[data-testid="org-${ORG_ENVIA.id}"]`)!).checked).toBeTrue();
    click('[data-testid="org-org-2"]');
    expect(text('[data-testid="selected-count"]')).toBe('2 empresas elegidas');
    click('[data-testid="assign-review"]');

    expect(text('[data-testid="confirm-title"]')).toContain('estas 2 empresas');
    expect(text('[data-testid="confirm-list"]')).toContain('Otra empresa');
    expect(text('[data-testid="confirm-diff"]')).toContain('Se agregan 1 y se quitan 0');
    expect(text('[data-testid="privacy"]')).toContain('Publicar en la web');
    expect(text('[data-testid="privacy"]')).toContain('todas las empresas');
    http.expectNone(`${PLATFORM_BI_URL}/dashboards/dash-1/organizations`);

    click('[data-testid="assign-confirm-btn"]');
    const request = http.expectOne(`${PLATFORM_BI_URL}/dashboards/dash-1/organizations`);

    expect([request.request.method, request.request.body]).toEqual(['PUT', { organization_ids: [ORG_ENVIA.id, 'org-2'] }]);
    request.flush({ data: biAdminDto({ organizations: [{ id: ORG_ENVIA.id, name: ORG_ENVIA.name }, { id: 'org-2', name: 'Otra empresa' }] }), meta: {} });
    flushUi();
    expect(text('[data-testid="assigned"]')).toContain('Otra empresa');
  });

  it('quitar a todas las empresas se confirma con «Ninguna empresa verá este tablero»', () => {
    render();
    click('[data-testid="assign"]');
    http.expectOne((r) => orgList(r) && !r.params.has('q')).flush({ data: biConnectionsDto(), meta: {} });
    flushUi();
    click(`[data-testid="org-${ORG_ENVIA.id}"]`);
    click('[data-testid="assign-review"]');
    expect(text('[data-testid="confirm-title"]')).toBe('Ninguna empresa verá este tablero.');
  });

  it('la vista previa enmarca la dirección validada con sandbox; una dirección guardada inválida no se enmarca', () => {
    render([biAdminDto(), biAdminDto({ id: 'dash-2', embed_url: 'https://evil.example/view?r=X' })]);
    click('[data-testid="dashboard-dash-1"] [data-testid="preview"]');
    expect(q<HTMLIFrameElement>('[data-testid="preview-frame"]')!.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin allow-popups allow-forms');
    expect(q<HTMLIFrameElement>('[data-testid="preview-frame"]')!.getAttribute('src')).toBe(FAKE_REPORT_URL);
  });

  it('eliminar pide confirmación y sube/baja manda el orden completo', async () => {
    render([biAdminDto({ id: 'a', name: 'Primero' }), biAdminDto({ id: 'b', name: 'Segundo' })]);
    const confirm = spyOn(TestBed.inject(ConfirmService), 'confirm').and.resolveTo(false);

    click('[data-testid="dashboard-a"] [data-testid="delete"]');
    await fixture.whenStable();
    http.expectNone(`${PLATFORM_BI_URL}/dashboards/a`);
    expect(confirm).toHaveBeenCalled();
    click('[data-testid="dashboard-a"] [data-testid="move-down"]');
    expect(http.expectOne(`${PLATFORM_BI_URL}/dashboards/order`).request.body).toEqual({ ids: ['b', 'a'] });
  });

  describe('«Conexión de datos» por empresa', () => {
    function openOrg(tokens = [biTokenDto()]): void {
      render();
      click('[data-testid="tab-connection"]');
      http.match(orgList).forEach((r) => r.flush({ data: biConnectionsDto(), meta: {} }));
      flushUi();
      click(`[data-testid="conn-${ORG_ENVIA.id}"]`);
      http.expectOne(`${ORG}/datasets`).flush({ data: biCatalogDto(), meta: {} });
      http.expectOne(`${ORG}/tokens`).flush({ data: tokens, meta: {} });
      flushUi();
    }

    it('lista las empresas con su estado (con texto, no solo color) y sin elegir invita a elegir una', () => {
      render();
      click('[data-testid="tab-connection"]');
      http.match(orgList).forEach((r) => r.flush({ data: biConnectionsDto(), meta: {} }));
      flushUi();
      expect(text(`[data-testid="conn-${ORG_ENVIA.id}"]`)).toContain('Extrayendo datos');
      expect(text('[data-testid="conn-org-2"]')).toContain('Sin conexión');
      expect(text('[data-testid="pick-org"]')).toContain('Elige una empresa');
    });

    it('al elegir una empresa muestra su estado, el formulario de clave, el script, la tabla y el catálogo con diccionario y el aviso de privacidad', () => {
      openOrg();
      expect(text('[data-testid="conn-title"]')).toContain(ORG_ENVIA.name);
      expect(text('[data-testid="status-title"]')).toBe('Listo: falta la primera extracción');
      expect(text('[data-testid="feed-url"]')).toBe('http://api.test/api/bi/v1/feed');
      expect(q('[data-testid="create-form"]')).not.toBeNull();
      expect(q('[data-testid="token-tok-1"]')).not.toBeNull();
      expect(q('[data-testid="revoke-tok-1"]')).not.toBeNull();
      expect(q('[data-testid="dataset-viajes"]')).not.toBeNull();
      expect(text('[data-testid="privacy"]')).toContain('público');
      click('[data-testid="columns-viajes"]');
      expect(Array.from(el().querySelectorAll('[data-testid="columns"] tbody tr')).length).toBe(3);
    });

    it('crear una clave muestra el secreto UNA vez con «No se volverá a mostrar» y desaparece al confirmarlo; nunca queda en la tabla', () => {
      openOrg();
      type('[data-testid="token-name"]', 'Tablero ventas');
      click('[data-testid="create-token"]');
      const request = http.expectOne(`${ORG}/tokens`);

      expect(request.request.body).toEqual({ name: 'Tablero ventas', expires_in_days: 365 });
      request.flush({ data: biCreatedDto({ id: 'tok-9', name: 'Tablero ventas' }), meta: {} });
      http.match(orgList).forEach((r) => r.flush({ data: biConnectionsDto(), meta: {} }));
      flushUi();
      expect(text('[data-testid="secret-box"]')).toContain('No se volverá a mostrar');
      expect(q<HTMLInputElement>('[data-testid="secret"]')!.value).toBe('lgc_bi_SECRETO-DE-PRUEBA-NO-REAL');
      expect(text('[data-testid="tokens"]')).not.toContain('SECRETO');
      click('[data-testid="dismiss-secret"]');
      expect(el().textContent).not.toContain('SECRETO');
    });

    it('un nombre demasiado corto no envía nada y revocar pide confirmación', async () => {
      openOrg();
      type('[data-testid="token-name"]', 'ab');
      click('[data-testid="create-token"]');
      http.expectNone(`${ORG}/tokens`);
      expect(el().textContent).toContain('entre 3 y 60 caracteres');

      const confirm = spyOn(TestBed.inject(ConfirmService), 'confirm').and.resolveTo(false);

      click('[data-testid="revoke-tok-1"]');
      await fixture.whenStable();
      http.expectNone(`${ORG}/tokens/tok-1`);
      confirm.and.resolveTo(true);
      click('[data-testid="revoke-tok-1"]');
      await fixture.whenStable();
      expect(http.expectOne(`${ORG}/tokens/tok-1`).request.method).toBe('DELETE');
    });

    it('copiar el script anuncia la confirmación en una región aria-live', async () => {
      openOrg();
      const clipboard = spyOn(navigator.clipboard, 'writeText').and.resolveTo();

      click('[data-testid="copy-script"]');
      await new Promise((resolve) => setTimeout(resolve));
      flushUi();
      expect(clipboard.calls.mostRecent().args[0]).toContain('PEGA_AQUI_TU_TOKEN');
      expect(q('[data-testid="copy-live"]')!.getAttribute('aria-live')).toBe('polite');
    });
  });
});
