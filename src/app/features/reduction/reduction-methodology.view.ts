import { FormulaType, Lever, LeverCategory, LeverReference, PathwayReference, ReferenceSource } from '../../domain/models/reduction';
import { FrameTier } from './reduction.view';

/**
 * Lógica pura de la pestaña «Metodología»: agrupa las palancas por categoría, arma el texto de los rangos de referencia y reúne las fuentes que el catálogo
 * del servidor cita. Aquí solo hay rótulos de pantalla y explicaciones del método; ninguna cifra de impacto, tasa ni fuente vive en el cliente.
 */

export type MethodologyTopic = 'calc' | 'levers' | 'pathways' | 'quality' | 'glossary' | 'sources';

export const METHODOLOGY_TOPICS: readonly { readonly id: MethodologyTopic; readonly label: string }[] = [
  { id: 'calc', label: 'Cómo se calcula' },
  { id: 'levers', label: 'Palancas' },
  { id: 'pathways', label: 'Trayectorias de referencia' },
  { id: 'quality', label: 'Calidad del dato' },
  { id: 'glossary', label: 'Glosario' },
  { id: 'sources', label: 'Fuentes' },
];

export const CATEGORY_ORDER: readonly LeverCategory[] = ['EFFICIENCY', 'OPERATIONS', 'FLEET', 'ENERGY', 'MODAL', 'OTHER'];

export const CATEGORY_TEXT: Readonly<Record<LeverCategory, string>> = {
  EFFICIENCY: 'Eficiencia',
  OPERATIONS: 'Operación',
  FLEET: 'Flota',
  ENERGY: 'Energía',
  MODAL: 'Cambio modal',
  OTHER: 'Otras',
};

/** Cómo calcula cada tipo de fórmula, en palabras de una persona que no es experta. */
export const FORMULA_TEXT: Readonly<Record<FormulaType, { readonly label: string; readonly how: string }>> = {
  PCT_OF_SCOPE: { label: 'Porcentaje de tu consumo', how: 'Aplica el porcentaje que tú supones sobre las emisiones reales de los vehículos que elijas.' },
  KM_REDUCTION_PCT: { label: 'Menos kilómetros', how: 'Descuenta el porcentaje de kilómetros que evitas, con las emisiones por kilómetro de tus propios viajes.' },
  LOAD_FACTOR: { label: 'Mejor uso de la carga', how: 'Compara tu carga de hoy con la que te propones y calcula los viajes que ya no harías.' },
  FUEL_SWITCH: { label: 'Cambio de combustible', how: 'Recalcula cada vehículo con el combustible nuevo, usando su rendimiento de referencia y el factor de emisión del catálogo.' },
  MANUAL_KG: { label: 'Declarada por ti', how: 'Usa los kg que declaras y tu justificación. No suma a la cascada hasta que el responsable la acepta.' },
  NOT_COMPUTABLE_V1: { label: 'Sin cálculo todavía', how: 'Aún no tiene un factor con fuente en el catálogo: no se cuantifica. Puedes registrarla como medida declarada.' },
};

export const EVIDENCE_NOTE = 'Calculado: sale de tus datos y del catálogo. Supuesto tuyo: fórmula sobre tus datos con un porcentaje que tú indicas. Declarado: kg que tú declaras.';

/** Términos que aparecen en el módulo, explicados corto. */
export const GLOSSARY: readonly { readonly term: string; readonly meaning: string }[] = [
  { term: 'Línea base', meaning: 'Tus emisiones de un año cerrado. Es el punto de partida contra el que mides tu reducción.' },
  { term: 'Trayectoria', meaning: 'El camino año a año desde la línea base hasta tu meta.' },
  { term: 'Reducción esperada', meaning: 'Lo que calculan tus iniciativas sobre tus datos. Es una simulación, no un resultado.' },
  { term: 'Reducción observada', meaning: 'Tu línea base menos lo que realmente emites. Incluye cambios de actividad y de flota.' },
  { term: 'Palanca', meaning: 'Un tipo de medida del catálogo (por ejemplo, conducción eficiente). Una iniciativa es tu palanca con tu alcance y tus supuestos.' },
  { term: 'Intensidad', meaning: 'kg CO₂ por tonelada-kilómetro (t·km). Sube o baja con cómo transportas, no con cuánto transportas.' },
  { term: 'TTW', meaning: 'Emisiones por la combustión del combustible en el vehículo. No incluye producir ni transportar el combustible.' },
  { term: 'Rendimiento de referencia', meaning: 'Consumo por kilómetro de una tabla según configuración y combustible, no medido en tu flota.' },
  { term: 'Cobertura', meaning: 'Qué parte de tus viajes ya tiene su huella calculada.' },
  { term: 'Umbral de significancia', meaning: 'Cuánto debe cambiar tu línea base para que te propongamos recalcularla.' },
];

