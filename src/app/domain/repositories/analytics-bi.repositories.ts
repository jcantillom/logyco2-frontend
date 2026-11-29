import { Observable } from 'rxjs';
import {
  BiCatalog,
  BiCompanyDashboards,
  BiConnectionList,
  BiCreatedToken,
  BiDashboardAdmin,
  BiDashboardDraft,
  BiToken,
  BiTokenDraft,
} from '../models/analytics-bi';

/** Puerto de «Analítica BI» para la empresa: solo los tableros activos asignados a su empresa. */
export abstract class AnalyticsBiRepository {
  abstract dashboards(organizationId: string): Observable<BiCompanyDashboards>;
}

/** Puerto de la consola de la plataforma (solo super administradores): tableros, asignación a empresas y conexión de datos por empresa. */
export abstract class PlatformBiRepository {
  abstract dashboards(): Observable<readonly BiDashboardAdmin[]>;
  abstract createDashboard(draft: BiDashboardDraft): Observable<BiDashboardAdmin>;
  abstract updateDashboard(id: string, patch: Partial<BiDashboardDraft>): Observable<BiDashboardAdmin>;
  abstract deleteDashboard(id: string): Observable<void>;
  abstract assign(id: string, organizationIds: readonly string[]): Observable<BiDashboardAdmin>;
  abstract reorder(ids: readonly string[]): Observable<readonly BiDashboardAdmin[]>;
  abstract organizations(query: string): Observable<BiConnectionList>;
  abstract catalog(organizationId: string): Observable<BiCatalog>;
  abstract tokens(organizationId: string): Observable<readonly BiToken[]>;
  abstract createToken(organizationId: string, draft: BiTokenDraft): Observable<BiCreatedToken>;
  abstract revokeToken(organizationId: string, tokenId: string): Observable<BiToken>;
}
