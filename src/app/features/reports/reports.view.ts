import { Params } from '@angular/router';
import { AppError } from '../../core/errors/app-error';
import { GRANULARITY_TEXT, Granularity } from '../../domain/models/granularity';
import { PeriodRange } from '../../domain/models/period';
import { ReportFormat, ReportMeasures, ReportQuery } from '../../domain/models/reports';
import { formatKgExact, formatPct, formatTonnes } from '../../shared/ui/footprint.format';
import { formatCount } from '../imports/imports.labels';

export const NONE = '—';

/** Alcance de la huella, igual en todo el producto; sirve mientras el servidor no ha respondido con su propia declaración. */
export const SCOPE_FALLBACK = 'kg CO₂, alcance TTW — combustión del vehículo; no incluye CO₂e';
export const CSV_NOTE = 'CSV con separador punto y coma y coma decimal, para Excel en español';
export const DERIVED_CHIP = 'Rango calculado';
export const DERIVED_NOTICE = 'Rango calculado desde el primer hasta el último viaje con fecha.';
export const EMPTY_TEXT = 'No hay viajes contabilizados en este rango. Carga tu información o amplía el periodo.';
export const PARTIAL_LABEL = 'Periodo parcial';
export const EMPTY_ROW_LABEL = 'Sin viajes';
export const NO_TRIPS_DOWNLOAD_HINT = 'No hay viajes en este rango para descargar';
export const NO_DOWNLOAD_HINT = 'Tu rol puede consultar los reportes, pero no descargarlos. Pide el permiso a un administrador de la empresa.';
export const COVERAGE_HELP = 'Los viajes pendientes, retenidos y anulados no suman a las emisiones. La cobertura es el porcentaje de viajes ya calculados sobre los que se pueden calcular (calculados, pendientes y bloqueados); es por cantidad de viajes, no por emisiones.';
export const CONFIGURATION_DRILL_HINT = 'Viajes no filtra por configuración del vehículo: «Ver viajes» abre el mismo periodo sin ese filtro.';

/** Mínimo que acepta la búsqueda de Viajes (`q`): con la placa escrita se la pasa como búsqueda. */
const SEARCH_MIN = 2;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Ventana de fechas que acepta el servidor (2000-01-01 a 2100-12-31). */
const WINDOW_FROM = '2000-01-01';
const WINDOW_TO = '2100-12-31';

const KM = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
const TKM = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

export const kgText = (kg: number): string => formatKgExact(kg);
export const tonnesText = (t: number): string => formatTonnes(t);
export const countText = (n: number): string => formatCount(n);
export const kmText = (km: number): string => KM.format(km);
export const pctText = (pct: number | null): string => (pct === null ? NONE : formatPct(pct));
/** kg CO₂ por t·km: solo si el servidor la calculó con viajes que traen distancia y carga; si no, «—» (nunca se divide aquí). */
export const tkmText = (m: Pick<ReportMeasures, 'kgCo2PerTkm' | 'tkmTrips'>): string => (m.kgCo2PerTkm === null || m.tkmTrips === 0 ? NONE : TKM.format(m.kgCo2PerTkm));
/** Distancia parcial: «—» si ningún viaje la trae. */
export const distanceText = (m: Pick<ReportMeasures, 'distanceKm' | 'tripsWithDistance'>): string => (m.tripsWithDistance === 0 ? NONE : kmText(m.distanceKm));
export const tripsLabel = (n: number): string => `${countText(n)} ${n === 1 ? 'viaje' : 'viajes'}`;

/** «N viajes sin fecha no se asignan a ningún periodo». */
export const undatedText = (trips: number): string => `${tripsLabel(trips)} sin fecha no se ${trips === 1 ? 'asigna' : 'asignan'} a ningún periodo.`;

/** Lo que no suma de una fila: pendientes, bloqueados, retenidos, duplicados y anulados, en una frase (vacía si no hay nada). */
export function coverageDetail(m: Pick<ReportMeasures, 'coverage'>): string {
  const c = m.coverage;
  const parts = [
    c.pendingTrips > 0 ? `${countText(c.pendingTrips)} por completar` : null,
    c.blockedTrips > 0 ? `${countText(c.blockedTrips)} con inconsistencias` : null,
    c.heldTrips > 0 ? `${countText(c.heldTrips)} retenidos` : null,
    c.duplicateTrips > 0 ? `${countText(c.duplicateTrips)} duplicados` : null,
    c.voidedTrips > 0 ? `${countText(c.voidedTrips)} anulados` : null,
  ].filter((p): p is string => p !== null);

  return parts.length === 0 ? '' : `No suman: ${parts.join(', ')}.`;
}

