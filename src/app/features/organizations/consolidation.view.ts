import { BarDatum } from '../../shared/ui/charts/bar-chart';
import { ConsolidationExcluded, ConsolidationScope, ConsolidatedDeclaration, ConsolidatedOperation, CompanyFigure, MonthFigure, ReconciliationLink } from '../../domain/models/reconciliation';
import { monthLabel } from '../../domain/models/period';
import { formatKgExact, formatPct } from '../../shared/ui/footprint.format';
import { formatCount } from '../../shared/ui/number-format';
import { plural } from '../../shared/ui/plural';

/** Lógica pura del consolidado (sin Angular). Los textos son etiquetas; todas las cifras salen del servidor, aquí solo se les da formato. */

export const CONSOLIDATION_METHOD = 'Una contribución por operación física';

export const COVERAGE_NOTE = 'La cobertura cuenta operaciones; no es el porcentaje de emisiones cubiertas.';

export const WHY_NOT_SUM_TITLE = '¿Por qué no es la suma de los dos inventarios?';

/** Explicación fija (sin cifras). El consolidado todavía no reparte por alcance: se dice así para no insinuarlo. */
export const WHY_NOT_SUM: readonly string[] = [
  'Cuando dos empresas vinculadas declaran el mismo viaje físico, cada una lo tiene en su propio Excel. Si sumaras los dos inventarios, ese viaje se contaría dos veces.',
  'El consolidado cuenta una sola contribución por cada operación física que ambas empresas confirmaron, más lo que cada una declaró por su cuenta. Nunca suma directamente un inventario con el otro.',
  'En una empresa ese viaje puede ser Alcance 1 (flota propia) y en la otra Alcance 3, categoría 4 (transporte contratado): son clasificaciones del mismo viaje, no emisiones adicionales. Por ahora el consolidado no se reparte por alcance.',
];

export const NOTHING_EXCLUDED = 'No hay nada excluido ni pendiente: el resultado está completo.';

export const ENDED_NOTE = 'El vínculo finalizó. Solo se muestran las operaciones que ya habían acordado ambas empresas y lo que declaró la tuya por su cuenta; no se muestra nada vivo de la otra empresa.';

/** Qué falta para que el consolidado esté disponible, dicho por empresa. Vacío si ambas ya comparten resultados. */
export function consentGuidance(link: ReconciliationLink): readonly string[] {
  // Un vínculo finalizado ya no se puede autorizar: lo acordado antes se conserva como historial.
  if (link.status === 'ENDED') return ['El vínculo finalizó y los resultados ya no se comparten, por eso el consolidado no está disponible. Lo que se confirmó antes se conserva como historial en «Operaciones compartidas».'];

  const lines: string[] = [];

  if (!link.myConsent.shareResults) {
    lines.push(
      link.myConsent.matchingEnabled
        ? 'Tu empresa aún no comparte sus resultados. Quien administra los vínculos de tu empresa debe activar «Compartir los resultados de mis viajes para conciliarlos».'
        : 'Tu empresa aún no permite buscar viajes compartidos ni compartir sus resultados. Quien administra los vínculos de tu empresa debe activar ambos permisos, primero buscar y luego compartir.',
    );
  }

  if (!link.counterpartConsent.shareResults) lines.push(`${link.counterpart.name} aún no comparte sus resultados. Solo su administrador puede activarlo; tu empresa no puede hacerlo por ella.`);

  return lines;
}

export const periodText = (scope: ConsolidationScope): string => (scope.periodFrom && scope.periodTo ? `${scope.periodFrom} a ${scope.periodTo}` : 'Todo el historial');

export const kgText = (kg: number): string => `${formatKgExact(kg)} kg CO₂`;

/** «Tu empresa» para la empresa activa; el nombre de la otra tal cual. */
export const companyName = (figure: Pick<CompanyFigure, 'organizationId' | 'name'>, activeOrganizationId: string | null): string => (figure.organizationId === activeOrganizationId ? 'Tu empresa' : figure.name);

export const independentLabel = (figure: Pick<CompanyFigure, 'organizationId' | 'name'>, activeOrganizationId: string | null): string =>
  figure.organizationId === activeOrganizationId ? 'Independientes de tu empresa' : `Independientes de ${figure.name}`;

export const coveragePctText = (pct: number | null): string => (pct === null ? '—' : `${formatPct(pct)} %`);

export const operationStateLabel = (operation: Pick<ConsolidatedOperation, 'state' | 'singleDeclaration'>): string =>
  operation.state === 'CONFLICT_RESOLVED' ? 'Conflicto resuelto' : operation.singleDeclaration ? 'Confirmada · una declaración' : 'Confirmada';

/**
 * Una declaración de la operación. De la propia empresa se agrega la fila de su archivo (si llega); de la otra solo lado, nombre y kg acordados:
 * ningún identificador, aunque el servidor lo enviara.
 */
