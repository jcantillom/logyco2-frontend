import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { FOOTPRINT_URL, footprintDto } from '../../../testing/footprint';
import { METHODOLOGY_URL, dataOriginShareDto, inventoryCoverageDto, methodologyDto } from '../../../testing/methodology';
import { APPLIED_FACTORS_URL, INTENSITY_URL, appliedFactorsDto, intensityDto } from '../../../testing/my-emissions';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { scopeDto } from '../../../testing/scope';
import { SessionStore } from '../../core/auth/session.store';
import { MethodologyFacade } from '../dashboard/methodology.facade';
import { MyEmissionsComponent } from './my-emissions.component';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const WITH_PERIOD = (dto: object): object => ({ data: dto });

/** El cuerpo de un error de archivo llega como Blob y se lee de forma asíncrona (se usa el temporizador real, no el reloj simulado). */
const realTimeout = globalThis.setTimeout.bind(globalThis);

describe('MyEmissionsComponent', () => {
  let fixture: ComponentFixture<MyEmissionsComponent>;
  let http: HttpTestingController;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = (id: string): HTMLElement | null => el().querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const req = (url: string): TestRequest => http.expectOne((r) => r.url === url);
  const flush = (url: string, dto: object): void => req(url).flush(WITH_PERIOD(dto));
  const fail = (url: string, status = 500, code = 'SERVER'): void => req(url).flush({ error: { code, message: 'x' } }, { status, statusText: 'err' });
  const goTab = (id: string): void => {
    q(`tab-${id}`)!.click();
    settle();
  };
  const settle = (): void => {
    fixture.detectChanges();
    TestBed.tick();
    fixture.detectChanges();
  };

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 10, 28));
    TestBed.configureTestingModule({ imports: [MyEmissionsComponent], providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN'])] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    open();
  });

  /** Entra a la pantalla: primero llegan los periodos cargados (por defecto, ninguno: abre en el año en curso) y con ellos se piden las secciones. */
  function open(periods: readonly object[] = []): void {
    fixture = TestBed.createComponent(MyEmissionsComponent);
    settle();
    http.expectOne((r) => r.url.endsWith('/imports/periods')).flush({ data: periods, meta: {} });
    settle();
  }

  afterEach(() => {
    http.match(() => true);
    jasmine.clock().uninstall();
  });

  const loadAll = (): void => {
    flush(FOOTPRINT_URL, footprintDto({ totals: { ...footprintDto().totals, kg_co2: 5250, trips_calculated: 10 }, data_origin_share: dataOriginShareDto(), inventory_coverage: inventoryCoverageDto() }));
    flush(INTENSITY_URL, intensityDto());
    flush(APPLIED_FACTORS_URL, appliedFactorsDto());
    flush(METHODOLOGY_URL, methodologyDto());
    settle();
  };

  it('sin cargas abre con el año actual, pide todo una vez y muestra las cuatro secciones en este orden', () => {
    const intensity = req(INTENSITY_URL);

    expect([intensity.request.params.get('from'), intensity.request.params.get('to')]).toEqual(['2026-01-01', '2026-12-31']);
    intensity.flush({ data: intensityDto() });
    flush(FOOTPRINT_URL, footprintDto({ totals: { ...footprintDto().totals, kg_co2: 5250, trips_calculated: 10 } }));
    flush(APPLIED_FACTORS_URL, appliedFactorsDto());
    flush(METHODOLOGY_URL, methodologyDto());
    settle();

    expect(Array.from(el().querySelectorAll('[role="tab"]')).map((h) => text(h))).toEqual(['Cifras', 'Factores aplicados', 'Metodología', 'Calidad del dato']);
    expect(q('tab-figures')?.getAttribute('aria-selected')).toBe('true');
    expect(q('section-figures')).not.toBeNull(); // una sola sección a la vez
    expect(q('section-factors')).toBeNull();
    expect(text(q('period-text'))).toBe('1 ene – 31 dic 2026');
    expect(el().querySelector('h1')?.textContent).toContain('Mis emisiones');
  });

  it('con by_scope en la intensidad ofrece la pestaña «Alcance» entre Cifras y Factores y pinta el reparto', () => {
    flush(FOOTPRINT_URL, footprintDto({ totals: { ...footprintDto().totals, kg_co2: 5250, trips_calculated: 10 } }));
    flush(INTENSITY_URL, intensityDto({ by_scope: scopeDto() }));
    flush(APPLIED_FACTORS_URL, appliedFactorsDto());
    flush(METHODOLOGY_URL, methodologyDto());
    settle();

    expect(Array.from(el().querySelectorAll('[role="tab"]')).map((h) => text(h))).toEqual(['Cifras', 'Alcance', 'Factores aplicados', 'Metodología', 'Calidad del dato']);

    goTab('scope');

    expect(q('section-scope')).not.toBeNull();
    expect(Array.from(q('scope-total')!.children).map((c) => text(c))).toEqual(['Total', '5.250', '10', '100,0 %']);
  });

  it('sin by_scope en la respuesta no hay pestaña «Alcance» (no se inventa un reparto)', () => {
    loadAll();

    expect(q('tab-scope')).toBeNull();
  });

  it('con cargas abre en el último periodo con datos (como el Resumen), lo ofrece en el selector y muestra su rango', () => {
    http.match(() => true);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [MyEmissionsComponent], providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN'])] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    open([{ period_from: '2025-01-01', period_to: '2025-12-31', imports: 3, rows_read: 900 }]);

    const intensity = req(INTENSITY_URL);

    expect([intensity.request.params.get('from'), intensity.request.params.get('to')]).toEqual(['2025-01-01', '2025-12-31']);
    intensity.flush({ data: intensityDto() });
    flush(FOOTPRINT_URL, footprintDto());
    flush(APPLIED_FACTORS_URL, appliedFactorsDto());
    flush(METHODOLOGY_URL, methodologyDto());
    settle();

    const select = q('period-select') as HTMLSelectElement;

    expect(select.value).toBe('data');
    expect(Array.from(select.options).map((o) => o.textContent!.trim())[0]).toBe('Último periodo con datos');
    expect(text(q('period-text'))).toBe('1 ene – 31 dic 2025');
  });

  it('sin cargas no ofrece «Último periodo con datos»', () => {
    const select = q('period-select') as HTMLSelectElement;

    expect(Array.from(select.options).map((o) => o.value)).not.toContain('data');
    expect(select.value).toBe('year');
  });

  it('aislamiento: si la intensidad y Factores fallan, las demás secciones siguen y cada una reintenta la suya', () => {
    flush(FOOTPRINT_URL, footprintDto());
    fail(INTENSITY_URL);
    fail(APPLIED_FACTORS_URL);
    flush(METHODOLOGY_URL, methodologyDto());
    settle();

    expect(q('section-figures')?.querySelector('[data-testid="figures-intensity-error"]')).not.toBeNull(); // la intensidad falla aparte: la huella (tarjetas de emisiones y viajes) sigue
    expect(q('section-figures')?.querySelector('[data-testid="section-error"]')).toBeNull();
    goTab('method');
    expect(q('section-methodology')?.querySelector('[data-testid="method-open"]')).not.toBeNull();
    goTab('quality');
    expect(q('section-quality')?.querySelector('[data-testid="section-error"]')).toBeNull();
    goTab('factors');
    expect(q('section-factors')?.querySelector('[data-testid="section-error"]')).not.toBeNull();

    q('section-factors')!.querySelector<HTMLButtonElement>('[data-testid="section-retry"]')!.click();
    http.expectNone((r) => r.url === INTENSITY_URL);
    flush(APPLIED_FACTORS_URL, appliedFactorsDto());
    settle();
    expect(q('section-factors')?.querySelector('[data-testid="factors"]')).not.toBeNull();
  });

  it('periodo sin viajes contabilizados: estado vacío con pista a Cargar información; sin Factores; Metodología y Calidad siguen', () => {
    flush(FOOTPRINT_URL, footprintDto({ totals: { ...footprintDto().totals, kg_co2: 0, trips_calculated: 0, coverage_trips_pct: 0 }, by_fuel: [], by_month: [], series: [] }));
    flush(INTENSITY_URL, intensityDto());
    flush(APPLIED_FACTORS_URL, appliedFactorsDto({ factors: [] }));
    flush(METHODOLOGY_URL, methodologyDto());
    settle();

    expect(text(q('figures-empty'))).toContain('No hay viajes contabilizados en este periodo.');
    expect(q('figures-empty')!.querySelector('a')?.getAttribute('href')).toBe('/cargas');
    expect(Array.from(el().querySelectorAll('[role="tab"]')).map((h) => text(h))).toEqual(['Cifras', 'Metodología', 'Calidad del dato']);
    goTab('method');
    expect(q('section-methodology')).not.toBeNull();
    goTab('quality');
    expect(q('section-quality')).not.toBeNull();
  });

  it('422 INVALID_PERIOD: un solo mensaje del periodo con reintento y sin secciones', () => {
    fail(FOOTPRINT_URL, 422, 'INVALID_PERIOD');
    fail(INTENSITY_URL, 422, 'INVALID_PERIOD');
    fail(APPLIED_FACTORS_URL, 422, 'INVALID_PERIOD');
    flush(METHODOLOGY_URL, methodologyDto());
    settle();

    expect(text(q('period-error'))).toContain('El periodo no es válido');
    expect(q('tabs')).toBeNull();
  });

  it('cambiar el periodo a «Mes actual» vuelve a pedir con el mes y deja el selector en ese atajo', () => {
    loadAll();
    const select = q('period-select') as HTMLSelectElement;

    select.value = 'month';
    select.dispatchEvent(new Event('change'));
    settle();

    const footprint = req(FOOTPRINT_URL);

    expect([footprint.request.params.get('from'), footprint.request.params.get('to')]).toEqual(['2026-11-01', '2026-11-30']);
    req(INTENSITY_URL);
    req(APPLIED_FACTORS_URL);
    expect(text(q('period-text'))).toBe('1 nov – 30 nov 2026');
  });

  it('«Rango de fechas» sin fechas válidas explica qué falta y no pide nada', () => {
    loadAll();
    const select = q('period-select') as HTMLSelectElement;

    select.value = 'custom';
    select.dispatchEvent(new Event('change'));
    settle();
    const to = q('period-to') as HTMLInputElement;

    to.value = '';
    to.dispatchEvent(new Event('change'));
    settle();

    expect(text(q('period-invalid'))).toContain('Indica la fecha inicial y la final');
    expect(text(q('custom-pending'))).toContain('Elige una fecha inicial y una final');
    http.expectNone((r) => r.url === INTENSITY_URL);
  });

  it('«Ver la metodología completa» abre el diálogo existente del Resumen (sin duplicar su contenido)', () => {
    loadAll();
    goTab('method');
    (q('method-open') as HTMLButtonElement).click();
    settle();

    expect(TestBed.inject(MethodologyFacade).open()).toBeTrue();
    expect(el().querySelector('app-methodology-dialog')).not.toBeNull();
  });

  it('accesibilidad: selector con etiqueta, pestañas con rol, selección y navegación con flechas', () => {
    loadAll();

    expect(el().querySelector('label[for="me-period"]')?.textContent).toBe('Periodo');
    expect(q('panel')?.getAttribute('aria-labelledby')).toBe('me-tab-figures');
    expect(q('tab-factors')?.getAttribute('tabindex')).toBe('-1');
    expect(q('tab-intensity')).toBeNull(); // la intensidad vive en Cifras: no hay pestaña propia
    q('tab-figures')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    settle();

    expect(q('tab-factors')?.getAttribute('aria-selected')).toBe('true');
    expect(q('section-factors')).not.toBeNull();
  });

  it('sin colores fijos: ningún estilo en línea ni hoja del componente usa colores hex', () => {
    loadAll();
    const css = Array.from(document.querySelectorAll('style')).map((s) => s.textContent ?? '').filter((c) => c.includes('.sec') || c.includes('.inds')).join('');

    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b(?![\w-])/);
  });

  describe('informe PDF', () => {
    const REPORT_URL = `http://api.test/api/v1/organizations/${ORG_ENVIA.id}/emissions/my-emissions/report`;
    const button = (): HTMLButtonElement => q('report-download') as HTMLButtonElement;
    let saved: string[];

    beforeEach(() => {
      saved = [];
      spyOn(URL, 'createObjectURL').and.returnValue('blob:x');
      spyOn(URL, 'revokeObjectURL');
      spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function (this: HTMLAnchorElement) {
        saved.push(this.download);
      });
    });

    it('con viajes contabilizados el botón «Descargar informe (PDF)» está activo, con ícono de documento oculto a lectores de pantalla', () => {
      loadAll();

      expect(text(button())).toBe('Descargar informe (PDF)');
      expect([button().disabled, button().getAttribute('title')]).toEqual([false, null]);
      expect(button().classList.contains('btn-secondary')).toBeTrue();
      expect(button().querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    });

    it('sin viajes contabilizados o con la huella cargando el botón está inactivo y dice por qué', () => {
      expect(button().disabled).toBeTrue();
      expect(button().getAttribute('title')).toContain('cuando carguen las cifras');
      flush(FOOTPRINT_URL, footprintDto({ totals: { ...footprintDto().totals, kg_co2: 0, trips_calculated: 0 } }));
      flush(INTENSITY_URL, intensityDto());
      flush(APPLIED_FACTORS_URL, appliedFactorsDto({ factors: [] }));
      flush(METHODOLOGY_URL, methodologyDto());
      settle();

      expect(button().disabled).toBeTrue();
      expect(button().getAttribute('title')).toBe('No hay viajes contabilizados en este periodo.');
    });

    it('generando: «Generando informe…» anunciado con aria-live, botón deshabilitado y ocupado; un segundo clic no pide otro; al llegar baja con el nombre del servidor', () => {
      loadAll();
      button().click();
      settle();

      expect(text(button())).toBe('Generando informe…');
      expect([button().disabled, button().getAttribute('aria-busy')]).toEqual([true, 'true']);
      expect(q('report-status')?.getAttribute('aria-live')).toBe('polite');
      expect(text(q('report-status'))).toBe('Generando informe…');
      button().click();
      const request = http.expectOne((r) => r.url === REPORT_URL);

      expect([request.request.params.get('from'), request.request.params.get('to'), request.request.params.get('format')]).toEqual(['2026-01-01', '2026-12-31', 'pdf']);
      request.flush(new Blob(['%PDF']), { headers: { 'Content-Disposition': 'attachment; filename="informe-huella-envia-2026-01-01_2026-12-31.pdf"' } });
      settle();

      expect(saved).toEqual(['informe-huella-envia-2026-01-01_2026-12-31.pdf']);
      expect([text(button()), button().disabled, text(q('report-status'))]).toEqual(['Descargar informe (PDF)', false, '']);
    });

    it('con «Último periodo con datos» manda sus fechas resueltas, no el atajo', () => {
      http.match(() => true);
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ imports: [MyEmissionsComponent], providers: provideTestApp() });
      signInAs(buildUser({ memberships: [membership(ORG_ENVIA, ['ORG_ADMIN'])] }), TestBed.inject(SessionStore));
      http = TestBed.inject(HttpTestingController);
      open([{ period_from: '2025-03-01', period_to: '2025-09-30', imports: 3, rows_read: 900 }]);
      loadAll();
      button().click();
      const request = http.expectOne((r) => r.url === REPORT_URL);

      expect([request.request.params.get('from'), request.request.params.get('to')]).toEqual(['2025-03-01', '2025-09-30']);
    });

    it('error: mensaje del catálogo, nada se guarda y el botón pasa a «Reintentar informe (PDF)»', async () => {
      loadAll();
      button().click();
      http.expectOne((r) => r.url === REPORT_URL).flush(new Blob([JSON.stringify({ error: { code: 'REPORT_TIMEOUT', message: 'x' } })], { type: 'application/json' }), { status: 503, statusText: 'err' });

      for (let attempt = 0; attempt < 200 && !text(button()).startsWith('Reintentar'); attempt++) {
        await new Promise((resolve) => realTimeout(resolve, 10));
        settle();
      }

      expect(saved).toEqual([]);
      expect([text(button()), button().disabled]).toEqual(['Reintentar informe (PDF)', false]);
      button().click();
      http.expectOne((r) => r.url === REPORT_URL);
    });

    it('sin viajes contabilizados el botón sigue sin pedir nada al pulsar', () => {
      flush(FOOTPRINT_URL, footprintDto({ totals: { ...footprintDto().totals, kg_co2: 0, trips_calculated: 0 } }));
      flush(INTENSITY_URL, intensityDto());
      flush(APPLIED_FACTORS_URL, appliedFactorsDto({ factors: [] }));
      flush(METHODOLOGY_URL, methodologyDto());
      settle();
      button().click();

      expect(button().disabled).toBeTrue();
      http.expectNone((r) => r.url === REPORT_URL);
    });
  });

  describe('cabe sin scroll', () => {
    /** Área útil de una ventana de 800 px de alto (menos barra superior, márgenes y cabecera del shell): ~650 px. */
    const USABLE = 700;
    let box: HTMLElement;
    const fits = (label: string): void => {
      // Medido contra el borde superior del marco (ambos con la ventana desplazada igual): la posición absoluta del marco cambia si otra suite dejó la página con scroll.
      const panelBottom = (el().querySelector('[data-testid="panel"]')?.getBoundingClientRect().bottom ?? 0) - box.getBoundingClientRect().top;

      // El contenido real (no el marco, que se estira) termina dentro del área útil y las pestañas no quedaron aplastadas.
      expect(panelBottom).withContext(`${label}: fin del panel`).toBeLessThanOrEqual(USABLE);
      expect(el().querySelector<HTMLElement>('[data-testid="tabs"]')?.offsetHeight ?? 99).withContext(`${label}: alto de las pestañas`).toBeGreaterThanOrEqual(34);
      expect(el().scrollHeight).withContext(`${label}: scrollHeight`).toBeLessThanOrEqual(USABLE);
    };

    beforeEach(() => {
      window.scrollTo(0, 0);
      box = document.createElement('div');
      box.style.cssText = `position: absolute; left: 0; top: 0; width: 1100px; height: ${USABLE}px; overflow: hidden; display: flex; flex-direction: column`;
      document.body.appendChild(box);
      box.appendChild(el());
      el().style.cssText = 'display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0';
    });
    afterEach(() => box.remove());

    it('cargado: cada pestaña mide a lo sumo el área útil', () => {
      loadAll();
      for (const id of ['figures', 'factors', 'quality', 'method']) {
        goTab(id);
        fits(`cargado/${id}`);
      }
    });

    it('generando el informe (con el botón ocupado) tampoco crece', () => {
      loadAll();
      for (const id of ['figures', 'factors']) {
        goTab(id);
        fits(`inactivo/${id}`);
      }
      (q('report-download') as HTMLButtonElement).click();
      settle();
      for (const id of ['figures', 'factors']) {
        goTab(id);
        fits(`generando/${id}`);
      }
    });

    it('vacío (sin viajes) y error: la vista tampoco crece', () => {
      flush(FOOTPRINT_URL, footprintDto({ totals: { ...footprintDto().totals, kg_co2: 0, trips_calculated: 0, coverage_trips_pct: 0 }, by_fuel: [], by_month: [], series: [] }));
      flush(INTENSITY_URL, intensityDto());
      flush(APPLIED_FACTORS_URL, appliedFactorsDto({ factors: [] }));
      flush(METHODOLOGY_URL, methodologyDto());
      settle();
      for (const id of ['figures', 'method', 'quality']) {
        goTab(id);
        fits(`vacío/${id}`);
      }
    });

    it('error de las tres secciones: un mensaje por pestaña, sin crecer', () => {
      fail(FOOTPRINT_URL);
      fail(INTENSITY_URL);
      fail(APPLIED_FACTORS_URL);
      flush(METHODOLOGY_URL, methodologyDto());
      settle();
      for (const id of ['figures', 'factors', 'quality']) {
        goTab(id);
        fits(`error/${id}`);
      }
    });
  });
});
