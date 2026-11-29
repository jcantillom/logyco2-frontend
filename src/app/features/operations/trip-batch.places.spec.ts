import { ManualPlace } from '../../domain/models/manual-trips';
import { matchPlace } from './trip-batch.places';

const place = (code: string, label: string): ManualPlace => ({ code, label });
const CALI = place('76001', 'Cali, Valle del Cauca');
const SANTA_ROSA_R = place('66682', 'Santa Rosa de Cabal, Risaralda');
const SANTA_ROSA_C = place('19701', 'Santa Rosa, Cauca');
const SANTA_ROSA_B = place('13683', 'Santa Rosa, Bolívar');

describe('matchPlace', () => {
  it('«Bogotá» es el municipio «Bogotá D.C.»: la designación D.C. no cuenta como diferencia', () => {
    expect(matchPlace('Bogotá', [place('11001', 'Bogotá D.C., Bogotá D.C.')])).toEqual({ kind: 'resolved', place: place('11001', 'Bogotá D.C., Bogotá D.C.') });
    expect(matchPlace('bogota dc', [place('11001', 'Bogotá D.C., Bogotá D.C.')]).kind).toBe('ambiguous');
  });

  it('un nombre exacto único se toma, sin tildes ni mayúsculas', () => {
    expect(matchPlace('CALI', [CALI])).toEqual({ kind: 'resolved', place: CALI });
    expect(matchPlace('  cali ', [CALI, place('76130', 'Candelaria, Valle del Cauca')])).toEqual({ kind: 'resolved', place: CALI });
    expect(matchPlace('medellin', [place('05001', 'Medellín, Antioquia')]).kind).toBe('resolved');
  });

  it('«Municipio, Departamento» exacto resuelve aunque el nombre se repita', () => {
    expect(matchPlace('santa rosa, cauca', [SANTA_ROSA_C, SANTA_ROSA_B, SANTA_ROSA_R])).toEqual({ kind: 'resolved', place: SANTA_ROSA_C });
  });

  it('si varios municipios se llaman igual, no se adivina: se devuelven los homónimos', () => {
    const match = matchPlace('Santa Rosa', [SANTA_ROSA_R, SANTA_ROSA_C, SANTA_ROSA_B]);

    expect(match).toEqual({ kind: 'ambiguous', options: [SANTA_ROSA_C, SANTA_ROSA_B] });
  });

  it('si solo hay parecidos, tampoco se adivina: se ofrecen todos', () => {
    expect(matchPlace('Sant', [SANTA_ROSA_R, SANTA_ROSA_C])).toEqual({ kind: 'ambiguous', options: [SANTA_ROSA_R, SANTA_ROSA_C] });
  });

  it('un único parecido que no es exacto tampoco se toma solo', () => {
    expect(matchPlace('Cal', [CALI])).toEqual({ kind: 'ambiguous', options: [CALI] });
  });

  it('sin texto o sin resultados no hay municipio', () => {
    expect(matchPlace('', [CALI])).toEqual({ kind: 'none' });
    expect(matchPlace('Atlantis', [])).toEqual({ kind: 'none' });
  });
});
