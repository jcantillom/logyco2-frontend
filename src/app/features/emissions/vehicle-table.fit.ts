/** Filas mínimas de la tabla de configuraciones (el máximo que mostraba la fila de tarjetas) y las que se usan cuando no hay alto que medir. */
export const MIN_VEHICLE_ROWS = 5;
export const DEFAULT_VEHICLE_ROWS = 8;
export const MAX_VEHICLE_ROWS = 30;
/** Alto (px) de una fila, del encabezado de la tabla y de lo que queda debajo de ella (paginador, fuente normativa y relleno de la tarjeta). */
export const VEHICLE_ROW_PX = 44;
export const VEHICLE_HEAD_PX = 34;
export const VEHICLE_FOOT_PX = 52;

/** Filas que caben en `below` px (alto desde la tabla hasta el borde útil); sin medida (`null`) se usa el valor por defecto. */
export function vehicleRowsFor(below: number | null): number {
  if (below === null || !Number.isFinite(below)) return DEFAULT_VEHICLE_ROWS;

  return Math.max(MIN_VEHICLE_ROWS, Math.min(MAX_VEHICLE_ROWS, Math.floor((below - VEHICLE_HEAD_PX - VEHICLE_FOOT_PX) / VEHICLE_ROW_PX)));
}
