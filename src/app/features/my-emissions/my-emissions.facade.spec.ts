import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { buildUser, membership, ORG_COORDINADORA, ORG_ENVIA } from '../../../testing/builders';
import { FOOTPRINT_URL, footprintDto } from '../../../testing/footprint';
import { APPLIED_FACTORS_URL, INTENSITY_URL, appliedFactorsDto, intensityDto } from '../../../testing/my-emissions';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { ToastService } from '../../core/notifications/toast.service';
import { MyEmissionsFacade } from './my-emissions.facade';
import { switchCompany } from '../../../testing/switch-company';

/** El cuerpo de un error de archivo llega como Blob y se lee de forma asíncrona; el reloj simulado no lo frena porque se toma el temporizador real antes de instalarlo. */
const realTimeout = globalThis.setTimeout.bind(globalThis);
const until = async (done: () => boolean): Promise<void> => {
  for (let attempt = 0; attempt < 200 && !done(); attempt++) await new Promise((resolve) => realTimeout(resolve, 10));
};

describe('MyEmissionsFacade', () => {
  let facade: MyEmissionsFacade;
  let http: HttpTestingController;
  const one = (url: string): TestRequest => http.expectOne((r) => r.url === url);
  const flushAll = (): void => {
    one(FOOTPRINT_URL).flush({ data: footprintDto() });
    one(INTENSITY_URL).flush({ data: intensityDto() });
    one(APPLIED_FACTORS_URL).flush({ data: appliedFactorsDto() });
  };
  const periodsRequest = (): TestRequest => http.expectOne((r) => r.url.endsWith('/imports/periods'));
  /** Abre la pantalla: primero se pide la lista de periodos cargados (por defecto, sin cargas) y con ella se piden las tres secciones. */
  const load = (periods: readonly { from: string; to: string }[] = []): void => {
    facade.load();
    periodsRequest().flush({ data: periods.map((p) => ({ period_from: p.from, period_to: p.to, imports: 1, rows_read: 10 })), meta: {} });
  };
  const fail = (url: string, status: number, code?: string): void => {
    one(url).flush({ error: { code, message: 'x' } }, { status, statusText: 'err' });
  };

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 10, 28));
    TestBed.configureTestingModule({ providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN']), membership(ORG_COORDINADORA, ['ORG_ADMIN'])] }), TestBed.inject(SessionStore));
    facade = TestBed.inject(MyEmissionsFacade);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.match(() => true);
    jasmine.clock().uninstall();
  });

  it('sin cargas abre con el año actual y pide las tres secciones con el mismo from y to', () => {
    load();

    for (const url of [FOOTPRINT_URL, INTENSITY_URL, APPLIED_FACTORS_URL]) {
      const r = one(url);

      expect([r.request.params.get('from'), r.request.params.get('to')]).toEqual(['2026-01-01', '2026-12-31']);
      r.flush({ data: url === FOOTPRINT_URL ? footprintDto() : url === INTENSITY_URL ? intensityDto() : appliedFactorsDto() });
    }
    expect([facade.footprint.status(), facade.intensity.status(), facade.factors.status()]).toEqual(['ready', 'ready', 'ready']);
    expect(facade.intensity.data()?.totals.kgCo2).toBe(5250);
    expect(facade.factors.data()?.factors.length).toBe(3);
  });

  it('«Todo el historial» no envía from ni to', () => {
    facade.selectPreset('all');

    for (const url of [FOOTPRINT_URL, INTENSITY_URL, APPLIED_FACTORS_URL]) {
      const r = one(url);

      expect(r.request.params.has('from') || r.request.params.has('to')).toBeFalse();
      r.flush({ data: url === FOOTPRINT_URL ? footprintDto() : url === INTENSITY_URL ? intensityDto() : appliedFactorsDto() });
    }
  });

  it('cambiar de atajo vuelve a pedir con el rango nuevo y pasa por «cargando»', () => {
    load();
    flushAll();
    facade.selectPreset('month');

    expect(facade.intensity.status()).toBe('loading');
    expect(one(INTENSITY_URL).request.params.get('from')).toBe('2026-11-01');
    one(FOOTPRINT_URL);
    one(APPLIED_FACTORS_URL);
  });

  it('rango a mano: solo pide con las dos fechas válidas; incompleto o al revés no pide nada y lo marca', () => {
    load();
    flushAll();
    facade.selectPreset('custom');

    expect(facade.customFrom()).toBe('2026-01-01'); // parte del periodo que ya se veía
    facade.setCustomRange('2026-03-01', '');
    expect(facade.customInvalid()).toBeTrue();
    facade.setCustomRange('2026-04-01', '2026-03-01');
    expect(facade.customInvalid()).toBeTrue();
    http.expectNone((r) => r.url === INTENSITY_URL);

    facade.setCustomRange('2026-03-01', '2026-03-31');
    expect(facade.customInvalid()).toBeFalse();
    expect([one(INTENSITY_URL).request.params.get('from'), facade.period()]).toEqual(['2026-03-01', { from: '2026-03-01', to: '2026-03-31' }]);
    one(FOOTPRINT_URL);
    one(APPLIED_FACTORS_URL);
  });

  it('aislamiento de errores: si una sección falla las otras siguen listas y reintentar pide solo esa', () => {
    load();
    one(FOOTPRINT_URL).flush({ data: footprintDto() });
    fail(INTENSITY_URL, 500);
    one(APPLIED_FACTORS_URL).flush({ data: appliedFactorsDto() });

    expect([facade.footprint.status(), facade.intensity.status(), facade.factors.status()]).toEqual(['ready', 'error', 'ready']);
    expect(facade.periodError()).toBeNull();

    facade.retry('intensity');
    http.expectNone((r) => r.url === FOOTPRINT_URL);
    http.expectNone((r) => r.url === APPLIED_FACTORS_URL);
    one(INTENSITY_URL).flush({ data: intensityDto() });
    expect(facade.intensity.status()).toBe('ready');
  });

  it('422 INVALID_PERIOD: un solo error de periodo con el mensaje en español del catálogo', () => {
    load();
    fail(FOOTPRINT_URL, 422, 'INVALID_PERIOD');
    fail(INTENSITY_URL, 422, 'INVALID_PERIOD');
    fail(APPLIED_FACTORS_URL, 422, 'INVALID_PERIOD');

    expect(facade.periodError()?.code).toBe('INVALID_PERIOD');
    expect(facade.periodError()?.message).toContain('El periodo no es válido');
  });

  it('cambiar de empresa limpia los datos y vuelve a resolver el periodo por defecto', () => {
    facade.selectPreset('all');
    for (const url of [FOOTPRINT_URL, INTENSITY_URL, APPLIED_FACTORS_URL]) one(url).flush({ data: url === FOOTPRINT_URL ? footprintDto() : url === INTENSITY_URL ? intensityDto() : appliedFactorsDto() });

    switchCompany(ORG_COORDINADORA.id);

    expect(facade.intensity.data()).toBeNull();
    expect(facade.preset()).toBe('data');
    expect(facade.dataPeriod()).toBeNull();
    expect(facade.period()).toEqual({ from: '2026-01-01', to: '2026-12-31' });
  });

  describe('periodo inicial: el último periodo con datos (como el Resumen)', () => {
    it('abre en el periodo cargado más reciente, no en el año en curso, y las tres secciones esperan a la lista y la piden una sola vez', () => {
      facade.load();

      expect([facade.footprint.status(), facade.intensity.status(), facade.factors.status()]).toEqual(['loading', 'loading', 'loading']);
      http.expectNone((r) => r.url === FOOTPRINT_URL);
      periodsRequest().flush({ data: [{ period_from: '2025-01-01', period_to: '2025-12-31', imports: 3, rows_read: 900 }, { period_from: '2024-01-01', period_to: '2024-12-31', imports: 1, rows_read: 50 }], meta: {} });

      for (const url of [FOOTPRINT_URL, INTENSITY_URL, APPLIED_FACTORS_URL]) {
        const r = one(url);

        expect([r.request.params.get('from'), r.request.params.get('to')]).toEqual(['2025-01-01', '2025-12-31']);
        r.flush({ data: url === FOOTPRINT_URL ? footprintDto() : url === INTENSITY_URL ? intensityDto() : appliedFactorsDto() });
      }
      expect(facade.preset()).toBe('data');
      expect(facade.dataPeriod()).toEqual({ from: '2025-01-01', to: '2025-12-31' });
      expect(facade.period()).toEqual({ from: '2025-01-01', to: '2025-12-31' });
    });

    it('si la lista de periodos falla abre en el año en curso y no deja la pantalla sin datos', () => {
      facade.load();
      periodsRequest().flush({ error: { code: 'X', message: 'x' } }, { status: 500, statusText: 'err' });

      expect(facade.preset()).toBe('year');
      expect(facade.dataPeriodOffered()).toBeFalse();
      expect(one(FOOTPRINT_URL).request.params.get('from')).toBe('2026-01-01');
      one(INTENSITY_URL);
      one(APPLIED_FACTORS_URL);
    });

    it('volver a entrar a la pantalla no vuelve a pedir los periodos ni pisa lo que la persona eligió', () => {
      load([{ from: '2025-01-01', to: '2025-12-31' }]);
      flushAll();
      facade.selectPreset('previous-year');
      flushAll();
      facade.load();

      http.expectNone((r) => r.url.endsWith('/imports/periods'));
      expect(one(FOOTPRINT_URL).request.params.get('from')).toBe('2025-01-01');
      one(INTENSITY_URL);
      one(APPLIED_FACTORS_URL);
      expect(facade.preset()).toBe('previous-year');
    });

    it('si la persona elige un periodo mientras llega la lista, esa elección manda', () => {
      facade.load();
      facade.selectPreset('all');
      periodsRequest().flush({ data: [{ period_from: '2025-01-01', period_to: '2025-12-31', imports: 1, rows_read: 10 }], meta: {} });

      expect(facade.preset()).toBe('all');
      expect(facade.period()).toBe('ALL');
      expect(facade.dataPeriod()).toEqual({ from: '2025-01-01', to: '2025-12-31' });
      for (const url of [FOOTPRINT_URL, INTENSITY_URL, APPLIED_FACTORS_URL]) expect(one(url).request.params.has('from')).toBeFalse();
    });

    it('«Último periodo con datos» se puede volver a elegir y pide ese rango', () => {
      load([{ from: '2025-03-01', to: '2025-09-30' }]);
      flushAll();
      facade.selectPreset('all');
      flushAll();
      facade.selectPreset('data');

      expect(facade.preset()).toBe('data');
      expect([one(FOOTPRINT_URL).request.params.get('from'), facade.period()]).toEqual(['2025-03-01', { from: '2025-03-01', to: '2025-09-30' }]);
      one(INTENSITY_URL);
      one(APPLIED_FACTORS_URL);
    });
  });
  describe('informe PDF', () => {
    const REPORT_URL = `http://api.test/api/v1/organizations/${ORG_ENVIA.id}/emissions/my-emissions/report`;
    const reportRequests = () => http.match((r) => r.url === REPORT_URL);
    let saved: string[];
    const messageOf = (spy: jasmine.Spy): string => {
      const arg = spy.calls.mostRecent().args[0] as string | { message: string };

      return typeof arg === 'string' ? arg : arg.message;
    };

    beforeEach(() => {
      saved = [];
      spyOn(URL, 'createObjectURL').and.returnValue('blob:x');
      spyOn(URL, 'revokeObjectURL');
      spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function (this: HTMLAnchorElement) {
        saved.push(this.download);
      });
    });

    it('con «Último periodo con datos» pide el rango YA resuelto, en formato pdf, y guarda el archivo con el nombre del servidor', () => {
      const toast = TestBed.inject(ToastService);
      const success = spyOn(toast, 'success');

      load([{ from: '2025-03-01', to: '2025-09-30' }]);
      flushAll();
      expect(facade.preset()).toBe('data');
      expect(facade.canDownloadReport()).toBeTrue();
      facade.downloadReport();
      expect(facade.reportStatus()).toBe('generating');

      const request = http.expectOne((r) => r.url === REPORT_URL);

      expect([request.request.params.get('from'), request.request.params.get('to'), request.request.params.get('format')]).toEqual(['2025-03-01', '2025-09-30', 'pdf']);
      request.flush(new Blob(['%PDF']), { headers: { 'Content-Disposition': 'attachment; filename="informe-huella-envia-2025-03-01_2025-09-30.pdf"' } });

      expect([facade.reportStatus(), saved]).toEqual(['idle', ['informe-huella-envia-2025-03-01_2025-09-30.pdf']]);
      expect(success).toHaveBeenCalledTimes(1);
    });

    it('«Todo el historial» no envía from ni to y sin nombre del servidor usa el de respaldo', () => {
      load();
      flushAll();
      facade.selectPreset('all');
      flushAll();
      facade.downloadReport();
      const request = http.expectOne((r) => r.url === REPORT_URL);

      expect([request.request.params.has('from'), request.request.params.has('to')]).toEqual([false, false]);
      request.flush(new Blob(['%PDF']));
      expect(saved).toEqual(['informe-huella.pdf']);
    });

    it('una sola descarga a la vez: pedir otra mientras se genera no manda otra petición ni baja dos archivos', () => {
      load();
      flushAll();
      facade.downloadReport();
      facade.downloadReport();
      facade.downloadReport();
      const requests = reportRequests();

      expect(requests.length).toBe(1);
      requests[0].flush(new Blob(['%PDF']));
      expect(saved.length).toBe(1);
      facade.downloadReport();
      expect(reportRequests().length).toBe(1); // terminada la primera, otra descarga sí se puede pedir
    });

    it('sin viajes contabilizados, con la huella cargando, con error o con el rango incompleto no hay descarga', () => {
      expect(facade.canDownloadReport()).toBeFalse();
      load();
      one(FOOTPRINT_URL).flush({ data: footprintDto({ totals: { ...footprintDto().totals, trips_calculated: 0 } }) });
      one(INTENSITY_URL).flush({ data: intensityDto() });
      one(APPLIED_FACTORS_URL).flush({ data: appliedFactorsDto() });
      expect(facade.canDownloadReport()).toBeFalse();
      facade.downloadReport();
      expect(reportRequests().length).toBe(0);

      facade.selectPreset('custom');
      expect(facade.canDownloadReport()).toBeFalse();
    });

    it('un error del servidor sale por el catálogo (REPORT_NO_DATA), deja reintentar y no guarda nada', async () => {
      const toast = TestBed.inject(ToastService);
      const error = spyOn(toast, 'error');

      load();
      flushAll();
      facade.downloadReport();
      http.expectOne((r) => r.url === REPORT_URL).flush(new Blob([JSON.stringify({ error: { code: 'REPORT_NO_DATA', message: 'x' } })], { type: 'application/json' }), { status: 422, statusText: 'Unprocessable' });
      await until(() => facade.reportStatus() !== 'generating');

      expect(facade.reportStatus()).toBe('failed');
      expect(saved).toEqual([]);
      expect(messageOf(error)).toContain('No hay viajes contabilizados en este periodo');
      facade.downloadReport();
      expect(reportRequests().length).toBe(1); // reintento
    });

    it('429 EXPORT_BUSY y 503 REPORT_TIMEOUT tienen mensaje propio, no el genérico', async () => {
      const error = spyOn(TestBed.inject(ToastService), 'error');

      load();
      flushAll();

      for (const [status, code, text] of [[429, 'EXPORT_BUSY', 'Hay reportes generándose'], [503, 'REPORT_TIMEOUT', 'tardó demasiado']] as const) {
        facade.downloadReport();
        http.expectOne((r) => r.url === REPORT_URL).flush(new Blob([JSON.stringify({ error: { code, message: 'x' } })], { type: 'application/json' }), { status, statusText: 'e' });
        await until(() => facade.reportStatus() === 'failed');
        expect(messageOf(error)).toContain(text);
      }
    });

    it('cambiar de empresa cancela la descarga en curso y la respuesta tardía no guarda nada', () => {
      load();
      flushAll();
      facade.downloadReport();
      const late = http.expectOne((r) => r.url === REPORT_URL);

      switchCompany(ORG_COORDINADORA.id);

      expect([late.cancelled, facade.reportStatus(), saved]).toEqual([true, 'idle', []]);
    });
  });
});