/** Texto accesible de las cuatro participaciones del origen del dato (sin colores): «Consumo real 60,0 %, …». */
export function originText(m: Pick<ReportMeasures, 'byOrigin'>): string {
  const parts = m.byOrigin.filter((o) => o.pct !== null && o.pct > 0).map((o) => `${o.label} ${pctText(o.pct)} %`);

  return parts.length === 0 ? 'Sin emisiones contabilizadas' : parts.join(', ');
}

const SHORT_MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'] as const;

/** Rango del reporte para el subtítulo de la gráfica («1 ene 2026 – 31 dic 2026»); vacío si el servidor no lo dio. */
export function periodRangeText(period: { readonly from: string | null; readonly to: string | null } | null | undefined): string {
  const day = (iso: string | null): string | null => {
    const m = iso ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) : null;

    return m ? `${+m[3]} ${SHORT_MONTHS[+m[2] - 1]} ${m[1]}` : null;
  };
  const from = day(period?.from ?? null);
  const to = day(period?.to ?? null);

  return from && to ? (from === to ? from : `${from} – ${to}`) : (from ?? to ?? '');
}

/* ---------------------------------------------------------------- periodo */

export type PeriodKind = 'year' | 'quarter' | 'month' | 'range' | 'all';

export const PERIOD_KINDS: readonly { readonly value: PeriodKind; readonly label: string }[] = [
  { value: 'year', label: 'Año' },
  { value: 'quarter', label: 'Trimestre' },
  { value: 'month', label: 'Mes' },
  { value: 'range', label: 'Rango' },
  { value: 'all', label: 'Todo' },
];

export const MONTH_NAMES: readonly string[] = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** Cuántos años hacia atrás se ofrecen en el selector (incluido el actual). */
export const YEAR_SPAN = 10;

/** Lo que la persona eligió como periodo; `from` y `to` solo cuentan en «Rango». */
export interface PeriodChoice {
  readonly kind: PeriodKind;
  readonly year: number;
  readonly quarter: number;
  readonly month: number;
  readonly from: string;
  readonly to: string;
}

/** Periodo inicial mientras no se conoce el último periodo con datos (y si no hay cargas): el año en curso completo (con la granularidad mensual por defecto). */
export function defaultChoice(today: Date): PeriodChoice {
  return { kind: 'year', year: today.getFullYear(), quarter: Math.floor(today.getMonth() / 3) + 1, month: today.getMonth() + 1, from: '', to: '' };
}

/**
 * Años que se ofrecen, el más reciente primero: del primer año con datos al año en curso (solo los que pueden tener viajes). Si no se conoce el primer año
 * (la lista de periodos no llegó) se ofrecen los últimos `YEAR_SPAN`; si la empresa no tiene cargas, solo el año en curso.
 */
export function yearOptions(current: number, firstDataYear: number | null | undefined, known = true): readonly number[] {
  if (!known) return Array.from({ length: YEAR_SPAN }, (_, i) => current - i);

  const first = Math.min(firstDataYear ?? current, current);

  return Array.from({ length: current - first + 1 }, (_, i) => current - i);
}

/**
 * Periodo con el que abre «Reportes»: el último periodo con datos (el mismo que el Resumen), no el año en curso, que puede estar vacío. Si cabe en un año calendario
 * se elige ese año; si cruza años (o está en el futuro) se abre como «Rango» con sus fechas exactas.
 */
export function choiceForPeriod(period: PeriodRange, today: Date): PeriodChoice {
  const base = defaultChoice(today);
  const year = Number(period.from.slice(0, 4));

  return period.from.slice(0, 4) === period.to.slice(0, 4) && year <= today.getFullYear() ? { ...base, kind: 'year', year } : { ...base, kind: 'range', from: period.from, to: period.to };
}

