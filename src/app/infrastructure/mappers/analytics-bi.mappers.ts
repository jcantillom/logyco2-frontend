import {
  BiCatalog,
  BiCompanyDashboards,
  BiConnectionList,
  BiCreatedToken,
  BiDashboard,
  BiDashboardAdmin,
  BiDataset,
  BiToken,
} from '../../domain/models/analytics-bi';
import {
  BiCatalogDto,
  BiCompanyDashboardsDto,
  BiConnectionListDto,
  BiCreatedTokenDto,
  BiDashboardAdminDto,
  BiDashboardDto,
  BiDatasetDto,
  BiTokenDto,
} from '../dto/analytics-bi.dto';

function toBiDashboard(dto: BiDashboardDto): BiDashboard {
  return { id: dto.id, name: dto.name, description: dto.description, embedUrl: dto.embed_url };
}

export function toBiCompanyDashboards(dto: BiCompanyDashboardsDto): BiCompanyDashboards {
  return { dashboards: dto.dashboards.map(toBiDashboard), lastDataChange: dto.last_data_change };
}

export function toBiDashboardAdmin(dto: BiDashboardAdminDto): BiDashboardAdmin {
  return {
    ...toBiDashboard(dto),
    sortOrder: dto.sort_order,
    isActive: dto.is_active,
    createdAt: dto.created_at,
    updatedAt: dto.updated_at,
    organizations: dto.organizations.map((organization) => ({ id: organization.id, name: organization.name })),
  };
}

export function toBiConnectionList(dto: BiConnectionListDto): BiConnectionList {
  return {
    total: dto.total,
    items: dto.items.map((item) => ({
      id: item.id,
      name: item.name,
      isActive: item.is_active,
      dashboardsCount: item.dashboards_count,
      activeTokens: item.active_tokens,
      lastPullAt: item.last_pull_at,
      status: item.status,
    })),
  };
}

function toBiDataset(dto: BiDatasetDto): BiDataset {
  return {
    key: dto.key,
    name: dto.name,
    description: dto.description,
    rows: dto.rows,
    lastDataChange: dto.last_data_change,
    columns: dto.columns.map((column) => ({ name: column.name, type: column.type, description: column.description })),
  };
}

export function toBiCatalog(dto: BiCatalogDto): BiCatalog {
  return {
    feed: { path: dto.feed.path, baseUrl: dto.feed.base_url, maxPageSize: dto.feed.max_page_size, defaultPageSize: dto.feed.default_page_size, formats: dto.feed.formats },
    lastDataChange: dto.last_data_change,
    datasets: dto.datasets.map(toBiDataset),
  };
}

export function toBiToken(dto: BiTokenDto): BiToken {
  return {
    id: dto.id,
    name: dto.name,
    prefix: dto.prefix,
    createdAt: dto.created_at,
    expiresAt: dto.expires_at,
    lastUsedAt: dto.last_used_at,
    useCount: dto.use_count,
    revokedAt: dto.revoked_at,
    status: dto.status,
    createdByName: dto.created_by_name,
  };
}

export function toBiCreatedToken(dto: BiCreatedTokenDto): BiCreatedToken {
  return { token: toBiToken(dto.token), secret: dto.secret };
}
