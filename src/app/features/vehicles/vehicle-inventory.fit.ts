/** Alto fijo (px) de una fila de la tabla: todas miden lo mismo para que el alto de la página sea predecible. */
export const ROW_HEIGHT = 54;
/** Alto de la cabecera de la tabla, su borde y el borde del contenedor. */
export const TABLE_HEAD = 42;
/** Paginador siempre visible (alto) más su separación de la tabla. */
export const PAGER = 48;
/** Relleno inferior del panel. */
export const PANEL_PADDING_BOTTOM = 16;
export const MIN_ROWS = 3;
export const MAX_ROWS = 25;
/** Registros por página cuando la pantalla no se ajusta a la ventana (ventanas bajas o consola de plataforma). */
export const DEFAULT_ROWS = 10;

/**
 * Cuántas filas de `ROW_HEIGHT` caben en `available` px, medidos desde donde empieza la tabla hasta el borde inferior útil del área de
 * contenido, dejando sitio a la cabecera y al paginador. Nunca menos de `MIN_ROWS` ni más de `MAX_ROWS`.
 */
export const rowsFor = (available: number): number => Math.max(MIN_ROWS, Math.min(MAX_ROWS, Math.floor((available - TABLE_HEAD - PAGER - PANEL_PADDING_BOTTOM) / ROW_HEIGHT)));
