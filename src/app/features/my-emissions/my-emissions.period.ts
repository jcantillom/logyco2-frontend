import { PeriodRange } from '../../domain/models/period';

export type PeriodPreset = 'data' | 'year' | 'previous-year' | 'quarter' | 'month' | 'all' | 'custom';

/** Atajos de calendario con rango propio (todos menos «Rango de fechas» y «Último periodo con datos», cuyo rango sale de las cargas). */
export type CalendarPreset = Exclude<PeriodPreset, 'custom' | 'data'>;

export const PERIOD_PRESETS: readonly { readonly id: PeriodPreset; readonly label: string }[] = [
  { id: 'year', label: 'Año actual' },
  { id: 'previous-year', label: 'Año anterior' },
  { id: 'quarter', label: 'Trimestre actual' },
  { id: 'month', label: 'Mes actual' },
  { id: 'all', label: 'Todo el historial' },
  { id: 'custom', label: 'Rango de fechas' },
];

/** «Último periodo con datos»: el mismo periodo con el que abre el Resumen; solo se ofrece cuando la empresa tiene cargas. */
export const DATA_PERIOD_PRESET = { id: 'data', label: 'Último periodo con datos' } as const satisfies { readonly id: PeriodPreset; readonly label: string };

/** Periodo elegido: `ALL` (sin `from`/`to`) o un rango de fechas ISO. */
export type EmissionsPeriod = 'ALL' | PeriodRange;

const iso = (year: number, month: number, day: number): string => `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
const lastDay = (year: number, month: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Rango calendario completo del atajo para la fecha `now`; `custom` no tiene rango propio (lo escribe la persona). */
export function presetRange(preset: CalendarPreset, now: Date): EmissionsPeriod {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;

  switch (preset) {
    case 'all':
      return 'ALL';
    case 'year':
      return { from: iso(year, 1, 1), to: iso(year, 12, 31) };
    case 'previous-year':
      return { from: iso(year - 1, 1, 1), to: iso(year - 1, 12, 31) };
    case 'quarter': {
      const first = Math.floor((month - 1) / 3) * 3 + 1;

      return { from: iso(year, first, 1), to: iso(year, first + 2, lastDay(year, first + 2)) };
    }
    case 'month':
      return { from: iso(year, month, 1), to: iso(year, month, lastDay(year, month)) };
  }
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Un rango escrito a mano es válido con las dos fechas reales, la inicial no posterior a la final y dentro de lo que acepta el servidor (2000-01-01 a 2100-12-31). */
export function validCustomRange(from: string, to: string): boolean {
  const real = (value: string): boolean => ISO_DAY.test(value) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

  return real(from) && real(to) && from <= to && from >= '2000-01-01' && to <= '2100-12-31';
}
