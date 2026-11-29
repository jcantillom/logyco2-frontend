import { BulkPreview, CompletionField, CompletionResult } from '../../domain/models/operations';
import { kgText } from './operations.view';
import { plural } from '../../shared/ui/plural';

/** Títulos de los grupos de datos que van juntos (cantidad y unidad). El texto de cada dato viene del servidor. */
export const GROUP_TITLES: Readonly<Record<CompletionField['group'], string>> = {
  fuel: 'Combustible',
  consumption: 'Consumo',
  efficiency: 'Rendimiento',
  distance: 'Distancia',
};

export interface FieldGroup {
  readonly group: CompletionField['group'];
  readonly title: string;
  readonly fields: readonly CompletionField[];
}

/** Agrupa los datos que pide el servidor conservando su orden de aparición. */
export function groupFields(fields: readonly CompletionField[]): readonly FieldGroup[] {
  const groups = new Map<CompletionField['group'], CompletionField[]>();

  for (const field of fields) groups.set(field.group, [...(groups.get(field.group) ?? []), field]);

  return Array.from(groups, ([group, list]) => ({ group, title: GROUP_TITLES[group], fields: list }));
}

/** El dato de distancia por viaje: lo declara la empresa; nunca se inventa, se promedia ni se precarga. */
export const DISTANCE_FIELD = 'distance_km';
export const DISTANCE_LABEL = 'Km recorridos';
export const DISTANCE_UNIT = 'km';
export const DISTANCE_HINT = 'Distancia real recorrida en este viaje. No se inventa ni se promedia: la declara su empresa.';
/** Rótulo fijo cuando el servidor no ofrece el selector de procedencia. */
export const DISTANCE_SOURCE = 'Declarada por la empresa';
/** Selector «Declarada / Odómetro» (opciones del servidor en `fields[distance_km].source_options`). */
export const DISTANCE_SOURCE_GROUP = 'Origen de la distancia';
export const DISTANCE_SOURCE_HELP = 'Odómetro: kilómetros según el tablero del vehículo. Declarada: distancia que tú informas.';

/** La procedencia marcada: la que la persona eligió si el servidor la ofrece; si no, la primera, que es la predeterminada. */
export function selectedSource(field: CompletionField, chosen: string | undefined): string | null {
  const options = field.sourceOptions ?? [];

  return options.find((option) => option.value === chosen)?.value ?? options[0]?.value ?? null;
}

/** Etiqueta del dato: «Km recorridos» para la distancia del viaje; el resto, la del servidor. */
export const fieldLabelText = (field: CompletionField): string => (field.name === DISTANCE_FIELD ? DISTANCE_LABEL : field.label);

/** Rango del servidor como texto de ayuda: «Mayor que 0 y hasta 100». Solo muestra lo que el servidor dijo. */
const RANGE = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 6 });

export function rangeText(field: CompletionField): string | null {
  if (!field.range) return null;

  const format = (value: string): string => RANGE.format(Number(value));

  return `Mayor que ${format(field.range.minExclusive)} y hasta ${format(field.range.max)}`;
}

/** El mensaje anunciado tras guardar: lo que el servidor recalculó, nunca un cálculo de la pantalla. */
export function resultMessage(result: CompletionResult): string {
  if (result.status === 'CALCULATED') return `Calculado: ${kgText(result.kgCo2)} kg CO₂`;

  if (result.status === 'DUPLICATE') return 'Quedó como duplicado: no suma';

  return result.reasonLabel ? `Sigue por completar: ${result.reasonLabel}` : 'Sigue por completar';
}

/** «301 viajes de 2 placas: 280 se calcularán y 21 seguirán pendientes». */
export function previewSummary(preview: BulkPreview): string {
  const plates = preview.perPlate.filter((p) => p.affected > 0).length;
  const t = preview.totals;

  return `${plural(t.affected, 'viaje', 'viajes')} de ${plural(plates, 'placa', 'placas')}: ${plural(t.wouldCalculate, 'se calculará', 'se calcularán')} y ${plural(t.wouldRemainPending, 'seguirá pendiente', 'seguirán pendientes')}`;
}

