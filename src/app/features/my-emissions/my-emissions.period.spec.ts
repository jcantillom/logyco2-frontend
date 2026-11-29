import { presetRange, validCustomRange } from './my-emissions.period';

describe('presetRange', () => {
  const now = new Date(2026, 10, 28); // 28 nov 2026 (hora local)

  it('año actual y año anterior son años calendario completos', () => {
    expect(presetRange('year', now)).toEqual({ from: '2026-01-01', to: '2026-12-31' });
    expect(presetRange('previous-year', now)).toEqual({ from: '2025-01-01', to: '2025-12-31' });
  });

  it('trimestre actual: el trimestre calendario que contiene la fecha', () => {
    expect(presetRange('quarter', now)).toEqual({ from: '2026-10-01', to: '2026-12-31' });
    expect(presetRange('quarter', new Date(2026, 1, 10))).toEqual({ from: '2026-01-01', to: '2026-03-31' });
    expect(presetRange('quarter', new Date(2026, 5, 30))).toEqual({ from: '2026-04-01', to: '2026-06-30' });
  });

  it('mes actual: del primero al último día, también en febrero bisiesto', () => {
    expect(presetRange('month', now)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(presetRange('month', new Date(2028, 1, 5))).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });

  it('«todo el historial» no tiene rango', () => {
    expect(presetRange('all', now)).toBe('ALL');
  });
});

describe('validCustomRange', () => {
  it('acepta dos fechas reales con la inicial no posterior a la final', () => {
    expect(validCustomRange('2026-01-01', '2026-01-01')).toBeTrue();
    expect(validCustomRange('2026-01-01', '2026-03-31')).toBeTrue();
  });

  it('rechaza vacías, al revés, inexistentes y fuera de lo que acepta el servidor', () => {
    expect(validCustomRange('', '2026-03-31')).toBeFalse();
    expect(validCustomRange('2026-04-01', '2026-03-31')).toBeFalse();
    expect(validCustomRange('2026-02-30', '2026-03-31')).toBeFalse();
    expect(validCustomRange('1999-12-31', '2026-03-31')).toBeFalse();
    expect(validCustomRange('2026-01-01', '2101-01-01')).toBeFalse();
  });
});
