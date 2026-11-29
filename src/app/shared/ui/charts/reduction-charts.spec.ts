import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PathwayChartComponent } from './pathway-chart.component';
import { PathwayBand } from './pathway-chart.model';
import { ProgressRingComponent } from './progress-ring.component';
import { ProgressStatusComponent } from './progress-status.component';
import { ScenarioBarsComponent } from './scenario-bars.component';
import { ScenarioSeries } from './scenario-bars.model';
import { WaterfallChartComponent } from './waterfall-chart.component';
import { WaterfallStep } from './waterfall-chart.model';

@Component({
  imports: [PathwayChartComponent, WaterfallChartComponent, ScenarioBarsComponent, ProgressRingComponent, ProgressStatusComponent],
  template: `
    <div style="width: 640px; height: 300px; display: flex; flex-direction: column">
      <app-pathway-chart [labels]="labels" [baseline]="baseline" [target]="target" [planned]="planned" [actual]="actual" [projection]="projection" [tolerancePct]="tol" [milestones]="[2, 5]" [todayIndex]="today" [fill]="true" ariaLabel="Trayectoria 2025-2030" />
    </div>
    <app-waterfall-chart [steps]="steps" [target]="975" [height]="260" />
    <app-scenario-bars [categories]="labels" [series]="series" [height]="240" />
    <app-progress-ring [value]="ring" [marker]="12" [status]="status" caption="Reducción vs. meta" />
    <app-progress-status [status]="status" />
  `,
})
class HostComponent {
  labels = ['2025', '2026', '2027', '2028', '2029', '2030'];
  baseline: number | null = 1234;
  target: (number | null)[] = [1234, 1182, 1130, 1079, 1027, 975];
  planned: (number | null)[] = [1234, 1160, 1100, null, null, null];
  actual: (number | null)[] = [1234, 1190, null, null, null, null];
  projection: (PathwayBand | null)[] = [null, { low: 1170, mid: 1190, high: 1215 }, { low: 1100, mid: 1140, high: 1200 }, null, null, null];
  tol: number | null = 2;
  today: number | null = 1;
  steps: WaterfallStep[] = [
    { id: 'b', label: 'Línea base', kind: 'total', value: 1234 },
    { id: 'r', label: 'Ruteo C3S3', kind: 'delta', value: -42, detail: 'Calculado' },
    { id: 'e', label: 'Conducción eficiente', kind: 'delta', value: -61 },
    { id: 'u', label: 'Más viajes', kind: 'delta', value: 18 },
    { id: 'p', label: 'Plan', kind: 'total', value: 1149 },
  ];
  series: ScenarioSeries[] = [
    { id: 'bau', label: 'Sin medidas', tone: 'reference', values: [1234, 1250, 1270, 1290, 1300, 1320] },
    { id: 'plan', label: 'Plan', tone: 'plan', values: [1234, 1160, 1100, null, null, null] },
    { id: 'target', label: 'Meta', tone: 'target', values: [1234, 1182, 1130, 1079, 1027, 975] },
    { id: 'actual', label: 'Real', tone: 'actual', values: [1234, 1190, null, null, null, null] },
  ];
  ring: number | null = 14.6;
  status = 'ON_TRACK';
}

/** Ningún atributo de ningún nodo puede contener `NaN`, `Infinity`, `undefined` ni `null` literal. */
function badAttributes(root: Element): string[] {
  const bad: string[] = [];

  root.querySelectorAll('*').forEach((node) => {
    for (const attr of Array.from(node.attributes)) {
      if (/NaN|Infinity|undefined|\bnull\b/.test(attr.value)) bad.push(`${node.tagName}[${attr.name}=${attr.value}]`);
    }
  });

  return bad;
}

