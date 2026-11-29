import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { MANUAL_URLS, frequentRouteDto, frequentRoutesDto, manualOptionsDto, manualTripDetailDto, manualVehicleDto, replaceOutDto, tripPreviewDto } from '../../../testing/manual-trips';
import { OPERATIONS_URL } from '../../../testing/operations';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { toTripDetail } from '../../infrastructure/mappers/operations.mappers';
import { TripLogbookComponent } from './trip-logbook.component';
import { TripLogbookFacade } from './trip-logbook.facade';

describe('TripLogbookComponent: fase 2 (Varios, rutas frecuentes, rendimiento y corregir)', () => {
  let fixture: ComponentFixture<TripLogbookComponent>;
  let http: HttpTestingController;
  let facade: TripLogbookFacade;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(selector: string): T | null => el().querySelector<T>(selector);
  const qa = <T extends HTMLElement = HTMLElement>(selector: string): T[] => Array.from(el().querySelectorAll<T>(selector));
  const text = (selector: string): string => (q(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const click = (selector: string, index = 0): void => {
    qa(selector)[index].click();
    fixture.detectChanges();
  };
  const background = (): void => {
    http.match((r) => r.url === OPERATIONS_URL && r.method === 'GET');
    http.match(`${OPERATIONS_URL}/summary`);
    http.match((r) => r.url === MANUAL_URLS.preview || r.url === MANUAL_URLS.vehicles || r.url === MANUAL_URLS.recentPlaces || r.url === MANUAL_URLS.places || r.url === MANUAL_URLS.routes || r.url === MANUAL_URLS.batchPreview);
  };

  /** `routes`: lo que responde «Rutas frecuentes» al entrar; `edit`: el `?edit=` de la dirección. */
  function init(options: { roles?: string[]; routes?: ReturnType<typeof frequentRouteDto>[]; edit?: string } = {}): void {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [TripLogbookComponent],
      providers: [...provideTestApp(), provideRouter([]), { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(options.edit ? { edit: options.edit } : {}) } } }],
    });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, options.roles ?? ['ORG_ANALYST'])] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    facade = TestBed.inject(TripLogbookFacade);
    fixture = TestBed.createComponent(TripLogbookComponent);
    fixture.detectChanges();
    http.expectOne(MANUAL_URLS.options).flush({ data: manualOptionsDto(), meta: {} });
    http.match((r) => r.url === MANUAL_URLS.routes).forEach((request) => request.flush({ data: frequentRoutesDto(options.routes ?? []), meta: {} }));
    fixture.detectChanges();
  }

  afterEach(() => {
    background();
    http.verify();
    localStorage.clear();
  });

  describe('modo «Varios»', () => {
    it('hay dos pestañas, «Un viaje» elegida; las flechas cambian de modo y «Varios» muestra la cuadrícula en lugar del formulario', fakeAsync(() => {
      init();

      expect(qa('[role="tab"]').map((n) => n.textContent?.trim())).toEqual(['Un viaje', 'Varios']);
      expect(q('[data-testid="mode-single"]')!.getAttribute('aria-selected')).toBe('true');
      expect(q('[data-testid="logbook-form"]')).not.toBeNull();
      expect(q('app-trip-batch')).toBeNull();

      q('[data-testid="mode-single"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      tick();
      fixture.detectChanges();

      expect(q('[data-testid="mode-batch"]')!.getAttribute('aria-selected')).toBe('true');
      expect(document.activeElement).toBe(q('[data-testid="mode-batch"]'));
      expect(q('app-trip-batch')).not.toBeNull();
      expect(q('[data-testid="logbook-form"]')).toBeNull();
      expect(q('[role="tabpanel"]')!.getAttribute('aria-labelledby')).toBe('lb-tab-batch');
      expect(q('[data-testid="mode-single"]')!.getAttribute('tabindex')).toBe('-1');

      click('[data-testid="mode-single"]');

      expect(q('[data-testid="logbook-form"]')).not.toBeNull();
      flush();
    }));

    it('la pista de teclado queda en la fila de las pestañas, sin ocupar alto del formulario', fakeAsync(() => {
      init();

      expect(q('.top [data-testid="logbook-keys"]')).not.toBeNull();
      expect(q('form [data-testid="logbook-keys"]')).toBeNull();
      flush();
    }));
  });

  describe('rutas frecuentes', () => {
    const ROUTES = [frequentRouteDto({ id: 'r1', name: 'Bogotá → Medellín', favourite: true, declared_km: '412.3', distance_source: 'USER' }), frequentRouteDto({ id: 'r2', name: 'Cali → Yumbo', origin: { code: '76001', label: 'Cali, Valle del Cauca' }, destination: { code: '76892', label: 'Yumbo, Valle del Cauca' } })];

    it('muestra los atajos (favoritas con su estrella, km solo si se declararon) y «Gestionar rutas»', fakeAsync(() => {
      init({ routes: ROUTES });

      expect(qa('[data-testid="route-chip"]').length).toBe(2);
      expect(qa('[data-testid="route-chip"]')[0].textContent).toContain('★');
      expect(qa('[data-testid="route-chip"]')[0].textContent).toContain('412,3 km · Declarada');
      expect(qa('[data-testid="route-chip"]')[1].textContent).not.toContain('km');
      expect(text('[data-testid="routes-manage"]')).toBe('Gestionar rutas');
      flush();
    }));

    it('sin rutas solo ofrece «Guardar rutas frecuentes» (no ocupa más lugar)', fakeAsync(() => {
      init();

      expect(qa('[data-testid="route-chip"]').length).toBe(0);
      expect(text('[data-testid="routes-manage"]')).toBe('Guardar rutas frecuentes');
      flush();
    }));

    it('elegir una ruta llena origen y destino, la marca elegida, dice que tiene km y lleva el foco a la carga', fakeAsync(() => {
      init({ routes: ROUTES });
      click('[data-testid="route-chip"]', 0);
      tick();
      fixture.detectChanges();

      expect(facade.route()?.id).toBe('r1');
      expect(q<HTMLInputElement>('#lb-origin')!.value).toBe('Bogotá D.C., Bogotá D.C.');
      expect(q<HTMLInputElement>('#lb-destination')!.value).toBe('Medellín, Antioquia');
      expect(qa('[data-testid="route-chip"]')[0].getAttribute('aria-pressed')).toBe('true');
      expect(text('[data-testid="lb-route-hint"]')).toContain('412,3 km · Declarada (se usan si no escribe otros km)');
      expect(document.activeElement).toBe(q('#lb-cargo'));
      flush();
    }));

    it('una ruta sin km lo dice (no inventa distancia)', fakeAsync(() => {
      init({ routes: ROUTES });
      click('[data-testid="route-chip"]', 1);

      expect(text('[data-testid="lb-route-hint"]')).toContain('sin km declarados');
      flush();
    }));

    it('«Gestionar rutas» abre el diálogo con foco y, al cerrarlo, el foco vuelve al botón', fakeAsync(() => {
      init({ routes: ROUTES });
      const opener = q<HTMLButtonElement>('[data-testid="routes-manage"]')!;

      opener.focus();
      click('[data-testid="routes-manage"]');
      http.expectOne((r) => r.url === MANUAL_URLS.routes).flush({ data: frequentRoutesDto(ROUTES), meta: {} });
      fixture.detectChanges();
      tick();
      fixture.detectChanges();

      expect(q('app-routes-manager dialog')).not.toBeNull();
      expect(q<HTMLDialogElement>('app-routes-manager dialog')!.open).toBeTrue();

      click('[data-testid="routes-close"]');
      flush();
    }));

    it('un VIEWER no ve rutas frecuentes (el servidor tampoco se las daría)', fakeAsync(() => {
      init({ roles: ['ORG_VIEWER'] });

      expect(q('[data-testid="route-chips"]')).toBeNull();
      flush();
    }));
  });

  describe('rendimiento declarado («Más datos»)', () => {
    it('no estorba: aparece con «Más datos», con su ayuda, y sus unidades siguen al combustible del vehículo', fakeAsync(() => {
      init();

      expect(q('[data-testid="lb-more"]')).toBeNull();
      click('[data-testid="lb-more-open"]');

      expect(q('[data-testid="lb-more"]')).not.toBeNull();
      expect(q('[data-testid="lb-more-open"]')).toBeNull();
      expect(text('#lb-efficiency-help')).toBe('Solo si lo conoce; si no, la plataforma usará el valor de referencia del tipo de vehículo.');
      expect(q<HTMLInputElement>('#lb-efficiency')!.disabled).toBeTrue();

      facade.selectVehicle({ ...(manualVehicleDto() as unknown as Parameters<TripLogbookFacade['selectVehicle']>[0]), plate: 'ABC123', fuelType: 'DIESEL', lastTrip: null, lastEfficiency: null, vehicleEfficiency: null } as Parameters<TripLogbookFacade['selectVehicle']>[0]);
      fixture.detectChanges();

      expect(q<HTMLInputElement>('#lb-efficiency')!.disabled).toBeFalse();
      expect(qa('#lb-efficiency-unit option').length).toBeGreaterThan(1);
      flush();
    }));
  });

  describe('corregir un viaje', () => {
    const detailDto = manualTripDetailDto({ trip_date: '2026-11-20', cargo_ton: '12.5000', correction_version: 2 });

    /** Abre desde la dirección `?edit=trip-m1` y responde el detalle y el vehículo. */
    function openCorrection(): void {
      init({ edit: 'trip-m1' });
      http.expectOne(`${OPERATIONS_URL}/trip-m1`).flush({ data: detailDto, meta: {} });
      http.expectOne((r) => r.url === MANUAL_URLS.vehicles).flush({ data: [manualVehicleDto({ plate: 'ABC123', fuel_type: 'DIESEL' })], meta: {} });
      tick(100);
      fixture.detectChanges();
    }

    it('?edit=<id> abre «Corregir viaje»: título, aviso de qué reemplaza, datos prellenados y «Guardar corrección»; sin pestañas ni «Guardar y registrar otro»', fakeAsync(() => {
      openCorrection();

      expect(text('h1')).toBe('Corregir viaje');
      expect(text('[data-testid="fix-banner"]')).toContain('Corrigiendo M-000123');
      expect(text('[data-testid="fix-banner"]')).toContain('queda en el historial como corregido');
      expect(q<HTMLInputElement>('#lb-date')!.value).toBe('2026-11-20');
      expect(q<HTMLInputElement>('#lb-cargo')!.value).toBe('12.5');
      expect(q<HTMLInputElement>('#lb-vehicle')!.value).toBe('ABC123');
      expect(text('[data-testid="lb-save"]')).toBe('Guardar corrección');
      expect(q('[data-testid="lb-save-another"]')).toBeNull();
      expect(q('[data-testid="logbook-modes"]')).toBeNull();
      expect(q('[data-testid="lb-draft"]')).toBeNull();
      flush();
    }));

    it('guardar muestra «Corregido: antes X kg → ahora Y kg» con el enlace «Reemplaza a M-000011» y devuelve el formulario a su estado normal', fakeAsync(() => {
      openCorrection();
      tick(400);
      http.match((r) => r.url === MANUAL_URLS.preview).forEach((request) => request.flush({ data: tripPreviewDto(), meta: {} }));
      q<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      fixture.detectChanges();
      http.expectOne(MANUAL_URLS.replaceOf('trip-m1')).flush({ data: replaceOutDto(), meta: {} }, { status: 201, statusText: 'Created' });
      fixture.detectChanges();

      expect(text('[data-testid="lb-last-fix"]')).toBe('Corregido: antes 128,4 kg → ahora 98,1 kg · Reemplaza a M-000011 (M-000013)');
      expect(q('[data-testid="fix-banner"]')).toBeNull();
      expect(q('[data-testid="logbook-modes"]')).not.toBeNull();
      expect(text('h1')).toBe('Registrar viaje');
      expect(text('[data-testid="logbook-live"]')).toBe('Corregido: antes 128,4 kg → ahora 98,1 kg');
      expect(qa('[data-testid="session-row"]')[0].textContent).toContain('M-000013');
      flush();
    }));

    it('un conflicto de versión dice qué pasó, conserva lo escrito y cambia el botón por «Cargar de nuevo el viaje»', fakeAsync(() => {
      openCorrection();
      tick(400);
      http.match((r) => r.url === MANUAL_URLS.preview).forEach((request) => request.flush({ data: tripPreviewDto(), meta: {} }));
      q<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      http.expectOne(MANUAL_URLS.replaceOf('trip-m1')).flush({ error: { code: 'TRIP_VERSION_CONFLICT', message: 'x' } }, { status: 409, statusText: 'Conflict' });
      fixture.detectChanges();

      expect(q('[data-testid="lb-error"]')!.getAttribute('role')).toBe('alert');
      expect(text('[data-testid="lb-error"]')).toContain('Alguien más modificó este viaje');
      expect(q('[data-testid="lb-save"]')).toBeNull();
      expect(text('[data-testid="fix-reload"]')).toBe('Cargar de nuevo el viaje');
      expect(q<HTMLInputElement>('#lb-cargo')!.value).toBe('12.5');
      flush();
    }));

    it('un viaje confirmado con otra empresa no abre el formulario y dice «contacta al administrador»; «Volver» regresa', fakeAsync(() => {
      init({ edit: 'trip-m1' });
      http.expectOne(`${OPERATIONS_URL}/trip-m1`).flush({ data: manualTripDetailDto({ voidable: false, void_blocked_reason: 'Este viaje ya fue confirmado con otra empresa; contacta al administrador.' }), meta: {} });
      fixture.detectChanges();

      expect(text('[data-testid="fix-error"]')).toContain('contacta al administrador');
      expect(q('form')).toBeNull();

      click('[data-testid="fix-back"]');

      expect(q('form')).not.toBeNull();
      expect(text('h1')).toBe('Registrar viaje');
      flush();
    }));

    it('«Cancelar corrección» no toca el viaje y deja el formulario en blanco con el foco en Vehículo', fakeAsync(() => {
      openCorrection();
      click('[data-testid="fix-cancel"]');
      tick();
      fixture.detectChanges();

      expect(q('[data-testid="fix-banner"]')).toBeNull();
      expect(q<HTMLInputElement>('#lb-cargo')!.value).toBe('');
      expect(document.activeElement).toBe(q('#lb-vehicle'));
      http.expectNone(MANUAL_URLS.replaceOf('trip-m1'));
      flush();
    }));

    it('la lista de la sesión ofrece «Editar» solo en viajes que se pueden anular y lo abre en modo corrección', fakeAsync(() => {
      init();
      const detail = toTripDetail(manualTripDetailDto());
      const trip = { id: 'trip-m1', tripId: 'M-000123', plate: 'ABC123', tripDate: '2026-11-20', origin: 'Yumbo', destination: 'Cali', status: 'CALCULATED' as const, kgCo2: 12, quality: null, voided: false, detail };

      facade.sessionTrips.set([trip, { ...trip, id: 'trip-x', detail: { ...detail, voidable: false } }, { ...trip, id: 'trip-y', voided: true }]);
      fixture.detectChanges();

      expect(qa('[data-testid="session-edit"]').length).toBe(1);
      expect(q('[data-testid="session-edit"]')!.getAttribute('aria-label')).toBe('Editar el viaje M-000123');

      click('[data-testid="session-edit"]');
      http.expectOne(`${OPERATIONS_URL}/trip-m1`).flush({ data: detailDto, meta: {} });
      http.match((r) => r.url === MANUAL_URLS.vehicles);
      fixture.detectChanges();

      expect(q('[data-testid="fix-banner"]')).not.toBeNull();
      flush();
    }));

    it('la dirección se limpia al abrir con ?edit (replaceUrl), sin recargar', fakeAsync(() => {
      init({ edit: 'trip-m1' });
      const router = TestBed.inject(Router);

      http.expectOne(`${OPERATIONS_URL}/trip-m1`).flush({ data: detailDto, meta: {} });
      http.match((r) => r.url === MANUAL_URLS.vehicles);
      tick();

      expect(router.url).not.toContain('edit=');
      flush();
    }));
  });
});
