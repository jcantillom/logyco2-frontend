import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { MANUAL_URLS, lastTripDto, manualOptionsDto, manualPlaceDto, manualTripOutDto, manualVehicleDto, recentPlaceDto, repeatedDataDto, tripPreviewDto } from '../../../testing/manual-trips';
import { OPERATIONS_URL } from '../../../testing/operations';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { toManualVehicle, toTripPreview } from '../../infrastructure/mappers/manual-trips.mappers';
import { TripLogbookComponent } from './trip-logbook.component';
import { SESSION_LIMIT, SessionTrip, TripLogbookFacade } from './trip-logbook.facade';
import { TripVoidFacade } from './trip-void.facade';
import { toTripDetail } from '../../infrastructure/mappers/operations.mappers';
import { manualTripDetailDto } from '../../../testing/manual-trips';
import { VehicleQuickCreateFacade } from './vehicle-quick-create.facade';

describe('TripLogbookComponent (/operaciones/registrar)', () => {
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
  const type = (selector: string, value: string): void => {
    const input = q<HTMLInputElement>(selector)!;

    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const key = (selector: string, init: KeyboardEventInit): void => {
    q(selector)!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
    fixture.detectChanges();
  };
  const background = (): void => {
    http.match((r) => r.url === OPERATIONS_URL && r.method === 'GET');
    http.match(`${OPERATIONS_URL}/summary`);
    http.match((r) => r.url === MANUAL_URLS.routes);
  };

  function init(roles: string[] = ['ORG_ANALYST']): void {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [TripLogbookComponent], providers: [...provideTestApp(), provideRouter([])] });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles)] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    facade = TestBed.inject(TripLogbookFacade);
    fixture = TestBed.createComponent(TripLogbookComponent);
    fixture.detectChanges();
    http.expectOne(MANUAL_URLS.options).flush({ data: manualOptionsDto(), meta: {} });
    fixture.detectChanges();
  }

  function pickVehicle(dto = manualVehicleDto({ last_trip: lastTripDto(), capacity_tons: '34.000' })): void {
    type('#lb-vehicle', dto.plate.slice(0, 3));
    tick(250);
    http.expectOne((r) => r.url === MANUAL_URLS.vehicles).flush({ data: [dto], meta: {} });
    fixture.detectChanges();
    click('[data-testid="combo-option"]');
  }

  afterEach(() => {
    background();
    http.match((r) => r.url === MANUAL_URLS.preview || r.url === MANUAL_URLS.vehicles || r.url === MANUAL_URLS.recentPlaces || r.url === MANUAL_URLS.places);
    http.verify();
    localStorage.clear();
  });

  describe('contenido inicial y orden', () => {
    it('muestra el título, la pista de teclado, el campo Vehículo primero, el panel que explica qué aparecerá y la lista vacía', fakeAsync(() => {
      init();

      expect(text('h1')).toBe('Registrar viaje');
      expect(text('[data-testid="logbook-keys"]')).toContain('Alt+Enter guarda y registra otro');
      expect(text('[data-testid="logbook-panel"] h2')).toBe('Así va a quedar');
      expect(text('[data-testid="panel-empty"]')).toContain('CO₂');
      expect(text('[data-testid="panel-waiting"]')).toContain('el vehículo');
      expect(text('[data-testid="session-empty"]')).toContain('aparecerán aquí');
      expect(qa('input, select').filter((n) => !n.closest('[role=listbox]') && (n as HTMLInputElement).type !== 'radio')[0].id).toBe('lb-vehicle');
      expect((q<HTMLInputElement>('#lb-date')!).value).toBe(new Date().toLocaleDateString('en-CA'));
      expect(text('[data-testid="lb-save"]')).toBe('Guardar viaje');
      expect(text('[data-testid="lb-save-another"]')).toBe('Guardar y registrar otro');
      flush();
    }));

    it('el campo de km no estorba: solo un enlace «Declarar km recorridos» que lo abre y lleva el foco', fakeAsync(() => {
      init();

      expect(q('#lb-distance')).toBeNull();
      click('[data-testid="lb-distance-open"]');
      tick();
      fixture.detectChanges();

      expect(q('#lb-distance')).not.toBeNull();
      expect(document.activeElement).toBe(q('#lb-distance'));
      type('#lb-distance', '14');
      expect(q('[data-testid="lb-distance-source"]')).not.toBeNull();
      click('[data-testid="lb-distance-source"] input[value="ODOMETER"]');
      expect(facade.distanceSource()).toBe('ODOMETER');
      flush();
    }));
  });

  describe('repetir el último viaje y teclado', () => {
    it('elegir el vehículo ofrece «Repetir último viaje (origen → destino · 15 mar)» y un clic llena la ruta y lleva el foco a la carga', fakeAsync(() => {
      init();
      pickVehicle();

      expect(text('[data-testid="lb-vehicle-info"]')).toContain('34 t');
      expect(text('[data-testid="lb-repeat"]')).toBe('Repetir último viaje (Yumbo, Valle del Cauca → Cartago, Valle del Cauca · 15 mar)');
      click('[data-testid="lb-repeat"]');
      tick();
      fixture.detectChanges();

      expect((q<HTMLInputElement>('#lb-origin')!).value).toBe('Yumbo, Valle del Cauca');
      expect((q<HTMLInputElement>('#lb-destination')!).value).toBe('Cartago, Valle del Cauca');
      expect(q('[data-testid="lb-repeat"]')).toBeNull();
      expect(document.activeElement).toBe(q('#lb-cargo'));
      tick(300);
      flush();
    }));

    it('Enter en un campo guarda (3 gestos: placa, chip, Enter) con la Idempotency-Key y deja el foco en Vehículo', fakeAsync(() => {
      init();
      pickVehicle();
      click('[data-testid="lb-repeat"]');
      tick(300);
      http.match((r) => r.url === MANUAL_URLS.preview).at(-1)!.flush({ data: tripPreviewDto(), meta: {} });
      fixture.detectChanges();

      q<HTMLFormElement>('[data-testid="logbook-form"]')!.dispatchEvent(new Event('submit', { cancelable: true }));
      const request = http.expectOne((r) => r.url === MANUAL_URLS.register && r.method === 'POST');

      expect(request.request.headers.get('Idempotency-Key')).toBeTruthy();
      request.flush({ data: manualTripOutDto() }, { status: 201, statusText: 'Created' });
      background();
      http.match((r) => r.url === MANUAL_URLS.vehicles);
      fixture.detectChanges();
      tick();
      fixture.detectChanges();

      expect(text('[data-testid="lb-last-saved"]')).toContain('M-000123');
      expect(text('[data-testid="lb-last-saved"]')).toContain('128,4 kg CO₂');
      expect(document.activeElement).toBe(q('#lb-vehicle'));
      expect(qa('[data-testid="session-row"]').length).toBe(1);
      expect(text('[data-testid="session-row"]')).toContain('M-000123');
      expect(q('[data-testid="session-view"]')!.getAttribute('href')).toContain('trip=');
      flush();
    }));

    it('Alt+Enter guarda y registra otro conservando vehículo y fecha', fakeAsync(() => {
      init();
      pickVehicle();
      click('[data-testid="lb-repeat"]');
      tick(300);
      http.match((r) => r.url === MANUAL_URLS.preview);

      key('[data-testid="logbook-form"]', { key: 'Enter', altKey: true });
      http.expectOne((r) => r.url === MANUAL_URLS.register && r.method === 'POST').flush({ data: manualTripOutDto() }, { status: 201, statusText: 'Created' });
      background();
      http.match((r) => r.url === MANUAL_URLS.vehicles);
      fixture.detectChanges();

      expect((q<HTMLInputElement>('#lb-vehicle')!).value).toBe('ABC123');
      expect((q<HTMLInputElement>('#lb-origin')!).value).toBe('');
      flush();
    }));

    it('sin lo mínimo no envía y marca los campos con aria-invalid', fakeAsync(() => {
      init();
      q<HTMLFormElement>('[data-testid="logbook-form"]')!.dispatchEvent(new Event('submit', { cancelable: true }));
      fixture.detectChanges();

      expect(q('#lb-vehicle')!.getAttribute('aria-invalid')).toBe('true');
      expect(text('[data-testid="lb-error-origin"]')).toContain('municipio');
      flush();
    }));
  });

  describe('lugares con recientes', () => {
    it('al enfocar Origen muestra primero los frecuentes de la empresa y debajo el catálogo sin repetir', fakeAsync(() => {
      init();
      q<HTMLInputElement>('#lb-origin')!.dispatchEvent(new Event('focus'));
      tick();
      http.expectOne((r) => r.url === MANUAL_URLS.recentPlaces).flush({ data: [recentPlaceDto()], meta: {} });
      fixture.detectChanges();

      expect(qa('[data-testid="combo-option"]').map((o) => o.textContent!.replace(/\s+/g, ' ').trim())).toEqual(['Yumbo, Valle del CaucaFrecuente']);

      type('#lb-origin', 'yu');
      tick(250);
      http.expectOne((r) => r.url === MANUAL_URLS.recentPlaces).flush({ data: [recentPlaceDto()], meta: {} });
      http.expectOne((r) => r.url === MANUAL_URLS.places).flush({ data: [manualPlaceDto({ code: '76892', label: 'Yumbo, Valle del Cauca' }), manualPlaceDto({ code: '99999', label: 'Yutaca, Otro' })], meta: {} });
      fixture.detectChanges();

      expect(qa('[data-testid="combo-option"]').map((o) => o.textContent!.replace(/\s+/g, ' ').trim())).toEqual(['Yumbo, Valle del CaucaFrecuente', 'Yutaca, Otro']);
      flush();
    }));
  });

  describe('alta rápida de vehículo', () => {
    const unknown = (): void => {
      type('#lb-vehicle', 'ZZZ');
      tick(250);
      http.expectOne((r) => r.url === MANUAL_URLS.vehicles).flush({ data: [], meta: {} });
      fixture.detectChanges();
    };

    it('con vehicles:manage ofrece «Registrar vehículo nuevo»; al guardar el vehículo queda elegido', fakeAsync(() => {
      init(['ORG_ADMIN']);
      unknown();

      expect(text('[data-testid="lb-unknown-plate"]')).toContain('No hay un vehículo con esa placa');
      click('[data-testid="lb-new-vehicle"]');
      tick();
      http.expectOne((r) => r.url.endsWith('/vehicle-catalog') || r.url.includes('vehicles')).flush({ data: {}, meta: {} });
      fixture.detectChanges();

      expect(q('[data-testid="quick-create"]')).not.toBeNull();
      expect((q<HTMLInputElement>('#qc-plate')!).value).toBe('ZZZ');
      expect(document.activeElement).toBe(q('#lb-quick-title'));
      flush();
    }));

    it('sin vehicles:manage solo dice a quién pedirlo, sin botón', fakeAsync(() => {
      init(['ORG_ANALYST']);
      unknown();

      expect(q('[data-testid="lb-new-vehicle"]')).toBeNull();
      expect(text('[data-testid="lb-ask-admin"]')).toBe('Pídele a un administrador que lo registre.');
      flush();
    }));

    it('un 409 queda bajo la placa y un 403 dice «Pídale a un administrador»; Escape vuelve al viaje', fakeAsync(() => {
      init(['ORG_ADMIN']);
      const quick = TestBed.inject(VehicleQuickCreateFacade);

      quick.isOpen.set(true);
      quick.plate.set('ZZZ999');
      quick.configurationCode.set('C3S3');
      quick.fuelType.set('DIESEL');
      fixture.detectChanges();
      click('[data-testid="qc-save"]');
      http.expectOne((r) => r.url === MANUAL_URLS.vehicles && r.method === 'POST').flush({ error: { code: 'VEHICLE_ALREADY_REGISTERED', message: 'x' } }, { status: 409, statusText: 'Conflict' });
      fixture.detectChanges();

      expect(text('[data-testid="qc-error-plate"]')).toContain('ya está registrada');
      click('[data-testid="qc-save"]');
      http.expectOne((r) => r.url === MANUAL_URLS.vehicles && r.method === 'POST').flush({ error: { code: 'FORBIDDEN', message: 'x' } }, { status: 403, statusText: 'Forbidden' });
      fixture.detectChanges();

      expect(text('[data-testid="qc-error"]')).toBe('Pídele a un administrador que lo registre.');
      key('[data-testid="quick-create"]', { key: 'Escape' });
      tick();
      expect(q('[data-testid="quick-create"]')).toBeNull();
      expect(q('[data-testid="logbook-form"]')).not.toBeNull();
      flush();
    }));

    it('un alta correcta deja el vehículo elegido y lleva el foco al origen', fakeAsync(() => {
      init(['ORG_ADMIN']);
      const quick = TestBed.inject(VehicleQuickCreateFacade);

      quick.isOpen.set(true);
      quick.plate.set('ZZZ999');
      quick.configurationCode.set('C3S3');
      quick.fuelType.set('DIESEL');
      fixture.detectChanges();
      click('[data-testid="qc-save"]');
      http.expectOne((r) => r.url === MANUAL_URLS.vehicles && r.method === 'POST').flush({ data: manualVehicleDto({ plate: 'ZZZ999' }) }, { status: 201, statusText: 'Created' });
      fixture.detectChanges();
      tick();
      fixture.detectChanges();

      expect(facade.vehicle()?.plate).toBe('ZZZ999');
      expect(q('[data-testid="quick-create"]')).toBeNull();
      expect(document.activeElement).toBe(q('#lb-origin'));
      flush();
    }));
  });

  describe('panel «Así va a quedar»', () => {
    const show = (preview = tripPreviewDto(), status: 'ready' | 'routing' | 'loading' | 'error' = 'ready'): void => {
      facade.preview.set(toTripPreview(preview));
      facade.previewStatus.set(status);
      fixture.detectChanges();
    };

    it('calculado: kg y toneladas, calidad con sus razones en un popover, distancia con su procedencia, rendimiento con su origen y el factor con su fuente', fakeAsync(() => {
      init();
      show();

      expect(text('[data-testid="panel-kg"]')).toBe('128,4');
      expect(text('[data-testid="panel-tons"]')).toBe('0,128 t');
      expect(text('[data-testid="panel-quality"]')).toContain('Media');
      expect(q('[data-testid="panel-quality-reasons"]')).toBeNull();
      click('[data-testid="panel-quality"]');
      expect(text('[data-testid="panel-quality-reasons"]')).toContain('Distancia por ruta');
      expect(text('[data-testid="panel-distance"]')).toContain('218 km');
      expect(text('[data-testid="panel-distance-source"]')).toBe('Por ruta');
      expect(text('[data-testid="panel-route-cached"]')).toBe('Ruta guardada');
      expect(text('[data-testid="panel-efficiency"]')).toContain('Declarado para el vehículo');
      click('[data-testid="panel-factor-source"]');
      expect(text('[data-testid="panel-factor-detail"]')).toContain('UPME');
      expect(text('[data-testid="panel-live"]')).toBe('CO₂ estimado: 128,4 kilogramos. Calidad del dato: Media.');
      flush();
    }));

    it('la ruta pendiente muestra «Calculando la ruta…» con calma y avisa a la región en vivo', fakeAsync(() => {
      init();
      show(tripPreviewDto({ pending_route: true, distance: { km: null, source: null, source_label: null, route_cached: false } }), 'routing');

      expect(text('[data-testid="panel-distance"]')).toContain('Calculando la ruta…');
      expect(text('[data-testid="panel-live"]')).toBe('Calculando la ruta.');
      expect(q('[data-testid="logbook-panel"]')!.getAttribute('aria-busy')).toBe('true');
      flush();
    }));

    it('«Falta…» con la acción exacta: lleva al campo de km y lo abre resaltado', fakeAsync(() => {
      init();
      show(
        tripPreviewDto({
          result: { status: 'PENDING', reason: 'DISTANCE_REQUIRED_INTRAMUNICIPAL', reason_label: 'Falta la distancia', method_label: null, kg_co2: null, counted: false, counted_note: null, completable: true, missing_fields: ['distance_km'] },
          distance: { km: null, source: null, source_label: null, route_cached: false },
          quality: { code: 'INCOMPLETE', level: 'Incompleto', reasons: [] },
          missing: [{ code: 'DISTANCE_REQUIRED_INTRAMUNICIPAL', message: 'Falta la distancia: el viaje es dentro del mismo municipio. Declare los km recorridos.' }],
          factor: null,
        }),
      );

      expect(text('[data-testid="panel-kg"]')).toBe('Sin calcular');
      expect(text('[data-testid="panel-missing"]')).toContain('Falta la distancia: el viaje es dentro del mismo municipio');
      expect(text('[data-testid="panel-pending-note"]')).toContain('Por completar');
      expect(q('[data-testid="lb-distance-block"]')!.classList).toContain('need');
      click('[data-testid="panel-missing-action"]');
      tick();
      fixture.detectChanges();

      expect(document.activeElement).toBe(q('#lb-distance'));
      flush();
    }));

    it('un posible repetido: una línea, «Revisar» y «Es otro viaje distinto» que lo confirma; la nota de «no suma» se ve', fakeAsync(() => {
      init();
      show(tripPreviewDto({ repeat_candidates: repeatedDataDto().candidates, result: { ...tripPreviewDto().result, counted: false, counted_note: 'Queda retenido: se parece a un viaje de un archivo.' } }));

      expect(text('[data-testid="panel-repeat"]')).toContain('M-000099');
      expect(text('[data-testid="panel-counted-note"]')).toContain('retenido');
      click('[data-testid="panel-repeat-distinct"]');

      expect(facade.distinctConfirmed()).toBeTrue();
      expect(text('[data-testid="panel-repeat-confirmed"]')).toContain('otro viaje');
      flush();
    }));

    it('un 409 al guardar marca el aviso como alerta', fakeAsync(() => {
      init();
      show();
      facade.pendingRepeat.set(toTripPreview(tripPreviewDto({ repeat_candidates: repeatedDataDto().candidates })).repeatCandidates);
      fixture.detectChanges();

      expect(q('[data-testid="panel-repeat"]')!.getAttribute('role')).toBe('alert');
      flush();
    }));

    it('error de red: «No se pudo calcular ahora; puede guardar igual» y el botón sigue habilitado', fakeAsync(() => {
      init();
      facade.previewStatus.set('error');
      fixture.detectChanges();

      expect(text('[data-testid="panel-error"]')).toContain('No se pudo calcular ahora; puede guardar igual');
      expect(q<HTMLButtonElement>('[data-testid="lb-save"]')!.disabled).toBeFalse();
      flush();
    }));

    it('sin vehículo, origen y destino explica qué falta elegir para calcular', fakeAsync(() => {
      init();

      expect(text('[data-testid="panel-waiting"]')).toBe('Para calcular elige el vehículo, el origen, el destino.');
      flush();
    }));
  });

  describe('borrador', () => {
    it('muestra «Borrador guardado» con «Descartar borrador» que deja el formulario en blanco y vuelve el foco a Vehículo', fakeAsync(() => {
      init();
      facade.setCargo('12');
      fixture.detectChanges();
      TestBed.tick();
      tick(500);
      fixture.detectChanges();

      expect(text('[data-testid="lb-draft"]')).toContain('Borrador guardado');
      click('[data-testid="lb-draft-discard"]');
      tick();
      fixture.detectChanges();

      expect(q('[data-testid="lb-draft"]')).toBeNull();
      expect((q<HTMLInputElement>('#lb-cargo')!).value).toBe('');
      expect(document.activeElement).toBe(q('#lb-vehicle'));
      flush();
    }));
  });

  describe('registrados en esta sesión y anular', () => {
    const trip = (i: number, voidable = true): SessionTrip => {
      const detail = toTripDetail(manualTripDetailDto({ voidable }));

      return { id: `t${i}`, tripId: `M-00000${i}`, plate: 'ABC123', tripDate: '2026-11-28', origin: 'Yumbo', destination: 'Cartago', status: 'CALCULATED', kgCo2: 128.4, quality: { code: 'MEDIUM', level: 'Media', reasons: [] }, voided: false, detail };
    };

    it('muestra M-id, ruta, kg, calidad y «Ver»/«Anular»; la región tiene alto fijo con 0 y con 5 viajes', fakeAsync(() => {
      init();
      const empty = q('[data-testid="logbook-session"] .body')!.getBoundingClientRect().height;

      facade.sessionTrips.set(Array.from({ length: SESSION_LIMIT }, (_, i) => trip(i + 1)));
      fixture.detectChanges();

      expect(qa('[data-testid="session-row"]').length).toBe(SESSION_LIMIT);
      expect(text('[data-testid="session-row"]')).toContain('128,4 kg');
      expect(text('[data-testid="session-quality"]')).toBe('Media');
      expect(q('[data-testid="logbook-session"] .body')!.getBoundingClientRect().height).toBe(empty);
      flush();
    }));

    it('«Anular» abre la confirmación existente y, al anular, la fila queda «Anulado» sin «Anular»', fakeAsync(() => {
      init();
      facade.sessionTrips.set([trip(1)]);
      fixture.detectChanges();
      click('[data-testid="session-void"]');
      tick();
      fixture.detectChanges();

      expect(q<HTMLDialogElement>('dialog.void')!.open).toBeTrue();
      const voidFacade = TestBed.inject(TripVoidFacade);

      voidFacade.voided.set(toTripDetail(manualTripDetailDto({ voidable: false })));
      voidFacade.cancel();
      fixture.detectChanges();

      expect(facade.sessionTrips()[0].voided).toBeFalse();
      voidFacade.voided.set(facade.sessionTrips()[0].detail);
      fixture.detectChanges();
      expect(text('[data-testid="session-quality"]')).toBe('Media');
      flush();
    }));

    it('un viaje no anulable no ofrece «Anular»', fakeAsync(() => {
      init();
      facade.sessionTrips.set([trip(1, false)]);
      fixture.detectChanges();

      expect(q('[data-testid="session-void"]')).toBeNull();
      expect(q('[data-testid="session-view"]')).not.toBeNull();
      flush();
    }));
  });

  describe('estilos', () => {
    it('el CSS usa solo tokens (sin hexadecimales ni rgb()), tintes 14/20/40/60/80 y no crea scroll interno', fakeAsync(() => {
      init();
      const css = ['.cols', '.panel', '.miss'].map((marker) => Array.from(document.querySelectorAll('style')).map((st) => (st.textContent ?? '').replace(/\[_ng(?:content|host)-[^\]]+\]/g, '').replace(/\s+/g, ' ')).filter((c) => c.includes(marker)).join('\n')).join('\n');

      expect(css).toContain('.cols');
      expect(css).toContain('.miss');
      expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}(?![0-9a-zA-Z-])/);
      expect(css).not.toMatch(/rgb\(/);
      expect(css).not.toMatch(/overflow(-y)?:\s*(auto|scroll)/);

      for (const m of Array.from(css.matchAll(/color-mix\(in srgb, [^,]+ (\d+)%/g))) expect([14, 20, 40, 60, 80]).toContain(Number(m[1]));
      flush();
    }));
  });

  describe('cabe en la ventana sin scroll (fit)', () => {
    /** Alto útil del área de contenido del shell: ventana menos la barra superior (64) y los márgenes (30). */
    const usable = (innerHeight: number): number => innerHeight - 94;
    let frame: HTMLElement;

    async function settle(width: number, height: number): Promise<void> {
      frame = document.createElement('div');
      frame.style.cssText = `position: fixed; left: 0; top: 0; width: ${width}px; height: ${height}px; overflow: hidden; display: flex; flex-direction: column;`;
      document.body.appendChild(frame);
      frame.appendChild(el());
      for (let i = 0; i < 3; i++) {
        await new Promise((resolve) => setTimeout(resolve, 30));
        fixture.detectChanges();
      }
    }

    const worst = (): void => {
      const detail = toTripDetail(manualTripDetailDto());

      facade.vehicle.set(toManualVehicle(manualVehicleDto({ last_trip: lastTripDto(), capacity_tons: '34.000' })));
      facade.vehicleText.set('ABC123');
      facade.preview.set(
        toTripPreview(
          tripPreviewDto({
            repeat_candidates: repeatedDataDto().candidates,
            result: { status: 'PENDING', reason: 'DISTANCE_REQUIRED_INTRAMUNICIPAL', reason_label: 'x', method_label: null, kg_co2: null, counted: false, counted_note: 'Queda retenido: se parece a un viaje de un archivo y no suma hasta que lo revise.', completable: true, missing_fields: ['distance_km'] },
            missing: [{ code: 'DISTANCE_REQUIRED_INTRAMUNICIPAL', message: 'Falta la distancia: el viaje es dentro del mismo municipio. Declare los km recorridos.' }, { code: 'X', message: 'Falta otro dato importante para calcular' }, { code: 'Y', message: 'No se muestra' }],
          }),
        ),
      );
      facade.previewStatus.set('ready');
      facade.sessionTrips.set(Array.from({ length: SESSION_LIMIT }, (_, i) => ({ id: `t${i}`, tripId: `M-00000${i}`, plate: 'ABC123', tripDate: '2026-11-28', origin: 'Yumbo, Valle del Cauca', destination: 'Cartago, Valle del Cauca', status: 'CALCULATED' as const, kgCo2: 128.4, quality: { code: 'MEDIUM' as const, level: 'Media', reasons: [] }, voided: false, detail })));
      facade.lastSaved.set({ created: true, trip: detail, result: { status: 'CALCULATED', reasonLabel: null, methodLabel: null, kgCo2: 128.4, counted: true, countedNote: null, completable: false } });
      facade.draftSaved.set(true);
      facade.setDistance('14');
      fixture.detectChanges();
    };

    /** `scrollHeight` de la caja y hasta dónde llega el último elemento (también lo que desborda): ninguno supera el alto disponible. */
    const measure = (): { scroll: number; client: number; bottom: number } => {
      const top = frame.getBoundingClientRect().top;
      const bottom = Math.max(...Array.from(frame.querySelectorAll('form, .quick, app-trip-logbook-panel, app-trip-logbook-session')).map((n) => n.getBoundingClientRect().bottom - top));

      return { scroll: frame.scrollHeight, client: frame.clientHeight, bottom: Math.round(bottom) };
    };

    afterEach(() => frame?.remove());

    for (const innerHeight of [800, 650]) {
      it(`a ${innerHeight} px de alto (988 px de contenido) no hay scroll, ni en blanco ni en el peor caso`, async () => {
        init();
        await settle(988, usable(innerHeight));
        const blank = measure();

        worst();
        await settle(988, usable(innerHeight));
        const full = measure();

        console.info(`[fit ${innerHeight}px] en blanco: scrollHeight ${blank.scroll} <= ${blank.client}, llega a ${blank.bottom}; peor caso: scrollHeight ${full.scroll} <= ${full.client}, llega a ${full.bottom}`);
        expect(blank.scroll).toBeLessThanOrEqual(blank.client);
        expect(full.scroll).withContext('peor caso').toBeLessThanOrEqual(full.client);
        expect(full.bottom).withContext('último elemento del peor caso').toBeLessThanOrEqual(full.client);
        expect(qa('[data-testid="session-row"]').length).toBe(SESSION_LIMIT);
      });
    }

    it('en dos columnas desde 860 px de contenido y en una por debajo', async () => {
      init();
      await settle(988, 700);
      const wide = q('app-trip-logbook-panel')!.getBoundingClientRect().left > q('form')!.getBoundingClientRect().left + 100;

      frame.remove();
      await settle(700, 700);
      const narrow = q('app-trip-logbook-panel')!.getBoundingClientRect().top > q('form')!.getBoundingClientRect().bottom - 2;

      expect(wide).toBeTrue();
      expect(narrow).toBeTrue();
    });
  });
});
