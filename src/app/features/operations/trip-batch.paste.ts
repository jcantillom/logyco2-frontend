/** Pegar desde una hoja de cálculo (Excel, Sheets): texto separado por tabuladores → filas de la cuadrícula «Varios». Funciones puras; nada se envía ni se adivina. */

export type PasteColumn = 'plate' | 'date' | 'origin' | 'destination' | 'cargo' | 'km' | 'consumption' | 'efficiency';

/** El orden que se asume si lo pegado no trae encabezado. */
export const DEFAULT_ORDER: readonly PasteColumn[] = ['plate', 'date', 'origin', 'destination', 'cargo', 'km', 'consumption', 'efficiency'];

/** Nombres de encabezado reconocidos (sin tildes, en minúscula). */
const ALIASES: Readonly<Record<PasteColumn, readonly string[]>> = {
  plate: ['placa', 'vehiculo', 'placa vehiculo'],
  date: ['fecha', 'fecha viaje', 'fecha del viaje'],
  origin: ['origen', 'municipio origen', 'ciudad origen'],
  destination: ['destino', 'municipio destino', 'ciudad destino'],
  cargo: ['carga', 'carga t', 'carga ton', 'toneladas', 'tonelaje', 'peso'],
  km: ['km', 'kms', 'kilometros', 'distancia', 'distancia km', 'km recorridos'],
  consumption: ['consumo', 'consumo real', 'combustible consumido'],
  efficiency: ['rendimiento', 'rendimiento declarado'],
};

export interface PastedRow {
  readonly plate: string;
  /** `AAAA-MM-DD` si se reconoció la fecha; si no, el texto tal cual para que la persona lo corrija. */
  readonly dateText: string;
  readonly origin: string;
  readonly destination: string;
  readonly cargo: string;
  readonly km: string;
  readonly consumption: string;
  readonly efficiency: string;
}

export interface ParsedPaste {
  readonly rows: readonly PastedRow[];
  readonly hadHeader: boolean;
  /** Filas que sobraron por pasar del máximo. */
  readonly dropped: number;
  /** Se pegaron columnas de consumo o rendimiento. */
  readonly usesExtraColumns: boolean;
}

const strip = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Placa como la guarda el servidor: mayúsculas, sin espacios ni guiones. */
export const normalizePlate = (text: string): string => text.toUpperCase().replace(/[^A-Z0-9]/g, '');

const pad = (value: number): string => String(value).padStart(2, '0');

const isRealDate = (year: number, month: number, day: number): boolean => {
  const date = new Date(Date.UTC(year, month - 1, day));

  return year >= 1900 && date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

/** `dd/mm/aaaa`, `d-m-aaaa`, `dd.mm.aaaa` o `aaaa-mm-dd` (con hora opcional) → `AAAA-MM-DD`; `null` si no es una fecha real. */
export function parseDate(text: string): string | null {
  const value = text.trim();
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/.exec(value);
  const local = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:[T\s].*)?$/.exec(value);
  const [year, month, day] = iso ? [Number(iso[1]), Number(iso[2]), Number(iso[3])] : local ? [Number(local[3]), Number(local[2]), Number(local[1])] : [0, 0, 0];

  return isRealDate(year, month, day) ? `${year}-${pad(month)}-${pad(day)}` : null;
}

/**
 * Un número escrito con coma o punto decimal («12,5», «1.234,5», «1,234.5») → texto con punto («12.5»). Vacío → `''`; algo que no es un número → `null`.
 * Un solo separador con tres cifras detrás («1.234») se lee como decimal: no se adivina un millar.
 */
export function parseDecimal(text: string): string | null {
  const value = text.replace(/\s/g, '');

  if (value === '') return '';

  if (!/^-?[\d.,]+$/.test(value) || !/\d/.test(value)) return null;

  const lastComma = value.lastIndexOf(',');
  const lastDot = value.lastIndexOf('.');
  const decimalAt = Math.max(lastComma, lastDot);
  const bothKinds = lastComma >= 0 && lastDot >= 0;
  const repeated = (value.match(/[.,]/g) ?? []).length > 1;

  if (!bothKinds && repeated) return null;

  const normalised = decimalAt < 0 ? value : `${value.slice(0, decimalAt).replace(/[.,]/g, '')}.${value.slice(decimalAt + 1)}`;

  return /^-?\d+(\.\d+)?$/.test(normalised) ? normalised : null;
}

const columnOf = (header: string): PasteColumn | null => (Object.keys(ALIASES) as PasteColumn[]).find((column) => ALIASES[column].includes(strip(header))) ?? null;

/** ¿La primera línea es un encabezado? Cuando al menos dos de sus celdas son nombres de columna conocidos. */
const headerColumns = (cells: readonly string[]): readonly (PasteColumn | null)[] | null => {
  const columns = cells.map(columnOf);

  return columns.filter((column) => column !== null).length >= 2 ? columns : null;
};

const clean = (column: PasteColumn, raw: string): string => {
  const value = raw.trim();

  if (column === 'plate') return normalizePlate(value);

  if (column === 'date') return parseDate(value) ?? value;

  if (column === 'cargo' || column === 'km' || column === 'consumption' || column === 'efficiency') return parseDecimal(value) ?? value;

  return value;
};

/** Convierte lo pegado en filas (hasta `max`): con encabezado respeta su orden; sin él, el orden de `DEFAULT_ORDER`. Las líneas vacías se ignoran. */
export function parsePaste(text: string, max: number): ParsedPaste {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.split('\t'))
    .filter((cells) => cells.some((cell) => cell.trim() !== ''));
  const header = lines.length > 0 ? headerColumns(lines[0]) : null;
  const body = header ? lines.slice(1) : lines;
  const columns: readonly (PasteColumn | null)[] = header ?? DEFAULT_ORDER;
  const rows = body.slice(0, max).map((cells): PastedRow => {
    const values: Record<PasteColumn, string> = { plate: '', date: '', origin: '', destination: '', cargo: '', km: '', consumption: '', efficiency: '' };

    cells.forEach((cell, position) => {
      const column = columns[position];

      if (column && values[column] === '') values[column] = clean(column, cell);
    });

    return { plate: values.plate, dateText: values.date, origin: values.origin, destination: values.destination, cargo: values.cargo, km: values.km, consumption: values.consumption, efficiency: values.efficiency };
  });

  return { rows, hadHeader: header !== null, dropped: Math.max(0, body.length - max), usesExtraColumns: rows.some((row) => row.consumption !== '' || row.efficiency !== '') };
}
