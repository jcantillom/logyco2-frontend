/** Formato numérico único de la interfaz: es-CO, con separador de miles («1.926», no «1926»). */
const COUNT = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });

/** Cantidad entera con separador de miles incluso de cuatro cifras: «1.926». */
export const formatCount = (value: number): string => COUNT.format(value);

/** Decimal es-CO con hasta `maxDecimals` cifras («6,9»); sin ceros de relleno. */
export const formatDecimal = (value: number, maxDecimals = 2): string => new Intl.NumberFormat('es-CO', { maximumFractionDigits: maxDecimals }).format(value);
