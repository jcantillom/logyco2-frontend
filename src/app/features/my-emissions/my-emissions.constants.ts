import { CalendarPreset } from './my-emissions.period';

/**
 * Reglas de «Mis emisiones» decididas por el responsable. Se cambian aquí, en un solo lugar.
 */

/** Periodo con el que abre la pantalla cuando la empresa aún no tiene cargas (o no se pudieron leer): el año calendario actual. Con cargas abre en su último periodo con datos. */
export const DEFAULT_PERIOD_PRESET: CalendarPreset = 'year';
/** Nombre de respaldo del informe PDF si el servidor no expone `Content-Disposition`. */
export const REPORT_FILE_NAME = 'informe-huella.pdf';

/** Cobertura mínima (% de los viajes contabilizados con dato válido) para mostrar un indicador por km o por t·km; por debajo se muestra «n/a». */
export const MIN_INTENSITY_COVERAGE_PCT = 50;

/** Diferencia máxima de cobertura de distancia (puntos porcentuales) entre el periodo y el anterior para mostrar la variación. */
export const MAX_COMPARISON_COVERAGE_GAP_PTS = 10;

/** Filas que se muestran por desglose (combustible y configuración); el resto se agrupa en «Otras». */
export const TOP_BREAKDOWN_ROWS = 6;

/** Factores por página (la vista no tiene scroll): normal y, bajo `SHORT_VIEWPORT_PX` de alto de ventana, reducido. */
export const FACTORS_PAGE_SIZE = 6;
export const FACTORS_PAGE_SIZE_SHORT = 4;
export const SHORT_VIEWPORT_PX = 860;

/** Filas por desglose según el alto de ventana (la vista no tiene scroll): normal y, desde `TALL_VIEWPORT_PX`, ampliado para usar el alto con más filas reales. */
export const BREAKDOWN_ROWS_TALL = 10;
/** Filas por desglose en ventanas bajas (< `SHORT_VIEWPORT_PX`, p. ej. 1280×800): el resto se agrupa en «Otras». */
export const BREAKDOWN_ROWS_SHORT = 4;
export const TALL_VIEWPORT_PX = 960;
/** Factores por página en ventanas altas. */
export const FACTORS_PAGE_SIZE_TALL = 10;
