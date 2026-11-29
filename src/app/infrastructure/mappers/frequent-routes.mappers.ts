import { FrequentRoute, FrequentRoutesPage, NewRoute, RoutePatch, RouteSuggestion } from '../../domain/models/frequent-routes';
import { FrequentRouteDto, FrequentRoutesDto, NewRouteBodyDto, RoutePatchBodyDto, RouteSuggestionDto } from '../dto/frequent-routes.dto';

/** Un decimal que llega como texto; vacío o no numérico es «sin dato», nunca 0. */
const decimal = (value: string | null | undefined): number | null => {
  if (value === null || value === undefined || value === '') return null;

  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : null;
};

export const toFrequentRoute = (dto: FrequentRouteDto): FrequentRoute => ({
  id: dto.id,
  name: dto.name,
  origin: { code: dto.origin.code, label: dto.origin.label },
  destination: { code: dto.destination.code, label: dto.destination.label },
  declaredKm: decimal(dto.declared_km),
  distanceSource: dto.declared_km ? (dto.distance_source ?? null) : null,
  favourite: dto.favourite === true,
  usesCount: dto.uses_count ?? 0,
  lastUsedAt: dto.last_used_at ?? null,
});

export const toFrequentRoutes = (dto: FrequentRoutesDto): FrequentRoutesPage => ({ items: dto.items.map(toFrequentRoute), total: dto.total, maxRoutes: dto.max_routes });

export const toRouteSuggestion = (dto: RouteSuggestionDto): RouteSuggestion => ({
  origin: { code: dto.origin.code, label: dto.origin.label },
  destination: { code: dto.destination.code, label: dto.destination.label },
  uses: dto.uses,
  lastUsed: dto.last_used ?? null,
});

/** Solo viaja lo escrito: los km nunca se proponen. */
export const toNewRouteBody = (route: NewRoute): NewRouteBodyDto => ({
  ...(route.name ? { name: route.name } : {}),
  origin: route.origin,
  destination: route.destination,
  ...(route.declaredKm ? { declared_km: route.declaredKm, distance_source: route.distanceSource ?? 'USER' } : {}),
  ...(route.favourite ? { favourite: true } : {}),
});

export const toRoutePatchBody = (patch: RoutePatch): RoutePatchBodyDto => ({
  ...(patch.name !== undefined ? { name: patch.name } : {}),
  ...(patch.declaredKm !== undefined ? { declared_km: patch.declaredKm, ...(patch.declaredKm && patch.distanceSource ? { distance_source: patch.distanceSource } : {}) } : {}),
  ...(patch.favourite !== undefined ? { favourite: patch.favourite } : {}),
});
