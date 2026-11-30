import { toScopeBreakdown } from './scope.mappers';

describe('toScopeBreakdown', () => {
  it('maps the three buckets keeping kg, trips and pct', () => {
    expect(
      toScopeBreakdown({
        scope_1: { kg_co2: 100.4567, trips: 2, pct: 27.8 },
        scope_3_cat4: { kg_co2: 260.7502, trips: 3, pct: 72.2 },
        unclassified: { kg_co2: 0, trips: 0, pct: 0 },
      }),
    ).toEqual({
      scope1: { kgCo2: 100.4567, trips: 2, pct: 27.8 },
      scope3Cat4: { kgCo2: 260.7502, trips: 3, pct: 72.2 },
      unclassified: { kgCo2: 0, trips: 0, pct: 0 },
    });
  });

  it('keeps a null pct (period without kg) instead of inventing 0', () => {
    const none = { kg_co2: 0, trips: 0, pct: null };

    expect(toScopeBreakdown({ scope_1: none, scope_3_cat4: none, unclassified: none })?.scope1.pct).toBeNull();
  });

  it('returns null when the server does not send the block or sends it incomplete', () => {
    expect(toScopeBreakdown(undefined)).toBeNull();
    expect(toScopeBreakdown(null)).toBeNull();
    expect(toScopeBreakdown({ scope_1: { kg_co2: 1, trips: 1, pct: 100 } } as never)).toBeNull();
  });
});
