import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { MANUAL_URLS, frequentRouteDto, frequentRoutesDto, routeSuggestionDto } from '../../../testing/manual-trips';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { FrequentRoutesFacade } from './frequent-routes.facade';
import { RoutesManagerComponent } from './routes-manager.component';

describe('RoutesManagerComponent («Gestionar rutas»)', () => {
  let fixture: ComponentFixture<RoutesManagerComponent>;
  let http: HttpTestingController;
  let facade: FrequentRoutesFacade;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(selector: string): T | null => el().querySelector<T>(selector);
  const qa = <T extends HTMLElement = HTMLElement>(selector: string): T[] => Array.from(el().querySelectorAll<T>(selector));
  const text = (selector: string): string => (q(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const click = (selector: string, index = 0): void => {
    qa(selector)[index].click();
    fixture.detectChanges();
  };
  const reload = (items = [frequentRouteDto()]): void => {
    http.match((r) => r.url === MANUAL_URLS.routes && r.method === 'GET').forEach((request) => request.flush({ data: frequentRoutesDto(items), meta: {} }));
    fixture.detectChanges();
  };

  const ROUTES = [
    frequentRouteDto({ id: 'r1', name: 'Bogotá → Medellín', favourite: true, uses_count: 9 }),
    frequentRouteDto({ id: 'r2', name: 'Cali → Yumbo', origin: { code: '76001', label: 'Cali, Valle del Cauca' }, destination: { code: '76892', label: 'Yumbo, Valle del Cauca' }, declared_km: '18', distance_source: 'ODOMETER', uses_count: 1 }),
  ];

  function open(items = ROUTES, viewport = 800, overrides = {}): void {
    TestBed.configureTestingModule({ imports: [RoutesManagerComponent], providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ANALYST'])] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    facade = TestBed.inject(FrequentRoutesFacade);
    facade.open(viewport);
    http.expectOne((r) => r.url === MANUAL_URLS.routes).flush({ data: frequentRoutesDto(items, overrides), meta: {} });
    fixture = TestBed.createComponent(RoutesManagerComponent);
    fixture.detectChanges();
    TestBed.tick();
    fixture.detectChanges();
  }

  afterEach(() => {
    http.match((r) => r.url === MANUAL_URLS.routes || r.url === MANUAL_URLS.routeSuggestions);
    http.verify();
  });

  it('abre un diálogo modal con foco en el título, las rutas con su procedencia de km solo si existen y las favoritas marcadas', fakeAsync(() => {
    open();

    expect(q<HTMLDialogElement>('dialog')!.open).toBeTrue();
    expect(document.activeElement).toBe(q('#rt-title'));
    expect(text('#rt-title')).toBe('Rutas frecuentes');
    expect(qa('[data-testid="route-row"]').length).toBe(2);
    expect(qa('[data-testid="route-row"]')[0].textContent).toContain('9 usos');
    expect(qa('[data-testid="route-row"]')[0].textContent).not.toContain('km');
    expect(qa('[data-testid="route-row"]')[1].textContent).toContain('18 km · Odómetro');
    expect(qa('[data-testid="route-favourite"]')[0].getAttribute('aria-pressed')).toBe('true');
    expect(qa('[data-testid="route-favourite"]')[1].getAttribute('aria-label')).toBe('Marcar como favorita Cali → Yumbo');
    expect(text('[data-testid="tab-mine"]')).toBe('Mis rutas (2)');
    flush();
  }));

  it('estado vacío: explica para qué sirven las rutas y no pide buscar', fakeAsync(() => {
    open([]);

    expect(text('[data-testid="routes-empty"]')).toContain('Aún no tienes rutas frecuentes');
    expect(text('[data-testid="routes-empty"]')).toContain('con un clic');
    expect(q('[data-testid="routes-search"]')).toBeNull();
    flush();
  }));

  it('al llegar al máximo avisa y deshabilita guardar sugeridas', fakeAsync(() => {
    open(ROUTES, 800, { total: 200, max_routes: 200 });

    expect(text('[data-testid="routes-limit"]')).toContain('máximo de 200 rutas');

    click('[data-testid="tab-suggested"]');
    http.expectOne(MANUAL_URLS.routeSuggestions).flush({ data: [routeSuggestionDto()], meta: {} });
    fixture.detectChanges();

    expect(q<HTMLButtonElement>('[data-testid="suggestion-save"]')!.disabled).toBeTrue();
    flush();
  }));

  it('pagina sin scroll: solo las filas que caben y «Anterior/Siguiente» con el rango', fakeAsync(() => {
    open(Array.from({ length: 13 }, (_, index) => frequentRouteDto({ id: `r-${index}`, name: `Ruta ${index}` })), 650);

    expect(qa('[data-testid="route-row"]').length).toBe(6);
    expect(text('[data-testid="routes-range"]')).toBe('Rutas 1–6 de 13');
    expect(q<HTMLButtonElement>('[data-testid="routes-prev"]')!.disabled).toBeTrue();

    click('[data-testid="routes-next"]');
    click('[data-testid="routes-next"]');

    expect(text('[data-testid="routes-range"]')).toBe('Rutas 13–13 de 13');
    expect(qa('[data-testid="route-row"]').length).toBe(1);
    expect(q<HTMLButtonElement>('[data-testid="routes-next"]')!.disabled).toBeTrue();
    flush();
  }));

  it('buscar manda la consulta tras la pausa y «No hay rutas con ese texto» si no hay resultados', fakeAsync(() => {
    open();
    const search = q<HTMLInputElement>('[data-testid="routes-search"]')!;

    search.value = 'zzz';
    search.dispatchEvent(new Event('input'));
    tick(250);
    const request = http.expectOne((r) => r.url === MANUAL_URLS.routes);

    expect(request.request.params.get('q')).toBe('zzz');
    request.flush({ data: frequentRoutesDto([]), meta: {} });
    fixture.detectChanges();

    expect(text('[data-testid="routes-none"]')).toBe('No hay rutas con ese texto.');
    expect(q('[data-testid="routes-empty"]')).toBeNull();
    flush();
  }));

  it('marcar favorita manda el PATCH y anuncia el resultado', fakeAsync(() => {
    open();
    click('[data-testid="route-favourite"]', 1);
    const patch = http.expectOne(MANUAL_URLS.routeOf('r2'));

    expect(patch.request.body).toEqual({ favourite: true });
    patch.flush({ data: frequentRouteDto() });
    reload();

    expect(text('[data-testid="routes-live"]')).toBe('Se marcó como favorita.');
    flush();
  }));

  describe('editar', () => {
    it('abre en la misma fila con nombre y km (en blanco si no hay) y la ayuda de «solo si conoces la distancia real»', fakeAsync(() => {
      open();
      click('[data-testid="route-edit-open"]', 0);

      expect(q<HTMLInputElement>('[data-testid="edit-name"]')!.value).toBe('Bogotá → Medellín');
      expect(q<HTMLInputElement>('[data-testid="edit-km"]')!.value).toBe('');
      expect(text('[data-testid="routes-km-help"]')).toBe('Solo si conoces la distancia real; LoGyCO₂ no propone distancias para viajes dentro de un mismo municipio.');
      expect(q('[data-testid="edit-source"]')).toBeNull();
      expect(q('[data-testid="edit-km"]')!.getAttribute('aria-describedby')).toBe('rt-km-help');

      const km = q<HTMLInputElement>('[data-testid="edit-km"]')!;

      km.value = '412,5';
      km.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      expect(q('[data-testid="edit-source"]')).not.toBeNull();
      expect(qa('[data-testid="edit-source"] label').map((n) => n.textContent?.trim())).toEqual(['Declarada', 'Odómetro']);
      flush();
    }));

    it('Enter guarda, Cancelar descarta; guardar manda el PATCH y cierra la edición', fakeAsync(() => {
      open();
      click('[data-testid="route-edit-open"]', 1);

      expect(q<HTMLInputElement>('[data-testid="edit-km"]')!.value).toBe('18');

      q<HTMLInputElement>('[data-testid="edit-km"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      const patch = http.expectOne(MANUAL_URLS.routeOf('r2'));

      expect(patch.request.body).toEqual({ name: 'Cali → Yumbo', declared_km: '18', distance_source: 'ODOMETER' });
      patch.flush({ data: frequentRouteDto() });
      reload();

      expect(q('[data-testid="route-edit"]')).toBeNull();

      click('[data-testid="route-edit-open"]', 0);
      click('[data-testid="edit-cancel"]');

      expect(q('[data-testid="route-edit"]')).toBeNull();
      flush();
    }));
  });

  describe('eliminar', () => {
    it('pide confirmación en la misma fila; cancelar no borra y confirmar manda DELETE', fakeAsync(() => {
      open();
      click('[data-testid="route-delete"]', 0);

      expect(qa('[data-testid="route-row"]')[0].textContent).toContain('¿Eliminar esta ruta?');
      expect(q('[role="group"]')!.getAttribute('aria-label')).toBe('Confirmar eliminar Bogotá → Medellín');

      click('[data-testid="route-cancel-delete"]');

      expect(q('[data-testid="route-confirm-delete"]')).toBeNull();

      click('[data-testid="route-delete"]', 0);
      click('[data-testid="route-confirm-delete"]');
      const request = http.expectOne(MANUAL_URLS.routeOf('r1'));

      expect(request.request.method).toBe('DELETE');
      request.flush({ data: { id: 'r1', deleted: true }, meta: {} });
      reload([ROUTES[1]]);

      expect(qa('[data-testid="route-row"]').length).toBe(1);
      expect(text('[data-testid="routes-live"]')).toBe('Ruta eliminada.');
      flush();
    }));

    it('un 404 al borrar se dice con el mensaje del catálogo, como alerta', fakeAsync(() => {
      open();
      click('[data-testid="route-delete"]', 0);
      click('[data-testid="route-confirm-delete"]');
      http.expectOne(MANUAL_URLS.routeOf('r1')).flush({ error: { code: 'ROUTE_NOT_FOUND', message: 'x' } }, { status: 404, statusText: 'Not Found' });
      fixture.detectChanges();

      expect(q('[data-testid="routes-error"]')!.getAttribute('role')).toBe('alert');
      expect(text('[data-testid="routes-error"]')).toContain('ya no existe');
      flush();
    }));
  });

  describe('sugeridas', () => {
    it('lista los pares con su frecuencia (sin km) y «Guardar como ruta» los crea sin km', fakeAsync(() => {
      open();
      click('[data-testid="tab-suggested"]');
      http.expectOne(MANUAL_URLS.routeSuggestions).flush({ data: [routeSuggestionDto()], meta: {} });
      fixture.detectChanges();

      expect(q('[data-testid="tab-suggested"]')!.getAttribute('aria-selected')).toBe('true');
      expect(text('[data-testid="suggestion"]')).toContain('Yumbo, Valle del Cauca → Cartago, Valle del Cauca');
      expect(text('[data-testid="suggestion"]')).toContain('9 viajes');
      expect(text('[data-testid="suggestion"]')).not.toContain(' km');

      click('[data-testid="suggestion-save"]');
      const post = http.expectOne((r) => r.url === MANUAL_URLS.routes && r.method === 'POST');

      expect(post.request.body).toEqual({ origin: '76892', destination: '76147' });
      post.flush({ data: frequentRouteDto() }, { status: 201, statusText: 'Created' });
      http.expectOne(MANUAL_URLS.routeSuggestions).flush({ data: [], meta: {} });
      reload();

      expect(text('[data-testid="suggestions-empty"]')).toContain('Todavía no hay sugeridas');
      flush();
    }));
  });

  it('Cerrar cierra el diálogo y avisa a la pantalla (el evento de cierre del diálogo)', async () => {
    open();
    let closed = 0;

    fixture.componentInstance.closed.subscribe(() => closed++);
    click('[data-testid="routes-close"]');
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(q<HTMLDialogElement>('dialog')!.open).toBeFalse();
    expect(closed).toBe(1);
  });

  it('el CSS usa solo tokens, tintes permitidos y ninguna región con scroll', fakeAsync(() => {
    open();
    const css = Array.from(document.querySelectorAll('style'))
      .map((st) => (st.textContent ?? '').replace(/\[_ng(?:content|host)-[^\]]+\]/g, '').replace(/\s+/g, ' '))
      .filter((c) => c.includes('dialog.routes'))
      .join('\n');

    expect(css).toContain('.rtabs');
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}(?![0-9a-zA-Z-])/);
    expect(css).not.toMatch(/overflow(-y|-x)?:\s*(auto|scroll)/);

    for (const m of Array.from(css.matchAll(/color-mix\(in srgb, [^,]+ (\d+)%/g))) expect([14, 20, 40, 60, 80]).toContain(Number(m[1]));
    flush();
  }));
});
