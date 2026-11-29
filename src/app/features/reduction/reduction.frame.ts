import { Injectable, computed, signal } from '@angular/core';
import { FrameTier, frameHeight, frameTier } from './reduction.view';

/**
 * Alto útil del marco del módulo (el área de contenido, sin scroll de página). Lo mide el contenedor y lo leen las secciones para decidir cuánto contenido muestran
 * (alertas, filas de tabla, bloques extra en ventanas altas). Se provee en el contenedor: una instancia por pantalla.
 */
@Injectable()
export class ReductionFrame {
  private readonly size = signal(frameHeight(null, null));

  readonly height = this.size.asReadonly();
  readonly tier = computed<FrameTier>(() => frameTier(this.size()));

  /** `measured`: alto del marco en px; `viewport`: `window.innerHeight` de respaldo si no hay medida. */
  update(measured: unknown, viewport: unknown): void {
    this.size.set(frameHeight(measured, viewport));
  }
}
