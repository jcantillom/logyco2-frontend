import { BiCatalogDto, BiCompanyDashboardsDto, BiConnectionListDto, BiCreatedTokenDto, BiDashboardAdminDto, BiDashboardDto, BiTokenDto } from '../app/infrastructure/dto/analytics-bi.dto';
import { ORG_ENVIA } from './builders';

/** URL de los tableros de la empresa de pruebas (rutas de la empresa). */
export const BI_URL = `http://api.test/api/v1/organizations/${ORG_ENVIA.id}/bi`;
/** Rutas de la consola de la plataforma (solo super administradores). */
export const PLATFORM_BI_URL = 'http://api.test/api/v1/platform/bi';

/** URL de ejemplo de un informe publicado en la web: SIEMPRE ficticia. */
export const FAKE_REPORT_URL = 'https://app.powerbi.com/view?r=FAKE-1';

export function biTokenDto(overrides: Partial<BiTokenDto> = {}): BiTokenDto {
  return {
    id: 'tok-1', name: 'Tablero comercial', prefix: 'lgc_bi_AbCdEfGh', created_at: '2026-11-01T10:00:00Z', expires_at: '2027-11-01T10:00:00Z', last_used_at: null, use_count: 0,
    revoked_at: null, status: 'active', created_by_name: 'Ana Pérez', ...overrides,
  };
}

export function biCreatedDto(overrides: Partial<BiTokenDto> = {}): BiCreatedTokenDto {
  return { token: biTokenDto(overrides), secret: 'lgc_bi_SECRETO-DE-PRUEBA-NO-REAL' };
}

export function biCatalogDto(): BiCatalogDto {
  return {
    feed: { path: '/api/bi/v1/feed', base_url: null, max_page_size: 20000, default_page_size: 10000, formats: ['csv', 'json'] },
    last_data_change: '2026-11-28T15:15:00Z',
    datasets: [
      {
        key: 'viajes', name: 'Viajes', description: 'Cada viaje calculado o pendiente', rows: 1234, last_data_change: '2026-11-28T15:15:00Z',
        columns: [
          { name: 'fecha', type: 'date', description: 'Fecha del viaje' },
          { name: 'kg_co2', type: 'decimal', description: 'Kilogramos de CO₂' },
          { name: 'placa', type: 'text', description: 'Placa del vehículo' },
        ],
      },
      { key: 'cobertura', name: 'Cobertura', description: 'Cobertura mensual', rows: 12, last_data_change: null, columns: [{ name: 'mes', type: 'text', description: 'Mes' }] },
    ],
  };
}

export function biDashboardDto(overrides: Partial<BiDashboardDto> = {}): BiDashboardDto {
  return { id: 'dash-1', name: 'Tablero comercial', description: 'Rutas y combustibles', embed_url: FAKE_REPORT_URL, ...overrides };
}

export function biCompanyDto(dashboards: readonly BiDashboardDto[] = [biDashboardDto()], lastDataChange: string | null = null): BiCompanyDashboardsDto {
  return { dashboards, last_data_change: lastDataChange };
}

export function biAdminDto(overrides: Partial<BiDashboardAdminDto> = {}): BiDashboardAdminDto {
  return {
    ...biDashboardDto(), sort_order: 0, is_active: true, created_at: '2026-11-20T10:00:00Z', updated_at: '2026-11-20T10:00:00Z', organizations: [{ id: ORG_ENVIA.id, name: ORG_ENVIA.name }], ...overrides,
  };
}

export function biConnectionsDto(): BiConnectionListDto {
  return {
    total: 2,
    items: [
      { id: ORG_ENVIA.id, name: ORG_ENVIA.name, is_active: true, dashboards_count: 1, active_tokens: 1, last_pull_at: '2026-11-28T15:00:00Z', status: 'pulling' },
      { id: 'org-2', name: 'Otra empresa', is_active: true, dashboards_count: 0, active_tokens: 0, last_pull_at: null, status: 'not_connected' },
    ],
  };
}