const pad = (n: number): string => String(n).padStart(2, '0');
const lastDay = (year: number, month: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Rango de fechas de la elección: `'ALL'` (sin `from`/`to`: el servidor lo deriva), el rango, o `null` si el «Rango» es inválido o está incompleto. */
export function resolvePeriod(choice: PeriodChoice): PeriodRange | 'ALL' | null {
  switch (choice.kind) {
    case 'all':
      return 'ALL';
    case 'year':
      return { from: `${choice.year}-01-01`, to: `${choice.year}-12-31` };
    case 'quarter': {
      const first = (choice.quarter - 1) * 3 + 1;
      const last = first + 2;

      return { from: `${choice.year}-${pad(first)}-01`, to: `${choice.year}-${pad(last)}-${pad(lastDay(choice.year, last))}` };
    }
    case 'month':
      return { from: `${choice.year}-${pad(choice.month)}-01`, to: `${choice.year}-${pad(choice.month)}-${pad(lastDay(choice.year, choice.month))}` };
    case 'range':
      return ISO_DAY.test(choice.from) && ISO_DAY.test(choice.to) && choice.from <= choice.to && choice.from >= WINDOW_FROM && choice.to <= WINDOW_TO ? { from: choice.from, to: choice.to } : null;
  }
}

/** Qué le falta o le sobra al rango escrito (`null` si es válido o aún no se tocó). */
export function rangeProblem(choice: PeriodChoice): string | null {
  if (choice.kind !== 'range') return null;
  if (!choice.from || !choice.to) return 'Indica la fecha inicial y la final.';
  if (choice.from > choice.to) return 'La fecha inicial no puede ser posterior a la final.';

  return resolvePeriod(choice) === null ? 'Las fechas deben estar entre 2000 y 2100.' : null;
}

/** Placa tal como la espera el servidor: mayúsculas, sin guiones ni espacios. */
export const normalizePlate = (text: string): string => text.toUpperCase().replace(/[^A-Z0-9]/g, '');

/* ------------------------------------------------------------ ver viajes */

/**
 * Parámetros con los que «Viajes» (`/operaciones`) se abre sobre una fila: el inicio y el fin de la cubeta como `from`/`to` y los mismos filtros que Viajes entiende
 * (combustible, carga, y la placa como búsqueda). La configuración del vehículo no es un filtro de Viajes y no viaja. Con desglose por combustible, el grupo suma su combustible.
 */
export function drillDownParams(start: string, end: string, query: ReportQuery | null, groupFuel?: string): Params {
  const fuel = groupFuel || query?.fuel;
  const plate = query?.plate ?? '';

  return { from: start, to: end, fuel: fuel || null, import_file_id: query?.importFileId ?? null, q: plate.length >= SEARCH_MIN ? plate : null };
}

/* ----------------------------------------------------------------- errores */

/**
 * Mensaje de un error del listado o de la descarga. El catálogo compartido redacta varios de estos códigos para otros flujos (reportes de Viajes, la serie del Resumen):
 * aquí se dicen con el vocabulario de «Reportes».
 */
export function reportErrorText(error: AppError | null, fallback: string): string {
  switch (error?.code) {
    case 'GRANULARITY_TOO_FINE':
      return 'Reduce el rango o elige una granularidad mayor.';
    case 'ROWS_TOO_MANY':
      return 'El resultado tiene demasiadas filas. Reduce el rango, quita el desglose o elige una granularidad mayor.';
    case 'EXPORT_TOO_LARGE':
      return 'El archivo tendría demasiadas filas. Reduce el rango, quita el desglose o elige una granularidad mayor.';
    case 'EXPORT_BUSY':
      return 'Hay otra descarga en curso. Inténtalo de nuevo en unos segundos.';
    case 'IMPORT_NOT_FOUND':
      return 'La carga elegida ya no está disponible. Quita ese filtro e inténtalo de nuevo.';
    case 'INVALID_PERIOD':
      return 'El periodo no es válido: indica la fecha inicial y la final, entre 2000 y 2100, y que la inicial no sea posterior.';
    case 'INVALID_PLATE':
      return 'La placa no es válida. Revisa que tenga el formato correcto, por ejemplo ABC123.';
    case 'INVALID_GROUP_BY':
      return 'Ese desglose no es válido: elige Ninguno, Combustible o Configuración del vehículo.';
    case undefined:
      return fallback;
    default:
      return error?.status === 403 ? 'Tu rol no tiene permiso para esta acción.' : (error?.message ?? fallback);
  }
}

/** Errores que reintentar no corrige: la persona debe cambiar lo que pidió. */
export const isRequestProblem = (error: AppError | null): boolean => !!error && error.status >= 400 && error.status < 500 && error.status !== 429 && error.status !== 401;

/* ------------------------------------------------------------ descarga */

const EXTENSION: Readonly<Record<ReportFormat, string>> = { xlsx: 'xlsx', csv: 'csv' };

/**
 * Nombre del archivo cuando el navegador no puede leer `Content-Disposition` (el mismo patrón del servidor):
 * `emisiones-<granularidad>_<AAAAMMDD>_<AAAAMMDD>.<ext>` con las fechas del periodo; sin periodo conocido, `null`.
 */
export function fallbackFileName(granularity: Granularity, period: { readonly from: string | null; readonly to: string | null } | null | undefined, format: ReportFormat): string | null {
  if (!period?.from || !period.to) return null;

  return `emisiones-${GRANULARITY_TEXT[granularity].adjective}_${period.from.replaceAll('-', '')}_${period.to.replaceAll('-', '')}.${EXTENSION[format]}`;
}
