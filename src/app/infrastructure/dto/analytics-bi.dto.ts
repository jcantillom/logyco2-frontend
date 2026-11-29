export interface BiDashboardDto {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly embed_url: string;
}

export interface BiCompanyDashboardsDto {
  readonly dashboards: readonly BiDashboardDto[];
  readonly last_data_change: string | null;
}

export interface BiDashboardAdminDto extends BiDashboardDto {
  readonly sort_order: number;
  readonly is_active: boolean;
  readonly created_at: string;
  readonly updated_at: string;
  readonly organizations: readonly { readonly id: string; readonly name: string }[];
}

export interface BiConnectionListDto {
  readonly items: readonly {
    readonly id: string;
    readonly name: string;
    readonly is_active: boolean;
    readonly dashboards_count: number;
    readonly active_tokens: number;
    readonly last_pull_at: string | null;
    readonly status: 'not_connected' | 'token_created' | 'pulling';
  }[];
  readonly total: number;
}

export interface BiColumnDto {
  readonly name: string;
  readonly type: string;
  readonly description: string;
}

export interface BiDatasetDto {
  readonly key: string;
  readonly name: string;
  readonly description: string;
  readonly rows: number;
  readonly last_data_change: string | null;
  readonly columns: readonly BiColumnDto[];
}

export interface BiCatalogDto {
  readonly feed: {
    readonly path: string;
    readonly base_url: string | null;
    readonly max_page_size: number;
    readonly default_page_size: number;
    readonly formats: readonly string[];
  };
  readonly last_data_change: string | null;
  readonly datasets: readonly BiDatasetDto[];
}

export interface BiTokenDto {
  readonly id: string;
  readonly name: string;
  readonly prefix: string;
  readonly created_at: string;
  readonly expires_at: string;
  readonly last_used_at: string | null;
  readonly use_count: number;
  readonly revoked_at: string | null;
  readonly status: 'active' | 'expired' | 'revoked';
  readonly created_by_name: string | null;
}

export interface BiCreatedTokenDto {
  readonly token: BiTokenDto;
  readonly secret: string;
}
