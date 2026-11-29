/** «Analítica BI»: tablero de Power BI embebido y feed de datos de la plataforma para Power BI (modelos de dominio, sin forma de transporte). */

/** Un tablero de Power BI que la empresa puede ver (ya asignado y activo; la dirección la valida el servidor y otra vez el cliente). */
export interface BiDashboard {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly embedUrl: string;
}

/** Lo que ve una persona de empresa: solo sus tableros; `lastDataChange` solo si la empresa tiene una conexión de datos con clave vigente. */
export interface BiCompanyDashboards {
  readonly dashboards: readonly BiDashboard[];
  readonly lastDataChange: string | null;
}

export interface BiOrgRef {
  readonly id: string;
  readonly name: string;
}

/** Tablero tal como lo administra la persona super administradora. */
export interface BiDashboardAdmin extends BiDashboard {
  readonly sortOrder: number;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly organizations: readonly BiOrgRef[];
}

export interface BiDashboardDraft {
  readonly name: string;
  readonly description: string | null;
  readonly embedUrl: string;
  readonly isActive: boolean;
}

export type BiConnectionStatus = 'not_connected' | 'token_created' | 'pulling';

/** Una empresa con el estado de su conexión de datos (consola de la plataforma). */
export interface BiConnectionOrg {
  readonly id: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly dashboardsCount: number;
  readonly activeTokens: number;
  readonly lastPullAt: string | null;
  readonly status: BiConnectionStatus;
}

export interface BiConnectionList {
  readonly items: readonly BiConnectionOrg[];
  readonly total: number;
}

export interface BiColumn {
  readonly name: string;
  readonly type: string;
  readonly description: string;
}

export interface BiDataset {
  readonly key: string;
  readonly name: string;
  readonly description: string;
  readonly rows: number;
  readonly lastDataChange: string | null;
  readonly columns: readonly BiColumn[];
}

export interface BiFeedInfo {
  /** Ruta del feed bajo el origen del servidor, p. ej. `/api/bi/v1/feed`. */
  readonly path: string;
  /** Origen público absoluto del servidor si está configurado; `null` = se deduce del origen de la API. */
  readonly baseUrl: string | null;
  readonly maxPageSize: number;
  readonly defaultPageSize: number;
  readonly formats: readonly string[];
}

export interface BiCatalog {
  readonly feed: BiFeedInfo;
  readonly lastDataChange: string | null;
  readonly datasets: readonly BiDataset[];
}

export type BiTokenStatus = 'active' | 'expired' | 'revoked';

export interface BiToken {
  readonly id: string;
  readonly name: string;
  /** `lgc_bi_` + 8 caracteres: lo único del secreto que se conserva para reconocerlo. */
  readonly prefix: string;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly lastUsedAt: string | null;
  readonly useCount: number;
  readonly revokedAt: string | null;
  readonly status: BiTokenStatus;
  readonly createdByName: string | null;
}

/** Respuesta de crear un token: el secreto solo existe aquí, una vez. */
export interface BiCreatedToken {
  readonly token: BiToken;
  readonly secret: string;
}

export interface BiTokenDraft {
  readonly name: string;
  readonly expiresInDays?: number;
}
