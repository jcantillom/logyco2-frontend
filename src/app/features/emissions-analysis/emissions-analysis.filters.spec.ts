import { convertToParamMap } from '@angular/router';
import { canonicalParams, parseAnalysisUrl, rawParams, sameParams, toAnalysisUrl } from './emissions-analysis.filters';

const parse = (q: Record<string, string>): ReturnType<typeof parseAnalysisUrl> => parseAnalysisUrl(convertToParamMap(q));

describe('emissions-analysis filters (URL)', () => {
  it('sin parámetros: valores por defecto (periodo por defecto, comparación anterior, ruta)', () => {
    expect(parse({})).toEqual({ period: { kind: 'default' }, fuel: null, configuration: null, compare: 'previous', compareFrom: '', compareTo: '', by: 'route' });
  });

  it('lee periodo, combustible, configuración, comparación y dimensión válidos', () => {
    expect(parse({ from: '2025-01-01', to: '2025-03-31', fuel: 'DIESEL_B2', config: 'C3S3', compare: 'year_ago', by: 'fuel' })).toEqual({
      period: { kind: 'range', from: '2025-01-01', to: '2025-03-31' },
      fuel: 'DIESEL_B2',
      configuration: 'C3S3',
      compare: 'year_ago',
      compareFrom: '',
      compareTo: '',
      by: 'fuel',
    });
    expect(parse({ period: 'all' }).period).toEqual({ kind: 'all' });
    expect(parse({ compare: 'custom', cfrom: '2024-01-01', cto: '2024-03-31' })).toEqual(jasmine.objectContaining({ compare: 'custom', compareFrom: '2024-01-01', compareTo: '2024-03-31' }));
  });

  it('lo desconocido o inválido cae al valor por defecto', () => {
    const s = parse({ from: '2025-03-31', to: '2025-01-01', fuel: 'diesel b2', config: '<x>', compare: 'raro', by: 'vehiculo' });

    expect(s).toEqual({ period: { kind: 'default' }, fuel: null, configuration: null, compare: 'previous', compareFrom: '', compareTo: '', by: 'route' });
    expect(parse({ from: '2025-01-01' }).period).toEqual({ kind: 'default' });
    expect(parse({ from: '1999-01-01', to: '2025-01-01' }).period).toEqual({ kind: 'default' });
    expect(parse({ from: '2025-02-30', to: '2025-03-01' }).period).toEqual({ kind: 'default' });
  });

  it('«personalizado» sin dos fechas válidas vuelve a «periodo anterior»', () => {
    expect(parse({ compare: 'custom' }).compare).toBe('previous');
    expect(parse({ compare: 'custom', cfrom: '2024-05-01', cto: '2024-01-01' })).toEqual(jasmine.objectContaining({ compare: 'previous', compareFrom: '', compareTo: '' }));
    // Las fechas de comparación se ignoran con otro modo.
    expect(parse({ compare: 'none', cfrom: '2024-01-01', cto: '2024-03-31' })).toEqual(jasmine.objectContaining({ compare: 'none', compareFrom: '', compareTo: '' }));
  });

  it('escribe solo lo que se aparta del valor por defecto y viene de ida y vuelta', () => {
    const defaults = toAnalysisUrl(parse({}));

    expect(Object.values(defaults).every((v) => v === null)).toBeTrue();

    const q = { from: '2025-01-01', to: '2025-03-31', fuel: 'NATURAL_GAS', config: 'C2', compare: 'custom', cfrom: '2024-01-01', cto: '2024-03-31', by: 'configuration' };

    expect(sameParams(toAnalysisUrl(parse(q)), q)).toBeTrue();
    expect(toAnalysisUrl(parse({ period: 'all' }))['period']).toBe('all');
  });

  it('canonicalParams limpia lo inválido y rawParams lo conserva tal cual para detectar que hay que reescribir', () => {
    const p = convertToParamMap({ fuel: 'x y', compare: 'raro' });

    expect(canonicalParams(p)['fuel']).toBeNull();
    expect(rawParams(p)['fuel']).toBe('x y');
    expect(sameParams(rawParams(p), canonicalParams(p))).toBeFalse();
  });

  it('sameParams ignora el orden y trata null y ausente como iguales', () => {
    expect(sameParams({ a: '1', b: null }, { a: '1' })).toBeTrue();
    expect(sameParams({ a: '1' }, { a: '2' })).toBeFalse();
  });
});