export function declarationText(declaration: ConsolidatedDeclaration): string {
  const base = `${declaration.mine ? 'Tu empresa' : declaration.organizationName} · lado ${declaration.side} · ${kgText(declaration.kgCo2)}`;

  return declaration.mine && declaration.rowNumber !== null ? `${base} · fila ${declaration.rowNumber} de tu archivo` : base;
}

/** Qué declaración quedó vigente en un conflicto resuelto: «la de tu empresa» o «la de X». */
export function selectedText(operation: ConsolidatedOperation): string | null {
  if (operation.state !== 'CONFLICT_RESOLVED' || operation.selectedSide === null) return null;

  const chosen = operation.declarations.find((declaration) => declaration.side === operation.selectedSide);

  return chosen ? `Quedó vigente la declaración ${chosen.mine ? 'de tu empresa' : `de ${chosen.organizationName}`}.` : null;
}

export function monthBars(months: readonly MonthFigure[]): readonly BarDatum[] {
  return months.map((item) => ({ label: monthLabel(item.month) ?? item.month, value: item.kgCo2, tip: [`${monthLabel(item.month) ?? item.month}`, kgText(item.kgCo2)] }));
}

/** Cuántas operaciones lista la pantalla frente al total que cuenta el servidor (el listado se corta en 200). */
export function listedText(listed: number, counted: number): string | null {
  return counted > listed ? `Se listan las primeras ${formatCount(listed)} operaciones por fecha, de ${formatCount(counted)} que cuentan en el total.` : null;
}

export interface ExcludedItem {
  readonly key: string;
  readonly title: string;
  readonly detail: string;
  /** Lo declarado por cada empresa, separado: nunca se suma entre empresas. */
  readonly byCompany: readonly { readonly who: string; readonly text: string }[];
  /** Se resuelve revisando las operaciones compartidas. */
  readonly review: boolean;
}

const figures = (items: readonly CompanyFigure[], activeOrganizationId: string | null): ExcludedItem['byCompany'] =>
  items.map((item) => ({ who: companyName(item, activeOrganizationId), text: `${plural(item.trips, 'viaje', 'viajes')} · ${kgText(item.kgCo2)}` }));

/** Lo que el servidor dejó fuera del total o cuenta con salvedad; solo los renglones con algo (los de 0 no se muestran). */
export function excludedItems(excluded: ConsolidationExcluded, activeOrganizationId: string | null): readonly ExcludedItem[] {
  const items: ExcludedItem[] = [];

  if (excluded.possiblePendingPairs > 0) {
    items.push({
      key: 'pending',
      title: `${plural(excluded.possiblePendingPairs, 'par pendiente', 'pares pendientes')} de confirmar`,
      detail: 'Posibles viajes compartidos que las dos empresas aún no confirman. No suman al total y no se cuentan dos veces; lo declarado por cada empresa se informa por separado.',
      byCompany: figures(excluded.possiblePending, activeOrganizationId),
      review: true,
    });
  }

  if (excluded.conflictsWithoutSelectionOperations > 0) {
    items.push({
      key: 'conflicts',
      title: `${plural(excluded.conflictsWithoutSelectionOperations, 'operación', 'operaciones')} con cifras en conflicto, sin declaración elegida`,
      detail: 'Ambas confirmaron el mismo viaje pero declararon valores distintos y aún no eligen la misma declaración. Quedan fuera del total; nada se promedia.',
      byCompany: figures(excluded.conflictsWithoutSelection, activeOrganizationId),
      review: true,
    });
  }

  if (excluded.operationsWithoutInventoryDeclaration > 0) {
    items.push({
      key: 'no-declaration',
      title: `${plural(excluded.operationsWithoutInventoryDeclaration, 'operación confirmada', 'operaciones confirmadas')} sin declaración en el inventario`,
      detail: 'Ninguna de las dos declaraciones sigue en el inventario de su empresa, así que no aportan al total.',
      byCompany: [],
      review: false,
    });
  }

  if (excluded.pairsWithMissingSide > 0) {
    items.push({
      key: 'missing-side',
      title: `${plural(excluded.pairsWithMissingSide, 'par posible', 'pares posibles')} con un lado faltante`,
      detail: 'Solo una de las dos declaraciones sigue en el inventario: esa cuenta como independiente y el par queda informado aquí.',
      byCompany: [],
      review: true,
    });
  }

  if (excluded.operationsSingleDeclaration > 0) {
    items.push({
      key: 'single',
      title: `${plural(excluded.operationsSingleDeclaration, 'operación confirmada', 'operaciones confirmadas')} con una sola declaración vigente`,
      detail: 'Si no hay conflicto cuenta una vez con la declaración que queda; con un conflicto queda fuera del total porque no se puede comparar ni elegir.',
      byCompany: [],
      review: false,
    });
  }

  return items;
}
