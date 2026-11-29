import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { MANUAL_URLS, lastTripDto, manualOptionsDto, manualPlaceDto, manualTripOutDto, manualVehicleDto, recentPlaceDto, repeatedDataDto, tripPreviewDto } from '../../../testing/manual-trips';
import { OPERATIONS_URL } from '../../../testing/operations';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { ContextResetRegistry } from '../../core/org/context-reset';
import { OrganizationContext } from '../../core/org/organization-context';
import { TripLogbookFacade, PREVIEW_DEBOUNCE_MS, ROUTE_MAX_RETRIES, ROUTE_RETRY_MS, SESSION_LIMIT } from './trip-logbook.facade';
import { draftKey, readDraft, writeDraft } from './trip-logbook.draft';
import { todayIso } from './trip-logbook.view';

describe('TripLogbookFacade', () => {
  let http: HttpTestingController;
  let facade: TripLogbookFacade;

  const previews = (): TestRequest[] => http.match((r) => r.url === MANUAL_URLS.preview);
  const lastPreview = (): TestRequest => previews().at(-1)!;
  const registers = (): TestRequest[] => http.match((r) => r.url === MANUAL_URLS.register && r.method === 'POST');
  const background = (): void => {
    http.match((r) => r.url === OPERATIONS_URL && r.method === 'GET');
    http.match(`${OPERATIONS_URL}/summary`);
  };
  /** Los cambios de señales llegan al flujo de la vista previa en el siguiente ciclo de detección: se fuerza y se espera la pausa. */
  const settle = (ms = PREVIEW_DEBOUNCE_MS): void => {
    TestBed.tick();
    tick(ms);
  };

  function setup(roles: string[] = ['ORG_ANALYST']): void {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles)] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    facade = TestBed.inject(TripLogbookFacade);
  }

  function enter(): void {
    facade.enter();
    http.expectOne(MANUAL_URLS.options).flush({ data: manualOptionsDto(), meta: {} });
  }

  function pickVehicle(dto = manualVehicleDto({ last_trip: lastTripDto(), capacity_tons: '34.000' })): void {
    facade.typeVehicle(dto.plate.slice(0, 3));
    tick(250);
    http.expectOne((r) => r.url === MANUAL_URLS.vehicles).flush({ data: [dto], meta: {} });
    facade.pickVehicle(dto.plate);
  }

  function pickPlace(kind: 'origin' | 'destination', place = manualPlaceDto(), recents = [] as ReturnType<typeof recentPlaceDto>[]): void {
    facade.typePlace(kind, place.municipality.slice(0, 3));
    tick(250);
    http.expectOne((r) => r.url === MANUAL_URLS.recentPlaces).flush({ data: recents, meta: {} });
    http.expectOne((r) => r.url === MANUAL_URLS.places).flush({ data: [place], meta: {} });
    facade.pickPlace(kind, place.code);
  }

  const BOGOTA = manualPlaceDto({ code: '11001', municipality: 'Bogotá D.C.', department: 'Bogotá D.C.', label: 'Bogotá D.C., Bogotá D.C.' });

  /** Vehículo, origen y destino elegidos y la primera vista previa ya respondida. */
  function ready(): void {
    pickVehicle();
    pickPlace('origin');
    pickPlace('destination', BOGOTA);
    settle();
    lastPreview().flush({ data: tripPreviewDto(), meta: {} });
  }

  beforeEach(() => localStorage.clear());
  afterEach(() => {
    background();
    http.verify();
    localStorage.clear();
  });

  describe('formulario', () => {
    beforeEach(() => setup());

    it('entrar pide solo las opciones; la fecha es hoy y nada más se rellena', () => {
      enter();

      expect(facade.date()).toBe(todayIso());
      expect(facade.vehicle()).toBeNull();
      expect(facade.consumption()).toBe('');
      expect(facade.cargo()).toBe('');
      expect(facade.distance()).toBe('');
    });

    it('«Repetir último viaje» pone solo la ruta: ni fecha, ni carga, ni consumo; después deja de ofrecerse', fakeAsync(() => {
      enter();
      pickVehicle();
      facade.setDate('2026-01-02');

      expect(facade.repeatable()?.origin.label).toBe('Yumbo, Valle del Cauca');
      facade.repeatLast();

      expect(facade.origin()).toEqual({ code: '76892', label: 'Yumbo, Valle del Cauca' });
      expect(facade.destination()).toEqual({ code: '76147', label: 'Cartago, Valle del Cauca' });
      expect(facade.date()).toBe('2026-01-02');
      expect(facade.cargo()).toBe('');
      expect(facade.consumption()).toBe('');
      expect(facade.repeatable()).toBeNull();
      flush();
    }));

    it('un último viaje con un lugar sin código no se puede repetir', fakeAsync(() => {
      enter();
      pickVehicle(manualVehicleDto({ last_trip: { ...lastTripDto(), destination: { code: null, label: 'Finca' } } }));

      expect(facade.repeatable()).toBeNull();
      flush();
    }));

    it('los recientes van arriba y el catálogo debajo sin repetir códigos; pide los recientes con el rol del campo', fakeAsync(() => {
      enter();
      facade.typePlace('destination', 'yu');
      tick(250);
      const recent = http.expectOne((r) => r.url === MANUAL_URLS.recentPlaces);

      expect(recent.request.params.get('role')).toBe('destination');
      expect(recent.request.params.get('q')).toBe('yu');
      recent.flush({ data: [recentPlaceDto()], meta: {} });
      http.expectOne((r) => r.url === MANUAL_URLS.places).flush({ data: [manualPlaceDto({ code: '76892', label: 'Yumbo, Valle del Cauca' }), manualPlaceDto({ code: '99999', label: 'Yutaca, Otro' })], meta: {} });

      expect(facade.placeOptions().map((p) => p.code)).toEqual(['76892', '99999']);
      expect(facade.recentCodes().has('76892')).toBeTrue();
      expect(facade.recentCodes().has('99999')).toBeFalse();
      flush();
    }));

    it('al enfocar un campo vacío se piden solo los recientes (el catálogo exige texto)', fakeAsync(() => {
      enter();
      facade.openPlaces('origin');
      tick(0);

      http.expectOne((r) => r.url === MANUAL_URLS.recentPlaces).flush({ data: [recentPlaceDto()], meta: {} });
      http.expectNone((r) => r.url === MANUAL_URLS.places);
      expect(facade.placeOptions().length).toBe(1);
      flush();
    }));

    it('un vehículo sin combustible pide elegirlo antes de calcular', fakeAsync(() => {
      enter();
      pickVehicle(manualVehicleDto({ fuel_type: null, fuel_label: null }));
      pickPlace('origin');
      pickPlace('destination', BOGOTA);
      settle();

      expect(facade.waitingFor()).toEqual(['el combustible']);
      expect(previews().length).toBe(0);
      facade.setFuel('DIESEL');
      settle();
      expect(previews().length).toBe(1);
      flush();
    }));
  });

  describe('vista previa en vivo', () => {
    beforeEach(() => setup());

    it('no pide nada hasta tener vehículo, origen, destino y fecha; entonces pide una vez tras 300 ms', fakeAsync(() => {
      enter();
      pickVehicle();
      pickPlace('origin');
      settle();

      expect(previews().length).toBe(0);
      expect(facade.previewStatus()).toBe('idle');
      expect(facade.waitingFor()).toEqual(['el destino']);

      pickPlace('destination', BOGOTA);
      TestBed.tick();
      tick(PREVIEW_DEBOUNCE_MS - 1);
      expect(previews().length).toBe(0);
      tick(1);
      const request = lastPreview();

      expect(request.request.body).toEqual(jasmine.objectContaining({ plate: 'ABC123', origin: '05001', destination: '11001', trip_date: todayIso() }));
      expect(facade.previewStatus()).toBe('loading');
      request.flush({ data: tripPreviewDto(), meta: {} });

      expect(facade.previewStatus()).toBe('ready');
      expect(facade.preview()?.result.kgCo2).toBe(128.4);
      flush();
    }));

    it('varios cambios seguidos son UNA petición con lo último (debounce)', fakeAsync(() => {
      enter();
      pickVehicle();
      pickPlace('origin');
      pickPlace('destination', BOGOTA);
      settle(100);
      facade.setCargo('2');
      settle(100);
      facade.setCargo('28');
      settle(PREVIEW_DEBOUNCE_MS);

      const sent = previews();

      expect(sent.length).toBe(1);
      expect(sent[0].request.body.cargo_ton).toBe('28');
      sent[0].flush({ data: tripPreviewDto(), meta: {} });
      flush();
    }));

    it('un cambio con una petición en vuelo la cancela y solo cuenta la nueva', fakeAsync(() => {
      enter();
      ready();
      facade.setCargo('10');
      settle();
      const first = lastPreview();

      facade.setCargo('12');
      settle();
      const second = lastPreview();

      expect(first.cancelled).toBeTrue();
      second.flush({ data: tripPreviewDto({ result: { ...tripPreviewDto().result, kg_co2: '99.0000' } }), meta: {} });
      expect(facade.preview()?.result.kgCo2).toBe(99);
      flush();
    }));

    it('si el formulario deja de ser válido se limpia la vista previa', fakeAsync(() => {
      enter();
      ready();
      facade.typePlace('destination', 'bo');
      settle();
      http.match((r) => r.url === MANUAL_URLS.recentPlaces);
      http.match((r) => r.url === MANUAL_URLS.places);

      expect(facade.preview()).toBeNull();
      expect(facade.previewStatus()).toBe('idle');
      flush();
    }));

    it('con la ruta pendiente muestra «calculando» y reintenta cada 2 s hasta que responde', fakeAsync(() => {
      enter();
      pickVehicle();
      pickPlace('origin');
      pickPlace('destination', BOGOTA);
      settle();
      lastPreview().flush({ data: tripPreviewDto({ pending_route: true, distance: { km: null, source: null, source_label: null, route_cached: false } }), meta: {} });

      expect(facade.previewStatus()).toBe('routing');
      expect(facade.routeAttempt()).toBe(1);
      tick(ROUTE_RETRY_MS - 1);
      expect(previews().length).toBe(0);
      tick(1);
      lastPreview().flush({ data: tripPreviewDto(), meta: {} });

      expect(facade.previewStatus()).toBe('ready');
      expect(facade.preview()?.distance.km).toBe(218);
      flush();
    }));

    it('si la ruta sigue pendiente tras los reintentos se queda con lo último (y la distancia pasa a pedirse)', fakeAsync(() => {
      enter();
      pickVehicle();
      pickPlace('origin');
      pickPlace('destination', BOGOTA);
      settle();
      const pending = tripPreviewDto({ pending_route: true, distance: { km: null, source: null, source_label: null, route_cached: false } });

      for (let i = 0; i <= ROUTE_MAX_RETRIES; i++) {
        lastPreview().flush({ data: pending, meta: {} });
        tick(ROUTE_RETRY_MS);
      }

      expect(previews().length).toBe(0);
      expect(facade.previewStatus()).toBe('ready');
      expect(facade.distanceRequired()).toBeTrue();
      expect(facade.distanceVisible()).toBeTrue();
      flush();
    }));

    it('cambiar algo mientras espera el reintento cancela la espera', fakeAsync(() => {
      enter();
      pickVehicle();
      pickPlace('origin');
      pickPlace('destination', BOGOTA);
      settle();
      lastPreview().flush({ data: tripPreviewDto({ pending_route: true }), meta: {} });
      facade.setCargo('5');
      settle(PREVIEW_DEBOUNCE_MS);
      const sent = previews();

      expect(sent.length).toBe(1);
      expect(sent[0].request.body.cargo_ton).toBe('5');
      sent[0].flush({ data: tripPreviewDto(), meta: {} });
      tick(ROUTE_RETRY_MS);
      expect(previews().length).toBe(0);
      flush();
    }));

    it('un 422 por campo marca el campo y deja el panel en error; el formulario sigue usable', fakeAsync(() => {
      enter();
      pickVehicle();
      pickPlace('origin');
      pickPlace('destination', BOGOTA);
      settle();
      lastPreview().flush({ error: { code: 'PLATE_NOT_REGISTERED', message: 'Esta placa no está registrada' } }, { status: 422, statusText: 'Unprocessable' });

      expect(facade.previewStatus()).toBe('error');
      expect(facade.fieldErrors()['vehicle']).toBeTruthy();
      expect(facade.canRegister()).toBeTrue();
      flush();
    }));

    it('una falla de red deja el panel en error sin marcar campos', fakeAsync(() => {
      enter();
      pickVehicle();
      pickPlace('origin');
      pickPlace('destination', BOGOTA);
      settle();
      lastPreview().error(new ProgressEvent('error'));

      expect(facade.previewStatus()).toBe('error');
      expect(facade.fieldErrors()).toEqual({});
      flush();
    }));

    it('los km escritos viajan con su procedencia; el consumo solo con unidad', fakeAsync(() => {
      enter();
      pickVehicle();
      pickPlace('origin');
      pickPlace('destination', BOGOTA);
      facade.setDistance('14');
      facade.setDistanceSource('ODOMETER');
      facade.setConsumption('30');
      settle();
      let body = lastPreview();

      expect(body.request.body.distance_km).toBe('14');
      expect(body.request.body.distance_source).toBe('ODOMETER');
      expect(body.request.body.consumption).toBeUndefined();
      body.flush({ data: tripPreviewDto(), meta: {} });
      facade.setConsumptionUnit('gal');
      settle();
      body = lastPreview();

      expect(body.request.body).toEqual(jasmine.objectContaining({ consumption: '30', consumption_unit: 'gal' }));
      body.flush({ data: tripPreviewDto(), meta: {} });
      flush();
    }));
  });

  describe('guardar', () => {
    beforeEach(() => setup());

    it('envía con una Idempotency-Key, guarda en la lista de la sesión, limpia el formulario, pide el foco y vuelve a pedir el vehículo', fakeAsync(() => {
      enter();
      ready();
      facade.setCargo('28');
      facade.save();
      const [request] = registers();

      expect(request.request.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/);
      expect(request.request.body).toEqual(jasmine.objectContaining({ plate: 'ABC123', cargo_ton: '28' }));
      expect(request.request.body.confirm_distinct).toBeUndefined();
      expect(facade.saving()).toBeTrue();
      request.flush({ data: manualTripOutDto(), meta: {} });

      expect(facade.saving()).toBeFalse();
      expect(facade.lastSaved()?.trip.tripId).toBe('M-000123');
      expect(facade.sessionTrips().map((t) => t.tripId)).toEqual(['M-000123']);
      expect(facade.vehicle()).toBeNull();
      expect(facade.origin()).toBeNull();
      expect(facade.cargo()).toBe('');
      expect(facade.focusFirst()).toBe(1);
      expect(facade.announcement()).toContain('Viaje registrado');
      background();
      http.expectOne((r) => r.url === MANUAL_URLS.vehicles).flush({ data: [manualVehicleDto()], meta: {} });
      flush();
    }));

    it('«Guardar y registrar otro» conserva vehículo y fecha, y el vehículo se refresca para ofrecer el último viaje de ahora', fakeAsync(() => {
      enter();
      ready();
      facade.setDate('2026-02-03');
      facade.save(true);
      registers()[0].flush({ data: manualTripOutDto(), meta: {} });
      background();
      const fresh = manualVehicleDto({ last_trip: { ...lastTripDto(), trip_date: '2026-02-03' } });

      http.expectOne((r) => r.url === MANUAL_URLS.vehicles).flush({ data: [fresh], meta: {} });

      expect(facade.vehicle()?.plate).toBe('ABC123');
      expect(facade.vehicle()?.lastTrip?.tripDate).toBe('2026-02-03');
      expect(facade.date()).toBe('2026-02-03');
      expect(facade.origin()).toBeNull();
      expect(facade.destination()).toBeNull();
      flush();
    }));

    it('la lista de la sesión guarda solo los últimos 5, el más nuevo arriba', fakeAsync(() => {
      enter();
      ready();

      for (let i = 1; i <= SESSION_LIMIT + 2; i++) {
        facade.save(true);
        registers()[0].flush({ data: manualTripOutDto({ trip: { ...manualTripOutDto().trip, identity: { ...manualTripOutDto().trip.identity, id: `t${i}`, trip_id: `M-${i}` } } }), meta: {} });
        background();
        http.expectOne((r) => r.url === MANUAL_URLS.vehicles).flush({ data: [manualVehicleDto({ last_trip: lastTripDto() })], meta: {} });
        facade.repeatLast();
        settle();
        previews();
      }

      expect(facade.sessionTrips().length).toBe(SESSION_LIMIT);
      expect(facade.sessionTrips()[0].tripId).toBe(`M-${SESSION_LIMIT + 2}`);
      flush();
    }));

    it('un viaje por completar se guarda igual y la lista lo dice sin kg', fakeAsync(() => {
      enter();
      ready();
      facade.save();
      registers()[0].flush({ data: manualTripOutDto({ result: { ...manualTripOutDto().result, status: 'PENDING', kg_co2: null, counted: false, completable: true, reason_label: 'Falta la distancia' } }), meta: {} });
      http.match((r) => r.url === MANUAL_URLS.vehicles);

      expect(facade.sessionTrips()[0].status).toBe('PENDING');
      expect(facade.sessionTrips()[0].kgCo2).toBeNull();
      expect(facade.announcement()).toContain('Por completar');
      flush();
    }));

    it('sin lo mínimo no envía nada y marca los campos', fakeAsync(() => {
      enter();
      facade.save();

      expect(registers().length).toBe(0);
      expect(Object.keys(facade.fieldErrors()).sort()).toEqual(['destination', 'origin', 'vehicle']);
      flush();
    }));

    it('consumo sin unidad pide la unidad', fakeAsync(() => {
      enter();
      ready();
      facade.setConsumption('5');
      facade.save();

      expect(facade.fieldErrors()['unit']).toBeTruthy();
      expect(registers().length).toBe(0);
      http.match((r) => r.url === MANUAL_URLS.preview);
      flush();
    }));

    it('un 409 de viaje repetido NO guarda: deja los candidatos a la vista y el aviso', fakeAsync(() => {
      enter();
      ready();
      facade.save();
      registers()[0].flush({ error: { code: 'MANUAL_TRIP_REPEATED', message: 'Repetido' }, data: repeatedDataDto() }, { status: 409, statusText: 'Conflict' });

      expect(facade.pendingRepeat().map((c) => c.tripId)).toEqual(['M-000099']);
      expect(facade.saving()).toBeFalse();
      expect(facade.sessionTrips().length).toBe(0);
      expect(facade.announcement()).toContain('parecido');
      flush();
    }));

    it('un 422 de un dato lo marca bajo su campo y no cierra nada', fakeAsync(() => {
      enter();
      ready();
      facade.save();
      registers()[0].flush({ error: { code: 'DATE_OUT_OF_RANGE', message: 'Fecha fuera de rango' } }, { status: 422, statusText: 'Unprocessable' });

      expect(facade.fieldErrors()['date']).toBeTruthy();
      expect(facade.vehicle()).not.toBeNull();
      flush();
    }));

    it('COMPANY_BUSY conserva todo y el reintento usa la misma clave; si cambia un dato, clave nueva', fakeAsync(() => {
      enter();
      ready();
      facade.save();
      const first = registers()[0];
      const key = first.request.headers.get('Idempotency-Key');

      first.flush({ error: { code: 'COMPANY_BUSY', message: 'Ocupada' } }, { status: 409, statusText: 'Conflict' });
      expect(facade.saveError()?.code).toBe('COMPANY_BUSY');
      expect(facade.origin()).not.toBeNull();

      facade.save();
      const retry = registers()[0];

      expect(retry.request.headers.get('Idempotency-Key')).toBe(key);
      retry.flush({ error: { code: 'COMPANY_BUSY', message: 'Ocupada' } }, { status: 409, statusText: 'Conflict' });
      facade.setCargo('3');
      facade.save();
      const changed = registers()[0];

      expect(changed.request.headers.get('Idempotency-Key')).not.toBe(key);
      changed.flush({ data: manualTripOutDto(), meta: {} });
      http.match((r) => r.url === MANUAL_URLS.vehicles);
      flush();
    }));

    it('sin imports:create no guarda', () => {
      TestBed.resetTestingModule();
      setup(['ORG_VIEWER']);

      expect(facade.canRegister()).toBeFalse();
      facade.save();
      expect(registers().length).toBe(0);
    });
  });

  describe('viaje repetido', () => {
    beforeEach(() => setup());

    it('el aviso de la vista previa se confirma en el panel y se guarda con confirm_distinct', fakeAsync(() => {
      enter();
      pickVehicle();
      pickPlace('origin');
      pickPlace('destination', BOGOTA);
      settle();
      lastPreview().flush({ data: tripPreviewDto({ repeat_candidates: repeatedDataDto().candidates }), meta: {} });

      expect(facade.preview()?.repeatCandidates.length).toBe(1);
      facade.confirmDistinct();
      expect(facade.distinctConfirmed()).toBeTrue();
      expect(registers().length).toBe(0);
      facade.save();
      const request = registers()[0];

      expect(request.request.body.confirm_distinct).toBeTrue();
      request.flush({ data: manualTripOutDto(), meta: {} });
      http.match((r) => r.url === MANUAL_URLS.vehicles);
      flush();
    }));

    it('tras el 409, «Es otro» guarda ya con confirm_distinct y la MISMA clave', fakeAsync(() => {
      enter();
      ready();
      facade.save(true);
      const first = registers()[0];
      const key = first.request.headers.get('Idempotency-Key');

      first.flush({ error: { code: 'MANUAL_TRIP_REPEATED' }, data: repeatedDataDto() }, { status: 409, statusText: 'Conflict' });
      facade.confirmDistinct();
      const second = registers()[0];

      expect(second.request.headers.get('Idempotency-Key')).toBe(key);
      expect(second.request.body.confirm_distinct).toBeTrue();
      second.flush({ data: manualTripOutDto() }, { status: 201, statusText: 'Created' });
      http.match((r) => r.url === MANUAL_URLS.vehicles);

      expect(facade.pendingRepeat()).toEqual([]);
      expect(facade.sessionTrips().length).toBe(1);
      expect(facade.vehicle()?.plate).toBe('ABC123');
      flush();
    }));
  });

  describe('borradores', () => {
    beforeEach(() => setup());
    const key = (): string => draftKey(TestBed.inject(OrganizationContext).activeOrganizationId()!, TestBed.inject(SessionStore).user()!.id);

    it('lo escrito se guarda tras una pausa, con su indicador, y solo si hay algo más que el vehículo', fakeAsync(() => {
      enter();
      pickVehicle();
      settle(500);

      expect(readDraft(key())).toBeNull();
      expect(facade.draftSaved()).toBeFalse();
      facade.setCargo('12');
      settle(500);

      expect(readDraft(key())).toEqual(jasmine.objectContaining({ plate: 'ABC123', cargo: '12' }));
      expect(facade.draftSaved()).toBeTrue();
      http.match((r) => r.url === MANUAL_URLS.preview);
      flush();
    }));

    it('al entrar recupera el borrador de esta persona y empresa y vuelve a pedir el vehículo; nada se envía solo', fakeAsync(() => {
      writeDraft(key(), { version: 1, date: '2026-03-01', plate: 'ABC123', origin: { code: '76892', label: 'Yumbo' }, destination: { code: '11001', label: 'Bogotá' }, cargo: '9', consumption: '', consumptionUnit: '', fuel: '', distance: '', distanceSource: 'USER' });
      enter();
      http.expectOne((r) => r.url === MANUAL_URLS.vehicles).flush({ data: [manualVehicleDto()], meta: {} });

      expect(facade.date()).toBe('2026-03-01');
      expect(facade.cargo()).toBe('9');
      expect(facade.vehicle()?.plate).toBe('ABC123');
      expect(facade.origin()?.code).toBe('76892');
      expect(facade.draftSaved()).toBeTrue();
      expect(facade.notice()).toContain('borrador');
      expect(registers().length).toBe(0);
      settle();
      http.match((r) => r.url === MANUAL_URLS.preview);
      flush();
    }));

    it('el borrador de otra persona no aparece', fakeAsync(() => {
      writeDraft(draftKey(ORG_ENVIA.id, 'otra-persona'), { version: 1, date: '2026-03-01', plate: 'ZZZ999', origin: null, destination: null, cargo: '9', consumption: '', consumptionUnit: '', fuel: '', distance: '', distanceSource: 'USER' });
      enter();

      expect(facade.cargo()).toBe('');
      localStorage.removeItem(draftKey(ORG_ENVIA.id, 'otra-persona'));
      flush();
    }));

    it('«Descartar borrador» deja el formulario en blanco y borra lo guardado', fakeAsync(() => {
      enter();
      pickVehicle();
      facade.setCargo('12');
      settle(500);
      facade.discardDraft();
      settle(500);

      expect(readDraft(key())).toBeNull();
      expect(facade.draftSaved()).toBeFalse();
      expect(facade.cargo()).toBe('');
      expect(facade.vehicle()).toBeNull();
      expect(facade.focusFirst()).toBe(1);
      http.match((r) => r.url === MANUAL_URLS.preview);
      flush();
    }));

    it('guardar con éxito borra el borrador', fakeAsync(() => {
      enter();
      ready();
      facade.setCargo('12');
      settle(500);
      expect(readDraft(key())).not.toBeNull();
      http.match((r) => r.url === MANUAL_URLS.preview).forEach((r) => r.flush({ data: tripPreviewDto(), meta: {} }));
      facade.save();
      registers()[0].flush({ data: manualTripOutDto(), meta: {} });
      http.match((r) => r.url === MANUAL_URLS.vehicles);
      settle(500);

      expect(readDraft(key())).toBeNull();
      flush();
    }));

    it('sin almacenamiento la pantalla funciona igual y no promete un borrador', fakeAsync(() => {
      spyOn(Storage.prototype, 'setItem').and.throwError('bloqueado');
      spyOn(Storage.prototype, 'getItem').and.throwError('bloqueado');
      enter();
      pickVehicle();
      facade.setCargo('12');
      settle(500);

      expect(facade.cargo()).toBe('12');
      expect(facade.draftSaved()).toBeFalse();
      http.match((r) => r.url === MANUAL_URLS.preview);
      flush();
    }));
  });

  describe('sesión', () => {
    beforeEach(() => setup());

    it('markVoided marca el viaje como anulado', fakeAsync(() => {
      enter();
      ready();
      facade.save();
      const outcome = manualTripOutDto();

      registers()[0].flush({ data: outcome, meta: {} });
      http.match((r) => r.url === MANUAL_URLS.vehicles);
      facade.markVoided(facade.sessionTrips()[0].detail);

      expect(facade.sessionTrips()[0].voided).toBeTrue();
      flush();
    }));

    it('cambiar de empresa descarta formulario, vista previa y lista', fakeAsync(() => {
      enter();
      ready();
      facade.save(true);
      registers()[0].flush({ data: manualTripOutDto(), meta: {} });
      http.match((r) => r.url === MANUAL_URLS.vehicles);
      TestBed.inject(ContextResetRegistry).resetAll();

      expect(facade.sessionTrips()).toEqual([]);
      expect(facade.vehicle()).toBeNull();
      expect(facade.preview()).toBeNull();
      expect(facade.lastSaved()).toBeNull();
      http.match((r) => r.url === MANUAL_URLS.preview);
      flush();
    }));
  });
});
