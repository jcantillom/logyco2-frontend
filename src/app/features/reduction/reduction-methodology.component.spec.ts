import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { PLAN_URL, REDUCTION_CATALOG_URL, REDUCTION_URL, baselineVersionsDto, initiativeDto, leverDto, pathwayDto, pathwayReferenceDto, planDto, planSummaryDto, progressDto } from '../../../testing/reduction';
import { SessionStore } from '../../core/auth/session.store';
import { LeverDto, LeverReferenceDto, PathwayReferenceDto, PlanDto, ReferenceSourceDto } from '../../infrastructure/dto/reduction.dto';
import { REDUCED_MOTION } from '../reports/reports-motion';
import { ReductionComponent } from './reduction.component';
import { REDUCTION_TABS } from './reduction.tabs';

const ok = (data: unknown): { data: unknown; meta: object } => ({
  data,
  meta: Array.isArray(data) ? { pagination: { page: 1, page_size: 100, total: data.length, total_pages: 1, has_next: false, has_previous: false } } : {},
});
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const src = (overrides: Partial<ReferenceSourceDto> = {}): ReferenceSourceDto => ({
  code: 'ICCT_2021', institution: 'ICCT', title: 'Truck eco-driving programs', short_name: 'ICCT 2021', publication_year: 2021, document_url: 'https://example.org/icct.pdf', licence_verified: true, ...overrides,
});
const ref = (overrides: Partial<LeverReferenceDto> = {}): LeverReferenceDto => ({
  id: 'ref-1', metric: 'FUEL_SAVING_PCT', low: '3.5', typical: '5', high: '30', unit: '%', scope_text: 'Flotas de carga', caveats: 'Estudios no comparables', source_short_name: 'ICCT 2021', reference_year: 2021,
  table_ref: 'Tabla 1', page_ref: '12', source: src(), ...overrides,
});

const LEVERS: LeverDto[] = [
  leverDto({ references: [ref()] }),
  leverDto({ code: 'TYRES', category: 'EFFICIENCY', name: 'Neumáticos', references: [] }),
  leverDto({ code: 'FLEET_SWITCH', category: 'FLEET', name: 'Cambio de combustible', formula_type: 'FUEL_SWITCH', references: [ref({ id: 'ref-2', source: src({ code: 'UPME', institution: 'UPME', short_name: 'UPME 2025', title: 'Informe 3', licence_verified: false, document_url: 'javascript:alert(1)' }), source_short_name: 'UPME 2025' })] }),
  leverDto({ code: 'HYDROGEN', category: 'ENERGY', name: 'Hidrógeno', formula_type: 'NOT_COMPUTABLE_V1', computable: false, input_schema: { fields: [] }, references: [] }),
];
const PATHWAYS: PathwayReferenceDto[] = [
  pathwayReferenceDto({ source: src({ code: 'SBTI', short_name: 'SBTi V1.3', title: 'Method appendix', licence_verified: true, document_url: 'https://example.org/sbti.pdf' }), source_short_name: 'SBTi V1.3' }),
  pathwayReferenceDto({ id: 'pw-2', code: 'NDC', label: 'NDC Colombia', kind: 'CONTEXT_NATIONAL', value: '51', unit: '%', target_year: 2030, source_short_name: 'UPME/BID', source: src({ code: 'UPME_BID', short_name: 'UPME/BID', title: 'Informe 3', licence_verified: false }) }),
];

