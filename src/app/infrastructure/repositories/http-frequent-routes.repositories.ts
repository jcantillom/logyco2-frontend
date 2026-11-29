import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { FrequentRoute, FrequentRoutesPage, NewRoute, RoutePatch, RouteQuery, RouteSuggestion } from '../../domain/models/frequent-routes';
import { FrequentRoutesRepository } from '../../domain/repositories/frequent-routes.repositories';
import { FrequentRouteDto, FrequentRoutesDto, RouteSuggestionDto } from '../dto/frequent-routes.dto';
import { ApiClient } from '../http/api-client';
import { toFrequentRoute, toFrequentRoutes, toNewRouteBody, toRoutePatchBody, toRouteSuggestion } from '../mappers/frequent-routes.mappers';

const routesBase = (organizationId: string): string => `/organizations/${encodeURIComponent(organizationId)}/operations/routes`;

@Injectable()
export class HttpFrequentRoutesRepository extends FrequentRoutesRepository {
  private readonly api = inject(ApiClient);

  list(organizationId: string, query: RouteQuery): Observable<FrequentRoutesPage> {
    return this.api
      .get<FrequentRoutesDto>(routesBase(organizationId), { ...(query.query ? { q: query.query } : {}), ...(query.favouriteOnly ? { favourite: true } : {}), limit: query.limit })
      .pipe(map(toFrequentRoutes));
  }

  create(organizationId: string, route: NewRoute): Observable<FrequentRoute> {
    return this.api.post<FrequentRouteDto>(routesBase(organizationId), toNewRouteBody(route)).pipe(map(toFrequentRoute));
  }

  update(organizationId: string, routeId: string, patch: RoutePatch): Observable<FrequentRoute> {
    return this.api.patch<FrequentRouteDto>(`${routesBase(organizationId)}/${encodeURIComponent(routeId)}`, toRoutePatchBody(patch)).pipe(map(toFrequentRoute));
  }

  remove(organizationId: string, routeId: string): Observable<void> {
    return this.api.deleteData<unknown>(`${routesBase(organizationId)}/${encodeURIComponent(routeId)}`).pipe(map(() => undefined));
  }

  suggestions(organizationId: string): Observable<RouteSuggestion[]> {
    return this.api.get<RouteSuggestionDto[]>(`${routesBase(organizationId)}/suggestions`).pipe(map((items) => items.map(toRouteSuggestion)));
  }
}
