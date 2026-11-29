import { ReportRow } from '../../domain/models/reports';
import {
  BAR_MAX, Axis, annotationPlan, areaStrokes, barWidthOf, centerX, chartPoints, chartStats, clampCenter, easeOutCubic, fitLabels, indexAtX, kindFor, labelPlan, niceAxis, plotBox, plotHeight, plotWidth, pointText,
  slotOf, smoothSegment, staggerStep, STAGGER_MAX, tickTarget, tickText, tipPosition, transitionFor, tweenValue, valueY,
} from './reports-chart.model';

const row = (over: Partial<ReportRow> = {}): ReportRow =>
  ({ key: 'k', label: 'mar 2026', start: '', end: '', partial: false, empty: false, groups: null, kgCo2: 1000, tCo2: 1, trips: 6, distanceKm: 500, tripsWithDistance: 6, ...over }) as ReportRow;

describe('reports-chart.model', () => {
  describe('escala y marcas', () => {
    it('el eje parte de 0, termina en un múltiplo del paso y cubre el máximo', () => {
      const axis = niceAxis(1250, 4);

      expect(axis.ticks[0]).toBe(0);
      expect(axis.top).toBeGreaterThanOrEqual(1250);
      expect(axis.ticks[axis.ticks.length - 1]).toBe(axis.top);
      expect(niceAxis(0, 4).top).toBe(1);
      expect(niceAxis(NaN, 4).ticks).toEqual([0, 1]);
    });

    it('las marcas son enteros es-CO con separador de miles, y solo pasan a millones desde 10 M (siempre «2,5 M», nunca «1.2K»)', () => {
      const small = niceAxis(1_250_000, 4);

      expect(small.divisor).toBe(1);
      expect(tickText(1_250_000, small)).toBe('1.250.000');

      const big: Axis = niceAxis(26_000_000, 4);

      expect(big.divisor).toBe(1_000_000);
      expect(big.ticks.map((t) => tickText(t, big))).toEqual(['0 M', '10 M', '20 M', '30 M']);
      expect(big.ticks.map((t) => tickText(t, big)).join()).not.toMatch(/K|k\b/);
    });

    it('cuántas marcas caben crece con el alto: entre 2 y 6', () => {
      expect(tickTarget(50)).toBe(2);
      expect(tickTarget(220)).toBe(5);
      expect(tickTarget(2000)).toBe(6);
    });

    it('la escala vertical mapea 0 a la base y el tope al borde superior, sin salirse', () => {
      const axis = niceAxis(1000, 4);
      const box = plotBox(800, 300, axis);

      expect(valueY(0, axis, box)).toBe(box.top + plotHeight(box));
      expect(valueY(axis.top, axis, box)).toBe(box.top);
      expect(valueY(axis.top * 5, axis, box)).toBe(box.top);
      expect(valueY(-5, axis, box)).toBe(box.top + plotHeight(box));
    });

    it('el margen izquierdo crece con las cifras del eje y el área de dibujo nunca es 0', () => {
      const a = plotBox(800, 300, niceAxis(900, 4));
      const b = plotBox(800, 300, niceAxis(5_000_000, 4));

      expect(b.left).toBeGreaterThan(a.left);
      expect(plotWidth(plotBox(10, 10, niceAxis(1, 2)))).toBe(1);
    });
  });

  describe('forma, franjas y etiquetas', () => {
    it('hasta 40 periodos son barras; con más, área', () => {
      expect(kindFor(1)).toBe('bars');
      expect(kindFor(BAR_MAX)).toBe('bars');
      expect(kindFor(BAR_MAX + 1)).toBe('area');
      expect(kindFor(366)).toBe('area');
    });

    it('un solo periodo ocupa la franja completa y la barra no pasa de 64 px', () => {
      const box = plotBox(800, 300, niceAxis(100, 4));

      expect(slotOf(1, box)).toBe(plotWidth(box));
      expect(barWidthOf(1, box)).toBe(64);
      expect(centerX(0, 1, box)).toBeCloseTo(box.left + plotWidth(box) / 2, 5);
      expect(barWidthOf(366, box)).toBeGreaterThanOrEqual(1);
    });

    it('el puntero cae siempre en un índice válido', () => {
      const box = plotBox(800, 300, niceAxis(100, 4));

      expect(indexAtX(-50, 12, box)).toBe(0);
      expect(indexAtX(5000, 12, box)).toBe(11);
      expect(indexAtX(centerX(4, 12, box), 12, box)).toBe(4);
      expect(indexAtX(10, 0, box)).toBe(-1);
    });

    it('las etiquetas del eje X no se encima: caben todas si hay sitio y, si no, a paso fijo contando desde el último', () => {
      const box = plotBox(900, 300, niceAxis(100, 4));
      const few = Array.from({ length: 12 }, (_, i) => `m${i} 2026`);
      const many = Array.from({ length: 366 }, (_, i) => `día ${i + 1}`);

      expect(labelPlan(few, box)).toEqual(few.map((_, i) => i));

      const plan = labelPlan(many, box);
      const slot = slotOf(366, box);

      expect(plan[plan.length - 1]).toBe(365);
      expect(plan.length).toBeLessThan(40);
      for (let i = 1; i < plan.length; i++) expect((plan[i] - plan[i - 1]) * slot).toBeGreaterThanOrEqual(many[0].length * 7);
      expect(labelPlan([], box)).toEqual([]);
    });
  });

  describe('datos, anotaciones y resumen', () => {
    it('chartPoints deja hueco (null) en el periodo vacío y calcula la participación', () => {
      const pts = chartPoints([row({ kgCo2: 250 }), row({ empty: true, kgCo2: 0, trips: 0, tripsWithDistance: 0 })], 1000);

      expect(pts.map((p) => p.value)).toEqual([250, null]);
      expect(pts[0].sharePct).toBe(25);
      expect(pts[1].sharePct).toBeNull();
      expect(pts[1].distanceKm).toBeNull();
      expect(chartPoints([row()], 0)[0].sharePct).toBeNull();
    });

    it('chartStats: total, promedio de los periodos con dato, pico, mínimo y último', () => {
      const s = chartStats([null, 10, 40, null, 20]);

      expect(s).toEqual({ total: 70, mean: 70 / 3, peak: { index: 2, value: 40 }, min: { index: 1, value: 10 }, last: { index: 4, value: 20 }, withData: 3 });
      expect(chartStats([null, null]).peak).toBeNull();
      expect(chartStats([]).mean).toBeNull();
    });

    it('anotaciones: pico y último; el mínimo solo con 3+ periodos con dato y sin encimarse; un periodo reúne sus rótulos', () => {
      expect(annotationPlan([null, null], 50)).toEqual([]);
      expect(annotationPlan([5], 50)).toEqual([{ index: 0, kinds: ['peak', 'last'] }]);
      expect(annotationPlan([10, 40], 50)).toEqual([{ index: 1, kinds: ['peak', 'last'] }]);
      expect(annotationPlan([30, 5, 40, 20], 100)).toEqual([{ index: 1, kinds: ['min'] }, { index: 2, kinds: ['peak'] }, { index: 3, kinds: ['last'] }]);
      // mínimo pegado al pico (a 10 px): se omite
      expect(annotationPlan([30, 5, 40, 20], 10).some((a) => a.kinds.includes('min'))).toBeFalse();
    });

    it('fitLabels acepta por prioridad y omite el que se encima; clampCenter no sale del área', () => {
      expect(fitLabels([{ x: 100, w: 80 }, { x: 130, w: 80 }, { x: 300, w: 60 }])).toEqual([true, false, true]);
      expect(clampCenter(5, 60, 40, 400)).toBe(70);
      expect(clampCenter(999, 60, 40, 400)).toBe(370);
    });

    it('pointText dice kg CO₂, viajes, km y participación con formato es-CO', () => {
      const [p] = chartPoints([row({ kgCo2: 1234.4, trips: 1, distanceKm: 1500.2 })], 2468.8);

      expect(pointText(p)).toBe('mar 2026: 1.234 kg CO₂, 1 viaje, 1.500 km, 50 % del total');
      expect(pointText(chartPoints([row({ empty: true })], 10)[0])).toBe('mar 2026: sin viajes');
    });
  });

  describe('trazos', () => {
    it('una racha suave pasa por todos los puntos y un punto suelto es solo un «M»', () => {
      const d = smoothSegment([{ x: 0, y: 10 }, { x: 10, y: 0 }, { x: 20, y: 5 }]);

      expect(d.startsWith('M0 10 C')).toBeTrue();
      expect(d.endsWith('20 5')).toBeTrue();
      expect(smoothSegment([{ x: 3, y: 4 }])).toBe('M3 4');
      expect(smoothSegment([])).toBe('');
      expect(d).not.toContain('NaN');
    });

    it('un hueco (null) corta la línea en dos tramos y cada área cierra en la base', () => {
      const s = areaStrokes([{ x: 0, y: 5 }, { x: 10, y: 3 }, null, { x: 30, y: 4 }, { x: 40, y: 2 }], 100);

      expect(s.lines.length).toBe(2);
      expect(s.areas.length).toBe(2);
      expect(s.areas[0].endsWith('L0 100 Z')).toBeTrue();
      expect(areaStrokes([null], 100)).toEqual({ lines: [], areas: [] });
    });
  });

  describe('globo y movimiento', () => {
    it('el globo va junto al puntero y pasa a la izquierda o abajo si no cabe; nunca sale del área', () => {
      const tip = { w: 200, h: 100 };
      const area = { w: 800, h: 300 };

      expect(tipPosition(100, 200, tip, area)).toEqual({ x: 114, y: 86 });
      expect(tipPosition(780, 200, tip, area).x).toBe(566);
      expect(tipPosition(100, 20, tip, area).y).toBe(34);
      const edge = tipPosition(5, 5, { w: 900, h: 400 }, area);

      expect(edge.x).toBe(0);
      expect(edge.y).toBe(0);
    });

    it('la entrada escalonada se apaga con muchos periodos y no pasa de ~320 ms en total', () => {
      expect(staggerStep(1)).toBe(0);
      expect(staggerStep(12)).toBe(27);
      expect(staggerStep(STAGGER_MAX)).toBeGreaterThan(0);
      expect(staggerStep(STAGGER_MAX + 1)).toBe(0);
      expect(staggerStep(366)).toBe(0);
    });

    it('el movimiento: sin él si se pidió reducido; entra la primera vez o al cambiar de forma; se desliza si la forma es la misma', () => {
      const a = { count: 12, granularity: 'month' };

      expect(transitionFor(null, a, true)).toBe('none');
      expect(transitionFor(a, a, true)).toBe('none');
      expect(transitionFor(null, a, false)).toBe('enter');
      expect(transitionFor(a, { count: 12, granularity: 'month' }, false)).toBe('morph');
      expect(transitionFor(a, { count: 4, granularity: 'month' }, false)).toBe('enter');
      expect(transitionFor(a, { count: 12, granularity: 'week' }, false)).toBe('enter');
    });

    it('el conteo animado termina exactamente en el valor final y es monótono', () => {
      expect(tweenValue(0, 1500.25, 1)).toBe(1500.25);
      expect(tweenValue(0, 1500.25, 2)).toBe(1500.25);
      expect(tweenValue(10, 20, 0)).toBe(10);
      expect(tweenValue(0, 100, 0.5)).toBeGreaterThan(50);
      expect(easeOutCubic(-1)).toBe(0);
      expect(easeOutCubic(0.3)).toBeLessThan(easeOutCubic(0.6));
    });
  });
});