describe('gráficos del plan de reducción', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let el: HTMLElement;
  const q = <T extends Element>(selector: string): T => el.querySelector<T>(selector)!;

  function render(configure: (h: HostComponent) => void = () => undefined): void {
    configure(host);
    fixture.componentRef.changeDetectorRef.markForCheck();
    fixture.detectChanges();
  }

  beforeEach(() => {
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  describe('app-pathway-chart', () => {
    it('dibuja meta, plan, real, proyección, tolerancia, hitos y «Hoy»', () => {
      const chart = q<HTMLElement>('app-pathway-chart');

      expect(chart.querySelectorAll('path[stroke="var(--c-secondary)"]').length).toBeGreaterThan(0);
      expect(chart.querySelector('path[stroke-dasharray="7 4"]')).not.toBeNull();
      expect(chart.querySelector('path[stroke-dasharray="2 4"]')).not.toBeNull();
      expect(chart.querySelectorAll('path[fill="var(--c-secondary)"][stroke="var(--c-sf)"]').length).toBe(2);
      expect(chart.textContent).toContain('Hoy');
      expect(chart.textContent).toContain('Meta 975');
      expect(chart.textContent).toContain('Real 1.190');
      expect(chart.querySelectorAll('.legend li').length).toBe(6);
    });

    it('describe su contenido en role=img y ofrece la tabla alternativa completa', () => {
      const svg = q<SVGElement>('app-pathway-chart svg');

      expect(svg.getAttribute('role')).toBe('img');
      expect(svg.getAttribute('aria-label')).toContain('Trayectoria 2025-2030');
      expect(svg.getAttribute('aria-label')).toContain('Real: 1.190');
      expect(el.querySelectorAll('app-pathway-chart table tbody tr').length).toBe(6);
      expect(el.querySelector('app-pathway-chart table tbody tr:nth-child(3) td:last-child')!.textContent).toBe('Sí');
      expect(el.querySelector('app-pathway-chart table tbody tr:nth-child(3) td:nth-child(5)')!.textContent).toBe('Sin dato');
    });

    it('los puntos son enfocables con tabulador móvil, flechas y aria-live', () => {
      const hits = Array.from(el.querySelectorAll<SVGElement>('app-pathway-chart .hit'));

      expect(hits.length).toBe(6);
      expect(hits.filter((h) => h.getAttribute('tabindex') === '0').length).toBe(1);
      hits[0].dispatchEvent(new FocusEvent('focus'));
      hits[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      fixture.detectChanges();

      expect(document.activeElement).toBe(hits[1]);
      expect(hits[1].getAttribute('tabindex')).toBe('0');
      expect(hits[0].getAttribute('tabindex')).toBe('-1');
      expect(q('app-pathway-chart [role="status"]').textContent).toContain('2026');
      expect(q('app-pathway-chart .tooltip').textContent).toContain('Real');
      hits[1].dispatchEvent(new FocusEvent('blur'));
      fixture.detectChanges();
      expect(el.querySelector('app-pathway-chart .tooltip')).toBeNull();
    });

    it('con datos parciales (huecos) no produce NaN ni rompe las líneas', () => {
      render((h) => {
        h.target = [1234, null, 1130, NaN as unknown as number, 1027, 975];
        h.actual = [null, null, null, null, null, null];
        h.projection = [null, { low: null, mid: null, high: null }, null, null, null, null];
        h.baseline = null;
        h.today = 99;
      });

      expect(badAttributes(el)).toEqual([]);
      expect(q('app-pathway-chart svg').getAttribute('aria-label')).toContain('Sin datos reales todavía');
      expect(el.querySelector('app-pathway-chart .today')).toBeNull();
    });

    it('sin ningún dato muestra el estado vacío y sigue siendo accesible', () => {
      render((h) => {
        h.target = [];
        h.planned = [];
        h.actual = [];
        h.projection = [];
        h.baseline = null;
      });

      expect(q('app-pathway-chart svg').textContent).toContain('Sin datos para dibujar');
      expect(q('app-pathway-chart svg').getAttribute('aria-label')).toContain('Sin datos para dibujar');
      expect(badAttributes(el)).toEqual([]);
    });

    it('con 120 puntos mantiene pocas etiquetas del eje y no excede el lienzo', () => {
      render((h) => {
        h.labels = Array.from({ length: 120 }, (_, i) => `M${i + 1}`);
        h.target = h.labels.map((_, i) => 1234 - i * 2);
        h.actual = h.labels.map((_, i) => (i < 60 ? 1234 - i * 1.5 : null));
        h.planned = [];
        h.projection = [];
        h.today = 59;
      });

      expect(el.querySelectorAll('app-pathway-chart svg > text.tick').length).toBeLessThan(40);
      expect(el.querySelectorAll('app-pathway-chart .hit').length).toBe(120);
      expect(badAttributes(el)).toEqual([]);
    });

    it('todas las figuras caben en el lienzo (comprobación visual de geometría)', () => {
      const svg = q<SVGSVGElement>('app-pathway-chart svg');
      const [, , w, h] = svg.getAttribute('viewBox')!.split(' ').map(Number);

      svg.querySelectorAll<SVGGraphicsElement>('path, line:not(.hit)').forEach((shape) => {
        const box = shape.getBBox();

        expect(box.x).toBeGreaterThanOrEqual(-1);
        expect(box.y).toBeGreaterThanOrEqual(-1);
        expect(box.x + box.width).toBeLessThanOrEqual(w + 1);
        expect(box.y + box.height).toBeLessThanOrEqual(h + 1);
      });
    });
  });

  describe('app-waterfall-chart', () => {
    it('dibuja total, reducciones y aumentos con cifra directa con signo y la línea de meta', () => {
      const chart = q<HTMLElement>('app-waterfall-chart');
      const text = chart.querySelector('svg')!.textContent!;

      expect(text).toContain('−42');
      expect(text).toContain('−61');
      expect(text).toContain('+18');
      expect(text).toContain('1.234');
      expect(text).toContain('Meta 975');
      expect(chart.querySelectorAll('svg rect:not(.hit)[rx="3"]').length).toBe(5);
      expect(chart.querySelector('rect[stroke="var(--c-danger)"]')).not.toBeNull();
      expect(chart.querySelectorAll('.legend li').length).toBe(4);
    });

    it('la altura de cada cuña es positiva y el resumen dice cuánto falta', () => {
      el.querySelectorAll<SVGRectElement>('app-waterfall-chart svg rect[rx="3"]').forEach((r) => expect(Number(r.getAttribute('height'))).toBeGreaterThanOrEqual(2));
      expect(q('app-waterfall-chart svg').getAttribute('aria-label')).toContain('faltan 174');
      expect(el.querySelectorAll('app-waterfall-chart table tbody tr').length).toBe(5);
    });

    it('un paso sin dato no dibuja barra y se declara en la tabla', () => {
      render((h) => (h.steps = [...h.steps.slice(0, 2), { id: 'x', label: 'Aún sin estimar', kind: 'delta', value: null }, h.steps[4]]));

      expect(el.querySelectorAll('app-waterfall-chart svg rect[rx="3"]').length).toBe(3);
      expect(el.querySelector('app-waterfall-chart table tbody tr:nth-child(3)')!.textContent).toContain('Sin dato');
      expect(badAttributes(el)).toEqual([]);
    });

    it('vacío: mensaje y sin NaN; teclado navega las barras', () => {
      const hits = Array.from(el.querySelectorAll<SVGElement>('app-waterfall-chart .hit'));

      hits[0].dispatchEvent(new FocusEvent('focus'));
      hits[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
      expect(document.activeElement).toBe(hits[4]);
      render((h) => (h.steps = []));
      expect(q('app-waterfall-chart svg').textContent).toContain('Sin datos para dibujar');
      expect(badAttributes(el)).toEqual([]);
    });
  });

  describe('app-scenario-bars', () => {
    it('dibuja una barra por dato, con leyenda de 4 roles y texturas distintas', () => {
      const chart = q<HTMLElement>('app-scenario-bars');
      const bars = chart.querySelectorAll(".plot svg rect[rx=\"2\"]:not(.hit)");

      expect(bars.length).toBe(6 + 3 + 6 + 2);
      expect(chart.querySelectorAll('.legend li').length).toBe(4);
      expect(chart.querySelectorAll('pattern').length).toBe(2);
      expect(chart.querySelector('svg')!.getAttribute('aria-label')).toContain('Sin medidas 1.320 en 2030');
    });

    it('tabla con «Sin dato» donde falta y navegación por teclado entre períodos', () => {
      const row = el.querySelector('app-scenario-bars table tbody tr:nth-child(4)')!;

      expect(row.textContent).toContain('Sin dato');
      const hits = Array.from(el.querySelectorAll<SVGElement>('app-scenario-bars .hit'));

      hits[0].dispatchEvent(new FocusEvent('focus'));
      hits[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      expect(document.activeElement).toBe(hits[1]);
    });

    it('sin datos o con valores negativos no deja NaN ni alturas negativas', () => {
      render((h) => (h.series = [{ id: 'n', label: 'Neto', tone: 'plan', values: [-5, NaN, 20, null, null, null] }]));
      el.querySelectorAll<SVGRectElement>('app-scenario-bars svg rect[rx="2"]').forEach((r) => expect(Number(r.getAttribute('height'))).toBeGreaterThanOrEqual(0));
      expect(badAttributes(el)).toEqual([]);

      render((h) => (h.series = []));
      expect(q('app-scenario-bars svg').textContent).toContain('Sin datos para dibujar');
      expect(badAttributes(el)).toEqual([]);
    });
  });

  describe('app-progress-ring y app-progress-status', () => {
    it('anillo: arco proporcional, marca de esperado, texto es-CO y estado con forma', () => {
      const ring = q<HTMLElement>('app-progress-ring');
      const arc = ring.querySelector('circle.arc')!;

      expect(arc.getAttribute('stroke-dasharray')).toBe('14.6 100');
      expect(ring.querySelector('line.tick')).not.toBeNull();
      expect(ring.querySelector('svg')!.textContent).toContain('14,6');
      expect(ring.querySelector('svg')!.getAttribute('aria-label')).toBe('Avance del plan: 14,6 %, esperado a hoy 12 %, estado: Vas al ritmo');
      expect(ring.querySelector('app-progress-status svg path')).not.toBeNull();
      expect(ring.textContent).toContain('Vas al ritmo');
      expect(ring.textContent).toContain('Reducción vs. meta');
    });

    it('sin dato: anillo vacío, «—» y sin NaN; fuera de rango se recorta', () => {
      render((h) => (h.ring = null));
      expect(el.querySelector('app-progress-ring circle.arc')).toBeNull();
      expect(q('app-progress-ring svg').textContent).toContain('—');
      expect(badAttributes(el)).toEqual([]);

      render((h) => (h.ring = 250));
      expect(q('app-progress-ring circle.arc').getAttribute('stroke-dasharray')).toBe('100 100');
      expect(q('app-progress-ring svg').textContent).toContain('250');
    });

    it('insignia: cada estado con su etiqueta, y un estado desconocido cae a «Faltan datos»', () => {
      const labels: Record<string, string> = { AHEAD: 'Adelantado', ON_TRACK: 'Vas al ritmo', AT_RISK: 'En riesgo', OFF_TRACK: 'Fuera de ritmo', INSUFFICIENT_DATA: 'Faltan datos', RARO: 'Faltan datos' };

      for (const [status, label] of Object.entries(labels)) {
        render((h) => (h.status = status));
        expect(q<HTMLElement>('app-progress-status').textContent!.trim()).toBe(label);
        expect(q('app-progress-status .chip').getAttribute('data-status')).toBe(status === 'RARO' ? 'INSUFFICIENT_DATA' : status);
      }
    });
  });
});
