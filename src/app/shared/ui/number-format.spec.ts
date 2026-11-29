import { formatCount, formatDecimal } from './number-format';

describe('number-format (es-CO)', () => {
  it('agrupa miles también en cuatro cifras', () => {
    expect(formatCount(1926)).toBe('1.926');
    expect(formatCount(193)).toBe('193');
    expect(formatCount(0)).toBe('0');
    expect(formatCount(63433)).toBe('63.433');
    expect(formatCount(2500000)).toBe('2.500.000');
  });

  it('no deja decimales en un conteo', () => {
    expect(formatCount(1926.4)).toBe('1.926');
  });

  it('formatea decimales con coma y hasta N cifras', () => {
    expect(formatDecimal(6.9)).toBe('6,9');
    expect(formatDecimal(6.912345)).toBe('6,91');
    expect(formatDecimal(6.912345, 4)).toBe('6,9123');
    expect(formatDecimal(1234.5)).toBe('1.234,5');
    expect(formatDecimal(7)).toBe('7');
  });
});
