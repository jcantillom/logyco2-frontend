import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ScopeBreakdown } from '../../domain/models/ghg-scope';
import { buildFootprint, completeTotals, emptyTotals } from '../../../testing/footprint';
import { buildScope, unclassifiedOnlyDto } from '../../../testing/scope';
import { toScopeBreakdown } from '../../infrastructure/mappers/scope.mappers';
import { ResultCardComponent } from './result-card.component';

describe('ResultCardComponent · reparto por alcance', () => {
  let fixture: ComponentFixture<ResultCardComponent>;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = (id: string): HTMLElement | null => el().querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const text = (node: Element | null): string => (node?.textContent ?? '').replace(/\s+/g, ' ').trim();

  beforeEach(() => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined } as unknown as MediaQueryList);
  });

  function render(byScope: ScopeBreakdown | null | undefined, totals: Parameters<typeof completeTotals>[0] = {}): void {
    TestBed.configureTestingModule({ imports: [ResultCardComponent] });
    fixture = TestBed.createComponent(ResultCardComponent);
    fixture.componentRef.setInput('footprint', buildFootprint({ totals: completeTotals({ byScope, ...totals }) }));
    fixture.detectChanges();
  }

  it('pinta una línea corta con la barra y el reparto del servidor', () => {
    render(buildScope());

    expect(q('result-scope')).not.toBeNull();
    expect(text(q('result-scope'))).toContain('Alcance Alcance 1 20,0 % · Alcance 3 40,0 % · Sin clasificar 40,0 %');
    expect(q('result-scope')!.querySelector('[data-testid="scope-bar"]')).not.toBeNull();
  });

  it('con todo sin clasificar el título lo explica y apunta a declarar la propiedad', () => {
    render(toScopeBreakdown(unclassifiedOnlyDto())!);

    expect(q('result-scope')!.getAttribute('title')).toContain('Sin clasificar 100,0 %');
    expect(q('result-scope')!.getAttribute('title')).toContain('Mis vehículos');
  });

  it('sin by_scope (servidor anterior) no pinta nada', () => {
    render(undefined);

    expect(q('result-scope')).toBeNull();
  });

  it('sin viajes calculados no pinta el reparto', () => {
    TestBed.configureTestingModule({ imports: [ResultCardComponent] });
    fixture = TestBed.createComponent(ResultCardComponent);
    fixture.componentRef.setInput('footprint', buildFootprint({ totals: emptyTotals({ byScope: buildScope() }) }));
    fixture.detectChanges();

    expect(q('result-scope')).toBeNull();
  });
});
