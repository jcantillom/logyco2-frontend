import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { ANALYSIS_OPTIONS_URL, ANALYSIS_URL, analysisDto, emptyAnalysisDto, optionsDto } from '../../../testing/emissions-analysis';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { SessionStore } from '../../core/auth/session.store';
import { AnalysisDto } from '../../infrastructure/dto/emissions-analysis.dto';
import { ANALYSIS_SUBTITLE, EmissionsAnalysisComponent } from './emissions-analysis.component';

/** El reloj simulado frena `setTimeout`: las esperas reales usan el temporizador tomado antes de instalarlo. */
const realTimeout = globalThis.setTimeout.bind(globalThis);
const wait = (ms: number): Promise<void> => new Promise((resolve) => realTimeout(resolve, ms));
const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

describe('EmissionsAnalysisComponent', () => {
  let fixture: ComponentFixture<EmissionsAnalysisComponent>;
  let http: HttpTestingController;
  let frame: HTMLElement | null = null;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = (id: string): HTMLElement | null => el().querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const cells = (row: Element | undefined): string => Array.from(row?.querySelectorAll('th,td') ?? []).map((c) => text(c)).join(' ');
  const all = (id: string): HTMLElement[] => Array.from(el().querySelectorAll<HTMLElement>(`[data-testid="${id}"]`));
  const settle = (): void => {
    fixture.detectChanges();
    TestBed.tick();
    fixture.detectChanges();
  };
  const analysisReq = (): TestRequest => http.expectOne((r) => r.url === ANALYSIS_URL);
  const change = (id: string, value: string): void => {
    const input = q(id) as HTMLSelectElement | HTMLInputElement;

    input.value = value;
    input.dispatchEvent(new Event('change'));
    settle();
  };
  const bootstrap = (periods: readonly object[] = [{ period_from: '2025-01-01', period_to: '2025-03-31', imports: 1, rows_read: 10 }]): void => {
    http.expectOne((r) => r.url.endsWith('/imports/periods')).flush({ data: periods, meta: {} });
    http.expectOne((r) => r.url === ANALYSIS_OPTIONS_URL).flush({ data: optionsDto() });
    settle();
  };
  /** Entra a la pantalla con los periodos cargados y devuelve la petición del análisis. */
  const open = (periods?: readonly object[]): TestRequest => {
    fixture = TestBed.createComponent(EmissionsAnalysisComponent);
    settle();
    bootstrap(periods);

    return analysisReq();
  };
  const loaded = (dto: AnalysisDto = analysisDto()): void => {
    open().flush({ data: dto });
    settle();
  };

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 10, 28));
    TestBed.configureTestingModule({ imports: [EmissionsAnalysisComponent], providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN'])] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    frame?.remove();
    frame = null;
    http.match(() => true);
    jasmine.clock().uninstall();
  });

  describe('estructura', () => {
    it('cabecera con el título y el subtítulo del diseño, y los bloques en su lugar', () => {
      loaded();

      expect(text(el().querySelector('h1'))).toBe('Análisis de emisiones');
      expect(text(el().querySelector('app-page-hero p'))).toBe(ANALYSIS_SUBTITLE);
      for (const id of ['filters', 'insights', 'breakdown', 'contributors', 'trend', 'quality', 'findings', 'methodology']) expect(q(id)).withContext(id).not.toBeNull();
    });

    it('mientras carga muestra esqueletos con el diseño (filtros ya visibles) y sin datos inventados', () => {
      fixture = TestBed.createComponent(EmissionsAnalysisComponent);
      settle();
      bootstrap();

      expect(q('filters')).not.toBeNull();
      expect(el().querySelectorAll('.skeleton').length).toBeGreaterThan(5);
      expect(q('insight-fuel')).toBeNull();
      analysisReq().flush({ data: analysisDto() });
      settle();
      expect(el().querySelectorAll('.skeleton').length).toBe(0);
    });

    it('en la ventana baja la participación va junto al valor, en versión corta', () => {
      loaded();

      expect(text(q('insight-fuel'))).toContain('2.847,3 t CO₂ · 82,6 % del total');
      expect(text(q('insight-fuel'))).toContain('▲+4,8 %');
    });

    it('las tres tarjetas: nombre, t CO₂, variación con flecha y texto, y participación', () => {
      loaded();
      fixture.debugElement.injector.get(AnalysisFrameToken).update(800, null);
      settle();

      expect(text(q('insight-fuel'))).toContain('Principal fuente de emisiones');
      expect(text(q('insight-fuel'))).toContain('Diésel');
      expect(text(q('insight-fuel'))).toContain('2.847,3 t CO₂');
      expect(text(q('insight-fuel'))).toContain('▲+4,8 %');
      expect(text(q('insight-fuel'))).toContain('Representa el 82,6 % del total');
      expect(text(q('insight-route'))).toContain('Bogotá, D.C. – Medellín');
      expect(text(q('insight-route'))).toContain('412,5 t CO₂');
      expect(text(q('insight-configuration'))).toContain('Tractocamión C3S3');
      expect(text(q('insight-configuration'))).toContain('Concentra el 35,0 % de las emisiones del periodo');
      expect(q('insight-configuration')!.querySelector('[data-testid="insight-name"]')!.getAttribute('title')).toContain('semirremolque de tres ejes');
    });

    it('sin comparación no hay variaciones; una tarjeta sin dato lo dice', () => {
      loaded(
        analysisDto({
          comparison: { mode: 'none', period: null, available: false, reason_code: 'COMPARISON_DISABLED', reason: 'x' },
          totals: { ...analysisDto().totals, comparison: null },
          headline: { top_fuel: analysisDto().headline!.top_fuel, top_route: null, top_configuration: null },
        }),
      );

      expect(all('delta').length).toBe(0);
      expect(text(q('insight-route'))).toContain('Sin rutas identificadas');
      expect(text(q('insight-configuration'))).toContain('Sin configuración conocida');
    });

    it('una disminución se escribe con ▼ y signo menos', () => {
      const dto = analysisDto();

      loaded({ ...dto, headline: { ...dto.headline, top_fuel: { ...dto.headline!.top_fuel!, delta_pct: -3.2 } } });

      expect(text(q('insight-fuel'))).toContain('▼−3,2 %');
    });
  });

  describe('dona y tabla', () => {
    beforeEach(() => loaded());

    it('total en el centro, tabla con configuración, emisiones y participación, y «Otras» al final', () => {
      expect(text(q('donut-total'))).toBe('3.448,9');
      expect(all('donut-slice').length).toBe(5);
      expect(all('breakdown-row').map((r) => cells(r))).toEqual(['Tractocamión C3S3 1.203,9 35,0 %', 'Camión rígido C2 794,5 23,0 %', 'Camión rígido de tres ejes 621,8 18,0 %', 'Tractocamión de dos ejes con semirremolque de dos ejes 482,9 14,0 %', 'Otras 345,8 10,0 %']);
      const group = q('donut-svg')!.closest('.donut')!;

      expect(group.getAttribute('role')).toBe('group');
      expect(group.getAttribute('aria-label')).toContain('Tractocamión C3S3 35,0 %');
      expect(all('donut-slice').every((sl) => sl.getAttribute('role') === 'img' && !!sl.getAttribute('aria-label'))).toBeTrue();
    });

    it('«Por ruta» cambia los datos a las rutas (con otras rutas y sin ruta identificada) y «Por configuración» los devuelve', () => {
      fixture.debugElement.injector.get(AnalysisFrameToken).update(1000, null);
      q('view-route')!.click();
      settle();

      expect(q('view-route')!.getAttribute('aria-pressed')).toBe('true');
      expect(cells(all('breakdown-row')[0])).toBe('Bogotá, D.C. – Medellín 412,5 12,0 %');
      expect(text(q('breakdown-table'))).toContain('Otras rutas (30)');
      expect(text(q('breakdown-table'))).toContain('Sin ruta identificada');
      expect(text(q('breakdown-table'))).toContain('Ruta');

      q('view-configuration')!.click();
      settle();
      expect(cells(all('breakdown-row')[0])).toContain('Tractocamión C3S3');
      http.expectNone(() => true); // alternar no vuelve a pedir
    });
  });

  describe('dona: nombre al pasar el puntero, foco y teclado', () => {
    const slices = (): SVGElement[] => all('donut-slice') as unknown as SVGElement[];
    const rows = (): HTMLElement[] => all('breakdown-row');
    const pointer = (target: Element, type: string, init: PointerEventInit = {}): void => {
      target.dispatchEvent(new PointerEvent(type, { bubbles: type !== 'pointerenter' && type !== 'pointerleave', pointerType: 'mouse', clientX: 40, clientY: 60, ...init }));
      settle();
    };
    const shown = (): boolean => q('donut-tip')!.classList.contains('show');
    const withinCard = (): boolean => {
      const tip = q('donut-tip')!.getBoundingClientRect();
      const card = q('breakdown')!.getBoundingClientRect();

      return tip.left >= card.left - 1 && tip.right <= card.right + 1 && tip.top >= card.top - 1 && tip.bottom <= card.bottom + 1;
    };

    beforeEach(async () => {
      loaded();
      // En un marco real (como el `main` del shell): sin alto propio la tarjeta no tendría dónde colocar el globo.
      frame = document.createElement('main');
      frame.style.cssText = 'position: fixed; left: 0; top: 0; box-sizing: border-box; width: 988px; height: 800px; overflow-y: auto; display: flex; flex-direction: column;';
      document.body.appendChild(frame);
      frame.appendChild(el());
      await wait(80);
      settle();
    });

    it('al pasar el puntero muestra el nombre, t y kg, participación y variación; al salir se oculta', () => {
      pointer(slices()[2], 'pointerenter');

      expect(shown()).toBeTrue();
      expect(text(q('tip-name'))).toBe('C3 · Camión rígido de tres ejes');
      expect(text(q('tip-value'))).toBe('621,8 t CO₂ (621.800 kg) · 18,0 %');
      expect(text(q('tip-delta'))).toBe('▲ +5,0 % frente a la comparación');
      expect(withinCard()).toBeTrue();

      pointer(q('donut-svg')!, 'pointerleave');
      expect(shown()).toBeFalse();
    });

    it('resalta la porción (las demás se atenúan) y su fila de la tabla', () => {
      pointer(slices()[1], 'pointerenter');

      expect(slices().map((sl) => sl.classList.contains('on'))).toEqual([false, true, false, false, false]);
      expect(slices().filter((sl) => sl.classList.contains('dim')).length).toBe(4);
      expect(rows().map((r) => r.classList.contains('on'))).toEqual([false, true, false, false, false]);

      pointer(q('donut-svg')!, 'pointerleave');
      expect(slices().some((sl) => sl.classList.contains('on') || sl.classList.contains('dim'))).toBeFalse();
      expect(rows().some((r) => r.classList.contains('on'))).toBeFalse();
    });

    it('vínculo en los dos sentidos: pasar sobre una fila resalta su porción y muestra el globo', () => {
      pointer(rows()[3], 'pointerenter');

      expect(slices()[3].classList).toContain('on');
      expect(shown()).toBeTrue();
      expect(text(q('tip-name'))).toContain('Tractocamión de dos ejes');
      expect(withinCard()).toBeTrue();

      pointer(rows()[3], 'pointerleave');
      expect(shown()).toBeFalse();
    });

    it('«Otras» también tiene globo, sin variación cuando no hay base', () => {
      pointer(slices()[4], 'pointerenter');

      expect(text(q('tip-name'))).toBe('Otras');
      expect(text(q('tip-value'))).toContain('345,8 t CO₂');
      expect(q('tip-delta')).toBeNull();
    });

    it('«Por ruta»: origen → destino', () => {
      q('view-route')!.click();
      settle();
      pointer(slices()[0], 'pointerenter');

      expect(text(q('tip-name'))).toBe('Bogotá, D.C. → Medellín');
      expect(text(q('tip-value'))).toContain('412,5 t CO₂');
    });

    it('sin comparación disponible no hay variación en el globo', () => {
      change('compare-select', 'none');
      analysisReq().flush({ data: analysisDto({ comparison: { mode: 'none', period: null, available: false, reason_code: 'COMPARISON_DISABLED', reason: 'x' } }) });
      settle();
      pointer(slices()[0], 'pointerenter');

      expect(q('tip-delta')).toBeNull();
    });

    it('teclado: una sola parada de tabulación, el foco muestra el globo y se anuncia, las flechas pasan de una porción a otra y Escape lo oculta', () => {
      expect(slices().map((sl) => sl.getAttribute('tabindex'))).toEqual(['0', '-1', '-1', '-1', '-1']);

      slices()[0].focus();
      settle();

      expect(document.activeElement).toBe(slices()[0]);
      expect(shown()).toBeTrue();
      expect(text(q('donut-live'))).toContain('Tractocamión C3S3: 1.203,9 t CO₂ (1.203.900 kg), 35,0 % del total');
      expect(withinCard()).toBeTrue();

      slices()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      settle();
      expect(document.activeElement).toBe(slices()[1]);
      expect(slices().map((sl) => sl.getAttribute('tabindex'))).toEqual(['-1', '0', '-1', '-1', '-1']);
      expect(slices()[1].classList).toContain('on');

      slices()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
      slices()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
      settle();
      expect(document.activeElement).toBe(slices()[4]);

      slices()[4].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      settle();
      expect(shown()).toBeFalse();
      expect(text(q('donut-live'))).toBe('');
    });

    it('con el puntero no se anuncia nada (el globo basta)', () => {
      pointer(slices()[0], 'pointerenter');
      expect(text(q('donut-live'))).toBe('');
    });

    it('táctil: tocar muestra el globo y se queda al levantar el dedo; tocar fuera lo oculta', () => {
      pointer(slices()[1], 'pointerdown', { pointerType: 'touch' });
      expect(shown()).toBeTrue();

      pointer(q('donut-svg')!, 'pointerleave', { pointerType: 'touch' });
      expect(shown()).toBeTrue();

      pointer(document.body, 'pointerdown', { pointerType: 'touch' });
      expect(shown()).toBeFalse();
    });

    it('el globo se anima solo con opacidad y transform', () => {
      const style = getComputedStyle(q('donut-tip')!);

      expect(style.transitionProperty).toBe('opacity, transform');
      expect(style.pointerEvents).toBe('none');
    });
  });

  describe('Top contribuyentes', () => {
    it('lista ordenada con barra, t CO₂ y participación, y «Otros» al final', () => {
      loaded();

      const rows = all('contributor');

      expect(text(rows[0])).toContain('1');
      expect(text(rows[0])).toContain('Bogotá, D.C. – Medellín');
      expect(text(rows[0])).toContain('412,5 t CO₂');
      expect(text(rows[0])).toContain('12,0 %');
      expect(text(rows.at(-1))).toContain('Otros (32)'); // en la ventana baja una fila más se suma a «Otros»
      expect(rows[0].getAttribute('aria-label')).toContain('Puesto 1');
      expect(rows[0].getAttribute('aria-label')).toContain('Subió 7,1 %');
    });

    it('cambiar la dimensión vuelve a pedir con by=, conserva los datos mientras llega y la última manda', () => {
      loaded();
      change('dimension-select', 'configuration');

      expect(analysisReq().request.params.get('by')).toBe('configuration');
      expect(all('contributor').length).toBeGreaterThan(0);
      expect(q('contributors')!.getAttribute('aria-busy')).toBe('true');
      expect(el().querySelectorAll('.skeleton').length).toBe(0);
    });

    it('con la respuesta de la nueva dimensión muestra sus filas', () => {
      loaded();
      change('dimension-select', 'fuel');

      const dto = analysisDto({ contributors: { by: 'fuel', rows: [{ key: 'DIESEL_B2', name: 'Diésel', kg_co2: 2847300, share_pct: 82.6, trips: 1000 }], others: null } });

      analysisReq().flush({ data: dto });
      settle();

      expect(all('contributor').length).toBe(1);
      expect(text(all('contributor')[0])).toContain('Diésel');
      expect((q('dimension-select') as HTMLSelectElement).value).toBe('fuel');
    });
  });

  describe('Tendencia mensual', () => {
    it('barras de kg, línea de distancia en segundo eje, comparación fantasma y total con variación', () => {
      loaded();

      expect(all('dual-bar').length).toBe(3);
      expect(all('dual-ghost').length).toBe(3);
      expect(all('dual-dot').length).toBe(3);
      expect(q('dual-line')).not.toBeNull();
      expect(text(q('trend-total'))).toContain('3.448,9t CO₂');
      expect(text(q('trend-total'))).toContain('▲+5,6 %');
      expect(text(q('trend-total'))).toContain('vs. 3 oct – 31 dic 2024');
      expect(q('dual-svg')!.getAttribute('role')).toBe('img');
      expect(text(q('dual-table'))).toContain('ene 2025');
      expect(text(q('dual-legend'))).toContain('Distancia (mil km)');
      expect(text(q('dual-legend'))).toContain('Periodo comparado');
    });

    it('sin serie comparada muestra el motivo del servidor como nota discreta y sin barras fantasma', () => {
      const dto = analysisDto();

      loaded({ ...dto, monthly_series: { ...dto.monthly_series!, comparison_points: null, comparison_points_reason: 'El periodo anterior abarca otro número de meses.' } });

      expect(all('dual-ghost').length).toBe(0);
      expect(text(q('trend-note'))).toBe('El periodo anterior abarca otro número de meses.');
    });

    it('viajes sin fecha se avisan', () => {
      const dto = analysisDto();

      loaded({ ...dto, monthly_series: { ...dto.monthly_series!, undated: { kg_co2: 5000, trips: 3 } } });
      expect(text(q('trend-note'))).toContain('3 viajes sin fecha (5,0 t CO₂) no aparecen en los meses.');
    });
  });

  describe('Calidad del dato', () => {
    it('anillo de completitud y los tres orígenes con sus % reales; no califica y avisa la estimación', () => {
      loaded();

      expect(text(q('quality-pct'))).toBe('96,0 %');
      expect(q('quality-ring')!.getAttribute('aria-label')).toContain('1200 de 1250');
      const origins = all('quality-origin').map((o) => text(o));

      expect(origins.length).toBe(3);
      expect(origins[0]).toMatch(/^0,0 % ?con datos medidos$/);
      expect(origins[1]).toMatch(/^2,9 % ?con datos declarados$/);
      expect(origins[2]).toMatch(/^97,1 % ?estimado por referencia$/);
      expect(text(q('quality-message'))).toContain('97,1 % de las emisiones se estima con rendimiento de referencia');
      expect(text(q('quality-message'))).toContain('no verificado por un tercero');
    });
  });

  describe('Hallazgos accionables', () => {
    it('muestra los primeros cuatro por severidad y prioridad, cada uno con severidad en texto', () => {
      loaded();

      const cards = el().querySelectorAll('[data-testid^="finding-"]:not([data-testid="finding-severity"]):not([data-testid="finding-cta"])');

      expect(cards.length).toBe(4);
      expect(q('finding-EXTRA')).toBeNull();
      expect(Array.from(cards).map((c) => (c as HTMLElement).dataset['testid'])).toEqual(['finding-ROUTE_CONCENTRATION', 'finding-DATA_COMPLETENESS', 'finding-REFERENCE_ESTIMATE', 'finding-CONFIGURATION_CONCENTRATION']);
      expect(text(q('finding-ROUTE_CONCENTRATION'))).toContain('Atención');
      expect(text(q('finding-CONFIGURATION_CONCENTRATION'))).toContain('Información');
      expect(text(q('finding-ROUTE_CONCENTRATION'))).toContain('concentra el 12,0 % de las emisiones');
    });

    it('cada botón lleva a su destino según el tipo de acción; la ruta lleva el periodo', () => {
      loaded();

      const href = (code: string): string | null => q(`finding-${code}`)!.querySelector('[data-testid="finding-cta"]')?.getAttribute('href') ?? null;

      expect(href('ROUTE_CONCENTRATION')).toBe('/operaciones?from=2025-01-01&to=2025-03-31');
      expect(href('CONFIGURATION_CONCENTRATION')).toBe('/vehiculos');
      expect(href('REFERENCE_ESTIMATE')).toBe('/vehiculos');
      expect(href('DATA_COMPLETENESS')).toBe('/cargas');
    });

    it('sin hallazgos lo dice y un tipo desconocido no lleva botón', () => {
      const dto = analysisDto();

      loaded({ ...dto, findings: [{ code: 'RARO', severity: 'info', title: 'Algo', message: 'Mensaje', cta: { kind: 'mystery', params: {} } }] });
      expect(q('finding-RARO')).not.toBeNull();
      expect(q('finding-RARO')!.querySelector('[data-testid="finding-cta"]')).toBeNull();
    });

    it('sin hallazgos muestra el mensaje vacío', () => {
      loaded({ ...analysisDto(), findings: [] });
      expect(q('findings-empty')).not.toBeNull();
    });
  });

  describe('metodología', () => {
    it('una línea con alcance TTW, unidad, origen y fuentes del servidor', () => {
      loaded();

      expect(text(q('methodology'))).toContain('Metodología del análisis:');
      expect(text(q('methodology'))).toContain('TTW: CO₂ en kg (no CO₂e)');
      expect(text(q('methodology'))).toContain('UPME 2024');
    });
  });

  describe('estados', () => {
    it('vacío: guía a «Cargar información» (con permiso) y deja quitar filtros', () => {
      loaded(emptyAnalysisDto());

      expect(q('analysis-empty')).not.toBeNull();
      expect(q('empty-loads')!.getAttribute('href')).toBe('/cargas');
      expect(q('insights')).toBeNull();
    });

    it('vacío con filtros ofrece «Quitar filtros», que vuelve a pedir sin ellos', () => {
      loaded();
      change('fuel-select', 'NATURAL_GAS');
      analysisReq().flush({ data: emptyAnalysisDto() });
      settle();

      q('empty-clear')!.click();
      settle();

      expect(analysisReq().request.params.has('fuel_code')).toBeFalse();
    });

    it('error: mensaje y «Reintentar» que vuelve a pedir', () => {
      open().flush({ error: { code: 'INVALID_FUEL', message: 'x' } }, { status: 422, statusText: 'err' });
      settle();

      expect(text(q('analysis-error'))).toContain('combustible no es válido');
      expect(q('insights')).toBeNull();
      expect(q('filters')).not.toBeNull();
      q('analysis-retry')!.click();
      settle();
      analysisReq().flush({ data: analysisDto() });
      settle();
      expect(q('insights')).not.toBeNull();
      expect(q('analysis-error')).toBeNull();
    });

    it('un rango a mano incompleto no pide nada y se explica', () => {
      loaded();
      change('period-select', 'custom');
      expect(q('range-pending')).toBeNull(); // parte del periodo que ya se ve
      change('period-from', '');

      expect(q('range-pending')).not.toBeNull();
      expect(q('period-invalid')).not.toBeNull();
      http.expectNone(() => true);
    });
  });

  describe('filtros', () => {
    beforeEach(() => loaded());

    it('Período con «Último periodo con datos» primero; Combustible y Configuración salen de las opciones, con «Todos…» por defecto', () => {
      const period = q('period-select') as HTMLSelectElement;
      const fuel = q('fuel-select') as HTMLSelectElement;
      const config = q('config-select') as HTMLSelectElement;

      expect(period.options[0].textContent).toBe('Último periodo con datos');
      expect(period.value).toBe('data');
      expect(Array.from(fuel.options).map((o) => o.textContent)).toEqual(['Todos los combustibles', 'Diésel', 'Gas natural']);
      expect(fuel.value).toBe('');
      // «Sin configuración» no es filtrable.
      expect(Array.from(config.options).map((o) => o.textContent)).toEqual(['Todas las configuraciones', 'Tractocamión C3S3', 'Camión rígido de dos ejes']);
      expect(config.options[1].title).toContain('semirremolque');
      expect(text(q('period-text'))).toBe('1 ene – 31 mar 2025');
    });

    it('elegir un combustible o configuración vuelve a pedir con el filtro', () => {
      change('fuel-select', 'DIESEL_B2');
      expect(analysisReq().request.params.get('fuel_code')).toBe('DIESEL_B2');
      change('config-select', 'C3S3');
      expect(analysisReq().request.params.get('configuration_code')).toBe('C3S3');
    });

    it('«Comparar con»: opciones, el periodo resuelto en palabras y personalizado con fechas', () => {
      const compare = q('compare-select') as HTMLSelectElement;

      expect(Array.from(compare.options).map((o) => o.textContent)).toEqual(['Periodo anterior', 'Mismo periodo del año anterior', 'Personalizado', 'Sin comparación']);
      expect(compare.value).toBe('previous');
      expect(text(q('comparison-text'))).toBe('vs. 3 oct – 31 dic 2024');

      change('compare-select', 'custom');
      expect(q('compare-invalid')).not.toBeNull();
      http.expectNone(() => true);

      change('compare-from', '2024-01-01');
      change('compare-to', '2024-03-31');

      const r = analysisReq();

      expect([r.request.params.get('compare'), r.request.params.get('compare_from'), r.request.params.get('compare_to')]).toEqual(['custom', '2024-01-01', '2024-03-31']);
    });

    it('sin comparación disponible muestra el motivo del servidor', () => {
      change('compare-select', 'previous');
      analysisReq().flush({ data: analysisDto({ comparison: { mode: 'previous', period: null, available: false, reason_code: 'NO_COMPARISON_DATA', reason: 'El periodo de comparación no tiene viajes contabilizados.' } }) });
      settle();

      expect(text(q('comparison-text'))).toBe('El periodo de comparación no tiene viajes contabilizados.');
    });

    it('cada control tiene su etiqueta asociada', () => {
      for (const id of ['an-period', 'an-fuel', 'an-config', 'an-compare']) expect(el().querySelector(`label[for="${id}"]`)).withContext(id).not.toBeNull();
      expect(q('filters')!.getAttribute('role')).toBe('group');
    });
  });

  describe('dirección (URL)', () => {
    it('al entrar honra los filtros de la dirección', async () => {
      await TestBed.inject(Router).navigateByUrl('/?fuel=DIESEL_B2&config=C3S3&compare=year_ago&from=2025-01-01&to=2025-03-31&by=fuel');
      const r = open();

      expect(['fuel_code', 'configuration_code', 'compare', 'from', 'to', 'by'].map((k) => r.request.params.get(k))).toEqual(['DIESEL_B2', 'C3S3', 'year_ago', '2025-01-01', '2025-03-31', 'fuel']);
      r.flush({ data: analysisDto() });
      settle();
      expect((q('fuel-select') as HTMLSelectElement).value).toBe('DIESEL_B2');
      expect((q('compare-select') as HTMLSelectElement).value).toBe('year_ago');
      expect((q('dimension-select') as HTMLSelectElement).value).toBe('fuel');
    });

    it('valores inválidos de la dirección caen a los de por defecto', async () => {
      await TestBed.inject(Router).navigateByUrl('/?fuel=XX%20YY&compare=raro&from=hoy');
      const r = open();

      expect(['fuel_code', 'compare'].map((k) => r.request.params.get(k))).toEqual([null, 'previous']);
      expect(r.request.params.get('from')).toBe('2025-01-01');
    });

    it('cambiar un filtro lo escribe en la dirección y volver atrás lo restaura', async () => {
      const router = TestBed.inject(Router);

      loaded();
      change('fuel-select', 'DIESEL_B2');
      analysisReq().flush({ data: analysisDto() });
      await fixture.whenStable();
      settle();

      expect(router.url).toContain('fuel=DIESEL_B2');

      await router.navigateByUrl('/');
      settle();
      const back = analysisReq();

      expect(back.request.params.has('fuel_code')).toBeFalse();
      back.flush({ data: analysisDto() });
      settle();
      expect((q('fuel-select') as HTMLSelectElement).value).toBe('');
    });
  });

  describe('cabe sin scroll', () => {
    /** Imita el `main` del shell (scroll propio, columna flex): la pantalla se mide relativa a este marco y no a la ventana. */
    async function mount(height: number, width: number, dto: AnalysisDto = analysisDto()): Promise<void> {
      fixture = TestBed.createComponent(EmissionsAnalysisComponent);
      frame = document.createElement('main');
      frame.style.cssText = `position: fixed; left: 0; top: 0; box-sizing: border-box; width: ${width}px; height: ${height}px; padding-bottom: 16px; overflow-y: auto; display: flex; flex-direction: column;`;
      document.body.appendChild(frame);
      frame.appendChild(el());
      settle();
      bootstrap();
      analysisReq().flush({ data: dto });
      await wait(80);
      settle();
      await wait(80);
      settle();
    }

    const fits = (label: string, height: number): void => {
      const top = frame!.getBoundingClientRect().top;
      const bottom = Math.max(...Array.from(frame!.querySelectorAll('.blk, app-analysis-insights .card, app-analysis-findings .card, .meth')).map((n) => n.getBoundingClientRect().bottom - top));

      expect(frame!.scrollHeight).withContext(`${label} (scroll del marco)`).toBeLessThanOrEqual(frame!.clientHeight);
      expect(bottom).withContext(`${label} (último bloque)`).toBeLessThanOrEqual(height - 16 + 1);

      // Ningún bloque desborda su propia tarjeta.
      for (const blk of Array.from(frame!.querySelectorAll<HTMLElement>('.blk'))) expect(blk.scrollHeight).withContext(`${label} (${blk.dataset['testid']})`).toBeLessThanOrEqual(blk.clientHeight + 1);
    };

    for (const height of [700, 800, 1000, 1200]) {
      for (const width of [988, 1180]) {
        it(`${height} px de marco × ${width} px de ancho: sin scroll de página ni de bloque`, async () => {
          await mount(height, width);
          fits(`${height}×${width}`, height);
          expect(el().querySelectorAll('[data-testid="contributor"]').length).toBeGreaterThan(3);
        });
      }
    }

    it('con el globo de la dona abierto el diseño no cambia: sin scroll ni desborde', async () => {
      await mount(700, 988);
      const before = frame!.scrollHeight;

      all('donut-slice')[0].dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse', clientX: 300, clientY: 300 }));
      settle();
      expect(q('donut-tip')!.classList).toContain('show');
      fits('globo', 700);
      expect(frame!.scrollHeight).toBe(before);
    });

    it('las ventanas altas usan el alto con más filas reales que las bajas', async () => {
      await mount(700, 1180);
      const low = all('breakdown-row').length + all('contributor').length;

      frame!.remove();
      frame = null;
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ imports: [EmissionsAnalysisComponent], providers: provideTestApp() });
      signInAs(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN'])] }), TestBed.inject(SessionStore));
      http = TestBed.inject(HttpTestingController);
      await mount(1200, 1180, bigDto());

      expect(all('breakdown-row').length + all('contributor').length).toBeGreaterThan(low);
    });

    it('cargando (esqueletos), vacío y error también caben', async () => {
      fixture = TestBed.createComponent(EmissionsAnalysisComponent);
      frame = document.createElement('main');
      frame.style.cssText = 'position: fixed; left: 0; top: 0; box-sizing: border-box; width: 988px; height: 700px; padding-bottom: 16px; overflow-y: auto; display: flex; flex-direction: column;';
      document.body.appendChild(frame);
      frame.appendChild(el());
      settle();
      bootstrap();
      await wait(60);
      settle();
      fits('cargando', 700);
      analysisReq().flush({ data: emptyAnalysisDto() });
      settle();
      fits('vacío', 700);
    });

    it('sin medida del marco usa el alto de la ventana y, si no es un número, el de 1280×800', () => {
      loaded();
      const frameService = fixture.debugElement.injector.get(AnalysisFrameToken);

      frameService.update(null, 800);
      expect(frameService.height()).toBe(706);
      frameService.update(undefined, Number.NaN);
      expect(frameService.height()).toBe(706);
      frameService.update(1000, 800);
      expect(frameService.tier()).toBe('tall');
    });
  });
});

import { AnalysisFrame as AnalysisFrameToken } from './emissions-analysis.frame';

/** Más filas de las que caben en una ventana baja: 10 configuraciones y 10 contribuyentes. */
function bigDto(): AnalysisDto {
  const base = analysisDto();
  const rows = Array.from({ length: 10 }, (_, i) => ({ configuration_code: `C${i}`, name: `Configuración ${i}`, short_name: null, is_other: false, kg_co2: 100000 - i * 1000, share_pct: 10, trips: 10, distance_km: 1, kg_per_km: 1, comparison_kg_co2: null, delta_kg_co2: null, delta_pct: null }));
  const contributors = Array.from({ length: 10 }, (_, i) => ({ key: `r${i}`, name: `Ruta ${i}`, kg_co2: 90000 - i * 1000, share_pct: 9, trips: 10 }));

  return { ...base, by_configuration: rows, contributors: { by: 'route', rows: contributors, others: null } };
}
