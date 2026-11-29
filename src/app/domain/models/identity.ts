export interface RoleRef {
  readonly code: string;
  readonly name: string;
}

export interface OrganizationRef {
  readonly id: string;
  readonly name: string;
  /** Huella corta del logo (`null` si no tiene); solo la entregan las consultas de usuarios. Ausente = no se sabe. */
  readonly logoVersion?: string | null;
}

export interface Membership {
  readonly membershipId: string;
  readonly organization: OrganizationRef;
  readonly roles: readonly RoleRef[];
}

export interface CurrentUser {
  readonly id: string;
  readonly fullName: string;
  readonly email: string;
  readonly isActive: boolean;
  readonly globalRoles: readonly RoleRef[];
  readonly memberships: readonly Membership[];
  /** Caducidad de la sesión (ISO 8601 UTC, el `exp` del token); la informa `GET /auth/me`. Ausente = no se sabe. */
  readonly sessionExpiresAt?: string | null;
  /** El backend puede renovar la sesión (hay refresh token): la sesión no termina al caducar el token. Ausente = no. */
  readonly sessionRefreshable?: boolean;
}

/** Resultado de renovar la sesión: solo la nueva caducidad (los tokens viajan en cookies HttpOnly). */
export interface RefreshedSession {
  /** ISO 8601 UTC. */
  readonly expiresAt: string;
}

export interface LoginCredentials {
  readonly email: string;
  readonly password: string;
}

/** Códigos de permiso del catálogo RBAC del backend (`src/apps/rbac/permissions.py`). */
export const PERMISSION_CODES = [
  'organizations:read',
  'organizations:manage',
  'relationships:manage',
  'memberships:read',
  'memberships:manage',
  'users:read',
  'catalogs:manage',
  'imports:create',
  'vehicles:read',
  'vehicles:manage',
  'indicators:read',
  'reports:read',
  'reports:download',
  'sector_reports:read',
  'bi:read',
  'bi:manage',
  'reduction_plans:read',
  'reduction_plans:manage',
  'reduction_plans:approve',
] as const;

export type PermissionCode = (typeof PERMISSION_CODES)[number];
