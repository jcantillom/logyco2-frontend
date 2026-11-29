import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { MANUAL_URLS, batchPreviewOutDto, batchPreviewRowDto, batchSaveOutDto, batchSavedRowDto, manualOptionsDto, manualPlaceDto, manualVehicleDto } from '../../../testing/manual-trips';
import { OPERATIONS_URL } from '../../../testing/operations';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { ContextResetRegistry } from '../../core/org/context-reset';
import { BATCH_PREVIEW_DEBOUNCE_MS, TripBatchFacade } from './trip-batch.facade';
import { batchDraftKey, readBatchDraft } from './trip-batch.draft';
import { BATCH_MAX, GridRow, blankRow } from './trip-batch.view';
import { TripLogbookFacade } from './trip-logbook.facade';

const resolved = (code: string, label: string): GridRow['origin'] => ({ text: label, place: { code, label }, options: [], state: 'resolved' });
const BOGOTA = resolved('11001', 'Bogotá D.C., Bogotá D.C.');
const MEDELLIN = resolved('05001', 'Medellín, Antioquia');

/** Una fila lista para pedir la vista previa. */
const complete = (plate: string, overrides: Partial<GridRow> = {}): GridRow => ({ ...blankRow(), plate, dateText: '05/03/2026', origin: BOGOTA, destination: MEDELLIN, ...overrides });

