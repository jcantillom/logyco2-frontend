import { biAdminDto, biCatalogDto, biCompanyDto, biConnectionsDto, biCreatedDto, biTokenDto } from '../../../testing/analytics-bi';
import { toBiCatalog, toBiCompanyDashboards, toBiConnectionList, toBiCreatedToken, toBiDashboardAdmin, toBiToken } from './analytics-bi.mappers';

describe('analytics-bi.mappers', () => {
  it('toBiCompanyDashboards entrega solo lo que ve la empresa (sin orden, estado ni empresas)', () => {
    const result = toBiCompanyDashboards(biCompanyDto(undefined, '2026-11-28T15:00:00Z'));

    expect(result.lastDataChange).toBe('2026-11-28T15:00:00Z');
    expect(Object.keys(result.dashboards[0]).sort()).toEqual(['description', 'embedUrl', 'id', 'name']);
  });

  it('toBiDashboardAdmin y toBiConnectionList pasan de snake_case a camelCase', () => {
    const admin = toBiDashboardAdmin(biAdminDto({ sort_order: 2, is_active: false }));

    expect([admin.sortOrder, admin.isActive, admin.organizations.length, admin.createdAt]).toEqual([2, false, 1, '2026-11-20T10:00:00Z']);
    expect(toBiConnectionList(biConnectionsDto()).items.map((i) => [i.status, i.activeTokens, i.dashboardsCount, i.lastPullAt])).toEqual([['pulling', 1, 1, '2026-11-28T15:00:00Z'], ['not_connected', 0, 0, null]]);
  });

  it('toBiCatalog conserva columnas, filas, frescura y datos del feed sin recalcular nada', () => {
    const catalog = toBiCatalog(biCatalogDto());

    expect(catalog.feed).toEqual({ path: '/api/bi/v1/feed', baseUrl: null, maxPageSize: 20000, defaultPageSize: 10000, formats: ['csv', 'json'] });
    expect(catalog.lastDataChange).toBe('2026-11-28T15:15:00Z');
    expect(catalog.datasets.map((d) => [d.key, d.rows, d.lastDataChange, d.columns.length])).toEqual([['viajes', 1234, '2026-11-28T15:15:00Z', 3], ['cobertura', 12, null, 1]]);
    expect(catalog.datasets[0].columns[1]).toEqual({ name: 'kg_co2', type: 'decimal', description: 'Kilogramos de CO₂' });
  });

  it('toBiToken no inventa ningún campo (ni secreto) y toBiCreatedToken trae el secreto una sola vez', () => {
    const token = toBiToken(biTokenDto({ last_used_at: '2026-11-02T00:00:00Z', use_count: 3 }));

    expect(Object.keys(token).sort()).toEqual(['createdAt', 'createdByName', 'expiresAt', 'id', 'lastUsedAt', 'name', 'prefix', 'revokedAt', 'status', 'useCount']);
    expect([token.lastUsedAt, token.useCount, token.status]).toEqual(['2026-11-02T00:00:00Z', 3, 'active']);

    const created = toBiCreatedToken(biCreatedDto());

    expect(created.secret).toContain('lgc_bi_');
    expect(JSON.stringify(created.token)).not.toContain(created.secret);
  });
});
