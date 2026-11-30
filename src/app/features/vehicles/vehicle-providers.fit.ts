import { MAX_ROWS, MIN_ROWS, PAGER, PANEL_PADDING_BOTTOM, TABLE_HEAD } from './vehicle-inventory.fit';

/** Alto fijo (px) de una fila de la tabla de proveedores. */
export const PROVIDER_ROW_HEIGHT = 46;
/** Registros por página cuando la pantalla no mide su alto disponible. */
export const PROVIDERS_DEFAULT_ROWS = 10;

/** Cuántas filas de proveedores caben en `available` px (desde el ancla hasta el borde útil del contenido), con cabecera y paginador; entre 3 y 25. */
export const providerRowsFor = (available: number): number => Math.max(MIN_ROWS, Math.min(MAX_ROWS, Math.floor((available - TABLE_HEAD - PAGER - PANEL_PADDING_BOTTOM) / PROVIDER_ROW_HEIGHT)));
