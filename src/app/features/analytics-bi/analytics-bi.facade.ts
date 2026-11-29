import { Injectable, computed, inject, signal } from '@angular/core';
import { BiAvailabilityStore } from '../../core/org/bi-availability.store';
import { BiDashboard } from '../../domain/models/analytics-bi';
import { validatePowerBiUrl } from './embed-url';

/**
 * Estado de «Analítica BI» de la empresa activa: los tableros que la administración de la plataforma le asignó (los trae `BiAvailabilityStore`, que también gobierna el menú).
 * La dirección de cada informe se valida otra vez en el cliente (`validatePowerBiUrl`) antes de llegar al `iframe`. Esta pantalla NO administra nada: registrar, asignar y conectar datos es de la consola de la plataforma.
 */
@Injectable({ providedIn: 'root' })
export class AnalyticsBiFacade {
  private readonly store = inject(BiAvailabilityStore);

  readonly status = this.store.resource.status;
  readonly error = this.store.resource.error;
  readonly dashboards = this.store.dashboards;
  readonly picked = signal<string | null>(null);

  /** El tablero elegido; si la elección ya no existe (lo quitaron), el primero. */
  readonly selected = computed<BiDashboard | null>(() => {
    const list = this.dashboards();

    return list.find((item) => item.id === this.picked()) ?? list[0] ?? null;
  });
  /** Dirección ya revalidada; `null` si no pasa la validación del cliente. */
  readonly embedUrl = computed(() => validatePowerBiUrl(this.selected()?.embedUrl));
  /** Hay tablero, pero el cliente rechazó su dirección (respuesta alterada): nunca se enmarca. */
  readonly embedRejected = computed(() => !!this.selected() && this.embedUrl() === null);
  /** Frescura de los datos: solo si la empresa tiene una conexión de datos con clave vigente. */
  readonly lastDataChange = this.store.lastDataChange;

  load(): void {
    this.store.load();
  }

  select(id: string): void {
    this.picked.set(id);
  }
}
