import { DualDatum, layoutDualAxis, niceAxis, tickText } from './dual-axis-chart.model';

const d = (label: string, kg: number, km: number | null, partial = false): DualDatum => ({ label, kg, km, partial });

describe('dual-axis-chart model', () => {
  describe('niceAxis', () => {
    it('el tope cubre el pico con pasos redondos y 4 divisiones exactas', () => {
      for (const peak of [1, 7, 130, 1197.8, 1.2e6, 0.37]) {
        const { step, top } = niceAxis(peak);

        expect(top).toBeCloseTo(step * 4, 9);
        expect(top).toBeGreaterThanOrEqual(peak);
      }

      expect(niceAxis(1197.8)).toEqual({ step: 300, top: 1200 });
    });

    it('sin pico (0, NaN, negativo) el tope es 4 (paso 1): nunca NaN', () => {
      for (const peak of [0, Number.NaN, -5]) expect(niceAxis(peak)).toEqual({ step: 1, top: 4 });
    });
  });

  describe('tickText', () => {
    it('enteros con miles es-CO; pasos menores de 1 con los decimales justos', () => {
      expect(tickText(1200, 300)).toBe('1.200');
      expect(tickText(0.5, 0.25)).toBe('0,50');
      expect(tickText(0.25, 0.25)).toBe('0,25');
      expect(tickText(2, 0.5)).toBe('2,0');
    });
  });

  describe('layoutDualAxis', () => {
    const base = { points: [d('ene', 1102400, 900000), d('feb', 1148700, 950000), d('mar', 1197800, 1000000)], comparison: null };

    it('una barra por mes, dentro del área de dibujo y con la altura proporcional a los kg', () => {
      const l = layoutDualAxis(base, 600, 180);

      expect(l.bars.length).toBe(3);
      for (const b of l.bars) {
        expect(b.x).toBeGreaterThanOrEqual(l.plot.left);
        expect(b.x + b.width).toBeLessThanOrEqual(l.plot.right);
        expect(b.y + b.height).toBeCloseTo(l.plot.bottom, 6);
      }

      expect(l.bars[2].height).toBeGreaterThan(l.bars[0].height);
      expect(l.leftTicks.map((t) => t.label)).toEqual(['0', '300', '600', '900', '1.200']);
      expect(l.rightTicks.length).toBe(5);
      expect(l.hasDistance).toBeTrue();
      expect(l.empty).toBeFalse();
    });

    it('la línea de distancia pasa por el centro de cada barra', () => {
      const l = layoutDualAxis(base, 600, 180);

      expect(l.dots.map((p) => Math.round(p.x))).toEqual(l.bars.map((b) => Math.round(b.cx)));
      expect(l.line.startsWith('M')).toBeTrue();
    });

    it('un mes sin distancia corta la línea (no cae a 0) y sin ninguna distancia no hay eje derecho', () => {
      const gap = layoutDualAxis({ points: [d('a', 10, 100), d('b', 10, null), d('c', 10, 100)], comparison: null }, 600, 180);

      expect(gap.dots.map((p) => p.index)).toEqual([0, 2]);
      expect(gap.line.match(/M/g)?.length).toBe(2);

      const none = layoutDualAxis({ points: [d('a', 10, null)], comparison: null }, 600, 180);

      expect(none.hasDistance).toBeFalse();
      expect(none.line).toBe('');
    });

    it('con comparación cada mes lleva una barra fantasma a su izquierda y el eje cubre también su pico', () => {
      const l = layoutDualAxis({ points: [d('a', 1000000, 1), d('b', 1000000, 1)], comparison: [d('a', 3900000, null), d('b', 500000, null)] }, 600, 180);

      expect(l.bars.every((b) => b.ghost !== null)).toBeTrue();
      expect(l.bars[0].ghost!.x + l.bars[0].ghost!.width).toBeLessThan(l.bars[0].x);
      expect(l.leftTicks.at(-1)!.value).toBeGreaterThanOrEqual(3900);
    });

    it('sin meses queda vacío y un lienzo diminuto no produce NaN', () => {
      expect(layoutDualAxis({ points: [], comparison: null }, 600, 180).empty).toBeTrue();

      const tiny = layoutDualAxis(base, 10, 10);

      expect(tiny.bars.every((b) => Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.height))).toBeTrue();
    });

    it('con muchos meses se rotula uno de cada varios y no se escriben valores sobre las barras', () => {
      const many = Array.from({ length: 24 }, (_, i) => d(`m${i}`, 1000 + i, 10));
      const l = layoutDualAxis({ points: many, comparison: null }, 600, 180);

      expect(l.labelEvery).toBeGreaterThan(1);
      expect(l.bars.every((b) => b.valueText === null)).toBeTrue();
    });
  });
});
