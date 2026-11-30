import { Injectable, computed, signal } from '@angular/core';
import { frameHeight } from '../reduction/reduction.view';
import { AnalysisTier, analysisTier } from './emissions-analysis.view';

/**
 * Alto útil del marco de la pantalla (el área de contenido, sin scroll de página), que la pantalla mide y comparte para decidir el nivel (`compact`, `normal`,
 * `tall`) y con él cuántas filas y cuánto texto muestra cada bloque. Se provee en el contenedor: una instancia por pantalla.
 */
@Injectable()
export class AnalysisFrame {
  private readonly size = signal(frameHeight(null, null));

  readonly height = this.size.asReadonly();
  readonly tier = computed<AnalysisTier>(() => analysisTier(this.size()));

  /** `measured`: alto del marco en px; `viewport`: `window.innerHeight` de respaldo si no hay medida (cualquier valor que no sea un número se ignora). */
  update(measured: unknown, viewport: unknown): void {
    this.size.set(frameHeight(measured, viewport));
  }
}
