import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { emptyRowDto, groupDto, measuresDto, reportPeriodsDto, rowDto } from '../../../testing/reports';
import { ReportRow } from '../../domain/models/reports';
import { toReportPeriods } from '../../infrastructure/mappers/reports.mappers';
import { ROW_HEIGHT, ReportPeriodsTableComponent, TABLE_CHROME, pageSizeFor } from './report-periods-table.component';

describe('ReportPeriodsTableComponent', () => {
  let fixture: ComponentFixture<ReportPeriodsTableComponent>;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(s: string): T | null => el().querySelector<T>(s);
  const qa = (s: string): HTMLElement[] => Array.from(el().querySelectorAll<HTMLElement>(s));
  const text = (s: string): string => (q(s)?.textContent ?? '').replace(/\s+/g, ' ').trim();

  function render(rows: readonly ReportRow[], inputs: { groupBy?: 'fuel' | 'vehicle_configuration' | null; query?: object | null } = {}): void {
    TestBed.configureTestingModule({ imports: [ReportPeriodsTableComponent], providers: [provideRouter([])] });
    fixture = TestBed.createComponent(ReportPeriodsTableComponent);
    fixture.componentRef.setInput('rows', rows);
    fixture.componentRef.setInput('groupBy', inputs.groupBy ?? null);
    fixture.componentRef.setInput('query', inputs.query ?? { granularity: 'month' });
    fixture.detectChanges();
  }

  const rows = (): ReportRow[] => [...toReportPeriods(reportPeriodsDto()).rows];

  it('pinta un periodo por fila con cifras es-CO, kg CO₂ con decimales y unidades en los encabezados', () => {
    render(rows());

    expect(qa('[data-testid="periods-table"] thead th').map((h) => h.textContent?.trim())).toEqual(['Periodo', 'kg CO₂', 't CO₂', 'Viajes', 'Distancia km', 'kg CO₂/t·km', 'Cobertura %', 'Origen del dato', 'Acción']);
    expect(text('[data-testid="row-2026-03"] td.c-kg')).toBe('1.000,25');
    expect(text('[data-testid="row-2026-03"] td.c-t')).toBe('1');
    expect(text('[data-testid="row-2026-03"] td.c-trips')).toBe('6');
    expect(text('[data-testid="row-2026-03"] td.c-km')).toBe('4.201');
    expect(text('[data-testid="row-2026-03"] td.c-tkm')).toBe('0,0612');
    expect(text('[data-testid="row-2026-03"] td.c-cov')).toBe('76,9');
    expect(text('[data-testid="rows-count"]')).toBe('Mostrando 1–3 de 3 periodos.');
  });

  it('el periodo parcial lleva la marca «Periodo parcial»; el completo no', () => {
    render(rows());

    expect(text('[data-testid="row-2026-01"] [data-testid="partial-tag"]')).toBe('Periodo parcial');
    expect(q('[data-testid="row-2026-03"] [data-testid="partial-tag"]')).toBeNull();
  });

  it('el periodo sin viajes queda atenuado con «Sin viajes», «—» en lo que no existe y sin «Ver viajes»', () => {
    render(rows());
    const row = q('[data-testid="row-2026-04"]') as HTMLElement;

    expect(row.classList).toContain('empty');
    expect(row.textContent).toContain('Sin viajes');
    expect(text('[data-testid="row-2026-04"] td.c-kg')).toBe('—');
    expect(text('[data-testid="row-2026-04"] td.c-tkm')).toBe('—');
    expect(q('[data-testid="drill-2026-04"]')).toBeNull();
  });

  it('kg CO₂/t·km no válido (sin viajes con distancia y carga) se muestra «—», nunca 0', () => {
    render([toReportPeriods(reportPeriodsDto({ rows: [rowDto({ ...measuresDto({ kg_co2_per_tkm: null, tkm_trips: 0 }) })] })).rows[0]]);

    expect(text('[data-testid="row-2026-03"] td.c-tkm')).toBe('—');
  });

  it('«Ver viajes» abre /operaciones con from y to de la cubeta y los filtros de lo pedido', () => {
    render(rows(), { query: { granularity: 'month', fuel: 'DIESEL', importFileId: 'imp-1', plate: 'ABC123', vehicleConfiguration: 'C2S3' } });
    const href = q<HTMLAnchorElement>('[data-testid="drill-2026-03"]')!.getAttribute('href')!;
    const url = new URL(href, 'http://x');

    expect(url.pathname).toBe('/operaciones');
    expect(Object.fromEntries(url.searchParams)).toEqual({ from: '2026-03-01', to: '2026-03-31', fuel: 'DIESEL', import_file_id: 'imp-1', q: 'ABC123' });
    expect(q('[data-testid="drill-2026-03"]')!.textContent).toContain('de mar 2026');
  });

  it('el periodo parcial abre Viajes con sus fechas recortadas (no las del mes completo)', () => {
    render(rows());
    const url = new URL(q<HTMLAnchorElement>('[data-testid="drill-2026-01"]')!.getAttribute('href')!, 'http://x');

    expect([url.searchParams.get('from'), url.searchParams.get('to')]).toEqual(['2026-01-15', '2026-01-31']);
  });

  describe('con desglose', () => {
    const grouped = (n = 3): ReportRow[] => [
      ...toReportPeriods(
        reportPeriodsDto({
          group_by: 'fuel',
          rows: [
            rowDto({ groups: [groupDto({ key: 'DIESEL', label: 'Diésel', kg_co2: 800 }), groupDto({ key: 'GASOLINE', label: 'Gasolina', kg_co2: 200.25 }), groupDto({ key: '', label: 'Sin combustible', kg_co2: 0 }), ...Array.from({ length: n - 3 }, (_, i) => groupDto({ key: `X${i}`, label: `Otro ${i}` }))] }),
            emptyRowDto(),
          ],
        }),
      ).rows,
    ];
    const toggle = (): HTMLButtonElement => q<HTMLButtonElement>('[data-testid="toggle-2026-03"]')!;

    it('cada fila con grupos tiene un botón con aria-expanded; el desglose no se ve hasta abrirlo', () => {
      render(grouped(), { groupBy: 'fuel' });

      expect(toggle().getAttribute('aria-expanded')).toBe('false');
      expect(toggle().getAttribute('aria-label')).toBe('Ver el desglose de mar 2026');
      expect(q('[data-testid="groups-panel"]')).toBeNull();
      expect(q('[data-testid="toggle-2026-04"]')).toBeNull();
    });

    it('al abrirlo muestra los grupos en el orden del servidor en un panel flotante (no agrega filas a la tabla) y al cerrarlo los quita', () => {
      render(grouped(), { groupBy: 'fuel' });
      const before = qa('[data-testid="periods-table"] tbody tr').length;

      toggle().click();
      fixture.detectChanges();

      expect(toggle().getAttribute('aria-expanded')).toBe('true');
      expect(toggle().getAttribute('aria-label')).toBe('Ocultar el desglose de mar 2026');
      expect(qa('[data-testid="groups-panel"] tbody th').map((h) => h.textContent?.trim())).toEqual(['Diésel', 'Gasolina', 'Sin combustible']);
      expect(text('[data-testid="group-2026-03-GASOLINE"] td.c-kg')).toBe('200,25');
      expect(qa('[data-testid="periods-table"] tbody tr').length).toBe(before);
      expect(getComputedStyle(q('[data-testid="groups-panel"]')!).position).toBe('absolute');

      q('[data-testid="groups-close"]')!.click();
      fixture.detectChanges();
      expect(q('[data-testid="groups-panel"]')).toBeNull();
    });

    it('Escape cierra el desglose', () => {
      render(grouped(), { groupBy: 'fuel' });
      toggle().click();
      fixture.detectChanges();
      el().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();

      expect(q('[data-testid="groups-panel"]')).toBeNull();
    });

    it('el panel nunca es más alto que la tabla: muestra los grupos que caben y dice cuántos van en la descarga', () => {
      render(grouped(12), { groupBy: 'fuel' });
      fixture.componentRef.setInput('pageSize', 5);
      toggle().click();
      fixture.detectChanges();

      expect(qa('[data-testid="groups-panel"] tbody tr').length).toBe(3);
      expect(text('[data-testid="groups-rest"]')).toBe('y 9 grupos más en la descarga.');
    });

    it('por combustible, el grupo abre Viajes con su combustible; «sin dato» no tiene enlace', () => {
      render(grouped(), { groupBy: 'fuel' });
      toggle().click();
      fixture.detectChanges();
      const links = qa('[data-testid="groups-panel"] a.go').map((a) => new URL(a.getAttribute('href')!, 'http://x').searchParams.get('fuel'));

      expect(links).toEqual(['DIESEL', 'GASOLINE']);
    });

    it('por configuración del vehículo los grupos no ofrecen «Ver viajes» (Viajes no la filtra)', () => {
      render(grouped(), { groupBy: 'vehicle_configuration' });
      toggle().click();
      fixture.detectChanges();

      expect(qa('[data-testid="groups-panel"] a.go').length).toBe(0);
    });
  });

  describe('muchos periodos', () => {
    const many = (n: number): ReportRow[] => Array.from({ length: n }, (_, i) => ({ ...toReportPeriods(reportPeriodsDto()).rows[1], key: `d-${i}`, label: `día ${i}` }));
    const bodyRows = (): number => qa('[data-testid="periods-table"] tbody tr').length;

    it('pagina con un tamaño fijo: nunca pinta más filas que la página y Anterior/Siguiente cambian de página', () => {
      render(many(25));
      fixture.componentRef.setInput('pageSize', 10);
      fixture.detectChanges();

      expect(bodyRows()).toBe(10);
      expect(text('[data-testid="rows-count"]')).toBe('Mostrando 1–10 de 25 periodos.');
      expect(text('[data-testid="page-of"]')).toBe('Página 1 de 3');
      expect(q<HTMLButtonElement>('[data-testid="prev"]')!.disabled).toBeTrue();
      q<HTMLButtonElement>('[data-testid="next"]')!.click();
      q<HTMLButtonElement>('[data-testid="next"]')!.click();
      fixture.detectChanges();
      expect(bodyRows()).toBe(5);
      expect(text('[data-testid="rows-count"]')).toBe('Mostrando 21–25 de 25 periodos.');
      expect(q<HTMLButtonElement>('[data-testid="next"]')!.disabled).toBeTrue();
      expect(q('[data-testid="show-more"]')).toBeNull();
    });

    it('con una sola página no hay botones de página', () => {
      render(many(5));

      expect(q('[data-testid="next"]')).toBeNull();
      expect(text('[data-testid="rows-count"]')).toBe('Mostrando 1–5 de 5 periodos.');
    });

    it('con 1 500 periodos diarios sigue pintando solo una página', () => {
      render(many(1500));
      fixture.componentRef.setInput('pageSize', 12);
      fixture.detectChanges();

      expect(bodyRows()).toBe(12);
      expect(text('[data-testid="page-of"]')).toBe('Página 1 de 125');
    });

    it('el tamaño de página sale del alto disponible, entre 3 y 15 filas', () => {
      expect(pageSizeFor(0)).toBe(3);
      expect(pageSizeFor(TABLE_CHROME + ROW_HEIGHT * 8)).toBe(8);
      expect(pageSizeFor(5000)).toBe(15);
    });
  });

  it('el origen del dato tiene leyenda con los nombres del servidor y cada barra un texto accesible', () => {
    render(rows());

    expect(qa('[data-testid="origin-legend"] li').map((li) => li.textContent?.trim())).toEqual(['Consumo real', 'Rendimiento declarado', 'Rendimiento medido', 'Estimado por referencia']);
    expect(q('[data-testid="row-2026-03"] .mix')!.getAttribute('aria-label')).toContain('Consumo real 60,0 %');
  });
});
