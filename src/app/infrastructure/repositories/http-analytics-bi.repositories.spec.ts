import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { BI_URL, PLATFORM_BI_URL, biAdminDto, biCatalogDto, biCompanyDto, biConnectionsDto, biCreatedDto, biTokenDto } from '../../../testing/analytics-bi';
import { ORG_ENVIA } from '../../../testing/builders';
import { provideTestApp } from '../../../testing/providers';
import { AnalyticsBiRepository, PlatformBiRepository } from '../../domain/repositories/analytics-bi.repositories';

describe('HttpAnalyticsBiRepository (empresa)', () => {
  let http: HttpTestingController;
  let repository: AnalyticsBiRepository;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    http = TestBed.inject(HttpTestingController);
    repository = TestBed.inject(AnalyticsBiRepository);
  });
  afterEach(() => http.verify());

  it('los tableros de la empresa son un GET bajo /organizations/{org}/bi/dashboards y la empresa no tiene más rutas de BI', () => {
    let seen: unknown;

    repository.dashboards(ORG_ENVIA.id).subscribe((r) => (seen = r));
    http.expectOne(`${BI_URL}/dashboards`).flush({ data: biCompanyDto(), meta: {} });

    expect((seen as { dashboards: { embedUrl: string }[] }).dashboards[0].embedUrl).toContain('powerbi.com');
    expect((repository as unknown as Record<string, unknown>)['tokens']).toBeUndefined();
    expect((repository as unknown as Record<string, unknown>)['catalog']).toBeUndefined();
  });
});

describe('HttpPlatformBiRepository (consola)', () => {
  let http: HttpTestingController;
  let repository: PlatformBiRepository;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    http = TestBed.inject(HttpTestingController);
    repository = TestBed.inject(PlatformBiRepository);
  });
  afterEach(() => http.verify());

  it('tableros: listar, crear, editar (solo las claves presentes), asignar, ordenar y eliminar usan /platform/bi/dashboards', () => {
    repository.dashboards().subscribe();
    http.expectOne(`${PLATFORM_BI_URL}/dashboards`).flush({ data: [biAdminDto()], meta: {} });

    repository.createDashboard({ name: 'Nuevo', description: null, embedUrl: 'https://app.powerbi.com/view?r=FAKE-9', isActive: true }).subscribe();
    const create = http.expectOne(`${PLATFORM_BI_URL}/dashboards`);

    expect([create.request.method, create.request.body]).toEqual(['POST', { name: 'Nuevo', description: null, embed_url: 'https://app.powerbi.com/view?r=FAKE-9', is_active: true }]);
    create.flush({ data: biAdminDto(), meta: {} });

    repository.updateDashboard('d/1', { isActive: false }).subscribe();
    const patch = http.expectOne(`${PLATFORM_BI_URL}/dashboards/d%2F1`);

    expect([patch.request.method, patch.request.body]).toEqual(['PATCH', { is_active: false }]);
    patch.flush({ data: biAdminDto({ is_active: false }), meta: {} });

    repository.assign('d1', ['o1', 'o2']).subscribe();
    const assign = http.expectOne(`${PLATFORM_BI_URL}/dashboards/d1/organizations`);

    expect([assign.request.method, assign.request.body]).toEqual(['PUT', { organization_ids: ['o1', 'o2'] }]);
    assign.flush({ data: biAdminDto(), meta: {} });

    repository.reorder(['b', 'a']).subscribe();
    const order = http.expectOne(`${PLATFORM_BI_URL}/dashboards/order`);

    expect([order.request.method, order.request.body]).toEqual(['PUT', { ids: ['b', 'a'] }]);
    order.flush({ data: [biAdminDto()], meta: {} });

    repository.deleteDashboard('d1').subscribe();
    const del = http.expectOne(`${PLATFORM_BI_URL}/dashboards/d1`);

    expect(del.request.method).toBe('DELETE');
    del.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('la conexión de datos de una empresa (lista, catálogo y tokens) cuelga de /platform/bi/organizations', () => {
    const seen: unknown[] = [];

    repository.organizations(' acme ').subscribe((r) => seen.push(r));
    const list = http.expectOne((r) => r.url === `${PLATFORM_BI_URL}/organizations`);

    expect(list.request.params.get('q')).toBe('acme');
    list.flush({ data: biConnectionsDto(), meta: {} });
    repository.catalog(ORG_ENVIA.id).subscribe((r) => seen.push(r));
    http.expectOne(`${PLATFORM_BI_URL}/organizations/${ORG_ENVIA.id}/datasets`).flush({ data: biCatalogDto(), meta: {} });
    repository.tokens(ORG_ENVIA.id).subscribe((r) => seen.push(r));
    http.expectOne(`${PLATFORM_BI_URL}/organizations/${ORG_ENVIA.id}/tokens`).flush({ data: [biTokenDto()], meta: {} });

    expect((seen[0] as { total: number }).total).toBe(2);
    expect((seen[1] as { datasets: unknown[] }).datasets.length).toBe(2);
    expect((seen[2] as { prefix: string }[])[0].prefix).toBe('lgc_bi_AbCdEfGh');
  });

  it('crear envía solo nombre y vigencia (expires_in_days) y devuelve el secreto', () => {
    let secret = '';

    repository.createToken(ORG_ENVIA.id, { name: 'Tablero', expiresInDays: 90 }).subscribe((r) => (secret = r.secret));
    const request = http.expectOne(`${PLATFORM_BI_URL}/organizations/${ORG_ENVIA.id}/tokens`);

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ name: 'Tablero', expires_in_days: 90 });
    request.flush({ data: biCreatedDto(), meta: {} });
    expect(secret).toContain('lgc_bi_');
  });

  it('sin vigencia no envía expires_in_days (el servidor usa 365) y revocar es DELETE del id', () => {
    repository.createToken(ORG_ENVIA.id, { name: 'Tablero' }).subscribe();
    const create = http.expectOne(`${PLATFORM_BI_URL}/organizations/${ORG_ENVIA.id}/tokens`);

    expect(create.request.body).toEqual({ name: 'Tablero' });
    create.flush({ data: biCreatedDto(), meta: {} });

    let status = '';

    repository.revokeToken(ORG_ENVIA.id, 'tok/1').subscribe((t) => (status = t.status));
    const revoke = http.expectOne(`${PLATFORM_BI_URL}/organizations/${ORG_ENVIA.id}/tokens/tok%2F1`);

    expect(revoke.request.method).toBe('DELETE');
    revoke.flush({ data: biTokenDto({ status: 'revoked', revoked_at: '2026-11-03T00:00:00Z' }), meta: {} });
    expect(status).toBe('revoked');
  });
});
