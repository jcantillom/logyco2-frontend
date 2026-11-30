import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { convertToParamMap } from '@angular/router';
import { buildUser, membership, ORG_COORDINADORA, ORG_ENVIA } from '../../../testing/builders';
import { ANALYSIS_OPTIONS_URL, ANALYSIS_URL, analysisDto, emptyAnalysisDto, optionsDto } from '../../../testing/emissions-analysis';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { switchCompany } from '../../../testing/switch-company';
import { SessionStore } from '../../core/auth/session.store';
import { EmissionsAnalysisFacade } from './emissions-analysis.facade';

describe('EmissionsAnalysisFacade', () => {
  let facade: EmissionsAnalysisFacade;
  let http: HttpTestingController;
  const KEYS = ['from', 'to', 'fuel_code', 'configuration_code', 'compare', 'compare_from', 'compare_to', 'by', 'top'] as const;
  const params = (r: TestRequest): Record<(typeof KEYS)[number], string | null> => Object.fromEntries(KEYS.map((k) => [k, r.request.params.get(k)])) as Record<(typeof KEYS)[number], string | null>;
  const analysisReq = (): TestRequest => http.expectOne((r) => r.url === ANALYSIS_URL);
  const periods = (list: readonly { from: string; to: string }[] = [{ from: '2025-01-01', to: '2025-03-31' }]): void =>
    http.expectOne((r) => r.url.endsWith('/imports/periods')).flush({ data: list.map((p) => ({ period_from: p.from, period_to: p.to, imports: 1, rows_read: 10 })), meta: {} });
  const options = (): void => http.expectOne((r) => r.url === ANALYSIS_OPTIONS_URL).flush({ data: optionsDto() });
  /** Abre la pantalla: periodos y opciones primero; con ellos se pide el análisis. */
  const open = (list?: readonly { from: string; to: string }[]): TestRequest => {
    facade.load();
    periods(list);
    options();

    return analysisReq();
  };
  const settled = (): void => {
    open().flush({ data: analysisDto() });
  };

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 10, 28));
    TestBed.configureTestingModule({ providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN']), membership(ORG_COORDINADORA, ['ORG_ADMIN'])] }), TestBed.inject(SessionStore));
    facade = TestBed.inject(EmissionsAnalysisFacade);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.match(() => true);
    jasmine.clock().uninstall();
  });

  describe('carga inicial', () => {
    it('pide periodos y opciones una vez y abre en el último periodo con datos, comparando con el anterior, por ruta', () => {
      facade.load();

      expect(facade.analysis.status()).toBe('loading');
      periods();
      options();

      const r = analysisReq();

      expect(params(r)).toEqual({ from: '2025-01-01', to: '2025-03-31', fuel_code: null, configuration_code: null, compare: 'previous', compare_from: null, compare_to: null, by: 'route', top: '10' });
      r.flush({ data: analysisDto() });
      expect(facade.analysis.status()).toBe('ready');
      expect(facade.analysis.data()?.totals.kgCo2).toBe(3448900);
      expect(facade.options()?.fuels.length).toBe(2);
      expect(facade.dataPeriodOffered()).toBeTrue();
    });

    it('sin cargas abre con el año en curso', () => {
      const r = open([]);

      expect([r.request.params.get('from'), r.request.params.get('to')]).toEqual(['2026-01-01', '2026-12-31']);
      expect(facade.preset()).toBe('year');
    });

    it('si fallan los periodos o las opciones, sigue: año en curso y desplegables sin opciones', () => {
      facade.load();
      http.expectOne((r) => r.url.endsWith('/imports/periods')).flush({ error: { code: 'X', message: 'x' } }, { status: 500, statusText: 'err' });
      http.expectOne((r) => r.url === ANALYSIS_OPTIONS_URL).flush({ error: { code: 'X', message: 'x' } }, { status: 500, statusText: 'err' });

      const r = analysisReq();

      expect(r.request.params.get('from')).toBe('2026-01-01');
      expect(facade.options()).toBeNull();
    });

    it('sin empresa activa no pide nada', () => {
      TestBed.inject(SessionStore).setUser(buildUser({ memberships: [] }));
      facade.load();
      http.expectNone(() => true);
      expect(facade.analysis.status()).toBe('idle');
    });
  });

  describe('filtros → peticiones', () => {
    beforeEach(settled);

    it('combustible y configuración viajan como fuel_code y configuration_code; «Todos» (null) los quita', () => {
      facade.selectFuel('DIESEL_B2');
      expect(params(analysisReq()).fuel_code).toBe('DIESEL_B2');

      facade.selectConfiguration('C3S3');
      const both = analysisReq();

      expect([params(both).fuel_code, params(both).configuration_code]).toEqual(['DIESEL_B2', 'C3S3']);

      facade.clearFilters();
      const none = analysisReq();

      expect([params(none).fuel_code, params(none).configuration_code]).toEqual([null, null]);
    });

    it('«Comparar con»: año anterior, sin comparación y personalizado con su rango', () => {
      facade.selectCompare('year_ago');
      expect(params(analysisReq()).compare).toBe('year_ago');

      facade.selectCompare('none');
      expect(params(analysisReq()).compare).toBe('none');

      facade.selectCompare('custom');
      http.expectNone(() => true); // sin fechas no se pide: la pantalla lo explica
      expect(facade.compareInvalid()).toBeTrue();

      facade.setCompareRange('2024-01-01', '2024-03-31');
      const r = analysisReq();

      expect([params(r).compare, params(r).compare_from, params(r).compare_to]).toEqual(['custom', '2024-01-01', '2024-03-31']);
      expect(facade.compareInvalid()).toBeFalse();
    });

    it('un rango de comparación al revés no pide nada', () => {
      facade.selectCompare('custom');
      facade.setCompareRange('2024-03-31', '2024-01-01');
      http.expectNone(() => true);
      expect(facade.compareInvalid()).toBeTrue();
    });

    it('la dimensión de «Top contribuyentes» vuelve a pedir con by=; la misma no pide', () => {
      facade.selectDimension('configuration');
      expect(params(analysisReq()).by).toBe('configuration');

      facade.selectDimension('configuration');
      http.expectNone(() => true);

      facade.selectDimension('fuel');
      expect(params(analysisReq()).by).toBe('fuel');
    });
  });

  describe('periodo', () => {
    beforeEach(settled);

    it('un atajo pide su rango calendario completo', () => {
      facade.selectPreset('year');
      const r = analysisReq();

      expect([r.request.params.get('from'), r.request.params.get('to')]).toEqual(['2026-01-01', '2026-12-31']);
    });

    it('rango a mano: solo con las dos fechas válidas; incompleto no pide y se explica', () => {
      facade.selectPreset('custom');
      http.expectNone(() => true);
      facade.setCustomRange('2025-02-01', '');
      http.expectNone(() => true);
      expect(facade.customInvalid()).toBeTrue();

      facade.setCustomRange('2025-02-01', '2025-02-28');
      const r = analysisReq();

      expect([r.request.params.get('from'), r.request.params.get('to')]).toEqual(['2025-02-01', '2025-02-28']);
      expect(facade.customInvalid()).toBeFalse();
    });

    it('«Todo el historial» no envía from ni to y no pide comparación', () => {
      facade.selectPreset('all');
      const r = analysisReq();

      expect([r.request.params.has('from'), r.request.params.has('to'), r.request.params.get('compare')]).toEqual([false, false, 'none']);
    });

    it('«Último periodo con datos» vuelve al periodo cargado más reciente', () => {
      facade.selectPreset('year');
      analysisReq();
      facade.selectPreset('data');
      const r = analysisReq();

      expect([r.request.params.get('from'), r.request.params.get('to')]).toEqual(['2025-01-01', '2025-03-31']);
    });
  });

  describe('la última petición manda y se conservan los datos', () => {
    it('mientras llega otra petición se siguen viendo los datos anteriores', () => {
      settled();
      facade.selectDimension('fuel');

      expect(facade.analysis.status()).toBe('loading');
      expect(facade.analysis.data()?.totals.kgCo2).toBe(3448900);
    });

    it('si la primera respuesta llega después de la segunda, se descarta', () => {
      settled();
      facade.selectFuel('DIESEL_B2');
      const first = analysisReq();

      facade.selectFuel('NATURAL_GAS');
      const second = analysisReq();

      expect(first.cancelled).toBeTrue();
      second.flush({ data: analysisDto({ totals: { ...analysisDto().totals, kg_co2: 601600 } }) });
      expect(facade.analysis.data()?.totals.kgCo2).toBe(601600);
    });
  });

  describe('errores', () => {
    it('un 422 muestra el mensaje del catálogo en tuteo para cada código del contrato', () => {
      const codes: Record<string, RegExp> = {
        INVALID_PERIOD: /periodo no es válido/,
        INVALID_FUEL: /combustible no es válido/,
        INVALID_CONFIGURATION: /configuración de vehículo no es válida/,
        INVALID_COMPARISON: /comparación no es válida/,
        INVALID_TOP: /entre 1 y 50/,
        INVALID_PARAMETER: /Restablécelos/,
        GRANULARITY_TOO_FINE: /demasiado largo/,
      };

      settled();

      for (const [code, pattern] of Object.entries(codes)) {
        facade.retry();
        analysisReq().flush({ error: { code, message: 'x' } }, { status: 422, statusText: 'err' });
        expect(facade.analysis.status()).withContext(code).toBe('error');
        expect(facade.analysis.error()?.message).withContext(code).toMatch(pattern);
      }
    });

    it('«Reintentar» vuelve a pedir con los mismos filtros', () => {
      settled();
      facade.selectFuel('DIESEL_B2');
      analysisReq().flush({ error: { code: 'SERVER', message: 'x' } }, { status: 500, statusText: 'err' });
      expect(facade.analysis.status()).toBe('error');

      facade.retry();
      expect(params(analysisReq()).fuel_code).toBe('DIESEL_B2');
    });

    it('un periodo sin viajes responde ceros reales y sin comparación', () => {
      open().flush({ data: emptyAnalysisDto() });

      expect(facade.analysis.data()?.totals.trips).toBe(0);
      expect(facade.analysis.data()?.totals.comparison).toBeNull();
    });
  });

  describe('dirección (URL)', () => {
    it('restore lee filtros válidos y pide con ellos', () => {
      facade.restore(convertToParamMap({ from: '2025-01-01', to: '2025-03-31', fuel: 'DIESEL_B2', config: 'C3S3', compare: 'year_ago', by: 'configuration' }));
      const r = open();

      expect(params(r)).toEqual({ from: '2025-01-01', to: '2025-03-31', fuel_code: 'DIESEL_B2', configuration_code: 'C3S3', compare: 'year_ago', compare_from: null, compare_to: null, by: 'configuration', top: '10' });
      expect(facade.preset()).toBe('custom');
    });

    it('valores desconocidos caen a los de por defecto', () => {
      facade.restore(convertToParamMap({ from: 'x', fuel: '??', compare: 'raro', by: 'vehiculo' }));
      const r = open();

      expect(params(r)).toEqual(jasmine.objectContaining({ from: '2025-01-01', fuel_code: null, compare: 'previous', by: 'route' }));
    });

    it('un combustible o configuración que la empresa no tiene (según las opciones del servidor) cae a «Todos» sin pedirlos', () => {
      facade.restore(convertToParamMap({ fuel: 'GASOLINE_MOTOR', config: 'ZZZ' }));
      const r = open();

      expect([params(r).fuel_code, params(r).configuration_code]).toEqual([null, null]);
      expect([facade.fuel(), facade.configuration()]).toEqual([null, null]);
    });

    it('urlParams solo lleva lo que se aparta del valor por defecto', () => {
      settled();
      expect(Object.values(facade.urlParams()).every((v) => v === null)).toBeTrue();

      facade.selectFuel('DIESEL_B2');
      analysisReq();
      facade.selectCompare('none');
      analysisReq();
      facade.selectPreset('all');
      analysisReq();

      expect(facade.urlParams()).toEqual(jasmine.objectContaining({ fuel: 'DIESEL_B2', compare: 'none', period: 'all', from: null, to: null }));

      facade.selectPreset('year');
      expect(facade.urlParams()).toEqual(jasmine.objectContaining({ from: '2026-01-01', to: '2026-12-31', period: null }));
    });

    it('restore sin periodo vuelve a «Último periodo con datos»', () => {
      settled();
      facade.selectPreset('year');
      analysisReq();
      facade.restore(convertToParamMap({}));

      expect(facade.preset()).toBe('data');
      expect(facade.period()).toEqual({ from: '2025-01-01', to: '2025-03-31' });
    });
  });

  it('al cambiar de empresa se descartan datos, opciones y filtros', () => {
    settled();
    facade.selectFuel('DIESEL_B2');
    analysisReq();

    switchCompany(ORG_COORDINADORA.id);

    expect([facade.analysis.data(), facade.options(), facade.fuel(), facade.preset(), facade.dataPeriod()]).toEqual([null, null, null, 'data', null]);
  });
});
