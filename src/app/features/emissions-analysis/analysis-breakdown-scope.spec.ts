import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { buildAnalysis } from '../../../testing/emissions-analysis';
import { unclassifiedOnlyDto } from '../../../testing/scope';
import { EmissionsAnalysis } from '../../domain/models/emissions-analysis';
import { AnalysisBreakdownComponent } from './analysis-breakdown.component';
import { breakdownRows } from './emissions-analysis.view';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const cells = (row: Element): string => Array.from(row.querySelectorAll('th,td')).map((c) => text(c)).join(' ');
/** Suma exacta de `analysisDto` (3.448.900 kg): 30,0 + 40,0 + 30,0 = 100,0 %. */
const BY_SCOPE = {
  scope_1: { kg_co2: 1034670, trips: 360, pct: 30 },
  scope_3_cat4: { kg_co2: 1379560, trips: 480, pct: 40 },
  unclassified: { kg_co2: 1034670, trips: 360, pct: 30 },
};

describe('Análisis de emisiones · reparto por alcance', () => {
  describe('breakdownRows con la vista «scope»', () => {
    it('devuelve las filas con emisiones en orden fijo, con el % del servidor y colores de token', () => {
      const rows = breakdownRows(buildAnalysis({ by_scope: BY_SCOPE }), 'scope', 8);

      expect(rows.map((r) => r.name)).toEqual(['Alcance 1', 'Alcance 3 · categoría 4', 'Sin clasificar']);
      expect(rows.map((r) => r.shareText)).toEqual(['30,0 %', '40,0 %', '30,0 %']);
      expect(rows.map((r) => r.tonnes)).toEqual(['1.034,7', '1.379,6', '1.034,7']);
      expect(rows.every((r) => r.deltaPct === null && !/#[0-9a-f]{3,6}/i.test(r.color))).toBeTrue();
    });

    it('omite el alcance sin emisiones ni viajes y no inventa filas sin by_scope', () => {
      const rows = breakdownRows(buildAnalysis({ by_scope: { ...BY_SCOPE, scope_1: { kg_co2: 0, trips: 0, pct: 0 }, scope_3_cat4: { kg_co2: 2414230, trips: 840, pct: 70 } } }), 'scope', 8);

      expect(rows.map((r) => r.name)).toEqual(['Alcance 3 · categoría 4', 'Sin clasificar']);
      expect(breakdownRows(buildAnalysis(), 'scope', 8)).toEqual([]);
    });
  });

  describe('AnalysisBreakdownComponent', () => {
    let fixture: ComponentFixture<AnalysisBreakdownComponent>;
    const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
    const q = (id: string): HTMLElement | null => el().querySelector<HTMLElement>(`[data-testid="${id}"]`);

    function render(analysis: EmissionsAnalysis): void {
      TestBed.configureTestingModule({ imports: [AnalysisBreakdownComponent], providers: [provideRouter([])] });
      fixture = TestBed.createComponent(AnalysisBreakdownComponent);
      fixture.componentRef.setInput('analysis', analysis);
      fixture.detectChanges();
    }

    it('con by_scope ofrece «Por alcance» y la tabla muestra alcance, t CO₂ y participación; el título cambia', () => {
      render(buildAnalysis({ by_scope: BY_SCOPE }));
      q('view-scope')!.click();
      fixture.detectChanges();

      expect(q('view-scope')!.getAttribute('aria-pressed')).toBe('true');
      expect(text(el().querySelector('h2'))).toBe('Emisiones por alcance GHG');
      expect(Array.from(el().querySelectorAll('[data-testid="breakdown-row"]')).map((r) => cells(r))).toEqual(['Alcance 1 1.034,7 30,0 %', 'Alcance 3 · categoría 4 1.379,6 40,0 %', 'Sin clasificar 1.034,7 30,0 %']);
      expect(text(el().querySelector('thead'))).toContain('Alcance');
      expect(el().querySelectorAll('[data-testid="donut-slice"]').length).toBe(3);
    });

    it('con emisiones sin clasificar explica cómo resolverlo y enlaza a Mis vehículos', () => {
      render(buildAnalysis({ by_scope: BY_SCOPE }));
      q('view-scope')!.click();
      fixture.detectChanges();

      expect(text(q('scope-hint'))).toContain('Declara en «Mis vehículos»');
      expect(q('scope-hint')!.querySelector('a')!.getAttribute('href')).toBe('/vehiculos');
    });

    it('sin nada sin clasificar no hay pista', () => {
      render(buildAnalysis({ by_scope: { ...BY_SCOPE, unclassified: { kg_co2: 0, trips: 0, pct: 0 }, scope_1: { kg_co2: 2069340, trips: 720, pct: 60 } } }));
      q('view-scope')!.click();
      fixture.detectChanges();

      expect(q('scope-hint')).toBeNull();
    });

    it('todo sin clasificar (el estado real hoy) es una sola porción al 100 %', () => {
      render(buildAnalysis({ by_scope: unclassifiedOnlyDto(3448900, 1200) }));
      q('view-scope')!.click();
      fixture.detectChanges();

      expect(Array.from(el().querySelectorAll('[data-testid="breakdown-row"]')).map((r) => cells(r))).toEqual(['Sin clasificar 3.448,9 100,0 %']);
    });

    it('sin by_scope no existe «Por alcance» (no se pinta lo que el servidor no envía)', () => {
      render(buildAnalysis());

      expect(q('view-scope')).toBeNull();
      expect(text(el().querySelector('h2'))).toBe('Emisiones por configuración de vehículo');
    });
  });
});
