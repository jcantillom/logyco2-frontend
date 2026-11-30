import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AnalysisDeltaComponent } from './analysis-delta.component';
import { BodyHeightDirective } from './body-height.directive';
import { DualAxisChartComponent } from './dual-axis-chart.component';
import { DualDatum } from './dual-axis-chart.model';
import { AnalysisFrame } from './emissions-analysis.frame';
import { MAX_ROWS, MIN_ROWS, rowCapacity } from './emissions-analysis.view';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

@Component({ imports: [AnalysisDeltaComponent], template: `<app-analysis-delta [pct]="pct()" />` })
class DeltaHost {
  readonly pct = signal<number | null>(null);
}

@Component({ imports: [DualAxisChartComponent], template: `<div style="width: 600px; height: 200px"><app-dual-axis-chart [points]="points()" [comparison]="comparison()" /></div>` })
class ChartHost {
  readonly points = signal<readonly DualDatum[]>([]);
  readonly comparison = signal<readonly DualDatum[] | null>(null);
}

@Component({ imports: [BodyHeightDirective], template: `<div style="display: flex; height: 123px"><div appBodyHeight style="flex: 1 1 0"></div></div>` })
class HeightHost {}

describe('piezas de Análisis de emisiones', () => {
  describe('AnalysisDeltaComponent', () => {
    let fixture: ComponentFixture<DeltaHost>;
    const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

    beforeEach(() => {
      TestBed.configureTestingModule({ imports: [DeltaHost] });
      fixture = TestBed.createComponent(DeltaHost);
    });

    it('subir: ▲, signo y nombre accesible con la dirección (no solo color)', () => {
      fixture.componentInstance.pct.set(4.8);
      fixture.detectChanges();

      expect(text(el().querySelector('[data-testid="delta"]'))).toBe('▲+4,8 % — Subió 4,8 % frente a la comparación');
      expect(el().querySelector('.delta')!.classList).toContain('up');
      expect(el().querySelector('.ar')!.getAttribute('aria-hidden')).toBe('true');
    });

    it('bajar usa ▼ y un tono distinto; sin variación no pinta nada', () => {
      fixture.componentInstance.pct.set(-1.5);
      fixture.detectChanges();
      expect(text(el())).toContain('▼−1,5 %');
      expect(el().querySelector('.delta')!.classList).toContain('down');

      fixture.componentInstance.pct.set(null);
      fixture.detectChanges();
      expect(el().querySelector('[data-testid="delta"]')).toBeNull();
    });
  });

  describe('DualAxisChartComponent', () => {
    let fixture: ComponentFixture<ChartHost>;
    const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
    const pts: DualDatum[] = [
      { label: 'ene 2025', kg: 1102400, km: 900000, partial: false },
      { label: 'feb 2025', kg: 1148700, km: null, partial: true },
    ];

    beforeEach(async () => {
      TestBed.configureTestingModule({ imports: [ChartHost] });
      fixture = TestBed.createComponent(ChartHost);
      document.body.appendChild(el());
      fixture.componentInstance.points.set(pts);
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 50));
      fixture.detectChanges();
    });
    afterEach(() => el().remove());

    it('role=img con resumen en toneladas y kilómetros, y una tabla sr-only con kg, t y km exactos (sin dato dice «sin dato»)', () => {
      const svg = el().querySelector('[data-testid="dual-svg"]')!;

      expect(svg.getAttribute('role')).toBe('img');
      expect(svg.getAttribute('aria-label')).toContain('ene 2025 1.102,4');
      expect(svg.getAttribute('aria-label')).toContain('feb 2025 sin dato');

      const table = el().querySelector('[data-testid="dual-table"]')!;

      expect(table.classList).toContain('sr-only');
      const rows = Array.from(table.querySelectorAll('tbody tr')).map((r) => Array.from(r.children).map((c) => text(c)));

      expect(rows).toEqual([
        ['ene 2025', '1.102.400', '1.102,4', '900.000'],
        ['feb 2025 (mes parcial)', '1.148.700', '1.148,7', 'sin dato'],
      ]);
    });

    it('la línea solo une los meses con distancia, el mes parcial se dibuja punteado y los ejes llevan su unidad', () => {
      expect(el().querySelectorAll('[data-testid="dual-dot"]').length).toBe(1);
      expect(el().querySelectorAll('[data-testid="dual-bar"]').length).toBe(2);
      expect(el().querySelectorAll('[data-testid="dual-bar"]')[1].classList).toContain('partial');
      expect(text(el().querySelector('svg'))).toContain('t CO₂');
      expect(text(el().querySelector('svg'))).toContain('mil km');
    });

    it('con comparación suma la barra fantasma y su columna en la tabla; sin comparación la leyenda no la nombra', () => {
      expect(text(el().querySelector('[data-testid="dual-legend"]'))).not.toContain('Periodo comparado');

      fixture.componentInstance.comparison.set([
        { label: 'oct 2024', kg: 1000000, km: 800000, partial: false },
        { label: 'nov 2024', kg: 1010000, km: 810000, partial: false },
      ]);
      fixture.detectChanges();

      expect(el().querySelectorAll('[data-testid="dual-ghost"]').length).toBe(2);
      expect(text(el().querySelector('[data-testid="dual-legend"]'))).toContain('Periodo comparado');
      expect(text(el().querySelector('[data-testid="dual-table"]'))).toContain('kg CO₂ del periodo comparado');
    });

    it('mide su caja: el SVG ocupa el ancho del contenedor', () => {
      expect(el().querySelector('svg')!.getAttribute('width')).toBe('600');
    });
  });

  describe('BodyHeightDirective y rowCapacity', () => {
    it('mide el alto del cuerpo y lo expone como señal', async () => {
      const fixture = TestBed.createComponent(HeightHost);

      document.body.appendChild(fixture.nativeElement);
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 30));

      const directive = fixture.debugElement.children[0].children[0].injector.get(BodyHeightDirective);

      expect(directive.height()).toBe(123);
      (fixture.nativeElement as HTMLElement).remove();
    });

    it('cuántas filas caben: acotado entre el mínimo y el máximo, con respaldo sin medida', () => {
      expect(rowCapacity(null, 25, 22, 6)).toBe(6);
      expect(rowCapacity(0, 25, 22, 6)).toBe(6);
      expect(rowCapacity(Number.NaN, 25, 22, 6)).toBe(6);
      expect(rowCapacity(172, 25, 22, 6)).toBe(6);
      expect(rowCapacity(60, 25, 22, 6)).toBe(MIN_ROWS);
      expect(rowCapacity(900, 25, 22, 6)).toBe(MAX_ROWS);
    });
  });

  describe('AnalysisFrame', () => {
    it('sin medida usa el alto de la ventana menos el marco (800 → 706) y, sin número, 706', () => {
      TestBed.configureTestingModule({ providers: [AnalysisFrame] });
      const frame = TestBed.inject(AnalysisFrame);

      expect([frame.height(), frame.tier()]).toEqual([706, 'compact']);
      frame.update(undefined, 1000);
      expect([frame.height(), frame.tier()]).toEqual([906, 'tall']);
      frame.update('x', Number.NaN);
      expect(frame.height()).toBe(706);
      frame.update(800, 400);
      expect([frame.height(), frame.tier()]).toEqual([800, 'normal']);
      frame.update(0, 800);
      expect(frame.height()).toBe(706);
    });
  });
});
