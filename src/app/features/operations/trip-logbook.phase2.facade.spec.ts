import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { MANUAL_URLS, frequentRouteDto, manualOptionsDto, manualPlaceDto, manualTripDetailDto, manualVehicleDto, repeatedDataDto, replaceOutDto, tripPreviewDto } from '../../../testing/manual-trips';
import { OPERATIONS_URL } from '../../../testing/operations';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { toFrequentRoute } from '../../infrastructure/mappers/frequent-routes.mappers';
import { TripLogbookFacade, PREVIEW_DEBOUNCE_MS } from './trip-logbook.facade';
import { draftKey, writeDraft } from './trip-logbook.draft';

describe('TripLogbookFacade: fase 2 (rendimiento, rutas frecuentes y corregir)', () => {
  let http: HttpTestingController;
  let facade: TripLogbookFacade;

  const previews = (): TestRequest[] => http.match((r) => r.url === MANUAL_URLS.preview);
  const replaces = (id = 'trip-m1'): TestRequest[] => http.match((r) => r.url === MANUAL_URLS.replaceOf(id));
  const registers = (): TestRequest[] => http.match((r) => r.url === MANUAL_URLS.register && r.method === 'POST');
  const background = (): void => {
    http.match((r) => r.url === OPERATIONS_URL && r.method === 'GET');
    http.match(`${OPERATIONS_URL}/summary`);
    http.match((r) => r.url === MANUAL_URLS.vehicles);
    previews().forEach((request) => request.flush({ data: tripPreviewDto(), meta: {} }));
  };
  const settle = (): void => {
    TestBed.tick();
    tick(PREVIEW_DEBOUNCE_MS);
  };

  function setup(): void {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ANALYST'])] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    facade = TestBed.inject(TripLogbookFacade);
    facade.enter();
    http.expectOne(MANUAL_URLS.options).flush({ data: manualOptionsDto(), meta: {} });
  }

  function pickVehicle(dto = manualVehicleDto({ plate: 'ABC123', fuel_type: 'DIESEL' })): void {
    facade.typeVehicle('ABC');
    tick(250);
    http.expectOne((r) => r.url === MANUAL_URLS.vehicles).flush({ data: [dto], meta: {} });
    facade.pickVehicle(dto.plate);
  }

  function pickPlace(kind: 'origin' | 'destination', place = manualPlaceDto()): void {
    facade.typePlace(kind, place.municipality.slice(0, 3));
    tick(250);
    http.expectOne((r) => r.url === MANUAL_URLS.recentPlaces).flush({ data: [], meta: {} });
    http.expectOne((r) => r.url === MANUAL_URLS.places).flush({ data: [place], meta: {} });
    facade.pickPlace(kind, place.code);
  }

  const BOGOTA = manualPlaceDto({ code: '11001', municipality: 'Bogotá D.C.', department: 'Bogotá D.C.', label: 'Bogotá D.C., Bogotá D.C.' });

  /** Vehículo, ruta y la primera vista previa respondida. */
  function ready(): void {
    pickVehicle();
    pickPlace('origin');
    pickPlace('destination', BOGOTA);
    settle();
    previews().at(-1)!.flush({ data: tripPreviewDto(), meta: {} });
  }

  beforeEach(() => localStorage.clear());
  afterEach(() => {
    background();
    http.verify();
    localStorage.clear();
  });

  describe('rendimiento declarado', () => {
    beforeEach(() => setup());

    it('con valor y unidad viaja en la vista previa y al guardar; sin unidad no viaja', fakeAsync(() => {
      pickVehicle();
      pickPlace('origin');
      pickPlace('destination', BOGOTA);
      facade.setEfficiency('7,5');
      settle();
      let body = previews().at(-1)!.request.body as Record<string, unknown>;

      expect(body['efficiency']).toBeUndefined();

      facade.setEfficiencyUnit('km/gal');
      settle();
      const request = previews().at(-1)!;

      body = request.request.body as Record<string, unknown>;
      expect(body['efficiency']).toBe('7,5');
      expect(body['efficiency_unit']).toBe('km/gal');
      request.flush({ data: tripPreviewDto(), meta: {} });
    }));

    it('el rendimiento sigue al combustible del vehículo: cambiar de vehículo borra la unidad', fakeAsync(() => {
      pickVehicle();
      facade.setEfficiencyUnit('km/gal');
      pickVehicle(manualVehicleDto({ plate: 'ABD456', fuel_type: 'DIESEL' }));

      expect(facade.efficiencyUnit()).toBe('');
      expect(facade.efficiencyUnits().length).toBeGreaterThan(0);
    }));

    it('un rendimiento sin unidad no se guarda y marca la unidad', fakeAsync(() => {
      pickVehicle();
      pickPlace('origin');
      pickPlace('destination', BOGOTA);
      facade.setEfficiency('7');
      facade.save();

      expect(facade.fieldErrors()['efficiencyUnit']).toBe('Elige la unidad.');
      expect(registers().length).toBe(0);
    }));

    it('un 422 del rendimiento se marca en su propio campo, no en el consumo', fakeAsync(() => {
      pickVehicle();
      pickPlace('origin');
      pickPlace('destination', BOGOTA);
      facade.setEfficiency('7');
      facade.setEfficiencyUnit('km/gal');
      facade.save();
      registers()[0].flush({ error: { code: 'INVALID_FIELD_VALUE', message: 'x', details: [{ field: 'body.efficiency', message: 'Rendimiento fuera de rango', type: 'value_error' }] } }, { status: 422, statusText: 'x' });

      expect(facade.fieldErrors()).toEqual({ efficiency: 'Rendimiento fuera de rango' });
    }));

    it('«Más datos» se abre solo si la persona lo pide o ya hay rendimiento', fakeAsync(() => {
      expect(facade.moreVisible()).toBeFalse();
      facade.openMore();

      expect(facade.moreVisible()).toBeTrue();
    }));

    it('el borrador conserva el rendimiento', fakeAsync(() => {
      pickVehicle();
      pickPlace('origin');
      facade.setEfficiency('7,5');
      TestBed.tick();
      tick(500);

      const raw = JSON.parse(localStorage.getItem(draftKey(ORG_ENVIA.id, TestBed.inject(SessionStore).user()!.id))!) as { efficiency: string };

      expect(raw.efficiency).toBe('7,5');
    }));
  });

  describe('rutas frecuentes', () => {
    beforeEach(() => setup());
    const route = toFrequentRoute(frequentRouteDto({ id: 'route-1', declared_km: '412.3', distance_source: 'USER' }));

    it('elegir una ruta pone origen y destino y manda route_id; los km de la ruta los aplica el servidor, no la pantalla', fakeAsync(() => {
      pickVehicle();
      facade.applyRoute(route);
      settle();
      const request = previews().at(-1)!;
      const body = request.request.body as Record<string, unknown>;

      expect(facade.origin()).toEqual({ code: '11001', label: 'Bogotá D.C., Bogotá D.C.' });
      expect(facade.destination()).toEqual({ code: '05001', label: 'Medellín, Antioquia' });
      expect(facade.route()?.id).toBe('route-1');
      expect(body['route_id']).toBe('route-1');
      expect(body['distance_km']).toBeUndefined();
      expect(facade.distance()).toBe('');
      expect(facade.announcement()).toContain('km declarados');
      request.flush({ data: tripPreviewDto(), meta: {} });

      facade.save();
      const register = registers()[0];

      expect((register.request.body as Record<string, unknown>)['route_id']).toBe('route-1');
      register.flush({ error: { code: 'COMPANY_BUSY', message: 'x' } }, { status: 409, statusText: 'x' });
    }));

    it('si la persona cambia origen o destino, o los intercambia, la ruta deja de mandarse', fakeAsync(() => {
      pickVehicle();
      facade.applyRoute(route);
      facade.typePlace('origin', 'Cal');
      tick(250);
      http.match((r) => r.url === MANUAL_URLS.recentPlaces);
      http.match((r) => r.url === MANUAL_URLS.places);

      expect(facade.route()).toBeNull();

      facade.applyRoute(route);
      facade.swap();

      expect(facade.route()).toBeNull();
      expect(facade.origin()?.code).toBe('05001');
    }));

    it('si la persona escribe sus propios km, viajan junto con route_id y mandan sobre los de la ruta', fakeAsync(() => {
      pickVehicle();
      facade.applyRoute(route);
      facade.setDistance('300');
      settle();
      const request = previews().at(-1)!;
      const body = request.request.body as Record<string, unknown>;

      expect(body['route_id']).toBe('route-1');
      expect(body['distance_km']).toBe('300');
      request.flush({ data: tripPreviewDto(), meta: {} });
    }));
  });

  describe('corregir un viaje manual', () => {
    beforeEach(() => setup());

    const detailUrl = `${OPERATIONS_URL}/trip-m1`;
    const manual = (overrides: Parameters<typeof manualTripDetailDto>[0] = {}): ReturnType<typeof manualTripDetailDto> =>
      manualTripDetailDto({
        trip_date: '2026-11-20',
        cargo_ton: '12.5000',
        correction_version: 4,
        declared: { fields: ['distance_km'], fuel_type: 'DIESEL', consumption: { quantity: '30.0000', unit: 'gal' }, efficiency: { quantity: null, unit: null }, distance_km: '350.0000' },
        ...overrides,
      });

    /** Abre el viaje y responde el detalle y el vehículo. */
    function open(detail = manual()): void {
      facade.startCorrection('trip-m1');
      http.expectOne(detailUrl).flush({ data: detail, meta: {} });
      http.expectOne((r) => r.url === MANUAL_URLS.vehicles).flush({ data: [manualVehicleDto({ plate: 'ABC123', fuel_type: 'DIESEL' })], meta: {} });
    }

    it('«Editar» abre el formulario con los datos del viaje en modo «Corregir viaje» y guarda su versión', fakeAsync(() => {
      facade.startCorrection('trip-m1');

      expect(facade.correctionStatus()).toBe('loading');
      http.expectOne(detailUrl).flush({ data: manual(), meta: {} });
      http.expectOne((r) => r.url === MANUAL_URLS.vehicles).flush({ data: [manualVehicleDto({ plate: 'ABC123', fuel_type: 'DIESEL' })], meta: {} });

      expect(facade.correctionStatus()).toBe('ready');
      expect(facade.correction()).toEqual({ id: 'trip-m1', tripRef: 'M-000123', version: 4 });
      expect(facade.date()).toBe('2026-11-20');
      expect(facade.vehicle()?.plate).toBe('ABC123');
      expect(facade.origin()).toEqual({ code: '76892', label: 'YUMBO, VALLE DEL CAUCA' });
      expect(facade.destination()?.code).toBe('76520');
      expect(facade.cargo()).toBe('12.5');
      expect(facade.distance()).toBe('350');
      expect(facade.consumption()).toBe('30');
      expect(facade.consumptionUnit()).toBe('gal');
      expect(facade.announcement()).toContain('Corrigiendo el viaje M-000123');
    }));

    it('solo se corrigen viajes manuales: uno de archivo se rechaza con su motivo, sin abrir el formulario', fakeAsync(() => {
      facade.startCorrection('trip-m1');
      http.expectOne(detailUrl).flush({ data: manualTripDetailDto({ identity: { ...manualTripDetailDto().identity, source: 'FILE' } }), meta: {} });

      expect(facade.correctionStatus()).toBe('error');
      expect(facade.correction()).toBeNull();
      expect(facade.correctionError()?.message).toContain('registrados manualmente');
    }));

    it('un viaje confirmado con otra empresa no se edita y se dice por qué', fakeAsync(() => {
      facade.startCorrection('trip-m1');
      http.expectOne(detailUrl).flush({ data: manual({ voidable: false, void_blocked_reason: 'Este viaje ya fue confirmado con otra empresa; contacta al administrador.' }), meta: {} });

      expect(facade.correctionStatus()).toBe('error');
      expect(facade.correctionError()?.message).toBe('Este viaje ya fue confirmado con otra empresa; contacta al administrador.');
    }));

    it('si el viaje no se puede cargar (404) lo dice y no deja el formulario a medias', fakeAsync(() => {
      facade.startCorrection('trip-m1');
      http.expectOne(detailUrl).flush({ error: { code: 'TRIP_NOT_FOUND', message: 'x' } }, { status: 404, statusText: 'Not Found' });

      expect(facade.correctionStatus()).toBe('error');
      expect(facade.correctionError()?.code).toBe('TRIP_NOT_FOUND');
      facade.cancelCorrection();

      expect(facade.correctionStatus()).toBe('idle');
    }));

    it('guardar llama a replace con una Idempotency-Key nueva, el viaje completo y expected_version; muestra «antes → ahora» y enlaza versiones', fakeAsync(() => {
      open();
      settle();
      previews().forEach((request) => request.flush({ data: tripPreviewDto(), meta: {} }));
      facade.setCargo('10');
      facade.save();
      const request = replaces()[0];

      expect(request.request.method).toBe('POST');
      expect(request.request.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/);
      expect(request.request.body).toEqual(jasmine.objectContaining({ trip_date: '2026-11-20', plate: 'ABC123', origin: '76892', destination: '76520', cargo_ton: '10', expected_version: 4 }));
      expect(facade.saving()).toBeTrue();
      request.flush({ data: replaceOutDto(), meta: {} }, { status: 201, statusText: 'Created' });

      expect(facade.correction()).toBeNull();
      expect(facade.correctionStatus()).toBe('idle');
      expect(facade.lastCorrection()?.effect).toEqual({ kgBefore: 128.4, kgAfter: 98.1 });
      expect(facade.announcement()).toBe('Corregido: antes 128,4 kg → ahora 98,1 kg');
      expect(facade.lastCorrection()?.trip.supersedes?.tripId).toBe('M-000011');
      // El corregido entra a la lista de la sesión y el original queda marcado como reemplazado.
      expect(facade.sessionTrips()[0].tripId).toBe('M-000013');
      expect(facade.cargo()).toBe('');
      // Al guardar no se pide registrar uno nuevo.
      expect(registers().length).toBe(0);
    }));

    it('el original del viaje no cuenta como «posible repetido» del corregido en la vista previa', fakeAsync(() => {
      open();
      settle();
      const request = previews().at(-1)!;

      request.flush({ data: tripPreviewDto({ repeat_candidates: [...repeatedDataDto().candidates, { ...repeatedDataDto().candidates[0], id: 'trip-m1', trip_id: 'M-000123' }] }), meta: {} });

      expect(facade.preview()?.repeatCandidates.map((c) => c.id)).toEqual(['trip-9']);
    }));

    it('la corrección guardada marca como reemplazado al original de la lista de la sesión', fakeAsync(() => {
      ready();
      facade.save();
      registers()[0].flush({ data: { created: true, trip: manualTripDetailDto({ identity: { ...manualTripDetailDto().identity, id: 'trip-m1' } }), result: replaceOutDto().result }, meta: {} });
      expect(facade.sessionTrips()[0].id).toBe('trip-m1');
      http.match((r) => r.url === MANUAL_URLS.vehicles);

      facade.startCorrection('trip-m1');
      http.expectOne(detailUrl).flush({ data: manual(), meta: {} });
      http.expectOne((r) => r.url === MANUAL_URLS.vehicles).flush({ data: [manualVehicleDto({ plate: 'ABC123', fuel_type: 'DIESEL' })], meta: {} });
      settle();
      previews().forEach((request) => request.flush({ data: tripPreviewDto(), meta: {} }));
      facade.save();
      replaces()[0].flush({ data: replaceOutDto(), meta: {} }, { status: 201, statusText: 'Created' });

      expect(facade.sessionTrips().length).toBe(2);
      expect(facade.sessionTrips()[1].voided).toBeTrue();
      expect(facade.sessionTrips()[1].detail.supersededBy?.tripId).toBe('M-000013');
    }));

    for (const [code, text] of [
      ['TRIP_NOT_MANUAL', 'Solo se pueden corregir los viajes registrados manualmente'],
      ['TRIP_ALREADY_VOIDED', 'ya fue anulado o corregido'],
      ['TRIP_HAS_CONFIRMED_MATCH', 'Este viaje ya fue confirmado con otra empresa; contacta al administrador.'],
      ['TRIP_VERSION_CONFLICT', 'Alguien más modificó este viaje'],
      ['IDEMPOTENCY_KEY_REUSED', 'se identificó igual que otra distinta'],
    ] as const) {
      it(`409 ${code}: mensaje claro en español y lo escrito se conserva`, fakeAsync(() => {
        open();
        settle();
        previews().forEach((request) => request.flush({ data: tripPreviewDto(), meta: {} }));
        facade.setCargo('11');
        facade.save();
        replaces()[0].flush({ error: { code, message: 'texto crudo' } }, { status: 409, statusText: 'Conflict' });

        expect(facade.saveError()?.message).toContain(text);
        expect(facade.saveError()?.message).not.toContain('texto crudo');
        expect(facade.cargo()).toBe('11');
        expect(facade.correction()).not.toBeNull();
        expect(facade.saving()).toBeFalse();
        expect(facade.correctionStale()).toBe(code === 'TRIP_VERSION_CONFLICT' || code === 'TRIP_ALREADY_VOIDED');
      }));
    }

    it('un conflicto de versión pide cargar de nuevo el viaje: reemplaza lo escrito por lo vigente', fakeAsync(() => {
      open();
      settle();
      previews().forEach((request) => request.flush({ data: tripPreviewDto(), meta: {} }));
      facade.setCargo('11');
      facade.save();
      replaces()[0].flush({ error: { code: 'TRIP_VERSION_CONFLICT', message: 'x' } }, { status: 409, statusText: 'Conflict' });
      facade.reloadCorrection();
      http.expectOne(detailUrl).flush({ data: manual({ correction_version: 5, cargo_ton: '9.0000' }), meta: {} });
      http.match((r) => r.url === MANUAL_URLS.vehicles);

      expect(facade.correction()?.version).toBe(5);
      expect(facade.cargo()).toBe('9');
      expect(facade.correctionStale()).toBeFalse();
      expect(facade.saveError()).toBeNull();
    }));

    it('un 409 de viaje repetido sigue el mismo flujo de confirmación y se reenvía a replace con confirm_distinct y la MISMA clave', fakeAsync(() => {
      open();
      settle();
      previews().forEach((request) => request.flush({ data: tripPreviewDto(), meta: {} }));
      facade.save();
      const first = replaces()[0];
      const key = first.request.headers.get('Idempotency-Key');

      first.flush({ error: { code: 'MANUAL_TRIP_REPEATED', message: 'x' }, data: repeatedDataDto() }, { status: 409, statusText: 'Conflict' });

      expect(facade.pendingRepeat().length).toBe(1);
      expect(facade.correction()).not.toBeNull();

      facade.confirmDistinct();
      const second = replaces()[0];

      expect((second.request.body as Record<string, unknown>)['confirm_distinct']).toBeTrue();
      expect(second.request.headers.get('Idempotency-Key')).toBe(key);
      second.flush({ data: replaceOutDto(), meta: {} }, { status: 201, statusText: 'Created' });

      expect(facade.lastCorrection()).not.toBeNull();
    }));

    it('un 422 de un dato se marca bajo su campo y no cierra la corrección', fakeAsync(() => {
      open();
      settle();
      previews().forEach((request) => request.flush({ data: tripPreviewDto(), meta: {} }));
      facade.save();
      replaces()[0].flush({ error: { code: 'INVALID_FIELD_VALUE', message: 'x', details: [{ field: 'body.cargo_ton', message: 'Carga no válida', type: 'x' }] } }, { status: 422, statusText: 'x' });

      expect(facade.fieldErrors()['cargo']).toBe('Carga no válida');
      expect(facade.correction()).not.toBeNull();
    }));

    it('cancelar la corrección deja el formulario en blanco sin tocar el viaje', fakeAsync(() => {
      open();
      facade.cancelCorrection();

      expect(facade.correction()).toBeNull();
      expect(facade.cargo()).toBe('');
      expect(facade.vehicle()).toBeNull();
      expect(replaces().length).toBe(0);
    }));

    it('el borrador de un viaje nuevo que ya había se conserva mientras se corrige', fakeAsync(() => {
      const key = draftKey(ORG_ENVIA.id, TestBed.inject(SessionStore).user()!.id);

      writeDraft(key, { version: 1, date: '2026-11-01', plate: 'XYZ987', origin: { code: '05001', label: 'Medellín' }, destination: null, cargo: '7', consumption: '', consumptionUnit: '', fuel: '', distance: '', distanceSource: 'USER' });
      open();
      tick(1000);
      settle();
      previews().forEach((request) => request.flush({ data: tripPreviewDto(), meta: {} }));

      expect(JSON.parse(localStorage.getItem(key)!).plate).toBe('XYZ987');
    }));
  });
});
