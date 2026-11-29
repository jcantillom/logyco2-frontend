import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { DUPLICATES_URL, duplicateDtos, duplicatesBody } from '../../../testing/duplicates';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { AUTO_RESOLVED_PAGE_SIZE, AutoResolvedFacade } from './auto-resolved.facade';

describe('AutoResolvedFacade', () => {
  let http: HttpTestingController;
  let facade: AutoResolvedFacade;
  const listRequest = () => http.expectOne((r) => r.url === DUPLICATES_URL && r.params.get('resolution') === 'auto');

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN'])] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    facade = TestBed.inject(AutoResolvedFacade);
  });
  afterEach(() => http.verify());

  it('la primera carga pide el tamaño inicial y solo los resueltos automáticamente', () => {
    facade.load();
    const request = listRequest();

    expect(request.request.params.get('page_size')).toBe(String(AUTO_RESOLVED_PAGE_SIZE));
    request.flush(duplicatesBody(duplicateDtos(10), 271, 10));
    expect(facade.list.data()?.total).toBe(271);
  });

  it('applyFit pide el nuevo tamaño conservando la primera fila visible y sin pasar por «cargando»', () => {
    facade.load({ page: 3 });
    listRequest().flush(duplicatesBody(duplicateDtos(10), 271, 10, 3));
    facade.applyFit(15);
    const request = listRequest();

    expect(request.request.params.get('page_size')).toBe('15');
    // La fila 21 (inicio de la página 3 de 10) cae en la página 2 de 15 (filas 16 a 30).
    expect(request.request.params.get('page')).toBe('2');
    expect(facade.list.status()).toBe('ready');
    request.flush(duplicatesBody(duplicateDtos(15), 271, 15, 2));
  });

  it('applyFit no pide nada si el tamaño no cambia o si todo ya cabe', () => {
    facade.load();
    listRequest().flush(duplicatesBody(duplicateDtos(3), 3, 10));
    facade.applyFit(AUTO_RESOLVED_PAGE_SIZE);
    facade.applyFit(20);
    facade.applyFit(5);
    http.expectNone((r) => r.url === DUPLICATES_URL);
    expect(facade.pageSize()).toBe(AUTO_RESOLVED_PAGE_SIZE);
  });
});