/** Límites de la metodología que no son un dato del plan: se dicen siempre. */
export const LIMITS: readonly { readonly id: string; readonly title: string; readonly text: string }[] = [
  { id: 'estimated', title: 'Puntos ciegos de la eficiencia', text: 'Si tus viajes usan rendimiento de referencia, las medidas de eficiencia (conducción eficiente, neumáticos, aerodinámica, renovación) no se ven en el seguimiento hasta que haya rendimiento declarado o medido.' },
  { id: 'coverage', title: 'Cobertura', text: 'Solo cuentan los viajes ya calculados. Los pendientes suben tu línea base cuando se completan; por eso puedes recalcularla con el motivo «datos completados».' },
  { id: 'scope', title: 'Alcance de los gases', text: 'Solo kg CO₂ por combustión en el vehículo (TTW). No incluyen CH₄ ni N₂O, ni electricidad (alcance 2): quedan fuera de esta versión.' },
  { id: 'attribution', title: 'Sin atribución', text: 'El cambio observado en el alcance de una iniciativa es correlación, no atribución: no sabemos cuánto se debe a esa medida.' },
  { id: 'prices', title: 'Costos', text: 'El precio de referencia del combustible no es tu precio de compra, y un precio no es un factor de emisión. Si falta un dato, se muestra «n/d», nunca cero.' },
];

/** Filas por página según el alto del marco (las filas son de alto fijo: sin scroll). */
export const METHODOLOGY_ROWS: Readonly<Record<'levers' | 'pathways' | 'sources', Readonly<Record<FrameTier, number>>>> = {
  levers: { compact: 5, normal: 7, tall: 10 },
  pathways: { compact: 4, normal: 6, tall: 9 },
  sources: { compact: 5, normal: 7, tall: 11 },
};

/* ───────────── Palancas ───────────── */

export interface LeverGroup {
  readonly category: LeverCategory;
  readonly label: string;
  readonly levers: readonly Lever[];
}

/** Palancas por categoría, en el orden fijo del módulo; las categorías sin palancas no aparecen. */
export function leverGroups(levers: readonly Lever[]): LeverGroup[] {
  return CATEGORY_ORDER.map((category) => ({ category, label: CATEGORY_TEXT[category], levers: levers.filter((l) => l.category === category) })).filter((g) => g.levers.length > 0);
}

const NBSP = ' ';
const NUMBER = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });
const trimmed = (value: number): string => NUMBER.format(value);
const withUnit = (value: number, unit: string): string => (unit ? `${trimmed(value)}${NBSP}${unit}` : trimmed(value));

/** «5 % típico (de 3,5 a 30 %)» con lo que traiga la referencia; `null` si no trae ningún valor. */
export function referenceRange(ref: Pick<LeverReference, 'low' | 'typical' | 'high' | 'unit'>): string | null {
  const { low, typical, high, unit } = ref;
  const span = low !== null && high !== null ? `de ${trimmed(low)} a ${withUnit(high, unit)}` : low !== null ? `desde ${withUnit(low, unit)}` : high !== null ? `hasta ${withUnit(high, unit)}` : null;

  if (typical !== null) return span ? `${withUnit(typical, unit)} típico (${span})` : `${withUnit(typical, unit)} típico`;

  return span;
}

