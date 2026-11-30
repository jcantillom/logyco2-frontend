import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { REPORTS_DOWNLOAD_URL, REPORTS_URL, emptyRowDto, groupDto, reportPeriodsDto, rowDto } from '../../../testing/reports';
import { scopeDto } from '../../../testing/scope';
import { routes } from '../../app.routes';
import { SessionStore } from '../../core/auth/session.store';
import { NAV_ITEMS } from '../../shared/layouts/nav-items';
import { ReportsComponent } from './reports.component';
import { REDUCED_MOTION } from './reports-motion';

describe('ReportsComponent', () => {
  let fixture: ComponentFixture<ReportsComponent>;
  let http: HttpTestingController;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(s: string): T | null => el().querySelector<T>(s);
  const qa = (s: string): HTMLElement[] => Array.from(el().querySelectorAll<HTMLElement>(s));
  const text = (s: string): string => (q(s)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const list = (): TestRequest => http.expectOne((r) => r.url === REPORTS_URL);
  const click = (s: string): void => {
    q(s)!.click();
    fixture.detectChanges();
  };
  const choose = (s: string, value: string): void => {
    const select = q<HTMLSelectElement>(s)!;

    select.value = value;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  };

  /** `periods`: los periodos cargados que responde el servidor; sin ellos la lista falla y abre el año en curso. */
  function render(roles: string[] = ['ORG_ANALYST'], periods?: readonly object[]): void {
    TestBed.configureTestingModule({ imports: [ReportsComponent], providers: [...provideTestApp(), provideRouter([]), { provide: REDUCED_MOTION, useValue: () => true }] });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles)] }), TestBed.inject(SessionStore));
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ReportsComponent);
    fixture.detectChanges();
    http.match((r) => r.url.includes('/imports')).forEach((r) => (periods && r.request.url.endsWith('/imports/periods') ? r.flush({ data: periods, meta: {} }) : r.error(new ProgressEvent('x'))));
  }

  function open(roles?: string[], body = reportPeriodsDto(), periods?: readonly object[]): void {
    render(roles, periods);
    list().flush({ data: body, meta: {} });
    fixture.detectChanges();
  }

  afterEach(() => http?.match(() => true));

  it('mientras carga muestra esqueletos y la línea de unidad y alcance (sin cifras)', () => {
    render();

    expect(q('[data-testid="loading"]')).toBeTruthy();
    expect(q('[data-testid="totals"]')).toBeNull();
    expect(text('[data-testid="scope"]')).toContain('kg CO₂, alcance TTW — combustión del vehículo; no incluye CO₂e');
    list().flush({ data: reportPeriodsDto(), meta: {} });
  });

  it('con by_scope en los totales agrega «Alcance» a la barra de totales con su lectura; sin él no aparece', () => {
    open(['ORG_ANALYST'], reportPeriodsDto({ totals: { ...reportPeriodsDto().totals, by_scope: scopeDto() } }));

    expect(text('[data-testid="total-scope"]')).toContain('Alcance');
    expect(q('[data-testid="total-scope"] [role="img"]')!.getAttribute('aria-label')).toBe('Alcance 1 20,0 %, Alcance 3 · categoría 4 40,0 %, Sin clasificar 40,0 %');
    expect(q('[data-testid="totals"]')!.style.getPropertyValue('--tot-cols')).toBe('5');
  });

  it('sin by_scope los totales siguen en cuatro celdas', () => {
    open();

    expect(q('[data-testid="total-scope"]')).toBeNull();
    expect(q('[data-testid="totals"]')!.style.getPropertyValue('--tot-cols')).toBe('4');
  });

  it('con datos muestra el alcance del servidor, la versión de la metodología, los totales, la gráfica y la tabla', () => {
    open();

    expect(text('[data-testid="scope"] strong')).toContain('no CO₂e');
    expect(text('[data-testid="methodology"]')).toContain('Metodología v1.0.1');
    expect(text('[data-testid="methodology"]')).toContain('Metodología LOGYCO2-TTW, versión 1.0.1. Incluye valores estimados por referencia');
    expect(text('[data-testid="total-kg"]')).toContain('1.500');
    expect(text('[data-testid="total-t"]')).toContain('1,5');
    expect(text('[data-testid="total-trips"]')).toContain('10');
    expect(text('[data-testid="total-coverage"]')).toContain('76,9 %');
    expect(qa('[data-testid="periods-table"] tbody tr').length).toBe(3);
    expect(q('[data-testid="chart"]')).toBeNull();
  });

  it('la gráfica va en una pestaña «Gráfico» (tabla y gráfica comparten el alto), con los periodos vacíos sin barra', () => {
    open();
    expect(qa('[data-testid="tabs"] button').map((b) => b.textContent?.trim())).toEqual(['Tabla', 'Gráfico']);
    expect(q('[data-testid="tab-table"]')!.getAttribute('aria-selected')).toBe('true');
    click('[data-testid="tab-chart"]');

    expect(q('[data-testid="periods-table"]')).toBeNull();
    expect(qa('[data-testid="chart"] [data-testid="chart-bar"]').length).toBe(2);
    expect(q('[data-testid="chart"] thead th')!.textContent).toBe('Periodo');
    expect(text('[data-testid="chart-sub"]')).toContain('Serie mensual · 3 periodos · 15 ene 2026 – 30 abr 2026');
  });

  it('explica la cobertura en español sencillo en un popover accesible: lo pendiente, retenido o anulado no suma', () => {
    open();
    expect(q('[data-testid="coverage-help"]')).toBeNull();
    expect(q('[data-testid="coverage-toggle"]')!.getAttribute('aria-expanded')).toBe('false');
    click('[data-testid="coverage-toggle"]');

    expect(q('[data-testid="coverage-toggle"]')!.getAttribute('aria-expanded')).toBe('true');
    expect(text('[data-testid="coverage-help"]')).toContain('pendientes, retenidos y anulados no suman');
    expect(text('[data-testid="coverage-help"]')).toContain('por cantidad de viajes, no por emisiones');
    expect(text('[data-testid="coverage-help"]')).toContain('No suman: 2 por completar, 1 con inconsistencias, 1 retenidos, 1 anulados.');
  });

  it('el rango derivado se avisa; los viajes sin fecha se dicen aparte', () => {
    open(undefined, reportPeriodsDto({ period: { from: '2026-01-15', to: '2026-04-30', derived: true }, undated: { trips: 7, kg_co2: 90 } }));

    expect(q('[data-testid="derived"]')!.textContent).toContain('Rango calculado desde el primer hasta el último viaje con fecha.');
    expect(q('[data-testid="derived"]')!.getAttribute('title')).toContain('primer hasta el último viaje con fecha');
    expect(q('[data-testid="undated"]')!.textContent).toContain('7 viajes sin fecha no se asignan a ningún periodo.');
    expect(q('[data-testid="undated"]')!.firstChild!.textContent).toBe('7 sin fecha');
  });

  it('un rango sin viajes dice qué hacer y no muestra totales ni tabla', () => {
    open(undefined, reportPeriodsDto({ rows: [emptyRowDto()] }));

    expect(text('[data-testid="empty"]')).toContain('No hay viajes contabilizados en este rango. Carga tu información o amplía el periodo.');
    expect(q('[data-testid="totals"]')).toBeNull();
    expect(q('table')).toBeNull();
  });

  it('abre en el último periodo con datos y el selector de año ofrece solo del primer año con datos al año en curso, el más reciente primero', () => {
    const current = new Date().getFullYear();

    open(undefined, reportPeriodsDto(), [{ period_from: '2025-01-01', period_to: '2025-12-31', imports: 2, rows_read: 100 }, { period_from: '2024-03-01', period_to: '2024-12-31', imports: 1, rows_read: 10 }]);

    expect((q<HTMLSelectElement>('[data-testid="year"]')!).value).toBe('2025');
    expect(qa('[data-testid="year"] option').map((o) => Number(o.textContent))).toEqual(Array.from({ length: current - 2024 + 1 }, (_, i) => current - i));
  });

  it('sin cargas el selector de año ofrece solo el año en curso y si no se pudo saber los últimos 10, de mayor a menor', () => {
    const current = new Date().getFullYear();

    open(undefined, reportPeriodsDto(), []);
    expect(qa('[data-testid="year"] option').map((o) => Number(o.textContent))).toEqual([current]);

    TestBed.resetTestingModule();
    open();
    const years = qa('[data-testid="year"] option').map((o) => Number(o.textContent));

    expect(years.length).toBe(10);
    expect(years).toEqual([...years].sort((a, b) => b - a));
  });

  it('el selector de periodo trae año, trimestre, mes, rango y todo; elegir mes pide ese mes', () => {
    open();

    expect(qa('[data-testid="period-kind"] button').map((b) => b.textContent?.trim())).toEqual(['Año', 'Trimestre', 'Mes', 'Rango', 'Todo']);
    click('[data-testid="kind-month"]');
    const r = list();

    expect(r.request.params.get('from')?.endsWith('-01')).toBeTrue();
    r.flush({ data: reportPeriodsDto(), meta: {} });
    fixture.detectChanges();
    expect(q('[data-testid="month"]')).toBeTruthy();
    expect(q('[data-testid="kind-month"]')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('la granularidad es un control segmentado con las seis opciones; Mensual está elegida y cambiarla vuelve a pedir', () => {
    open();

    expect(qa('[data-testid="granularity"] button').map((b) => b.textContent?.trim())).toEqual(['Diaria', 'Semanal', 'Mensual', 'Trimestral', 'Semestral', 'Anual']);
    expect(q('[data-testid="gran-month"]')!.getAttribute('aria-pressed')).toBe('true');
    click('[data-testid="gran-week"]');
    const r = list();

    expect(r.request.params.get('granularity')).toBe('week');
    r.flush({ data: reportPeriodsDto({ granularity: 'week' }), meta: {} });
    fixture.detectChanges();
    expect(q('[data-testid="gran-week"]')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('«Agrupar y filtrar» es un popover: agrupar y los filtros se envían con el nombre del API y «Quitar filtros» aparece solo con filtros', () => {
    open();
    expect(q('[data-testid="more"]')).toBeNull();
    click('[data-testid="more-toggle"]');
    expect(q('[data-testid="more-toggle"]')!.getAttribute('aria-expanded')).toBe('true');
    expect(q('[data-testid="clear-filters"]')).toBeNull();
    choose('[data-testid="group-by"]', 'vehicle_configuration');
    expect(list().request.params.get('group_by')).toBe('vehicle_configuration');
    choose('[data-testid="fuel"]', 'DIESEL');
    expect(list().request.params.get('fuel')).toBe('DIESEL');
    expect(q('[data-testid="clear-filters"]')).toBeTruthy();
    expect(q('[data-testid="more-dot"]')).toBeTruthy();
    click('[data-testid="clear-filters"]');
    expect(list().request.params.has('fuel')).toBeFalse();
  });

  it('Escape cierra el popover de filtros', () => {
    open();
    click('[data-testid="more-toggle"]');
    el().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();

    expect(q('[data-testid="more"]')).toBeNull();
  });

  it('un rango inválido no se pide y se explica en un aviso', () => {
    open();
    click('[data-testid="kind-range"]');
    list();
    const to = q<HTMLInputElement>('[data-testid="to"]')!;

    to.value = '2025-01-01';
    to.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(text('[data-testid="period-problem"]')).toBe('La fecha inicial no puede ser posterior a la final.');
    http.expectNone((r) => r.url === REPORTS_URL);
  });

  it('un error de servidor (GRANULARITY_TOO_FINE) se dice con el texto de Reportes y sin «Reintentar» (se corrige cambiando el pedido)', () => {
    render();
    list().flush({ error: { code: 'GRANULARITY_TOO_FINE', message: 'x' } }, { status: 422, statusText: 'Unprocessable' });
    fixture.detectChanges();

    expect(text('[data-testid="report-error"]')).toBe('Reduce el rango o elige una granularidad mayor.');
    expect(q('[data-testid="retry"]')).toBeNull();
  });

  it('un fallo de red ofrece «Reintentar», que vuelve a pedir', () => {
    render();
    list().error(new ProgressEvent('x'));
    fixture.detectChanges();
    click('[data-testid="retry"]');

    expect(list()).toBeTruthy();
  });

  describe('descarga y permisos', () => {
    it('ORG_ANALYST ve «Descargar Excel», «Descargar CSV» y la nota del formato CSV', () => {
      open(['ORG_ANALYST']);

      expect(text('[data-testid="download-xlsx"]')).toBe('Descargar Excel');
      expect(text('[data-testid="download-csv"]')).toBe('Descargar CSV');
      expect(text('[data-testid="csv-note"]')).toBe('CSV con separador punto y coma y coma decimal, para Excel en español');
      expect(q('[data-testid="download-csv"]')!.getAttribute('aria-describedby')).toBe('rp-csv-note');
    });

    it('con el rango sin viajes los botones de descarga se desactivan y una nota corta dice por qué', () => {
      open(['ORG_ANALYST'], reportPeriodsDto({ rows: [emptyRowDto()] }));

      expect(q<HTMLButtonElement>('[data-testid="download-xlsx"]')!.disabled).toBeTrue();
      expect(q<HTMLButtonElement>('[data-testid="download-csv"]')!.disabled).toBeTrue();
      expect(text('[data-testid="download-empty-hint"]')).toBe('No hay viajes en este rango para descargar');
      expect(q('[data-testid="download-xlsx"]')!.getAttribute('aria-describedby')).toBe('rp-empty-dl');
      expect(q('[data-testid="download-csv"]')!.getAttribute('aria-describedby')).toBe('rp-csv-note rp-empty-dl');
    });

    it('con viajes en el rango las descargas siguen activas y no hay nota', () => {
      open(['ORG_ANALYST']);

      expect(q<HTMLButtonElement>('[data-testid="download-xlsx"]')!.disabled).toBeFalse();
      expect(q('[data-testid="download-empty-hint"]')).toBeNull();
    });

    it('ORG_ADMIN también descarga', () => {
      open(['ORG_ADMIN']);

      expect(q('[data-testid="download-xlsx"]')).toBeTruthy();
    });

    it('ORG_VIEWER solo consulta: no hay botones de descarga y se le explica por qué', () => {
      open(['ORG_VIEWER']);

      expect(q('[data-testid="download-xlsx"]')).toBeNull();
      expect(q('[data-testid="download-csv"]')).toBeNull();
      expect(text('[data-testid="no-download"]')).toContain('puede consultar los reportes, pero no descargarlos');
      expect(q('[data-testid="downloads"]')!.textContent).toContain('Descarga no disponible para tu rol');
      expect(qa('[data-testid="periods-table"] tbody tr').length).toBe(3);
    });

    it('al descargar muestra «Preparando…», deshabilita ambos botones y al terminar los habilita', () => {
      open();
      spyOn(URL, 'createObjectURL').and.returnValue('blob:x');
      spyOn(URL, 'revokeObjectURL');
      spyOn(HTMLAnchorElement.prototype, 'click');
      click('[data-testid="download-xlsx"]');

      expect(text('[data-testid="download-xlsx"]')).toBe('Preparando…');
      expect(q<HTMLButtonElement>('[data-testid="download-csv"]')!.disabled).toBeTrue();
      http.expectOne((r) => r.url === REPORTS_DOWNLOAD_URL).flush(new Blob(['x']), { headers: { 'Content-Disposition': 'attachment; filename="e.xlsx"' } });
      fixture.detectChanges();
      expect(text('[data-testid="download-xlsx"]')).toBe('Descargar Excel');
      expect(q<HTMLButtonElement>('[data-testid="download-csv"]')!.disabled).toBeFalse();
    });

    it('un error de la descarga se dice junto a los botones con el texto de Reportes', async () => {
      open();
      click('[data-testid="download-csv"]');
      http.expectOne((r) => r.url === REPORTS_DOWNLOAD_URL).flush(new Blob([JSON.stringify({ error: { code: 'EXPORT_TOO_LARGE', message: 'x' } })], { type: 'application/json' }), { status: 422, statusText: 'Unprocessable' });
      await new Promise((resolve) => setTimeout(resolve, 30));
      fixture.detectChanges();

      expect(text('[data-testid="download-error"]')).toContain('demasiadas filas');
    });
  });

  describe('ruta y menú', () => {
    it('la ruta pide que la vista quepa sin scroll (fit)', () => {
      const route = routes.flatMap((r) => r.children ?? []).find((r) => r.path === 'reportes' && r.data?.['title'] === 'Reportes')!;

      expect(route.data!['fit']).toBeTrue();
    });

    it('/reportes carga esta pantalla con el título «Reportes», su descripción y el permiso reports:read', () => {
      const route = routes.flatMap((r) => r.children ?? []).find((r) => r.path === 'reportes' && r.data?.['title'] === 'Reportes')!;

      expect(route.data).toEqual(jasmine.objectContaining({ breadcrumb: 'Reportes', title: 'Reportes', description: 'Emisiones por periodo: consulta y descarga tus resultados' }));
      expect(route.data!['description']).not.toMatch(/versiones/i);
      expect(route.canActivate?.length).toBe(1);
    });

    it('el ítem «Reportes» del menú ya no es «Próximamente»', () => {
      const item = NAV_ITEMS.find((n) => n.label === 'Reportes')!;

      expect(item.soon).toBeFalse();
      expect(item.requires).toEqual(['reports:read']);
    });
  });
  describe('cabe en la ventana sin scroll (fit)', () => {
    /** Alto útil de la zona de contenido del shell: ventana menos barra superior (64) y márgenes (30). */
    const usable = (innerHeight: number): number => innerHeight - 94;
    const WIDTH = 988;
    let frame: HTMLElement;

    /** Aloja la pantalla en una caja del tamaño de la zona de contenido y la deja asentar (la tabla mide su alto con ResizeObserver). */
    async function settle(height: number): Promise<void> {
      frame = document.createElement('div');
      frame.style.cssText = `position: fixed; left: 0; top: 0; width: ${WIDTH}px; height: ${height}px; overflow: hidden; display: flex; flex-direction: column;`;
      document.body.appendChild(frame);
      frame.appendChild(el());
      for (let i = 0; i < 3; i++) {
        await new Promise((resolve) => setTimeout(resolve, 40));
        fixture.detectChanges();
      }
    }

    /** `scrollHeight` de la caja y hasta dónde llega el último elemento visible (también lo que desborda): ninguno supera el alto disponible. */
    const measure = (): { scroll: number; client: number; bottom: number } => {
      const top = frame.getBoundingClientRect().top;
      const bottom = Math.max(...Array.from(frame.querySelectorAll('.head, .controls, .status, .tot, .seg, #rp-panel, .pg, .alert, .empty, .panel, .more, .tip, .skeleton')).map((n) => n.getBoundingClientRect().bottom - top));

      return { scroll: frame.scrollHeight, client: frame.clientHeight, bottom: Math.round(bottom) };
    };

    afterEach(() => frame?.remove());

    it('la gráfica llena su tarjeta y crece en ventanas altas (medido contra la caja)', async () => {
      const sizes: number[] = [];

      for (const innerHeight of [800, 1200]) {
        open();
        click('[data-testid="tab-chart"]');
        await settle(usable(innerHeight));

        const svg = q('[data-testid="chart-svg"]')!.getBoundingClientRect();
        const card = q('#rp-panel')!.getBoundingClientRect();
        const box = frame.getBoundingClientRect();

        sizes.push(svg.height);
        console.info(`[chart ${innerHeight}px] svg ${Math.round(svg.width)}x${Math.round(svg.height)} dentro de tarjeta ${Math.round(card.width)}x${Math.round(card.height)}`);
        expect(svg.width).toBeGreaterThan(card.width * 0.9);
        expect(svg.height).toBeGreaterThan(card.height * 0.55);
        expect(svg.bottom).toBeLessThanOrEqual(box.bottom);
        frame.remove();
        fixture.destroy();
        TestBed.resetTestingModule();
      }

      expect(sizes[1]).toBeGreaterThan(sizes[0] + 200);
    });

    for (const innerHeight of [800, 650]) {
      describe(`ventana de ${innerHeight} px de alto`, () => {
        const noScroll = (state: string): void => {
          const { scroll, client, bottom } = measure();

          // Medición visible en el reporte de la prueba: scrollHeight <= clientHeight y el último elemento termina dentro.
          console.info(`[fit ${innerHeight}px] ${state}: scrollHeight ${scroll} <= alto útil ${client}; contenido llega a ${bottom}`);
          expect(scroll).withContext(state).toBeLessThanOrEqual(client);
          expect(bottom).withContext(`${state} (último elemento)`).toBeLessThanOrEqual(client);
        };

        it('cargado con pocos periodos', async () => {
          open();
          await settle(usable(innerHeight));
          noScroll('cargado');
        });

        it('cargado con 1 500 periodos diarios (pagina, no crece)', async () => {
          const rows = Array.from({ length: 1500 }, (_, i) => ({ ...reportPeriodsDto().rows[1], key: `d${i}`, label: `día ${i}`, start: '2026-01-01', end: '2026-01-01' }));

          open(undefined, reportPeriodsDto({ granularity: 'day', rows }));
          await settle(usable(innerHeight));
          noScroll('1 500 filas');
          expect(qa('[data-testid="periods-table"] tbody tr').length).toBeLessThanOrEqual(15);
        });

        it('con desglose abierto (panel flotante)', async () => {
          const groups = Array.from({ length: 12 }, (_, i) => ({ ...groupDto(), key: `K${i}`, label: `Grupo ${i}` }));

          open(undefined, reportPeriodsDto({ group_by: 'vehicle_configuration', rows: [rowDto({ groups })] }));
          await settle(usable(innerHeight));
          click('[data-testid="toggle-2026-03"]');
          await settle(usable(innerHeight));
          expect(q('[data-testid="groups-panel"]')).toBeTruthy();
          noScroll('desglose abierto');
        });

        it('con la gráfica', async () => {
          open();
          click('[data-testid="tab-chart"]');
          await settle(usable(innerHeight));
          noScroll('gráfica');
        });

        it('con la gráfica de 366 periodos diarios (área, sin desbordar)', async () => {
          const rows = Array.from({ length: 366 }, (_, i) => rowDto({ key: `d${i}`, label: `día ${i + 1}`, start: '2026-01-01', end: '2026-01-01', kg_co2: 100 + ((i * 37) % 900), trips: 3 }));

          open(undefined, reportPeriodsDto({ granularity: 'day', rows }));
          click('[data-testid="tab-chart"]');
          await settle(usable(innerHeight));
          noScroll('gráfica 366 puntos');
          expect(q('[data-testid="chart-line"]')).toBeTruthy();
          expect(qa('[data-testid="chart-bar"]').length).toBe(0);
        });

        it('con el popover de filtros, el de cobertura y los avisos a la vista', async () => {
          open(undefined, reportPeriodsDto({ period: { from: '2026-01-15', to: '2026-04-30', derived: true }, undated: { trips: 7, kg_co2: 90 } }));
          click('[data-testid="more-toggle"]');
          click('[data-testid="coverage-toggle"]');
          await settle(usable(innerHeight));
          noScroll('popovers y avisos');
        });

        it('con error', async () => {
          render();
          list().flush({ error: { code: 'ROWS_TOO_MANY', message: 'x' } }, { status: 422, statusText: 'Unprocessable' });
          await settle(usable(innerHeight));
          noScroll('error');
        });

        it('sin viajes en el rango', async () => {
          open(undefined, reportPeriodsDto({ rows: [emptyRowDto()] }));
          await settle(usable(innerHeight));
          noScroll('vacío');
        });
      });
    }
  });
});
