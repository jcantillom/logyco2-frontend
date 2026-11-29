import { BatchPreviewRow, BatchSavedRow, ManualPlace, ManualTripInput } from '../../domain/models/manual-trips';
import { normalizePlate, parseDate, parseDecimal } from './trip-batch.paste';

/** Cuántos viajes admite un envío. */
export const BATCH_MAX = 25;
/** Menos de dos filas por página no sirve para trabajar; por debajo de eso la pantalla es demasiado baja y la página se desplaza (única excepción posible). */
export const BATCH_MIN_ROWS = 2;

/** «Ajustar a la pantalla»: cuántas filas caben en `available` px descontada la cabecera; entre `BATCH_MIN_ROWS` y `BATCH_MAX`. */
export function fitRows(available: number, headerHeight: number, rowHeight: number): number {
  if (!(available > 0) || !(rowHeight > 0)) return BATCH_MIN_ROWS;

  return Math.min(BATCH_MAX, Math.max(BATCH_MIN_ROWS, Math.floor((available - Math.max(0, headerHeight)) / rowHeight)));
}

export type GridColumn = 'plate' | 'date' | 'origin' | 'destination' | 'cargo' | 'km' | 'consumption' | 'efficiency';

/** Un municipio escrito en una celda: `place` solo cuando el catálogo lo confirmó; con varios parecidos, `options` espera la elección de la persona. */
export interface PlaceCell {
  readonly text: string;
  readonly place: ManualPlace | null;
  readonly options: readonly ManualPlace[];
  readonly state: 'empty' | 'typed' | 'resolving' | 'resolved' | 'ambiguous' | 'none';
}

export interface SavedInfo {
  readonly tripRef: string | null;
  readonly tripId: string | null;
  readonly kgCo2: number | null;
  readonly calculated: boolean;
  readonly replayed: boolean;
}

/** Una fila de la cuadrícula: lo escrito tal cual, más el `clientRef` que la identifica ante el servidor mientras no cambie. */
export interface GridRow {
  readonly key: string;
  readonly clientRef: string;
  /** Firma del contenido con el que se intentó guardar; si la fila cambia después, recibe otro `clientRef` (la clave de un intento solo vale para el mismo viaje). */
  readonly sentSignature: string | null;
  readonly plate: string;
  readonly dateText: string;
  readonly origin: PlaceCell;
  readonly destination: PlaceCell;
  readonly cargo: string;
  readonly km: string;
  readonly consumption: string;
  readonly consumptionUnit: string;
  readonly efficiency: string;
  readonly efficiencyUnit: string;
  /** La persona confirmó que un posible repetido es otro viaje. */
  readonly distinct: boolean;
  /** Lo que el servidor rechazó al guardar (se muestra bajo las celdas hasta que la fila cambie). */
  readonly saveError: BatchSavedRow | null;
  readonly saved: SavedInfo | null;
}

export const blankCell = (): PlaceCell => ({ text: '', place: null, options: [], state: 'empty' });

/** Una referencia nueva: letras y números, dentro de lo que acepta el servidor (8–64). */
export const newClientRef = (): string => crypto.randomUUID();

export const blankRow = (): GridRow => ({
  key: crypto.randomUUID(),
  clientRef: newClientRef(),
  sentSignature: null,
  plate: '',
  dateText: '',
  origin: blankCell(),
  destination: blankCell(),
  cargo: '',
  km: '',
  consumption: '',
  consumptionUnit: '',
  efficiency: '',
  efficiencyUnit: '',
  distinct: false,
  saveError: null,
  saved: null,
});

export const isBlank = (row: GridRow): boolean =>
  !row.plate.trim() && !row.dateText.trim() && !row.origin.text.trim() && !row.destination.text.trim() && !row.cargo.trim() && !row.km.trim() && !row.consumption.trim() && !row.efficiency.trim();

/** Errores de valor por celda (lo que ya se ve mal sin preguntar al servidor). */
export function cellProblems(row: GridRow): Readonly<Partial<Record<GridColumn, string>>> {
  const problems: Partial<Record<GridColumn, string>> = {};

  if (row.dateText.trim() && !parseDate(row.dateText)) problems.date = 'Use dd/mm/aaaa.';

  if (row.origin.state === 'ambiguous') problems.origin = 'Elige cuál municipio.';
  else if (row.origin.state === 'none') problems.origin = 'No está en el catálogo.';

  if (row.destination.state === 'ambiguous') problems.destination = 'Elige cuál municipio.';
  else if (row.destination.state === 'none') problems.destination = 'No está en el catálogo.';

  if (parseDecimal(row.cargo) === null) problems.cargo = 'No es un número.';

  if (parseDecimal(row.km) === null) problems.km = 'No es un número.';

  if (parseDecimal(row.consumption) === null) problems.consumption = 'No es un número.';
  else if (row.consumption.trim() && !row.consumptionUnit) problems.consumption = 'Elige la unidad.';

  if (parseDecimal(row.efficiency) === null) problems.efficiency = 'No es un número.';
  else if (row.efficiency.trim() && !row.efficiencyUnit) problems.efficiency = 'Elige la unidad.';

  return problems;
}

