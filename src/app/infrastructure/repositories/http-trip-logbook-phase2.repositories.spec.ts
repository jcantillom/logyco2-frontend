import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ORG_ENVIA } from '../../../testing/builders';
import { MANUAL_URLS, batchPreviewOutDto, batchPreviewRowDto, batchSaveOutDto, batchSavedRowDto, frequentRouteDto, frequentRoutesDto, repeatedDataDto, replaceOutDto, routeSuggestionDto } from '../../../testing/manual-trips';
import { provideTestApp } from '../../../testing/providers';
import { AppError } from '../../core/errors/app-error';
import { toAppError } from '../../core/errors/http-error-mapper';
import { FrequentRoute, FrequentRoutesPage, RouteSuggestion } from '../../domain/models/frequent-routes';
import { BatchPreviewOutcome, BatchSaveOutcome, ManualTripInput, ReplaceOutcome } from '../../domain/models/manual-trips';
import { FrequentRoutesRepository } from '../../domain/repositories/frequent-routes.repositories';
import { ManualTripsRepository } from '../../domain/repositories/manual-trips.repositories';
import { toManualTripBody } from '../mappers/manual-trips.mappers';

const TRIP: ManualTripInput = { tripDate: '2026-11-24', plate: 'ABC123', origin: '05001', destination: '11001', cargoTon: '28.5' };

