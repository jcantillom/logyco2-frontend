import { GhgScope, ScopeBreakdown, ScopeBucket } from '../../../domain/models/ghg-scope';
import { formatCount } from '../number-format';

/** Lógica pura del reparto por alcance (sin Angular). Los textos son etiquetas; todas las cifras salen del servidor. */

export const SCOPE_LABELS: Readonly<Record<GhgScope, string>> = {
  SCOPE_1: 'Alcance 1',
  SCOPE_3_CAT4: 'Alcance 3 · categoría 4',
  UNCLASSIFIED: 'Sin clasificar',
};

/** Rótulos cortos para espacios estrechos (el nombre completo va en el `title`). */
export const SCOPE_SHORT_LABELS: Readonly<Record<GhgScope, string>> = {
  SCOPE_1: 'Alcance 1',
  SCOPE_3_CAT4: 'Alcance 3',
  UNCLASSIFIED: 'Sin clasificar',
};

export const SCOPE_HINTS: Readonly<Record<GhgScope, string>> = {
  SCOPE_1: 'Flota propia',
  SCOPE_3_CAT4: 'Transporte contratado',
  UNCLASSIFIED: 'Propiedad del vehículo sin declarar',
};

/** Solo tokens de la paleta: Alcance 1 en naranja de marca, Alcance 3 en aguamarina y sin clasificar en gris. */
export const SCOPE_COLORS: Readonly<Record<GhgScope, string>> = {
  SCOPE_1: 'var(--c-primary)',
  SCOPE_3_CAT4: 'var(--c-secondary)',
  UNCLASSIFIED: 'color-mix(in srgb, var(--c-gray) 38%, var(--c-sf))',
};

export const SCOPE_ORDER: readonly GhgScope[] = ['SCOPE_1', 'SCOPE_3_CAT4', 'UNCLASSIFIED'];

export const SCOPE_NOTE =
  'El mismo viaje puede aparecer en el inventario de otra empresa con otro alcance (en el tuyo como Alcance 3 y en el de tu transportista como Alcance 1). No es doble conteo: el consolidado cuenta cada operación una sola vez.';

export const UNCLASSIFIED_HELP = 'Declara en «Mis vehículos» si cada vehículo es propio o contratado: así tu huella se separa por alcance.';

export const bucketOf = (breakdown: ScopeBreakdown, scope: GhgScope): ScopeBucket => (scope === 'SCOPE_1' ? breakdown.scope1 : scope === 'SCOPE_3_CAT4' ? breakdown.scope3Cat4 : breakdown.unclassified);

const PCT = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const KG = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });

export const scopePctText = (pct: number | null): string => (pct === null ? '—' : `${PCT.format(pct)} %`);
export const scopeKgText = (kg: number): string => KG.format(Math.round(kg));

export interface ScopeRowView {
  readonly scope: GhgScope;
  readonly label: string;
  readonly shortLabel: string;
  readonly hint: string;
  readonly color: string;
  readonly kg: number;
  readonly kgText: string;
  readonly trips: number;
  readonly tripsText: string;
  readonly pct: number | null;
  readonly pctText: string;
  /** Texto completo de la porción (tooltip y lectura de pantalla). */
  readonly description: string;
}

/** Las tres filas en orden fijo (Alcance 1, Alcance 3 cat. 4, sin clasificar). */
export function scopeRows(breakdown: ScopeBreakdown): readonly ScopeRowView[] {
  return SCOPE_ORDER.map((scope) => {
    const bucket = bucketOf(breakdown, scope);
    const tripsText = `${formatCount(bucket.trips)} ${bucket.trips === 1 ? 'viaje' : 'viajes'}`;

    return {
      scope,
      label: SCOPE_LABELS[scope],
      shortLabel: SCOPE_SHORT_LABELS[scope],
      hint: SCOPE_HINTS[scope],
      color: SCOPE_COLORS[scope],
      kg: bucket.kgCo2,
      kgText: scopeKgText(bucket.kgCo2),
      trips: bucket.trips,
      tripsText,
      pct: bucket.pct,
      pctText: scopePctText(bucket.pct),
      description: `${SCOPE_LABELS[scope]} (${SCOPE_HINTS[scope].toLowerCase()}): ${scopeKgText(bucket.kgCo2)} kg CO₂, ${tripsText}, ${scopePctText(bucket.pct)}`,
    };
  });
}

/** Hay emisiones o viajes sin clasificar: la propiedad de algún vehículo no está declarada. */
export const hasUnclassified = (breakdown: ScopeBreakdown | null | undefined): boolean => !!breakdown && (breakdown.unclassified.kgCo2 > 0 || breakdown.unclassified.trips > 0);

/** El reparto trae kg en algún alcance (sin kg no hay porcentajes y no hay nada que pintar). */
export const hasScopeKg = (breakdown: ScopeBreakdown | null | undefined): boolean => !!breakdown && scopeRows(breakdown).some((r) => r.kg > 0);

/** Frase para lector de pantalla y `title`: solo los alcances con kg («Alcance 1 27,8 %, Sin clasificar 72,2 %»). */
export function scopeSummary(breakdown: ScopeBreakdown): string {
  const parts = scopeRows(breakdown).filter((r) => r.kg > 0 || r.trips > 0).map((r) => `${r.label} ${r.pctText}`);

  return parts.length === 0 ? 'Sin emisiones por alcance' : parts.join(', ');
}

/** Valor accesible de una celda de tabla: «Alcance 1 100,0 %» o el rótulo corto del alcance dominante cuando solo hay uno. */
export function scopeCellText(breakdown: ScopeBreakdown): string {
  const parts = scopeRows(breakdown).filter((r) => r.kg > 0);

  return parts.length === 0 ? '—' : parts.map((r) => `${r.shortLabel} ${r.pctText}`).join(' · ');
}
