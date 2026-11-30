import { ScopeBreakdown, ScopeBucket } from '../../domain/models/ghg-scope';
import { ScopeBreakdownDto, ScopeBucketDto } from '../dto/scope.dto';

const toBucket = (dto: ScopeBucketDto): ScopeBucket => ({ kgCo2: dto.kg_co2, trips: dto.trips ?? 0, pct: dto.pct ?? null });

const isBucket = (value: unknown): value is ScopeBucketDto => typeof value === 'object' && value !== null && typeof (value as ScopeBucketDto).kg_co2 === 'number';

/** Un servidor anterior (o una respuesta sin el bloque) no trae `by_scope`: se devuelve `null` y la pantalla no pinta nada; nunca se inventa un reparto. */
export function toScopeBreakdown(dto: ScopeBreakdownDto | null | undefined): ScopeBreakdown | null {
  if (!dto || !isBucket(dto.scope_1) || !isBucket(dto.scope_3_cat4) || !isBucket(dto.unclassified)) return null;

  return { scope1: toBucket(dto.scope_1), scope3Cat4: toBucket(dto.scope_3_cat4), unclassified: toBucket(dto.unclassified) };
}
