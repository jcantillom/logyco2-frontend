const COUNT = new Intl.NumberFormat('es-CO');

/** «1 viaje» / «3 viajes»: la cifra con separador es-CO y la palabra en singular o plural. */
export const plural = (count: number, one: string, many: string): string => `${COUNT.format(count)} ${count === 1 ? one : many}`;