describe('TripBatchFacade', () => {
  let http: HttpTestingController;
  let facade: TripBatchFacade;

  const previews = (): TestRequest[] => http.match((r) => r.url === MANUAL_URLS.batchPreview);
  const saves = (): TestRequest[] => http.match((r) => r.url === MANUAL_URLS.batch);
  const background = (): void => {
    http.match((r) => r.url === OPERATIONS_URL && r.method === 'GET');
    http.match(`${OPERATIONS_URL}/summary`);
  };
  const settle = (ms = BATCH_PREVIEW_DEBOUNCE_MS): void => {
    TestBed.tick();
    tick(ms);
  };
  /** Responde la vista previa pendiente: una fila `CREATED` por ítem enviado (o lo que diga `rows`). */
  const answerPreview = (rows?: (item: { client_ref: string }, index: number) => ReturnType<typeof batchPreviewRowDto>, request: TestRequest = previews().at(-1)!): TestRequest => {
    const items = (request.request.body as { items: { client_ref: string }[] }).items;

    request.flush({ data: batchPreviewOutDto(items.map((item, index) => (rows ? rows(item, index) : batchPreviewRowDto(index, item.client_ref)))), meta: {} });

    return request;
  };

  function setup(roles: string[] = ['ORG_ANALYST']): void {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles)] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    facade = TestBed.inject(TripBatchFacade);
  }

  const stateOf = (index: number): string | undefined => facade.states().get(facade.rows()[index].key);

  beforeEach(() => localStorage.clear());
  afterEach(() => {
    background();
    http.verify();
    localStorage.clear();
  });

  describe('vista previa', () => {
    beforeEach(() => setup());

    it('arranca con una fila en blanco y no pide nada', fakeAsync(() => {
      settle();

      expect(facade.rows().length).toBe(1);
      expect(previews().length).toBe(0);
      expect(facade.counts().total).toBe(0);
    }));

    it('una sola petición tras 400 ms con las filas completas; las incompletas no se envían', fakeAsync(() => {
      facade.rows.set([complete('abc123'), { ...blankRow(), plate: 'XYZ987' }, complete('def456', { km: '412,3', cargo: '28,5' })]);
      settle(BATCH_PREVIEW_DEBOUNCE_MS - 1);

      expect(previews().length).toBe(0);

      tick(1);
      const request = answerPreview();
      const items = (request.request.body as { items: Record<string, unknown>[] }).items;

      expect(request.request.method).toBe('POST');
      expect(items.length).toBe(2);
      expect(items[0]).toEqual(jasmine.objectContaining({ plate: 'ABC123', trip_date: '2026-03-05', origin: '11001', destination: '05001', client_ref: facade.rows()[0].clientRef }));
      expect(items[1]).toEqual(jasmine.objectContaining({ plate: 'DEF456', distance_km: '412.3', distance_source: 'USER', cargo_ton: '28.5' }));
      expect(facade.previewStatus()).toBe('ready');
      expect(stateOf(0)).toBe('ready');
      expect(stateOf(1)).toBe('incomplete');
      expect(facade.counts()).toEqual({ total: 3, ready: 2, repeated: 0, rejected: 0, pending: 1, saved: 0 });
    }));

    it('un cambio nuevo cancela la petición en vuelo y solo cuenta la última respuesta', fakeAsync(() => {
      facade.rows.set([complete('abc123')]);
      settle();
      const first = previews().at(-1)!;

      facade.setText(facade.rows()[0].key, 'cargo', '30');
      settle();
      const second = previews().at(-1)!;

      expect(first.cancelled).toBeTrue();
      expect(second.cancelled).toBeFalse();
      second.flush({ data: batchPreviewOutDto([batchPreviewRowDto(0, facade.rows()[0].clientRef)]), meta: {} });

      expect(stateOf(0)).toBe('ready');
    }));

    it('mientras se revisa dice «revisando» y no deja guardar', fakeAsync(() => {
      facade.rows.set([complete('abc123')]);
      settle();

      expect(stateOf(0)).toBe('checking');
      expect(facade.counts().ready).toBe(0);
      answerPreview();

      expect(stateOf(0)).toBe('ready');
    }));

    it('cuenta listas, repetidas y rechazadas y dice «Repite la fila N» para las repetidas dentro del envío', fakeAsync(() => {
      facade.rows.set([complete('abc123'), complete('abc123'), complete('xyz987')]);
      settle();
      answerPreview((item, index) =>
        index === 1
          ? batchPreviewRowDto(index, item.client_ref, { status: 'REPEATED', repeated_in_batch_with: 0, result: null })
          : index === 2
            ? batchPreviewRowDto(index, item.client_ref, { status: 'REJECTED', result: null, preview: null, error_code: 'PLATE_NOT_REGISTERED', errors: [] })
            : batchPreviewRowDto(index, item.client_ref),
      );

      expect(facade.counts()).toEqual({ total: 3, ready: 1, repeated: 1, rejected: 1, pending: 0, saved: 0 });
      expect(facade.repeatNotes().get(facade.rows()[1].key)).toBe(1);
      expect(facade.previewSummary()?.ready).toBe(1);
    }));

    it('«Es otro viaje distinto» manda confirm_distinct solo de esa fila y la fila queda lista', fakeAsync(() => {
      facade.rows.set([complete('abc123'), complete('def456')]);
      settle();
      answerPreview((item, index) => (index === 0 ? batchPreviewRowDto(index, item.client_ref, { status: 'REPEATED', result: null }) : batchPreviewRowDto(index, item.client_ref)));

      expect(stateOf(0)).toBe('repeated');

      facade.setDistinct(facade.rows()[0].key, true);
      settle();
      const request = previews().at(-1)!;
      const items = (request.request.body as { items: Record<string, unknown>[] }).items;

      expect(items[0]['confirm_distinct']).toBeTrue();
      expect(items[1]['confirm_distinct']).toBeUndefined();
      answerPreview(undefined, request);

      expect(stateOf(0)).toBe('ready');
    }));

    it('cambiar una fila después de confirmarla quita la confirmación (era de otro contenido)', fakeAsync(() => {
      facade.rows.set([complete('abc123')]);
      const key = facade.rows()[0].key;

      facade.setDistinct(key, true);
      facade.setText(key, 'cargo', '40');

      expect(facade.rows()[0].distinct).toBeFalse();
      settle();
      previews().forEach((request) => request.flush({ data: batchPreviewOutDto([]), meta: {} }));
    }));

    it('si la revisión falla, no se queda «revisando»: avisa y se puede reintentar', fakeAsync(() => {
      facade.rows.set([complete('abc123')]);
      settle();
      previews().at(-1)!.flush({ error: { code: 'INTERNAL_ERROR', message: 'x' } }, { status: 500, statusText: 'Error' });

      expect(facade.previewStatus()).toBe('error');
      expect(facade.previewError()).not.toBeNull();
      expect(stateOf(0)).toBe('incomplete');

      facade.retryPreview();
      settle();
      answerPreview();

      expect(facade.previewError()).toBeNull();
      expect(stateOf(0)).toBe('ready');
    }));
  });

  describe('guardar', () => {
    beforeEach(() => setup());

    /** Tres filas listas, con la vista previa ya respondida. */
    function threeReady(): void {
      facade.rows.set([complete('abc123'), complete('def456'), complete('ghi789')]);
      settle();
      answerPreview();
    }

    it('guarda solo las filas listas con su client_ref y deja el resultado por fila', fakeAsync(() => {
      facade.rows.set([complete('abc123'), complete('def456'), { ...blankRow(), plate: 'XYZ987' }]);
      settle();
      answerPreview();
      const refs = facade.rows().map((row) => row.clientRef);

      facade.save();
      const request = saves()[0];
      const items = (request.request.body as { items: { client_ref: string }[] }).items;

      expect(request.request.method).toBe('POST');
      expect(items.map((item) => item.client_ref)).toEqual([refs[0], refs[1]]);
      expect(facade.saving()).toBeTrue();
      request.flush({ data: batchSaveOutDto([batchSavedRowDto(0, refs[0]), batchSavedRowDto(1, refs[1], { trip_ref: 'M-000042', result: { ...batchSavedRowDto(1, refs[1]).result!, kg_co2: '55.5000' } })]), meta: {} });

      expect(facade.saving()).toBeFalse();
      expect(facade.saveSummary()?.created).toBe(2);
      expect(facade.rows()[1].saved).toEqual({ tripRef: 'M-000042', tripId: 'trip-b1', kgCo2: 55.5, calculated: true, replayed: false });
      expect(stateOf(0)).toBe('saved');
      expect(stateOf(2)).toBe('incomplete');
      expect(facade.counts().saved).toBe(2);
      expect(facade.announcement()).toContain('Se guardaron 2 viajes');
    }));

    it('las filas rechazadas se conservan con su error y se corrigen sin perder las demás', fakeAsync(() => {
      threeReady();
      const refs = facade.rows().map((row) => row.clientRef);

      facade.save();
      saves()[0].flush({
        data: batchSaveOutDto([
          batchSavedRowDto(0, refs[0]),
          batchSavedRowDto(1, refs[1], { status: 'REJECTED', trip_id: null, trip_ref: null, result: null, error_code: 'PLATE_NOT_REGISTERED', errors: [] }),
          batchSavedRowDto(2, refs[2]),
        ]),
        meta: {},
      });

      expect(facade.rows().length).toBe(3);
      expect(stateOf(1)).toBe('rejected');
      expect(facade.rows()[1].saveError?.errorCode).toBe('PLATE_NOT_REGISTERED');
      expect(facade.counts()).toEqual(jasmine.objectContaining({ saved: 2, rejected: 1 }));

      // Corregir la placa quita el error de esa fila y la vuelve a revisar.
      facade.setText(facade.rows()[1].key, 'plate', 'JKL012');

      expect(facade.rows()[1].saveError).toBeNull();
      settle();
      const request = previews().at(-1)!;

      expect((request.request.body as { items: unknown[] }).items.length).toBe(1);
      answerPreview(undefined, request);

      expect(stateOf(1)).toBe('ready');
    }));

    it('si un 409 COMPANY_BUSY no guarda nada, todo se conserva y el reintento usa las mismas referencias', fakeAsync(() => {
      threeReady();
      const refs = facade.rows().map((row) => row.clientRef);

      facade.save();
      saves()[0].flush({ error: { code: 'COMPANY_BUSY', message: 'x' } }, { status: 409, statusText: 'Conflict' });

      expect(facade.saving()).toBeFalse();
      expect(facade.saveError()?.code).toBe('COMPANY_BUSY');
      expect(facade.counts().ready).toBe(3);

      facade.save();
      const retry = saves()[0];

      expect((retry.request.body as { items: { client_ref: string }[] }).items.map((item) => item.client_ref)).toEqual(refs);
      retry.flush({ data: batchSaveOutDto(refs.map((ref, index) => batchSavedRowDto(index, ref, { replayed: true }))), meta: {} });

      expect(facade.saveError()).toBeNull();
      expect(facade.rows().every((row) => row.saved?.replayed)).toBeTrue();
    }));

    it('si la fila cambia después de intentar guardar, recibe otra referencia; si no cambia, conserva la suya', fakeAsync(() => {
      threeReady();
      const [first, second] = facade.rows().map((row) => row.clientRef);

      facade.save();
      saves()[0].flush({ error: { code: 'COMPANY_BUSY', message: 'x' } }, { status: 409, statusText: 'Conflict' });

      facade.setText(facade.rows()[1].key, 'cargo', '31');
      facade.setDistinct(facade.rows()[0].key, true);

      expect(facade.rows()[0].clientRef).toBe(first);
      expect(facade.rows()[1].clientRef).not.toBe(second);
      settle();
      previews().forEach((request) => request.flush({ data: batchPreviewOutDto([]), meta: {} }));
    }));

    it('una fila ya guardada no se vuelve a enviar', fakeAsync(() => {
      threeReady();
      const refs = facade.rows().map((row) => row.clientRef);

      facade.save();
      saves()[0].flush({ data: batchSaveOutDto([batchSavedRowDto(0, refs[0]), batchSavedRowDto(1, refs[1], { status: 'REJECTED', trip_id: null, trip_ref: null, result: null, error_code: 'ROW_FAILED' }), batchSavedRowDto(2, refs[2])]), meta: {} });
      facade.setText(facade.rows()[1].key, 'cargo', '9');
      settle();
      const request = previews().at(-1)!;

      expect((request.request.body as { items: unknown[] }).items.length).toBe(1);
      answerPreview(undefined, request);
      facade.save();

      expect((saves()[0].request.body as { items: { client_ref: string }[] }).items.length).toBe(1);
    }));

    it('«Registrar otros viajes» quita los guardados y deja una fila en blanco', fakeAsync(() => {
      threeReady();
      const refs = facade.rows().map((row) => row.clientRef);

      facade.save();
      saves()[0].flush({ data: batchSaveOutDto(refs.map((ref, index) => batchSavedRowDto(index, ref))), meta: {} });
      facade.startOver();

      expect(facade.rows().length).toBe(1);
      expect(facade.counts().total).toBe(0);
      expect(facade.saveSummary()).toBeNull();
    }));

    it('sin filas listas no guarda nada', fakeAsync(() => {
      facade.save();

      expect(saves().length).toBe(0);
    }));
  });

  it('un VIEWER no puede guardar', fakeAsync(() => {
    setup(['ORG_VIEWER']);
    facade.rows.set([complete('abc123')]);
    settle();
    previews().forEach((request) => request.flush({ data: batchPreviewOutDto([batchPreviewRowDto(0, facade.rows()[0].clientRef)]), meta: {} }));
    facade.save();

    expect(facade.canRegister()).toBeFalse();
    expect(saves().length).toBe(0);
  }));

  describe('pegar y municipios', () => {
    beforeEach(() => setup());

    const SANTA_ROSA = [manualPlaceDto({ code: '19701', municipality: 'Santa Rosa', department: 'Cauca', label: 'Santa Rosa, Cauca' }), manualPlaceDto({ code: '13683', municipality: 'Santa Rosa', department: 'Bolívar', label: 'Santa Rosa, Bolívar' })];
    const placeRequests = (): TestRequest[] => http.match((r) => r.url === MANUAL_URLS.places);

    it('llena filas desde Excel, reemplaza las filas en blanco y confirma cada municipio con el catálogo', fakeAsync(() => {
      facade.paste('abc-123\t05/03/2026\tBogotá\tMedellín\t28,5\t412\nxyz987\t2026-03-06\tBogotá\tSanta Rosa');
      TestBed.tick();

      expect(facade.rows().length).toBe(2);
      expect(facade.rows()[0]).toEqual(jasmine.objectContaining({ plate: 'ABC123', dateText: '05/03/2026', cargo: '28.5', km: '412' }));
      expect(facade.rows()[1].dateText).toBe('06/03/2026');
      expect(facade.notice()).toContain('Se pegaron 2 filas');

      const lookups = placeRequests();
      const byText = (text: string): TestRequest[] => lookups.filter((r) => r.request.params.get('q') === text);

      // «Bogotá» se pidió una sola vez para las dos filas: se reutiliza.
      expect(byText('Bogotá').length).toBe(1);
      byText('Bogotá')[0].flush({ data: [manualPlaceDto({ code: '11001', municipality: 'Bogotá D.C.', department: 'Bogotá D.C.', label: 'Bogotá D.C., Bogotá D.C.' })], meta: {} });
      byText('Medellín')[0].flush({ data: [manualPlaceDto()], meta: {} });
      byText('Santa Rosa')[0].flush({ data: SANTA_ROSA, meta: {} });

      expect(facade.rows()[0].origin.place?.code).toBe('11001');
      expect(facade.rows()[1].destination.state).toBe('ambiguous');
      settle();
      previews().forEach((request) => request.flush({ data: batchPreviewOutDto([]), meta: {} }));
    }));

    it('si solo hay parecidos (no exacto), se ofrecen opciones y nunca se elige sola', fakeAsync(() => {
      facade.paste('abc123\t05/03/2026\tSant\tMedellín');
      const [origin, destination] = placeRequests();

      origin.flush({ data: SANTA_ROSA, meta: {} });
      destination.flush({ data: [manualPlaceDto()], meta: {} });

      expect(facade.rows()[0].origin.state).toBe('ambiguous');
      expect(facade.rows()[0].origin.place).toBeNull();
      expect(facade.rows()[0].destination.state).toBe('resolved');

      facade.pickPlace(facade.rows()[0].key, 'origin', '19701');

      expect(facade.rows()[0].origin.place?.code).toBe('19701');
      expect(facade.rows()[0].origin.state).toBe('resolved');
    }));

    it('un nombre exacto único se toma; los homónimos esperan la elección de la persona', fakeAsync(() => {
      facade.paste('abc123\t05/03/2026\tMedellín\tSanta Rosa');
      const [origin, destination] = placeRequests();

      origin.flush({ data: [manualPlaceDto()], meta: {} });
      destination.flush({ data: SANTA_ROSA, meta: {} });

      expect(facade.rows()[0].origin.place?.code).toBe('05001');
      expect(facade.rows()[0].destination.state).toBe('ambiguous');
      expect(facade.rows()[0].destination.options.map((o) => o.code)).toEqual(['19701', '13683']);

      facade.pickPlace(facade.rows()[0].key, 'destination', '13683');

      expect(facade.rows()[0].destination.place?.label).toBe('Santa Rosa, Bolívar');
    }));

    it('un municipio que no está en el catálogo queda marcado y una consulta caída también', fakeAsync(() => {
      facade.paste('abc123\t05/03/2026\tAtlantis\tOtraparte');
      const [origin, destination] = placeRequests();

      origin.flush({ data: [], meta: {} });
      destination.flush({ error: { code: 'INTERNAL_ERROR' } }, { status: 500, statusText: 'x' });

      expect(facade.rows()[0].origin.state).toBe('none');
      expect(facade.rows()[0].destination.state).toBe('none');
    }));

    it('si la persona sigue escribiendo, la respuesta tardía de una consulta anterior se ignora', fakeAsync(() => {
      facade.paste('abc123\t05/03/2026\tMedellín\tCali');
      const [origin, destination] = placeRequests();
      const key = facade.rows()[0].key;

      facade.typePlace(key, 'origin', 'Cartago');
      origin.flush({ data: [manualPlaceDto()], meta: {} });
      destination.flush({ data: [manualPlaceDto({ code: '76001', municipality: 'Cali', department: 'Valle del Cauca', label: 'Cali, Valle del Cauca' })], meta: {} });

      expect(facade.rows()[0].origin.text).toBe('Cartago');
      expect(facade.rows()[0].origin.state).toBe('typed');
    }));

    it('conserva las filas con datos, solo reemplaza las vacías y descarta lo que pase de 25 avisando', fakeAsync(() => {
      facade.rows.set([complete('keep111'), blankRow()]);
      const text = Array.from({ length: 30 }, (_, index) => `ABC${100 + index}\t05/03/2026\tCali\tYumbo`).join('\n');

      facade.paste(text);
      placeRequests();

      expect(facade.rows().length).toBe(BATCH_MAX);
      expect(facade.rows()[0].plate).toBe('keep111');
      expect(facade.notice()).toContain('6 no cupieron');
    }));

    it('un pegado vacío avisa y no toca la cuadrícula', fakeAsync(() => {
      facade.paste('  \n ');

      expect(facade.rows().length).toBe(1);
      expect(facade.notice()).toBe('No se encontraron filas en lo pegado.');
    }));

    it('pegar columnas de consumo abre «Más columnas» y pide el combustible del vehículo para ofrecer solo sus unidades', fakeAsync(() => {
      TestBed.inject(TripLogbookFacade).enter();
      http.expectOne(MANUAL_URLS.options).flush({ data: manualOptionsDto(), meta: {} });
      facade.paste('Placa\tFecha\tOrigen\tDestino\tConsumo\nabc123\t05/03/2026\tCali\tYumbo\t30');
      placeRequests();
      const request = http.expectOne((r) => r.url === MANUAL_URLS.vehicles);

      request.flush({ data: [manualVehicleDto({ plate: 'ABC123', fuel_type: 'DIESEL' })], meta: {} });

      expect(facade.extras()).toBeTrue();
      expect(facade.rows()[0].consumption).toBe('30');
      expect(facade.unitsFor(facade.rows()[0], 'consumption').length).toBeGreaterThan(0);
      expect(facade.unitsFor(blankRow(), 'consumption')).toEqual([]);
    }));
  });

  describe('filas y paginación', () => {
    beforeEach(() => setup());

    it('agregar, duplicar y eliminar respetan el máximo y siempre queda una fila', fakeAsync(() => {
      const first = complete('abc123', { km: '10' });

      facade.rows.set([first]);
      facade.duplicateRow(first.key);

      expect(facade.rows().length).toBe(2);
      expect(facade.rows()[1].plate).toBe('abc123');
      expect(facade.rows()[1].clientRef).not.toBe(first.clientRef);
      expect(facade.rows()[1].key).not.toBe(first.key);

      facade.rows.set(Array.from({ length: BATCH_MAX }, () => blankRow()));
      facade.addRow();
      facade.duplicateRow(facade.rows()[0].key);

      expect(facade.rows().length).toBe(BATCH_MAX);
      expect(facade.canAdd()).toBeFalse();
      expect(facade.announcement()).toContain('máximo');

      facade.rows.set([blankRow()]);
      facade.removeRow(facade.rows()[0].key);

      expect(facade.rows().length).toBe(1);
      settle();
    }));

    it('pagina por el alto disponible: sin scroll, las filas de más van a otra página', fakeAsync(() => {
      facade.rows.set(Array.from({ length: 12 }, (_, index) => complete(`AAA${100 + index}`)));
      facade.setPageSize(5);

      expect(facade.pageCount()).toBe(3);
      expect(facade.pageRows().map((row) => row.plate)).toEqual(['AAA100', 'AAA101', 'AAA102', 'AAA103', 'AAA104']);

      facade.goToPage(2);

      expect(facade.pageRows().length).toBe(2);

      facade.goToPage(9);

      expect(facade.page()).toBe(2);

      facade.setPageSize(8);

      expect(facade.page()).toBe(1);
      facade.showRow(facade.rows()[0].key);

      expect(facade.page()).toBe(0);
      settle();
      previews().forEach((request) => request.flush({ data: batchPreviewOutDto([]), meta: {} }));
    }));
  });

  describe('borrador', () => {
    beforeEach(() => setup());
    const key = (): string => batchDraftKey(ORG_ENVIA.id, TestBed.inject(SessionStore).user()!.id);

    it('guarda lo escrito (sin filas guardadas ni referencias) y lo recupera al volver', fakeAsync(() => {
      facade.rows.set([complete('abc123', { cargo: '10' }), blankRow()]);
      settle(600);
      previews().forEach((request) => request.flush({ data: batchPreviewOutDto([]), meta: {} }));

      const draft = readBatchDraft(key());

      expect(draft?.rows.length).toBe(1);
      expect(draft?.rows[0]).toEqual(jasmine.objectContaining({ plate: 'abc123', cargo: '10', origin: { text: BOGOTA.text, code: '11001', label: BOGOTA.text } }));
      expect(facade.draftSaved()).toBeTrue();

      facade.rows.set([blankRow()]);
      facade.enter();

      expect(facade.rows().length).toBe(1);
      expect(facade.rows()[0].plate).toBe('abc123');
      expect(facade.rows()[0].origin.place?.code).toBe('11001');
      expect(facade.notice()).toBe('Se recuperó el borrador que tenía sin guardar.');
      settle();
      previews().forEach((request) => request.flush({ data: batchPreviewOutDto([]), meta: {} }));
    }));

    it('descartar deja la cuadrícula en blanco y borra el borrador', fakeAsync(() => {
      facade.rows.set([complete('abc123')]);
      settle(600);
      previews().forEach((request) => request.flush({ data: batchPreviewOutDto([]), meta: {} }));
      facade.discard();
      settle(600);

      expect(facade.rows().length).toBe(1);
      expect(facade.rows()[0].plate).toBe('');
      expect(readBatchDraft(key())).toBeNull();
      expect(facade.draftSaved()).toBeFalse();
    }));

    it('un borrador dañado es «no hay» y no rompe nada', fakeAsync(() => {
      localStorage.setItem(key(), '{"version":1,"rows":[{"plate":3}]}');
      facade.enter();

      expect(facade.rows().length).toBe(1);
      expect(facade.rows()[0].plate).toBe('');
    }));

    it('cambiar de empresa deja todo en blanco', fakeAsync(() => {
      facade.rows.set([complete('abc123')]);
      facade.setExtras(true);
      http.match((r) => r.url === MANUAL_URLS.vehicles);
      settle();
      previews().forEach((request) => request.flush({ data: batchPreviewOutDto([]), meta: {} }));
      TestBed.inject(ContextResetRegistry).resetAll();

      expect(facade.rows().length).toBe(1);
      expect(facade.rows()[0].plate).toBe('');
      expect(facade.extras()).toBeFalse();
      expect(facade.previewStatus()).toBe('idle');
    }));
  });
});
