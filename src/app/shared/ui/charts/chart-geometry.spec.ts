import { bandPath, clamp, formatSigned, formatValue, isFiniteNumber, labelIndices, linePath, rovingIndex, scaleLinear, uniqueId } from './chart-geometry';

describe('chart-geometry (funciones puras)', () => {
  it('isFiniteNumber distingue datos de huecos', () => {
    expect([1, 0, -3.5].every(isFiniteNumber)).toBeTrue();
    expect([null, undefined, NaN, Infinity].some(isFiniteNumber)).toBeFalse();
  });

  it('clamp recorta y nunca devuelve NaN', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(clamp(NaN, 2, 3)).toBe(2);
  });

  it('scaleLinear mapea dominio a rango, también invertido, y resiste un dominio degenerado', () => {
    const y = scaleLinear([0, 100], [200, 0]);

    expect(y(0)).toBe(200);
    expect(y(50)).toBe(100);
    expect(y(100)).toBe(0);
    expect(scaleLinear([5, 5], [10, 20])(5)).toBe(15);
    expect(Number.isNaN(scaleLinear([0, 1], [0, 1])(NaN))).toBeFalse();
  });

  it('linePath corta la línea en los huecos (no interpola)', () => {
    const path = linePath([{ x: 0, y: 1 }, { x: 10, y: 2 }, null, { x: 30, y: 3 }, { x: 40, y: NaN }]);

    expect(path).toBe('M0.0 1.0 L10.0 2.0 M30.0 3.0');
    expect(linePath([null, null])).toBe('');
  });

  it('bandPath cierra un polígono por tramo continuo y no cruza huecos', () => {
    const up = [{ x: 0, y: 0 }, { x: 10, y: 1 }, null, { x: 30, y: 2 }, { x: 40, y: 3 }];
    const low = [{ x: 0, y: 5 }, { x: 10, y: 6 }, null, { x: 30, y: 7 }, { x: 40, y: 8 }];
    const d = bandPath(up, low);

    expect(d.match(/M/g)?.length).toBe(2);
    expect(d.match(/Z/g)?.length).toBe(2);
    expect(bandPath([], [])).toBe('');
    expect(d).not.toContain('NaN');
  });

  it('labelIndices siempre incluye primero y último y respeta el máximo', () => {
    expect(labelIndices(0, 5)).toEqual([]);
    expect(labelIndices(3, 10)).toEqual([0, 1, 2]);

    const picked = labelIndices(120, 8);

    expect(picked[0]).toBe(0);
    expect(picked[picked.length - 1]).toBe(119);
    expect(picked.length).toBeLessThanOrEqual(10);
  });

  it('rovingIndex navega con flechas, Inicio y Fin y recorta en los bordes', () => {
    expect(rovingIndex('ArrowRight', 0, 3)).toBe(1);
    expect(rovingIndex('ArrowRight', 2, 3)).toBe(2);
    expect(rovingIndex('ArrowLeft', 0, 3)).toBe(0);
    expect(rovingIndex('Home', 2, 3)).toBe(0);
    expect(rovingIndex('End', 0, 3)).toBe(2);
    expect(rovingIndex('a', 0, 3)).toBeNull();
    expect(rovingIndex('End', 0, 0)).toBeNull();
  });

  it('formatValue y formatSigned usan es-CO y declaran «Sin dato»', () => {
    expect(formatValue(1234.5, 1)).toBe('1.234,5');
    expect(formatValue(null)).toBe('Sin dato');
    expect(formatSigned(-42)).toBe('−42');
    expect(formatSigned(1234)).toBe('+1.234');
    expect(formatSigned(0)).toBe('0');
    expect(formatSigned(-0.001, 1)).toBe('0');
    expect(formatSigned(NaN)).toBe('Sin dato');
  });

  it('uniqueId no se repite', () => {
    expect(uniqueId('a')).not.toBe(uniqueId('a'));
  });
});
