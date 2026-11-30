/**
 * Alcance GHG del inventario de la empresa. El servidor lo deriva de la propiedad del vehículo (propio → Alcance 1; contratado, de terceros o
 * subcontratado → Alcance 3 categoría 4; sin declarar o sin vehículo → sin clasificar) y NUNCA asume propio. Criterio dado por el responsable [?]:
 * pendiente de verificar contra el GHG Protocol.
 */
export type GhgScope = 'SCOPE_1' | 'SCOPE_3_CAT4' | 'UNCLASSIFIED';

/** kg de CO₂ y viajes de un alcance; `pct` (1 decimal) es `null` si el periodo no tiene kg. */
export interface ScopeBucket {
  readonly kgCo2: number;
  readonly trips: number;
  readonly pct: number | null;
}

/** Reparto por alcance (`by_scope`): siempre los tres; sus kg y viajes suman exactamente el total de los mismos viajes. */
export interface ScopeBreakdown {
  readonly scope1: ScopeBucket;
  readonly scope3Cat4: ScopeBucket;
  readonly unclassified: ScopeBucket;
}