/** Lo que falta para poder pedir la vista previa de la fila, en palabras. */
export function missingOf(row: GridRow): readonly string[] {
  return [
    ...(normalizePlate(row.plate) ? [] : ['la placa']),
    ...(parseDate(row.dateText) ? [] : ['la fecha']),
    ...(row.origin.place ? [] : ['el origen']),
    ...(row.destination.place ? [] : ['el destino']),
  ];
}

/** El viaje de la fila como lo pide el servidor; `null` si falta algo o hay un valor que no se entiende. */
export function toTripInput(row: GridRow): ManualTripInput | null {
  const [date, origin, destination] = [parseDate(row.dateText), row.origin.place, row.destination.place];
  const plate = normalizePlate(row.plate);

  if (!date || !origin || !destination || !plate || Object.keys(cellProblems(row)).length > 0) return null;

  const [cargo, km, consumption, efficiency] = [parseDecimal(row.cargo), parseDecimal(row.km), parseDecimal(row.consumption), parseDecimal(row.efficiency)];

  return {
    tripDate: date,
    plate,
    origin: origin.code,
    destination: destination.code,
    ...(km ? { distanceKm: km, distanceSource: 'USER' as const } : {}),
    ...(consumption ? { consumption: { value: consumption, unit: row.consumptionUnit } } : {}),
    ...(efficiency ? { efficiency: { value: efficiency, unit: row.efficiencyUnit } } : {}),
    ...(cargo ? { cargoTon: cargo } : {}),
    ...(row.distinct ? { confirmDistinct: true } : {}),
  };
}

/** Firma del contenido (sin la confirmación de «es otro viaje»): mientras no cambie, reenviar la fila conserva su referencia. */
export const signatureOf = (row: GridRow): string =>
  JSON.stringify([normalizePlate(row.plate), parseDate(row.dateText) ?? row.dateText, row.origin.place?.code ?? row.origin.text, row.destination.place?.code ?? row.destination.text, row.cargo, row.km, row.consumption, row.consumptionUnit, row.efficiency, row.efficiencyUnit]);

/** La fecha como se muestra en la cuadrícula: `dd/mm/aaaa`; si no se entiende, tal cual se escribió. */
export function displayDate(text: string): string {
  const iso = parseDate(text);

  return iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : text;
}

export type RowState = 'blank' | 'saved' | 'invalid' | 'incomplete' | 'checking' | 'ready' | 'repeated' | 'rejected';

/** El estado de una fila para el estado, el conteo y el botón de guardar. */
export function rowState(row: GridRow, preview: BatchPreviewRow | undefined, checking: boolean): RowState {
  if (row.saved) return 'saved';

  if (isBlank(row)) return 'blank';

  if (Object.keys(cellProblems(row)).length > 0) return 'invalid';

  if (missingOf(row).length > 0) return 'incomplete';

  if (row.saveError?.status === 'REJECTED') return 'rejected';

  if (row.saveError?.status === 'REPEATED') return 'repeated';

  if (checking) return 'checking';

  if (!preview) return 'incomplete';

  return preview.status === 'CREATED' ? 'ready' : preview.status === 'REPEATED' ? 'repeated' : 'rejected';
}

const GRID_OF_SERVER: Readonly<Record<string, GridColumn>> = {
  trip_date: 'date',
  plate: 'plate',
  origin: 'origin',
  destination: 'destination',
  cargo_ton: 'cargo',
  distance_km: 'km',
  consumption: 'consumption',
  consumption_unit: 'consumption',
  efficiency: 'efficiency',
  efficiency_unit: 'efficiency',
};
/** Códigos cuyo error pertenece a una sola celda aunque el servidor no diga el campo. */
const GRID_OF_CODE: Readonly<Record<string, GridColumn>> = { PLATE_NOT_REGISTERED: 'plate', DATE_OUT_OF_RANGE: 'date', UNIT_INCOMPATIBLE: 'consumption' };

export interface RowIssues {
  readonly cells: Readonly<Partial<Record<GridColumn, string>>>;
  /** Mensaje de la fila entera (no es de una celda). */
  readonly row: string | null;
}

/** Los errores del servidor de una fila, por celda; lo que no es de una celda queda como mensaje de la fila. */
export function serverIssues(source: { readonly errors: readonly { readonly field: string; readonly message: string }[]; readonly errorCode: string | null; readonly errorMessage: string | null } | undefined): RowIssues {
  if (!source) return { cells: {}, row: null };

  const cells: Partial<Record<GridColumn, string>> = {};
  let unmapped = source.errors.length === 0 && !(source.errorCode && GRID_OF_CODE[source.errorCode]) ? 1 : 0;

  for (const issue of source.errors) {
    const column = GRID_OF_SERVER[issue.field.split('.').at(-1) ?? ''];

    if (column && !cells[column]) cells[column] = issue.message;
    else unmapped++;
  }

  const byCode = source.errorCode ? GRID_OF_CODE[source.errorCode] : undefined;

  if (byCode && !cells[byCode]) cells[byCode] = source.errorMessage ?? 'Revisa este dato.';

  return { cells, row: unmapped > 0 ? source.errorMessage : null };
}
