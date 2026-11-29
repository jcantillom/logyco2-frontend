import { Lever, PathwayReference, ReferenceSource } from '../../domain/models/reduction';
import { clampPage, collectSources, isTemplate, leverGroups, licenceBadge, locationText, pageCount, pageSlice, pathwayValue, referenceRange, safeUrl } from './reduction-methodology.view';

const source = (overrides: Partial<ReferenceSource> = {}): ReferenceSource => ({ code: 'ICCT', institution: 'ICCT', title: 'Eco-driving', shortName: 'ICCT 2021', publicationYear: 2021, documentUrl: 'https://example.org/a.pdf', licenceVerified: true, ...overrides });
const lever = (code: string, category: Lever['category'], refs: Lever['references'] = []): Lever => ({ code, category, name: code, description: null, formulaType: 'PCT_OF_SCOPE', computable: true, inputFields: [], references: refs });
const ref = (src: ReferenceSource | null, short: string | null = null): Lever['references'][number] => ({ id: 'r', metric: 'M', low: null, typical: 5, high: null, unit: '%', scopeText: null, caveats: null, sourceShortName: short, referenceYear: 2021, source: src });
const pathway = (overrides: Partial<PathwayReference> = {}): PathwayReference => ({
  id: 'p', code: 'C', label: 'L', kind: 'LINEAR_ANNUAL_PCT', value: 4.2, unit: '%/año', baseYear: null, targetYear: null, appliesTo: 'ABSOLUTE', scopeText: null, caveats: null, sourceShortName: null, ...overrides,
});

describe('Metodología: lógica pura', () => {
  it('agrupa las palancas por categoría en el orden del módulo y omite las categorías vacías', () => {
    const groups = leverGroups([lever('a', 'FLEET'), lever('b', 'EFFICIENCY'), lever('c', 'FLEET')]);

    expect(groups.map((g) => [g.category, g.label, g.levers.length])).toEqual([['EFFICIENCY', 'Eficiencia', 1], ['FLEET', 'Flota', 2]]);
    expect(leverGroups([])).toEqual([]);
  });

  it('el rango de referencia dice típico y límites con es-CO; sin valores no inventa nada', () => {
    expect(referenceRange({ low: 3.5, typical: 5, high: 30, unit: '%' })).toBe('5 % típico (de 3,5 a 30 %)');
    expect(referenceRange({ low: 3.5, typical: 5, high: null, unit: '%' })).toBe('5 % típico (desde 3,5 %)');
    expect(referenceRange({ low: null, typical: null, high: 12, unit: '%' })).toBe('hasta 12 %');
    expect(referenceRange({ low: 2, typical: null, high: 4, unit: '%' })).toBe('de 2 a 4 %');
    expect(referenceRange({ low: null, typical: null, high: null, unit: '%' })).toBeNull();
  });

  it('solo enlaza a direcciones http(s)', () => {
    expect(safeUrl('https://example.org/a.pdf')).toBe('https://example.org/a.pdf');
    expect(safeUrl('http://example.org')).toBe('http://example.org/');
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'ftp://x', 'no es una url', '', null, undefined]) expect(safeUrl(bad)).withContext(String(bad)).toBeNull();
  });

  it('la ubicación en el documento une tabla y página', () => {
    expect(locationText({ tableRef: 'Tabla 1', pageRef: '12' })).toBe('Tabla 1 · p. 12');
    expect(locationText({ tableRef: null, pageRef: '3' })).toBe('p. 3');
    expect(locationText({})).toBeNull();
  });

  it('reúne las fuentes de palancas y trayectorias sin repetir, cuenta sus usos y las ordena por nombre', () => {
    const sbti = source({ code: 'SBTI', shortName: 'SBTi V1.3', licenceVerified: false, documentUrl: 'javascript:x' });
    const sources = collectSources([lever('a', 'EFFICIENCY', [ref(source()), ref(source())]), lever('b', 'FLEET', [ref(null, 'Sin objeto')])], [pathway({ source: sbti }), pathway({ source: sbti })]);

    expect(sources.map((s) => [s.name, s.uses, s.licenceVerified, s.url])).toEqual([
      ['ICCT 2021', 2, true, 'https://example.org/a.pdf'],
      ['SBTi V1.3', 2, false, null],
      ['Sin objeto', 1, null, null],
    ]);
  });

  it('sin referencias no hay fuentes', () => {
    expect(collectSources([lever('a', 'OTHER')], [])).toEqual([]);
  });

  it('la verificación se dice con texto: verificada, por confirmar o sin dato', () => {
    expect([true, false, null].map((v) => licenceBadge(v).text)).toEqual(['Licencia verificada', 'Licencia por confirmar', 'Sin dato de licencia']);
  });

  it('una trayectoria de contexto nacional no es plantilla; el valor sale tal cual del servidor', () => {
    expect(isTemplate(pathway())).toBeTrue();
    expect(isTemplate(pathway({ kind: 'CONTEXT_NATIONAL' }))).toBeFalse();
    expect(pathwayValue(pathway())).toBe('4,2 %/año');
    expect(pathwayValue(pathway({ value: 51, unit: '%', targetYear: 2030 }))).toBe('51 % al 2030');
  });

  it('las páginas nunca salen del rango', () => {
    const items = Array.from({ length: 11 }, (_, i) => i);

    expect(pageCount(11, 5)).toBe(3);
    expect(pageCount(0, 5)).toBe(1);
    expect(clampPage(9, 11, 5)).toBe(2);
    expect(clampPage(-2, 11, 5)).toBe(0);
    expect(pageSlice(items, 2, 5)).toEqual([10]);
    expect(pageSlice(items, 99, 5)).toEqual([10]);
  });
});
