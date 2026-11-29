import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { MANUAL_URLS, frequentRouteDto, frequentRoutesDto, routeSuggestionDto } from '../../../testing/manual-trips';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { ContextResetRegistry } from '../../core/org/context-reset';
import { CHIP_LIMIT, FrequentRoutesFacade, MANAGE_LIMIT } from './frequent-routes.facade';

describe('FrequentRoutesFacade', () => {
  let http: HttpTestingController;
  let facade: FrequentRoutesFacade;

  const lists = (): TestRequest[] => http.match((r) => r.url === MANUAL_URLS.routes && r.method === 'GET');
  const answerList = (items = [frequentRouteDto()], overrides = {}): void => lists().at(-1)!.flush({ data: frequentRoutesDto(items, overrides), meta: {} });
  /** Tras una mutación se vuelven a pedir la lista completa y los atajos. */
  const answerReloads = (items = [frequentRouteDto()]): void => lists().forEach((request) => request.flush({ data: frequentRoutesDto(items), meta: {} }));

  function setup(roles: string[] = ['ORG_ANALYST']): void {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles)] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    facade = TestBed.inject(FrequentRoutesFacade);
  }

  /** Abre el panel y responde la primera carga. */
  function openWith(items = [frequentRouteDto(), frequentRouteDto({ id: 'route-2', name: 'Cali → Yumbo', favourite: true, declared_km: '18', distance_source: 'ODOMETER' })], viewport = 800): void {
    facade.open(viewport);
    answerList(items);
  }

  afterEach(() => http.verify());

  describe('atajos del formulario', () => {
    it('pide las primeras rutas (favoritas y más usadas primero) con el tope de atajos', () => {
      setup();
      facade.loadChips();
      const request = lists()[0];

      expect(request.request.params.get('limit')).toBe(String(CHIP_LIMIT));
      expect(request.request.params.get('q')).toBeNull();
      request.flush({ data: frequentRoutesDto([frequentRouteDto()]), meta: {} });

      expect(facade.chips.data()?.items.length).toBe(1);
      expect(facade.maxRoutes()).toBe(200);
    });

    it('sin permiso de registrar (VIEWER) no pide nada', () => {
      setup(['ORG_VIEWER']);
      facade.loadChips();

      expect(facade.canManage()).toBeFalse();
      expect(lists().length).toBe(0);
    });
  });

  describe('gestionar rutas', () => {
    beforeEach(() => setup());

    it('abre y pide todas las rutas (hasta 200) y las pagina según el alto de la ventana, sin scroll', () => {
      facade.open(800);
      const request = lists()[0];

      expect(request.request.params.get('limit')).toBe(String(MANAGE_LIMIT));
      request.flush({ data: frequentRoutesDto(Array.from({ length: 20 }, (_, index) => frequentRouteDto({ id: `r-${index}`, name: `Ruta ${index}` }))), meta: {} });

      expect(facade.isOpen()).toBeTrue();
      expect(facade.pageSize()).toBe(8);
      expect(facade.pageCount()).toBe(3);
      expect(facade.pageRoutes().map((r) => r.name)[0]).toBe('Ruta 0');

      facade.goToPage(2);

      expect(facade.pageRoutes().length).toBe(4);

      facade.goToPage(-4);

      expect(facade.page()).toBe(0);
    });

    it('con poco alto (650) caben menos filas, nunca menos de tres', () => {
      facade.open(650);
      answerList();

      expect(facade.pageSize()).toBe(6);

      facade.open(300);
      answerList();

      expect(facade.pageSize()).toBe(3);
    });

    it('buscar espera 250 ms y manda q; la búsqueda vuelve a la primera página', fakeAsync(() => {
      openWith();
      facade.goToPage(1);
      facade.setQuery('  cali ');
      tick(249);

      expect(lists().length).toBe(0);

      tick(1);
      const request = lists()[0];

      expect(request.request.params.get('q')).toBe('cali');
      request.flush({ data: frequentRoutesDto([]), meta: {} });

      expect(facade.page()).toBe(0);
      expect(facade.empty()).toBeFalse();
      expect(facade.routes().length).toBe(0);
    }));

    it('sin rutas y sin búsqueda es el estado vacío que explica el valor; con búsqueda sin resultados, no', () => {
      facade.open(800);
      answerList([]);

      expect(facade.empty()).toBeTrue();

      facade.query.set('xyz');

      expect(facade.empty()).toBeFalse();
    });

    it('al llegar a 200 rutas avisa del límite', () => {
      facade.open(800);
      answerList(Array.from({ length: 5 }, (_, index) => frequentRouteDto({ id: `r-${index}` })), { total: 200, max_routes: 200 });

      expect(facade.limitReached()).toBeTrue();
      expect(facade.maxRoutes()).toBe(200);
    });

    it('marcar favorita manda PATCH solo con favourite y vuelve a cargar la lista y los atajos', () => {
      openWith();
      facade.toggleFavourite(facade.routes()[0]);
      const patch = http.expectOne(MANUAL_URLS.routeOf('route-1'));

      expect(patch.request.method).toBe('PATCH');
      expect(patch.request.body).toEqual({ favourite: true });
      expect(facade.busyKey()).toBe('route-1');
      patch.flush({ data: frequentRouteDto({ favourite: true }) });

      expect(facade.busyKey()).toBeNull();
      expect(facade.announcement()).toBe('Se marcó como favorita.');
      expect(lists().length).toBe(2);
      facade.chips.reset();
    });

    it('editar: sin km declarados borra los km (declared_km null) y conserva el nombre', () => {
      openWith();
      facade.startEdit(facade.routes()[1]);

      expect(facade.editing()).toEqual({ id: 'route-2', name: 'Cali → Yumbo', km: '18', source: 'ODOMETER' });

      facade.changeEdit({ km: '  ', name: ' Mi ruta ' });
      facade.saveEdit();
      const patch = http.expectOne(MANUAL_URLS.routeOf('route-2'));

      expect(patch.request.body).toEqual({ name: 'Mi ruta', declared_km: null });
      patch.flush({ data: frequentRouteDto() });

      expect(facade.editing()).toBeNull();
      answerReloads();
    });

    it('editar: km con coma y procedencia viajan como declarados; los km vienen en blanco si la ruta no los tiene', () => {
      openWith();
      facade.startEdit(facade.routes()[0]);

      expect(facade.editing()?.km).toBe('');

      facade.changeEdit({ km: '412,5', source: 'USER' });
      facade.saveEdit();
      const patch = http.expectOne(MANUAL_URLS.routeOf('route-1'));

      expect(patch.request.body).toEqual({ name: 'Bogotá → Medellín', declared_km: '412.5', distance_source: 'USER' });
      patch.flush({ data: frequentRouteDto() });
      answerReloads();
    });

    it('km que no son número o son cero no se envían y se explican', () => {
      openWith();
      facade.startEdit(facade.routes()[0]);
      facade.changeEdit({ km: 'mucho' });
      facade.saveEdit();

      expect(facade.error()?.message).toContain('km');
      facade.changeEdit({ km: '0' });
      facade.saveEdit();

      expect(facade.editing()).not.toBeNull();
      http.expectNone(MANUAL_URLS.routeOf('route-1'));
    });

    it('un 422 del servidor al editar se conserva con la edición abierta', () => {
      openWith();
      facade.startEdit(facade.routes()[0]);
      facade.changeEdit({ km: '9999' });
      facade.saveEdit();
      http.expectOne(MANUAL_URLS.routeOf('route-1')).flush({ error: { code: 'INVALID_FIELD_VALUE', message: 'x', details: [{ field: 'declared_km', message: 'Demasiados km', type: 'value_error' }] } }, { status: 422, statusText: 'Unprocessable' });

      expect(facade.error()?.code).toBe('INVALID_FIELD_VALUE');
      expect(facade.editing()).not.toBeNull();
      expect(facade.busyKey()).toBeNull();
    });

    it('borrar pide confirmación en la misma fila: cancelar no borra y confirmar manda DELETE', () => {
      openWith();
      facade.askRemove('route-1');

      expect(facade.confirmingId()).toBe('route-1');
      facade.cancelRemove();

      expect(facade.confirmingId()).toBeNull();
      http.expectNone(MANUAL_URLS.routeOf('route-1'));

      facade.askRemove('route-1');
      facade.confirmRemove('route-1');
      const request = http.expectOne(MANUAL_URLS.routeOf('route-1'));

      expect(request.request.method).toBe('DELETE');
      request.flush({ data: { id: 'route-1', deleted: true }, meta: {} });

      expect(facade.confirmingId()).toBeNull();
      expect(facade.announcement()).toBe('Ruta eliminada.');
      answerReloads([]);
    });

    it('una ruta que ya no existe (404) se avisa y la lista se actualiza al cerrar', () => {
      openWith();
      facade.askRemove('route-1');
      facade.confirmRemove('route-1');
      http.expectOne(MANUAL_URLS.routeOf('route-1')).flush({ error: { code: 'ROUTE_NOT_FOUND', message: 'x' } }, { status: 404, statusText: 'Not Found' });

      expect(facade.error()?.code).toBe('ROUTE_NOT_FOUND');
      expect(facade.error()?.message).toContain('ya no existe');
    });
  });

  describe('sugeridas', () => {
    beforeEach(() => setup());

    it('la pestaña pide las sugeridas y «Guardar como ruta» crea la ruta solo con el par, sin km', () => {
      openWith();
      facade.setTab('suggested');
      http.expectOne(MANUAL_URLS.routeSuggestions).flush({ data: [routeSuggestionDto()], meta: {} });
      facade.saveSuggestion(facade.suggestions.data()![0]);
      const post = http.expectOne((r) => r.url === MANUAL_URLS.routes && r.method === 'POST');

      expect(post.request.body).toEqual({ origin: '76892', destination: '76147' });
      post.flush({ data: frequentRouteDto() }, { status: 201, statusText: 'Created' });

      // Vuelve a pedir las sugeridas (esa ya no lo es), la lista y los atajos.
      http.expectOne(MANUAL_URLS.routeSuggestions).flush({ data: [], meta: {} });
      answerReloads();

      expect(facade.suggestions.data()).toEqual([]);
      expect(facade.announcement()).toBe('Ruta guardada.');
    });

    it('si la empresa llegó al máximo, el 409 explica que debe eliminar alguna', () => {
      openWith();
      facade.saveSuggestion({ origin: { code: '1', label: 'A' }, destination: { code: '2', label: 'B' }, uses: 1, lastUsed: null });
      http.expectOne((r) => r.url === MANUAL_URLS.routes && r.method === 'POST').flush({ error: { code: 'ROUTE_LIMIT_REACHED', message: 'x' } }, { status: 409, statusText: 'Conflict' });

      expect(facade.error()?.code).toBe('ROUTE_LIMIT_REACHED');
      expect(facade.error()?.message).toContain('máximo');
    });
  });

  it('cambiar de empresa cierra el panel y borra lo que había', () => {
    setup();
    openWith();
    facade.startEdit(facade.routes()[0]);
    TestBed.inject(ContextResetRegistry).resetAll();

    expect(facade.isOpen()).toBeFalse();
    expect(facade.editing()).toBeNull();
    expect(facade.all.data()).toBeNull();
  });
});