describe('ReductionMethodologyComponent (pestaña Metodología)', () => {
  let fixture: ComponentFixture<ReductionComponent>;
  let http: HttpTestingController;
  let frame: HTMLElement | undefined;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(s: string): T | null => el().querySelector<T>(s);
  const all = <T extends HTMLElement = HTMLElement>(s: string): T[] => Array.from(el().querySelectorAll<T>(s));
  const text = (s: string): string => (q(s)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const reply = (url: string, body: unknown): void => http.expectOne((r) => r.url === url).flush(ok(body));

  async function settle(): Promise<void> {
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
  }

  async function mount(height: number, width: number): Promise<void> {
    frame?.remove();
    frame = document.createElement('main');
    frame.style.cssText = `position: fixed; left: 0; top: 0; box-sizing: border-box; width: ${width}px; height: ${height}px; padding-bottom: 16px; overflow-y: auto; display: flex; flex-direction: column;`;
    document.body.appendChild(frame);
    frame.appendChild(el());
    await sleep(60);
    await settle();
    await sleep(60);
    await settle();
  }

  async function open(options: { plan?: PlanDto; levers?: LeverDto[] | 'error'; pathways?: PathwayReferenceDto[] | 'error'; topic?: string; roles?: string[] } = {}): Promise<void> {
    const plan = options.plan ?? planDto();

    TestBed.configureTestingModule({ imports: [ReductionComponent], providers: [...provideTestApp(), { provide: REDUCED_MOTION, useValue: () => true }] });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, options.roles ?? ['ORG_ADMIN'])] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ReductionComponent);
    fixture.detectChanges();
    await settle();
    reply(`${REDUCTION_URL}/plans`, [planSummaryDto({ status: plan.status })]);
    reply(PLAN_URL, plan);
    if (plan.baseline) reply(`${PLAN_URL}/baseline/versions`, baselineVersionsDto());
    reply(`${PLAN_URL}/initiatives`, [initiativeDto()]);
    await settle();
    if (plan.status === 'ACTIVE') {
      reply(`${PLAN_URL}/pathway`, pathwayDto());
      reply(`${PLAN_URL}/progress`, progressDto());
      await settle();
    }
    q('[data-testid="tab-methodology"]')!.click();
    await settle();
    const fail = { error: { code: 'X', message: 'No se pudo cargar el catálogo.' } };

    if (options.levers === 'error') http.expectOne(`${REDUCTION_CATALOG_URL}/levers`).flush(fail, { status: 500, statusText: 'Error' });
    else reply(`${REDUCTION_CATALOG_URL}/levers`, options.levers ?? LEVERS);
    if (options.pathways === 'error') http.expectOne(`${REDUCTION_CATALOG_URL}/pathway-references`).flush(fail, { status: 500, statusText: 'Error' });
    else reply(`${REDUCTION_CATALOG_URL}/pathway-references`, options.pathways ?? PATHWAYS);
    await settle();
    await mount(900, 1180);
    if (options.topic) await go(options.topic);
  }

  async function go(topic: string): Promise<void> {
    q(`[data-testid="topic-${topic}"]`)!.click();
    await settle();
  }

  afterEach(() => {
    http?.match(() => true);
    frame?.remove();
    frame = undefined;
  });

  it('es la última pestaña del módulo, con el rótulo «Metodología»', () => {
    const last = REDUCTION_TABS[REDUCTION_TABS.length - 1];

    expect([last.id, last.label]).toEqual(['methodology', 'Metodología']);
  });

  describe('Cómo se calcula', () => {
    it('muestra el año base y los umbrales del plan como valores, no como texto fijo', async () => {
      await open({ plan: planDto({ tol_ok_pct: '3.000', tol_risk_pct: '12.000', min_coverage_pct: '60.000', significance_threshold_pct: '7.500' }) });

      expect(text('[data-testid="calc"]')).toContain('2025');
      expect(text('[data-testid="status-rule"]')).toContain('hasta 3 % de brecha');
      expect(text('[data-testid="status-rule"]')).toContain('más de 3 % y hasta 12 %');
      expect(text('[data-testid="status-rule"]')).toContain('más de 12 %');
      expect(text('[data-testid="status-rule"]')).toContain('menor a 60 %');
      expect(text('[data-testid="calc"]')).toContain('7,5 %');
    });

    it('explica la meta del plan, la diferencia entre esperado y observado, y el alcance TTW sin CO₂e', async () => {
      await open();
      const calc = text('[data-testid="calc"]');

      expect(calc).toContain('Absoluto');
      expect(calc).toContain('2030');
      expect(calc).toContain('Esperada');
      expect(calc).toContain('Observada');
      expect(calc).toContain('TTW');
      expect(calc).not.toContain('CO₂e');
    });

    it('un borrador dice que la línea base se congela al activar', async () => {
      await open({ plan: planDto({ status: 'DRAFT' }) });

      expect(text('[data-testid="calc"]')).toContain('se congela al activar el plan');
    });

    it('la confianza de hoy sale del seguimiento y su motivo', async () => {
      await open();

      expect(text('[data-testid="confidence"]')).toContain('Baja');
      expect(text('[data-testid="confidence"]')).toContain('100 % de viajes con rendimiento de referencia');
    });
  });

  describe('Palancas', () => {
    it('agrupa por categoría con su conteo y muestra la primera palanca con su fórmula, lo que necesita y su referencia con fuente', async () => {
      await open({ topic: 'levers' });

      expect(all('[data-testid="cats"] button').map((b) => b.textContent!.trim())).toEqual(['Eficiencia (2)', 'Flota (1)', 'Energía (1)']);
      expect(all('[data-testid="lever-list"] button').map((b) => b.textContent!.trim())).toEqual(['Conducción eficiente', 'Neumáticos']);
      const detail = text('[data-testid="lever-detail"]');

      expect(detail).toContain('Porcentaje de tu consumo');
      expect(detail).toContain('Se calcula con tus datos');
      expect(text('[data-testid="lever-inputs"]')).toBe('Consumo evitado (%) · Flota alcanzada (%), opcional');
      expect(text('[data-testid="lever-ref"]')).toContain('5 % típico (de 3,5 a 30 %)');
      expect(text('[data-testid="lever-ref"]')).toContain('ICCT 2021');
      expect(text('[data-testid="lever-ref"]')).toContain('Tabla 1 · p. 12');
      expect(text('[data-testid="lever-ref"]')).toContain('Licencia verificada');
      expect(text('[data-testid="lever-ref"]')).toContain('Estudios no comparables');
    });

    it('una palanca sin rango de fuente lo dice y no inventa un valor', async () => {
      await open({ topic: 'levers' });
      q('[data-testid="lever-TYRES"]')!.click();
      await settle();

      expect(text('[data-testid="no-range"]')).toContain('Sin rango de fuente');
      expect(q('[data-testid="lever-ref"]')).toBeNull();
    });

    it('una referencia de licencia por confirmar lo muestra con texto', async () => {
      await open({ topic: 'levers' });
      q('[data-testid="cat-FLEET"]')!.click();
      await settle();

      expect(text('[data-testid="lever-ref"]')).toContain('Licencia por confirmar');
    });

    it('una palanca que no se calcula lo dice con texto, no solo con color', async () => {
      await open({ topic: 'levers' });
      q('[data-testid="cat-ENERGY"]')!.click();
      await settle();

      expect(text('[data-testid="computable"]')).toBe('No se cuantifica todavía');
      expect(text('[data-testid="lever-inputs"]')).toContain('Ninguna');
    });

    it('si el catálogo falla muestra el error y «Reintentar» lo vuelve a pedir', async () => {
      await open({ levers: 'error', topic: 'levers' });

      expect(q('[data-testid="section-error"]')).not.toBeNull();
      q('[data-testid="section-retry"]')!.click();
      await settle();
      http.expectOne(`${REDUCTION_CATALOG_URL}/levers`);
    });

    it('un catálogo vacío no inventa palancas', async () => {
      await open({ levers: [], topic: 'levers' });

      expect(q('[data-testid="levers-empty"]')).not.toBeNull();
    });
  });

  describe('Trayectorias, calidad del dato y glosario', () => {
    it('separa las plantillas de las de solo contexto, cada una con su fuente', async () => {
      await open({ topic: 'pathways' });
      const rows = all('[data-testid="pathway-row"]').map((r) => r.textContent!.replace(/\s+/g, ' '));

      expect(rows.length).toBe(2);
      expect(rows[0]).toContain('SBTi 1,5 °C');
      expect(rows[0]).toContain('4,2 %/año');
      expect(rows[0]).toContain('Plantilla');
      expect(rows[0]).toContain('SBTi V1.3');
      expect(rows[1]).toContain('51 % al 2030');
      expect(rows[1]).toContain('Solo contexto');
    });

    it('la tabla de trayectorias tiene título para lectores de pantalla y encabezados de columna y de fila', async () => {
      await open({ topic: 'pathways' });

      expect(q('[data-testid="pathways-table"] caption')).not.toBeNull();
      expect(all('[data-testid="pathways-table"] thead th[scope="col"]').length).toBe(4);
      expect(all('[data-testid="pathways-table"] tbody th[scope="row"]').length).toBe(2);
    });

    it('la calidad del dato dice los límites: puntos ciegos, cobertura, TTW sin CH₄/N₂O ni alcance 2, y sin atribución', async () => {
      await open({ topic: 'quality' });
      const limits = text('[data-testid="limits"]');

      for (const part of ['rendimiento de referencia', 'Cobertura', 'CH₄', 'N₂O', 'alcance 2', 'correlación, no atribución']) expect(limits).toContain(part);
    });

    it('el glosario explica los términos del módulo', async () => {
      await open({ topic: 'glossary' });
      const terms = all('[data-testid="glossary"] dt').map((d) => d.textContent!.trim());

      for (const term of ['Línea base', 'Trayectoria', 'Reducción esperada', 'Reducción observada', 'Intensidad', 'TTW', 'Cobertura']) expect(terms).toContain(term);
    });
  });

  describe('Fuentes', () => {
    it('lista cada fuente una sola vez, con año, estado de licencia en texto y enlace', async () => {
      await open({ topic: 'sources' });
      const rows = all('[data-testid="source-row"]');

      expect(rows.map((r) => r.querySelector('th')!.firstChild!.textContent!.trim())).toEqual(['ICCT 2021', 'SBTi V1.3', 'UPME 2025', 'UPME/BID']);
      expect(all('[data-testid="source-badge"]').map((b) => b.textContent!.trim())).toEqual(['Licencia verificada', 'Licencia verificada', 'Licencia por confirmar', 'Licencia por confirmar']);
      expect(rows[0].textContent).toContain('2021');
    });

    it('los enlaces abren en otra pestaña con rel noopener y lo avisan; una dirección que no es http(s) no se enlaza', async () => {
      await open({ topic: 'sources' });
      const links = all<HTMLAnchorElement>('[data-testid="source-link"]');

      expect(links.length).toBe(3);
      for (const link of links) {
        expect(link.target).toBe('_blank');
        expect(link.rel).toContain('noopener');
        expect(link.rel).toContain('noreferrer');
        expect(link.textContent).toContain('se abre en otra pestaña');
      }
      expect(links[0].href).toBe('https://example.org/icct.pdf');
      expect(all('[data-testid="source-row"]')[2].textContent).toContain('Sin enlace');
      expect(all('a[href^="javascript"]').length).toBe(0);
    });

    it('sin fuentes en el catálogo lo dice', async () => {
      await open({ levers: [leverDto({ references: [] })], pathways: [], topic: 'sources' });

      expect(q('[data-testid="sources-empty"]')).not.toBeNull();
    });

    it('si falla el catálogo, error con «Reintentar»', async () => {
      await open({ pathways: 'error', topic: 'sources' });

      expect(q('[data-testid="section-error"]')).not.toBeNull();
    });
  });

  describe('accesibilidad', () => {
    it('los temas son botones con aria-current en el abierto y el panel se nombra con su título', async () => {
      await open();

      expect(q('nav[aria-label="Temas de la metodología"]')).not.toBeNull();
      expect(all('[data-testid="topics"] button[aria-current="true"]').length).toBe(1);
      await go('sources');
      expect(q('[data-testid="topic-sources"]')!.getAttribute('aria-current')).toBe('true');
      expect(q('[data-testid="topic-calc"]')!.getAttribute('aria-current')).toBeNull();
      expect(q('[data-testid="method-pane"]')!.getAttribute('aria-labelledby')).toBe('method-title');
      expect(text('#method-title')).toBe('Fuentes');
    });

    for (const topic of ['calc', 'levers', 'pathways', 'quality', 'glossary', 'sources']) {
      it(`${topic}: texto de al menos 12 px, controles de al menos 24 px de alto y sin estilos de movimiento si se reduce`, async () => {
        await open({ topic });
        const small = all('[data-testid="method-pane"] *').filter((n) => Array.from(n.childNodes).some((c) => c.nodeType === 3 && c.textContent!.trim()) && parseFloat(getComputedStyle(n).fontSize) < 12);

        expect(small.map((n) => n.tagName + ':' + n.textContent!.slice(0, 20))).toEqual([]);
        for (const control of all('[data-testid="method-pane"] button, [data-testid="method-pane"] a:not(.note a), nav button')) expect(control.getBoundingClientRect().height).withContext(control.textContent!.trim()).toBeGreaterThanOrEqual(24);
      });
    }
  });

  describe('cabe en la pantalla sin scroll', () => {
    const manyLevers = (): LeverDto[] =>
      Array.from({ length: 16 }, (_, i) => leverDto({ code: `L${i}`, name: `Palanca número ${i}`, category: 'EFFICIENCY', references: [ref({ id: `r${i}`, source: src({ code: `S${i}`, short_name: `Fuente ${i}`, title: `Documento largo de la fuente ${i} con un título extenso`, institution: 'Institución con nombre largo y muy descriptivo' }), caveats: 'Salvedad larga '.repeat(8), scope_text: 'Alcance largo '.repeat(6) })] }));
    const manyPathways = (): PathwayReferenceDto[] => Array.from({ length: 14 }, (_, i) => pathwayReferenceDto({ id: `p${i}`, code: `P${i}`, label: `Trayectoria ${i}`, scope_text: 'Alcance largo '.repeat(10), source_short_name: `Fuente ${i}` }));

    const fits = (label: string): void => {
      const top = frame!.getBoundingClientRect().top;
      const bottom = Math.max(...Array.from(frame!.querySelectorAll('.card, app-tab-strip, .pager, tbody tr')).map((n) => n.getBoundingClientRect().bottom - top));
      const pane = q('[data-testid="method-pane"]')!.getBoundingClientRect();

      expect(frame!.scrollHeight).withContext(`${label} (scroll)`).toBeLessThanOrEqual(frame!.clientHeight);
      expect(bottom).withContext(`${label} (último elemento)`).toBeLessThanOrEqual(frame!.clientHeight - 16);
      for (const row of all('tbody tr, .pager, .glossary > div, .grid > .item, [data-testid="lever-detail"]')) expect(row.getBoundingClientRect().bottom).withContext(`${label} (${row.className || row.tagName} cortado)`).toBeLessThanOrEqual(pane.bottom + 1);
    };

    for (const width of [988, 1180]) {
      for (const innerHeight of [700, 800, 1000, 1200]) {
        it(`${width} px de ancho y ${innerHeight - 94} px de alto útil: todos los temas caben y paginan lo que no cabe`, async () => {
          await open({ levers: manyLevers(), pathways: manyPathways() });
          await mount(innerHeight - 94, width);

          for (const topic of ['calc', 'levers', 'pathways', 'quality', 'glossary', 'sources']) {
            await go(topic);
            await sleep(40);
            await settle();
            fits(`${topic} ${innerHeight}`);
          }
          await go('sources');
          expect(all('[data-testid="source-row"]').length).toBeGreaterThan(0);
          expect(q('[data-testid="pager"]')).not.toBeNull();
        });
      }
    }

    it('un alto mayor muestra más filas por página', async () => {
      await open({ levers: manyLevers(), pathways: manyPathways(), topic: 'sources' });
      await mount(606, 1180);
      const low = all('[data-testid="source-row"]').length;

      frame!.style.height = '1106px';
      await sleep(120);
      await settle();
      expect(all('[data-testid="source-row"]').length).toBeGreaterThan(low);
    });

    it('el pager de fuentes cambia de página y no sale del rango', async () => {
      await open({ levers: manyLevers(), pathways: manyPathways(), topic: 'sources' });
      await mount(606, 1180);
      const first = text('[data-testid="source-row"] th');

      expect(q<HTMLButtonElement>('[data-testid="page-prev"]')!.disabled).toBeTrue();
      q('[data-testid="page-next"]')!.click();
      await settle();
      expect(text('[data-testid="source-row"] th')).not.toBe(first);
      expect(text('[data-testid="pager"] span')).toContain('Página 2');
    });
  });
});