/** Solo se enlaza a direcciones web http(s); cualquier otra cosa no se convierte en enlace. */
export function safeUrl(url: string | null | undefined): string | null {
  if (!url) return null;

  try {
    const parsed = new URL(url);

    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

/** Ubicación en el documento: «Tabla 1 · p. 12». */
export function locationText(ref: { readonly tableRef?: string | null; readonly pageRef?: string | null }): string | null {
  const parts = [ref.tableRef, ref.pageRef ? `p. ${ref.pageRef}` : null].filter((p): p is string => !!p);

  return parts.length > 0 ? parts.join(' · ') : null;
}

/* ───────────── Fuentes ───────────── */

export interface SourceEntry {
  readonly key: string;
  readonly name: string;
  readonly institution: string | null;
  readonly title: string | null;
  readonly year: number | null;
  readonly url: string | null;
  /** `true` licencia verificada · `false` por confirmar · `null` el servidor no la informó. */
  readonly licenceVerified: boolean | null;
  /** Cuántas referencias del catálogo (palancas y trayectorias) se apoyan en ella. */
  readonly uses: number;
}

const sourceName = (source: ReferenceSource | null | undefined, short: string | null): string => source?.shortName ?? short ?? source?.title ?? 'Fuente sin nombre';

/** Fuentes citadas por las palancas y las plantillas de trayectoria que sirve el catálogo, sin repetir y en orden alfabético. */
export function collectSources(levers: readonly Lever[], pathways: readonly PathwayReference[]): SourceEntry[] {
  const found = new Map<string, SourceEntry>();
  const add = (source: ReferenceSource | null | undefined, short: string | null): void => {
    if (!source && !short) return;

    const key = source?.code ?? `name:${short}`;
    const current = found.get(key);

    found.set(
      key,
      current
        ? { ...current, uses: current.uses + 1 }
        : {
            key,
            name: sourceName(source, short),
            institution: source?.institution ?? null,
            title: source?.title ?? null,
            year: source?.publicationYear ?? null,
            url: safeUrl(source?.documentUrl),
            licenceVerified: source ? source.licenceVerified : null,
            uses: 1,
          },
    );
  };

  for (const lever of levers) for (const ref of lever.references) add(ref.source, ref.sourceShortName);
  for (const pathway of pathways) add(pathway.source, pathway.sourceShortName);

  return Array.from(found.values()).sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

/** Rótulo e icono (de trazo) de la verificación de una fuente; el color nunca es el único canal. */
export function licenceBadge(verified: boolean | null): { readonly text: string; readonly tone: 'ok' | 'pending' | 'unknown' } {
  return verified === true ? { text: 'Licencia verificada', tone: 'ok' } : verified === false ? { text: 'Licencia por confirmar', tone: 'pending' } : { text: 'Sin dato de licencia', tone: 'unknown' };
}

/* ───────────── Trayectorias de referencia ───────────── */

export const APPLIES_TO_TEXT: Readonly<Record<PathwayReference['appliesTo'], string>> = { ABSOLUTE: 'Objetivo absoluto', INTENSITY: 'Objetivo de intensidad', BOTH: 'Ambos objetivos' };

export const isTemplate = (reference: Pick<PathwayReference, 'kind'>): boolean => reference.kind !== 'CONTEXT_NATIONAL';

/** «4,2 %/año» o «21 % al 2030»; el valor y la unidad vienen del servidor. */
export function pathwayValue(reference: Pick<PathwayReference, 'value' | 'unit' | 'targetYear'>): string {
  const base = `${trimmed(reference.value)}${NBSP}${reference.unit}`;

  return reference.targetYear ? `${base} al ${reference.targetYear}` : base;
}

/* ───────────── Páginas ───────────── */

export const pageCount = (total: number, size: number): number => Math.max(1, Math.ceil(total / Math.max(1, size)));
export const clampPage = (page: number, total: number, size: number): number => Math.min(Math.max(0, page), pageCount(total, size) - 1);
export const pageSlice = <T>(items: readonly T[], page: number, size: number): T[] => items.slice(clampPage(page, items.length, size) * size, clampPage(page, items.length, size) * size + size);
