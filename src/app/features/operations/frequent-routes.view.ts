import { FrequentRoute } from '../../domain/models/frequent-routes';
import { distanceText } from './operations.view';

/** Procedencia de los km de una ruta, como la entiende quien registra. */
export const ROUTE_SOURCE_LABELS = { USER: 'Declarada', ODOMETER: 'Odómetro' } as const;

/** «412 km · Declarada»; sin km declarados no se muestra nada (la plataforma nunca propone distancias). */
export function routeKmLabel(route: FrequentRoute): string | null {
  return route.declaredKm === null ? null : `${distanceText(route.declaredKm)} km · ${ROUTE_SOURCE_LABELS[route.distanceSource ?? 'USER']}`;
}

/** Ayuda del campo de km al editar una ruta. */
export const ROUTE_KM_HELP = 'Solo si conoces la distancia real; LoGyCO₂ no propone distancias para viajes dentro de un mismo municipio.';
