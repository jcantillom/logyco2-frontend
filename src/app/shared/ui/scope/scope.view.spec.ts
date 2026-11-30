import { buildScope, unclassifiedOnlyDto } from '../../../../testing/scope';
import { toScopeBreakdown } from '../../../infrastructure/mappers/scope.mappers';
import { hasScopeKg, hasUnclassified, scopeCellText, scopePctText, scopeRows, scopeSummary } from './scope.view';

describe('scope.view', () => {
  it('returns the three rows in fixed order with kg, trips and the server pct', () => {
    const rows = scopeRows(buildScope());

    expect(rows.map((r) => r.scope)).toEqual(['SCOPE_1', 'SCOPE_3_CAT4', 'UNCLASSIFIED']);
    expect(rows.map((r) => r.label)).toEqual(['Alcance 1', 'Alcance 3 · categoría 4', 'Sin clasificar']);
    expect(rows.map((r) => r.pctText)).toEqual(['20,0 %', '40,0 %', '40,0 %']);
    expect(rows.map((r) => r.tripsText)).toEqual(['2 viajes', '4 viajes', '4 viajes']);
    expect(rows[1].kgText).toBe('2.100');
  });

  it('the displayed percentages add up to 100.0 (they are the server values, not recomputed)', () => {
    const total = scopeRows(buildScope()).reduce((sum, r) => sum + (r.pct ?? 0), 0);

    expect(Math.round(total * 10) / 10).toBe(100);
  });

  it('uses only theme tokens for colors (no hex, no rgb)', () => {
    for (const r of scopeRows(buildScope())) expect(r.color).toMatch(/^(var\(--c-[a-z0-9-]+\)|color-mix\(.*var\(--c-.*\))$/);
  });

  it('says 1 viaje in singular', () => {
    expect(scopeRows(buildScope({ scope_1: { kg_co2: 10, trips: 1, pct: 100 } }))[0].tripsText).toBe('1 viaje');
  });

  it('flags unclassified only when there are kg or trips without ownership', () => {
    expect(hasUnclassified(buildScope())).toBeTrue();
    expect(hasUnclassified(buildScope({ unclassified: { kg_co2: 0, trips: 0, pct: 0 } }))).toBeFalse();
    expect(hasUnclassified(null)).toBeFalse();
  });

  it('summarises only the scopes that have kg and never invents a share when there are no kg', () => {
    expect(scopeSummary(buildScope())).toBe('Alcance 1 20,0 %, Alcance 3 · categoría 4 40,0 %, Sin clasificar 40,0 %');
    expect(scopeSummary(toScopeBreakdown(unclassifiedOnlyDto())!)).toBe('Sin clasificar 100,0 %');

    const empty = { kg_co2: 0, trips: 0, pct: null };
    const none = toScopeBreakdown({ scope_1: empty, scope_3_cat4: empty, unclassified: empty })!;

    expect(scopeSummary(none)).toBe('Sin emisiones por alcance');
    expect(hasScopeKg(none)).toBeFalse();
    expect(scopeCellText(none)).toBe('—');
    expect(scopePctText(null)).toBe('—');
  });

  it('cell text joins the scopes with kg using short labels', () => {
    expect(scopeCellText(buildScope())).toBe('Alcance 1 20,0 % · Alcance 3 40,0 % · Sin clasificar 40,0 %');
  });
});