describe('Bitácora de viajes, fase 2: repositorios', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  describe('ruta frecuente en el cuerpo del viaje', () => {
    it('con route_id viaja el id; origen y destino se omiten solo si no hay y la distancia nunca la pone la pantalla', () => {
      expect(toManualTripBody({ tripDate: '2026-11-24', plate: 'ABC123', routeId: 'route-1' })).toEqual({ trip_date: '2026-11-24', plate: 'ABC123', route_id: 'route-1' });
      expect(toManualTripBody({ ...TRIP, routeId: 'route-1' })).toEqual({ trip_date: '2026-11-24', plate: 'ABC123', origin: '05001', destination: '11001', route_id: 'route-1', cargo_ton: '28.5' });
      expect(toManualTripBody(TRIP)['route_id' as keyof ReturnType<typeof toManualTripBody>]).toBeUndefined();
    });

    it('el rendimiento declarado viaja con su unidad', () => {
      expect(toManualTripBody({ ...TRIP, efficiency: { value: '8.5', unit: 'KM_PER_GALLON' } })).toEqual(jasmine.objectContaining({ efficiency: '8.5', efficiency_unit: 'KM_PER_GALLON' }));
    });
  });

  describe('lote', () => {
    let repository: ManualTripsRepository;

    beforeEach(() => (repository = TestBed.inject(ManualTripsRepository)));

    it('POST trips/batch manda client_ref por ítem y entrega cada fila y el resumen como dominio, con el mensaje del catálogo', () => {
      let outcome: BatchSaveOutcome | null = null;

      repository.registerBatch(ORG_ENVIA.id, [{ clientRef: 'ref-00000001', trip: TRIP }, { clientRef: 'ref-00000002', trip: { ...TRIP, confirmDistinct: true } }]).subscribe((o) => (outcome = o));
      const request = http.expectOne(MANUAL_URLS.batch);

      expect(request.request.method).toBe('POST');
      expect((request.request.body as { items: Record<string, unknown>[] }).items).toEqual([
        { trip_date: '2026-11-24', plate: 'ABC123', origin: '05001', destination: '11001', cargo_ton: '28.5', client_ref: 'ref-00000001' },
        { trip_date: '2026-11-24', plate: 'ABC123', origin: '05001', destination: '11001', cargo_ton: '28.5', confirm_distinct: true, client_ref: 'ref-00000002' },
      ]);
      request.flush({
        data: batchSaveOutDto([
          batchSavedRowDto(0, 'ref-00000001', { trip_ref: 'M-000012', replayed: true }),
          batchSavedRowDto(1, 'ref-00000002', { status: 'REJECTED', trip_id: null, trip_ref: null, result: null, error_code: 'PLATE_NOT_REGISTERED', error_message: 'texto crudo del servidor', errors: [{ field: 'plate', message: 'No existe', type: 'x' }] }),
        ]),
        meta: {},
      });

      const result = outcome as BatchSaveOutcome | null;

      expect(result?.rows[0]).toEqual(jasmine.objectContaining({ index: 0, clientRef: 'ref-00000001', status: 'CREATED', tripRef: 'M-000012', tripId: 'trip-b0', replayed: true }));
      expect(result?.rows[0].result?.kgCo2).toBe(128.4);
      expect(result?.rows[1].status).toBe('REJECTED');
      expect(result?.rows[1].errorCode).toBe('PLATE_NOT_REGISTERED');
      expect(result?.rows[1].errorMessage).not.toBe('texto crudo del servidor');
      expect(result?.rows[1].errorMessage).toContain('no está registrado');
      expect(result?.rows[1].errors).toEqual([{ field: 'plate', message: 'No existe' }]);
      expect(result?.summary).toEqual({ total: 2, created: 1, replayed: 1, repeated: 0, rejected: 1, kgCo2: 128.4 });
    });

    it('una fila REPEATED trae sus candidatos ya como dominio', () => {
      let outcome: BatchSaveOutcome | null = null;

      repository.registerBatch(ORG_ENVIA.id, [{ clientRef: 'ref-00000001', trip: TRIP }]).subscribe((o) => (outcome = o));
      http.expectOne(MANUAL_URLS.batch).flush({ data: batchSaveOutDto([batchSavedRowDto(0, 'ref-00000001', { status: 'REPEATED', trip_id: null, trip_ref: null, result: null, repeat_candidates: repeatedDataDto().candidates })]), meta: {} });

      expect((outcome as BatchSaveOutcome | null)?.rows[0].repeatCandidates[0]).toEqual(jasmine.objectContaining({ tripId: 'M-000099', source: 'MANUAL', kgCo2: 100 }));
    });

    it('409 COMPANY_BUSY: nada se guardó y llega como AppError del catálogo', () => {
      let failure: AppError | null = null;

      repository.registerBatch(ORG_ENVIA.id, [{ clientRef: 'ref-00000001', trip: TRIP }]).subscribe({ error: (e: unknown) => (failure = toAppError(e)) });
      http.expectOne(MANUAL_URLS.batch).flush({ error: { code: 'COMPANY_BUSY', message: 'x' } }, { status: 409, statusText: 'Conflict' });

      expect((failure as AppError | null)?.code).toBe('COMPANY_BUSY');
    });

    it('POST trips/batch/preview trae la vista previa completa por fila (también en repetidas) y qué fila repite a cuál', () => {
      let outcome: BatchPreviewOutcome | null = null;

      repository.previewBatch(ORG_ENVIA.id, [{ clientRef: 'ref-00000001', trip: TRIP }]).subscribe((o) => (outcome = o));
      const request = http.expectOne(MANUAL_URLS.batchPreview);

      expect(request.request.method).toBe('POST');
      request.flush({ data: batchPreviewOutDto([batchPreviewRowDto(0, 'ref-00000001'), batchPreviewRowDto(1, 'ref-00000002', { status: 'REPEATED', result: null, repeated_in_batch_with: 0 })]), meta: {} });

      const result = outcome as BatchPreviewOutcome | null;

      expect(result?.rows[0].preview?.quality.level).toBe('Media');
      expect(result?.rows[0].preview?.result.kgCo2).toBe(128.4);
      expect(result?.rows[1].status).toBe('REPEATED');
      expect(result?.rows[1].repeatedInBatchWith).toBe(0);
      expect(result?.rows[1].result).toBeNull();
      expect(result?.summary).toEqual({ total: 2, ready: 1, repeated: 1, rejected: 0, kgCo2: 128.4 });
    });
  });

  describe('corregir un viaje (replace)', () => {
    let repository: ManualTripsRepository;

    beforeEach(() => (repository = TestBed.inject(ManualTripsRepository)));

    it('POST trips/{id}/replace con Idempotency-Key, el viaje completo, motivo y versión; entrega el efecto y el enlace entre versiones', () => {
      let outcome: ReplaceOutcome | null = null;

      repository.replace(ORG_ENVIA.id, 'trip-m1', { trip: TRIP, reason: 'Placa mal digitada', expectedVersion: 3 }, 'key-12345678').subscribe((o) => (outcome = o));
      const request = http.expectOne(MANUAL_URLS.replaceOf('trip-m1'));

      expect(request.request.method).toBe('POST');
      expect(request.request.headers.get('Idempotency-Key')).toBe('key-12345678');
      expect(request.request.body).toEqual({ trip_date: '2026-11-24', plate: 'ABC123', origin: '05001', destination: '11001', cargo_ton: '28.5', reason: 'Placa mal digitada', expected_version: 3 });
      request.flush({ data: replaceOutDto(), meta: {} });

      const result = outcome as ReplaceOutcome | null;

      expect(result?.created).toBeTrue();
      expect(result?.effect).toEqual({ kgBefore: 128.4, kgAfter: 98.1 });
      expect(result?.trip.tripId).toBe('M-000013');
      expect(result?.trip.supersedes).toEqual({ id: 'trip-m1', tripId: 'M-000011' });
      expect(result?.voided.supersededBy).toEqual({ id: 'trip-m3', tripId: 'M-000013' });
      expect(result?.voided.supersedes).toBeNull();
    });

    it('sin motivo ni versión no se envían', () => {
      repository.replace(ORG_ENVIA.id, 'trip-m1', { trip: TRIP }, 'key-12345678').subscribe();
      const request = http.expectOne(MANUAL_URLS.replaceOf('trip-m1'));

      expect(Object.keys(request.request.body as object)).not.toContain('reason');
      expect(Object.keys(request.request.body as object)).not.toContain('expected_version');
      request.flush({ data: replaceOutDto(), meta: {} });
    });

    it('el reenvío con la misma clave (200) es la corrección original: created false', () => {
      let outcome: ReplaceOutcome | null = null;

      repository.replace(ORG_ENVIA.id, 'trip-m1', { trip: TRIP }, 'key-12345678').subscribe((o) => (outcome = o));
      http.expectOne(MANUAL_URLS.replaceOf('trip-m1')).flush({ data: replaceOutDto({ created: false }), meta: {} }, { status: 200, statusText: 'OK' });

      expect((outcome as ReplaceOutcome | null)?.created).toBeFalse();
    });

    it('409 MANUAL_TRIP_REPEATED conserva los candidatos como dominio', () => {
      let failure: AppError | null = null;

      repository.replace(ORG_ENVIA.id, 'trip-m1', { trip: TRIP }, 'key-12345678').subscribe({ error: (e: unknown) => (failure = toAppError(e)) });
      http.expectOne(MANUAL_URLS.replaceOf('trip-m1')).flush({ error: { code: 'MANUAL_TRIP_REPEATED', message: 'x' }, data: repeatedDataDto() }, { status: 409, statusText: 'Conflict' });

      const error = failure as AppError | null;

      expect(error?.code).toBe('MANUAL_TRIP_REPEATED');
      expect((error?.data as { tripId: string }[])[0].tripId).toBe('M-000099');
    });

    for (const code of ['TRIP_NOT_MANUAL', 'TRIP_ALREADY_VOIDED', 'TRIP_HAS_CONFIRMED_MATCH', 'TRIP_VERSION_CONFLICT', 'IDEMPOTENCY_KEY_REUSED', 'COMPANY_BUSY']) {
      it(`409 ${code} llega con su código y sin candidatos`, () => {
        let failure: AppError | null = null;

        repository.replace(ORG_ENVIA.id, 'trip-m1', { trip: TRIP }, 'key-12345678').subscribe({ error: (e: unknown) => (failure = toAppError(e)) });
        http.expectOne(MANUAL_URLS.replaceOf('trip-m1')).flush({ error: { code, message: 'x' } }, { status: 409, statusText: 'Conflict' });

        expect((failure as AppError | null)?.code).toBe(code);
      });
    }
  });

  describe('rutas frecuentes', () => {
    let repository: FrequentRoutesRepository;

    beforeEach(() => (repository = TestBed.inject(FrequentRoutesRepository)));

    it('GET routes con búsqueda, favoritas y tope (lo vacío no se envía) y entrega la página con el máximo por empresa', () => {
      let page: FrequentRoutesPage | null = null;

      repository.list(ORG_ENVIA.id, { query: 'bogo', favouriteOnly: true, limit: 200 }).subscribe((p) => (page = p));
      const request = http.expectOne((r) => r.url === MANUAL_URLS.routes);

      expect(request.request.params.get('q')).toBe('bogo');
      expect(request.request.params.get('favourite')).toBe('true');
      expect(request.request.params.get('limit')).toBe('200');
      request.flush({ data: frequentRoutesDto([frequentRouteDto({ declared_km: '412.3', distance_source: 'USER', favourite: true })]), meta: {} });

      const result = page as FrequentRoutesPage | null;

      expect(result?.maxRoutes).toBe(200);
      expect(result?.total).toBe(1);
      expect(result?.items[0]).toEqual({ id: 'route-1', name: 'Bogotá → Medellín', origin: { code: '11001', label: 'Bogotá D.C., Bogotá D.C.' }, destination: { code: '05001', label: 'Medellín, Antioquia' }, declaredKm: 412.3, distanceSource: 'USER', favourite: true, usesCount: 5, lastUsedAt: '2026-11-20T10:00:00Z' });
    });

    it('sin filtros solo envía el tope; una ruta sin km declarados no trae procedencia', () => {
      let page: FrequentRoutesPage | null = null;

      repository.list(ORG_ENVIA.id, { limit: 4 }).subscribe((p) => (page = p));
      const request = http.expectOne((r) => r.url === MANUAL_URLS.routes);

      expect(request.request.params.keys()).toEqual(['limit']);
      request.flush({ data: frequentRoutesDto([frequentRouteDto({ declared_km: null, distance_source: 'USER' })]), meta: {} });

      expect((page as FrequentRoutesPage | null)?.items[0].declaredKm).toBeNull();
      expect((page as FrequentRoutesPage | null)?.items[0].distanceSource).toBeNull();
    });

    it('POST routes crea sin km por defecto: solo viaja lo escrito', () => {
      let created: FrequentRoute | null = null;

      repository.create(ORG_ENVIA.id, { origin: '11001', destination: '05001' }).subscribe((r) => (created = r));
      const request = http.expectOne(MANUAL_URLS.routes);

      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual({ origin: '11001', destination: '05001' });
      request.flush({ data: frequentRouteDto() }, { status: 201, statusText: 'Created' });

      expect((created as FrequentRoute | null)?.id).toBe('route-1');
    });

    it('POST routes con nombre, km declarados (por defecto «Declarada») y favorita', () => {
      repository.create(ORG_ENVIA.id, { name: 'Mi ruta', origin: '11001', destination: '05001', declaredKm: '412.3', favourite: true }).subscribe();
      const request = http.expectOne(MANUAL_URLS.routes);

      expect(request.request.body).toEqual({ name: 'Mi ruta', origin: '11001', destination: '05001', declared_km: '412.3', distance_source: 'USER', favourite: true });
      request.flush({ data: frequentRouteDto() });
    });

    it('PATCH routes/{id}: declared_km null borra los km; favorita y nombre viajan solos', () => {
      repository.update(ORG_ENVIA.id, 'route-1', { declaredKm: null }).subscribe();
      const clear = http.expectOne(MANUAL_URLS.routeOf('route-1'));

      expect(clear.request.method).toBe('PATCH');
      expect(clear.request.body).toEqual({ declared_km: null });
      clear.flush({ data: frequentRouteDto() });

      repository.update(ORG_ENVIA.id, 'route-1', { favourite: true, name: 'Nueva', declaredKm: '300', distanceSource: 'ODOMETER' }).subscribe();
      const set = http.expectOne(MANUAL_URLS.routeOf('route-1'));

      expect(set.request.body).toEqual({ favourite: true, name: 'Nueva', declared_km: '300', distance_source: 'ODOMETER' });
      set.flush({ data: frequentRouteDto() });
    });

    it('DELETE routes/{id}', () => {
      let done = false;

      repository.remove(ORG_ENVIA.id, 'route-1').subscribe(() => (done = true));
      const request = http.expectOne(MANUAL_URLS.routeOf('route-1'));

      expect(request.request.method).toBe('DELETE');
      request.flush({ data: { id: 'route-1', deleted: true }, meta: {} });

      expect(done).toBeTrue();
    });

    it('GET routes/suggestions trae pares sin km', () => {
      let items: RouteSuggestion[] = [];

      repository.suggestions(ORG_ENVIA.id).subscribe((s) => (items = s));
      http.expectOne(MANUAL_URLS.routeSuggestions).flush({ data: [routeSuggestionDto()], meta: {} });

      expect(items).toEqual([{ origin: { code: '76892', label: 'Yumbo, Valle del Cauca' }, destination: { code: '76147', label: 'Cartago, Valle del Cauca' }, uses: 9, lastUsed: '2026-11-18' }]);
    });

    for (const code of ['ROUTE_ALREADY_EXISTS', 'ROUTE_LIMIT_REACHED']) {
      it(`409 ${code} llega con su mensaje en español del catálogo`, () => {
        let failure: AppError | null = null;

        repository.create(ORG_ENVIA.id, { origin: '11001', destination: '05001' }).subscribe({ error: (e: unknown) => (failure = toAppError(e)) });
        http.expectOne(MANUAL_URLS.routes).flush({ error: { code, message: 'raw' } }, { status: 409, statusText: 'Conflict' });

        expect((failure as AppError | null)?.code).toBe(code);
        expect((failure as AppError | null)?.message).not.toBe('raw');
        expect((failure as AppError | null)?.message).toMatch(/ruta/i);
      });
    }

    it('404 ROUTE_NOT_FOUND', () => {
      let failure: AppError | null = null;

      repository.update(ORG_ENVIA.id, 'gone', { favourite: true }).subscribe({ error: (e: unknown) => (failure = toAppError(e)) });
      http.expectOne(MANUAL_URLS.routeOf('gone')).flush({ error: { code: 'ROUTE_NOT_FOUND', message: 'x' } }, { status: 404, statusText: 'Not Found' });

      expect((failure as AppError | null)?.code).toBe('ROUTE_NOT_FOUND');
    });
  });
});
