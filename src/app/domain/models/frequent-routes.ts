import { DeclaredDistanceSource, ManualPlace } from './manual-trips';

/** Una ruta que la empresa usa seguido. Los km existen solo si la empresa los declaró: la plataforma nunca propone distancias. */
export interface FrequentRoute {
  readonly id: string;
  readonly name: string;
  readonly origin: ManualPlace;
  readonly destination: ManualPlace;
  readonly declaredKm: number | null;
  readonly distanceSource: DeclaredDistanceSource | null;
  readonly favourite: boolean;
  readonly usesCount: number;
  readonly lastUsedAt: string | null;
}

export interface FrequentRoutesPage {
  readonly items: readonly FrequentRoute[];
  readonly total: number;
  /** Tope de rutas por empresa. */
  readonly maxRoutes: number;
}

export interface RouteQuery {
  readonly query?: string;
  readonly favouriteOnly?: boolean;
  readonly limit: number;
}

/** Un par de municipios que la empresa recorre seguido y aún no es ruta (nunca trae km). */
export interface RouteSuggestion {
  readonly origin: ManualPlace;
  readonly destination: ManualPlace;
  readonly uses: number;
  readonly lastUsed: string | null;
}

export interface NewRoute {
  readonly name?: string;
  readonly origin: string;
  readonly destination: string;
  readonly declaredKm?: string;
  readonly distanceSource?: DeclaredDistanceSource;
  readonly favourite?: boolean;
}

/** Cambios parciales: `declaredKm: null` borra los km y su procedencia. */
export interface RoutePatch {
  readonly name?: string;
  readonly declaredKm?: string | null;
  readonly distanceSource?: DeclaredDistanceSource;
  readonly favourite?: boolean;
}
