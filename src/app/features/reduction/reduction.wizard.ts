import { Injectable, signal } from '@angular/core';

/** Lo que pide quien abre el asistente de creación del plan. */
export interface PlanWizardRequest {
  /** Año base propuesto (el sugerido por la línea base en vivo); `null` = que el asistente lo elija. */
  readonly baselineYear: number | null;
}

/**
 * Punto de enlace entre las pantallas del módulo y el asistente de creación del plan (unidad F3).
 *
 * - Quien necesita un plan nuevo (el estado vacío) llama a `request()`.
 * - El asistente (F3) se monta una vez en el contenedor, lee `current()` para abrirse con su año base y llama a `dismiss()` al cerrarse.
 * No hay otro acoplamiento: las pantallas no conocen el diálogo y el diálogo no conoce a quién lo pidió.
 */
@Injectable({ providedIn: 'root' })
export class PlanWizardLauncher {
  private readonly pending = signal<PlanWizardRequest | null>(null);

  /** Solicitud abierta; `null` si el asistente no debe verse. */
  readonly current = this.pending.asReadonly();

  request(baselineYear: number | null = null): void {
    this.pending.set({ baselineYear });
  }

  dismiss(): void {
    this.pending.set(null);
  }
}
