import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import {
  BiCatalog,
  BiCompanyDashboards,
  BiConnectionList,
  BiCreatedToken,
  BiDashboardAdmin,
  BiDashboardDraft,
  BiToken,
  BiTokenDraft,
} from '../../domain/models/analytics-bi';
import { AnalyticsBiRepository, PlatformBiRepository } from '../../domain/repositories/analytics-bi.repositories';
import {
  BiCatalogDto,
  BiCompanyDashboardsDto,
  BiConnectionListDto,
  BiCreatedTokenDto,
  BiDashboardAdminDto,
  BiTokenDto,
} from '../dto/analytics-bi.dto';
import { ApiClient } from '../http/api-client';
import {
  toBiCatalog,
  toBiCompanyDashboards,
  toBiConnectionList,
  toBiCreatedToken,
  toBiDashboardAdmin,
  toBiToken,
} from '../mappers/analytics-bi.mappers';

const PLATFORM = '/platform/bi';
const connection = (organizationId: string): string => `${PLATFORM}/organizations/${encodeURIComponent(organizationId)}`;

@Injectable()
export class HttpAnalyticsBiRepository extends AnalyticsBiRepository {
  private readonly api = inject(ApiClient);

  dashboards(organizationId: string): Observable<BiCompanyDashboards> {
    return this.api.get<BiCompanyDashboardsDto>(`/organizations/${encodeURIComponent(organizationId)}/bi/dashboards`).pipe(map(toBiCompanyDashboards));
  }
}

@Injectable()
export class HttpPlatformBiRepository extends PlatformBiRepository {
  private readonly api = inject(ApiClient);

  dashboards(): Observable<readonly BiDashboardAdmin[]> {
    return this.api.get<readonly BiDashboardAdminDto[]>(`${PLATFORM}/dashboards`).pipe(map((items) => items.map(toBiDashboardAdmin)));
  }

  createDashboard(draft: BiDashboardDraft): Observable<BiDashboardAdmin> {
    return this.api.post<BiDashboardAdminDto>(`${PLATFORM}/dashboards`, body(draft)).pipe(map(toBiDashboardAdmin));
  }

  updateDashboard(id: string, patch: Partial<BiDashboardDraft>): Observable<BiDashboardAdmin> {
    return this.api.patch<BiDashboardAdminDto>(`${PLATFORM}/dashboards/${encodeURIComponent(id)}`, body(patch)).pipe(map(toBiDashboardAdmin));
  }

  deleteDashboard(id: string): Observable<void> {
    return this.api.delete(`${PLATFORM}/dashboards/${encodeURIComponent(id)}`);
  }

  assign(id: string, organizationIds: readonly string[]): Observable<BiDashboardAdmin> {
    return this.api.put<BiDashboardAdminDto>(`${PLATFORM}/dashboards/${encodeURIComponent(id)}/organizations`, { organization_ids: organizationIds }).pipe(map(toBiDashboardAdmin));
  }

  reorder(ids: readonly string[]): Observable<readonly BiDashboardAdmin[]> {
    return this.api.put<readonly BiDashboardAdminDto[]>(`${PLATFORM}/dashboards/order`, { ids }).pipe(map((items) => items.map(toBiDashboardAdmin)));
  }

  organizations(query: string): Observable<BiConnectionList> {
    return this.api.get<BiConnectionListDto>(`${PLATFORM}/organizations`, query.trim() ? { q: query.trim() } : undefined).pipe(map(toBiConnectionList));
  }

  catalog(organizationId: string): Observable<BiCatalog> {
    return this.api.get<BiCatalogDto>(`${connection(organizationId)}/datasets`).pipe(map(toBiCatalog));
  }

  tokens(organizationId: string): Observable<readonly BiToken[]> {
    return this.api.get<readonly BiTokenDto[]>(`${connection(organizationId)}/tokens`).pipe(map((items) => items.map(toBiToken)));
  }

  createToken(organizationId: string, draft: BiTokenDraft): Observable<BiCreatedToken> {
    return this.api
      .post<BiCreatedTokenDto>(`${connection(organizationId)}/tokens`, { name: draft.name, ...(draft.expiresInDays === undefined ? {} : { expires_in_days: draft.expiresInDays }) })
      .pipe(map(toBiCreatedToken));
  }

  revokeToken(organizationId: string, tokenId: string): Observable<BiToken> {
    return this.api.deleteData<BiTokenDto>(`${connection(organizationId)}/tokens/${encodeURIComponent(tokenId)}`).pipe(map(toBiToken));
  }
}

/** Cuerpo de crear/editar un tablero (solo las claves presentes: un PATCH no manda lo que no cambia). */
function body(draft: Partial<BiDashboardDraft>): Record<string, unknown> {
  return {
    ...(draft.name === undefined ? {} : { name: draft.name }),
    ...(draft.description === undefined ? {} : { description: draft.description }),
    ...(draft.embedUrl === undefined ? {} : { embed_url: draft.embedUrl }),
    ...(draft.isActive === undefined ? {} : { is_active: draft.isActive }),
  };
}
