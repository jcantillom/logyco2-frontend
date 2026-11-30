export interface ScopeBucketDto {
  readonly kg_co2: number;
  readonly trips: number;
  readonly pct: number | null;
}

/** Bloque `by_scope` de huella, Mis emisiones, análisis y reportes. */
export interface ScopeBreakdownDto {
  readonly scope_1: ScopeBucketDto;
  readonly scope_3_cat4: ScopeBucketDto;
  readonly unclassified: ScopeBucketDto;
}
