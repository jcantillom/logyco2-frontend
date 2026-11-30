import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { emptyRowDto, groupDto, reportPeriodsDto, rowDto } from '../../../testing/reports';
import { scopeDto, unclassifiedOnlyDto } from '../../../testing/scope';
import { ReportRow } from '../../domain/models/reports';
import { toReportPeriods } from '../../infrastructure/mappers/reports.mappers';
import { ReportPeriodsTableComponent } from './report-periods-table.component';

describe('ReportPeriodsTableComponent · alcance GHG', () => {
  let fixture: ComponentFixture<ReportPeriodsTableComponent>;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = (s: string): HTMLElement | null => el().querySelector<HTMLElement>(s);
  const qa = (s: string): HTMLElement[] => Array.from(el().querySelectorAll<HTMLElement>(s));
  const text = (node: Element | null): string => (node?.textContent ?? '').replace(/\s+/g, ' ').trim();

  function render(rows: readonly ReportRow[], groupBy: 'fuel' | null = null): void {
    TestBed.configureTestingModule({ imports: [ReportPeriodsTableComponent], providers: [provideRouter([])] });
    fixture = TestBed.createComponent(ReportPeriodsTableComponent);
    fixture.componentRef.setInput('rows', rows);
    fixture.componentRef.setInput('groupBy', groupBy);
    fixture.componentRef.setInput('query', { granularity: 'month' });
    fixture.detectChanges();
  }

  const withScope = (): ReportRow[] => [...toReportPeriods(reportPeriodsDto({ rows: [rowDto({ by_scope: scopeDto() }), emptyRowDto()] })).rows];

  it('con by_scope agrega la columna «Alcance» con una barra y su lectura accesible por fila', () => {
    render(withScope());

    expect(text(q('thead th.c-scope'))).toBe('Alcance');
    expect(q('[data-testid="row-2026-03"] .c-scope [role="img"]')!.getAttribute('aria-label')).toBe('Alcance 1 20,0 %, Alcance 3 · categoría 4 40,0 %, Sin clasificar 40,0 %');
  });

  it('las barras de la tabla no agregan tabuladores (una por fila sería ruido para el teclado)', () => {
    render(withScope());

    expect(qa('.c-scope [tabindex]').length).toBe(0);
  });

  it('una fila sin viajes muestra «—» en alcance, nunca una barra', () => {
    render(withScope());

    expect(text(q('[data-testid="row-2026-04"] .c-scope'))).toBe('—');
    expect(q('[data-testid="row-2026-04"] .c-scope app-scope-bar')).toBeNull();
  });

  it('agrega los tres alcances a la leyenda junto a la del origen del dato', () => {
    render(withScope());

    expect(qa('[data-testid="scope-legend"]').map((li) => text(li))).toEqual(['Alcance 1', 'Alcance 3', 'Sin clasificar']);
    expect(qa('[data-testid="origin-legend"] li').length).toBeGreaterThan(4);
  });

  it('todo sin clasificar (estado real hoy) se pinta como un solo tramo', () => {
    render([...toReportPeriods(reportPeriodsDto({ rows: [rowDto({ by_scope: unclassifiedOnlyDto(1000.25, 6) })] })).rows]);

    expect(qa('[data-testid="row-2026-03"] .c-scope [data-testid^="scope-seg-"]').map((s) => s.getAttribute('data-testid'))).toEqual(['scope-seg-UNCLASSIFIED']);
  });

  it('sin by_scope no hay columna ni leyenda de alcance (no se pinta lo que no llega)', () => {
    render([...toReportPeriods(reportPeriodsDto()).rows]);

    expect(q('th.c-scope')).toBeNull();
    expect(qa('[data-testid="scope-legend"]').length).toBe(0);
  });

  it('el desglose por grupo también muestra el alcance de cada grupo', () => {
    render([...toReportPeriods(reportPeriodsDto({ group_by: 'fuel', rows: [rowDto({ by_scope: scopeDto(), groups: [groupDto({ by_scope: scopeDto() }), groupDto({ key: 'GASOLINE', label: 'Gasolina' })] })] })).rows], 'fuel');
    q('[data-testid="toggle-2026-03"]')!.click();
    fixture.detectChanges();

    const cells = qa('[data-testid="groups-panel"] [data-testid="group-scope"]');

    expect(cells.length).toBe(2);
    expect(cells[0].querySelector('[role="img"]')).not.toBeNull();
    expect(text(cells[1])).toBe('—');
  });
});
