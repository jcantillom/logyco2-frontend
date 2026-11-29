import { InjectionToken } from '@angular/core';

/**
 * ¿La persona pidió menos movimiento (`prefers-reduced-motion`)? Se consulta cada vez que cambian los datos. Las pruebas lo reemplazan por un valor fijo
 * para no depender de tiempos: con `true` no hay animación y el estado final se aplica al instante.
 */
export const REDUCED_MOTION = new InjectionToken<() => boolean>('reports.reducedMotion', {
  providedIn: 'root',
  factory: () => () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
});
