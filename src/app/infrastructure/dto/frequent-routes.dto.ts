import { ManualPlaceDto } from './manual-trips.dto';

/** Contratos JSON de `/organizations/{id}/operations/routes`. Los km viajan como texto. */
type RoutePlaceDto = Pick<ManualPlaceDto, 'code' | 'label'>;

export interface FrequentRouteDto {
  readonly id: string;
  readonly name: string;
  readonly origin: RoutePlaceDto;
  readonly destination: RoutePlaceDto;
  readonly declared_km: string | null;
  readonly distance_source: 'USER' | 'ODOMETER' | null;
  readonly favourite: boolean;
  readonly uses_count: number;
  readonly last_used_at: string | null;
}

export interface FrequentRoutesDto {
  readonly items: readonly FrequentRouteDto[];
  readonly total: number;
  readonly max_routes: number;
}

export interface RouteSuggestionDto {
  readonly origin: RoutePlaceDto;
  readonly destination: RoutePlaceDto;
  readonly uses: number;
  readonly last_used: string | null;
}

export interface NewRouteBodyDto {
  readonly name?: string;
  readonly origin: string;
  readonly destination: string;
  readonly declared_km?: string;
  readonly distance_source?: 'USER' | 'ODOMETER';
  readonly favourite?: boolean;
}

export interface RoutePatchBodyDto {
  readonly name?: string;
  readonly declared_km?: string | null;
  readonly distance_source?: 'USER' | 'ODOMETER';
  readonly favourite?: boolean;
}
