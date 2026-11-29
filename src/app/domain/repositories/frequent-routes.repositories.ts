import { Observable } from 'rxjs';
import { FrequentRoute, FrequentRoutesPage, NewRoute, RoutePatch, RouteQuery, RouteSuggestion } from '../models/frequent-routes';

/** Puerto de «Rutas frecuentes» (`/organizations/{id}/operations/routes`, permiso `imports:create`). */
export abstract class FrequentRoutesRepository {
  /** Favoritas primero, luego las más usadas. */
  abstract list(organizationId: string, query: RouteQuery): Observable<FrequentRoutesPage>;
  /** 409 `ROUTE_ALREADY_EXISTS` o `ROUTE_LIMIT_REACHED`; 422 `INVALID_FIELD_VALUE`. */
  abstract create(organizationId: string, route: NewRoute): Observable<FrequentRoute>;
  /** 404 `ROUTE_NOT_FOUND`. */
  abstract update(organizationId: string, routeId: string, patch: RoutePatch): Observable<FrequentRoute>;
  abstract remove(organizationId: string, routeId: string): Observable<void>;
  /** Hasta 10 pares de los últimos 12 meses que aún no son ruta. */
  abstract suggestions(organizationId: string): Observable<RouteSuggestion[]>;
}
