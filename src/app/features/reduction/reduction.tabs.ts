import { Type } from '@angular/core';
import { ReductionInitiativesComponent } from './reduction-initiatives.component';
import { ReductionMethodologyComponent } from './reduction-methodology.component';
import { ReductionPathwayComponent } from './reduction-pathway.component';
import { ReductionScenariosComponent } from './reduction-scenarios.component';
import { ReductionSummaryComponent } from './reduction-summary.component';
import { ReductionTrackingComponent } from './reduction-tracking.component';

/** Una sección del módulo: id estable (ids de ARIA), rótulo de la pestaña y la pantalla que se dibuja en el panel. */
export interface ReductionTab {
  readonly id: string;
  readonly label: string;
  /** Pantalla de la sección: pide a `ReductionPlanFacade` lo que necesita y maneja sus propios estados (cargando, vacío, error). */
  readonly component: Type<unknown>;
}

/**
 * Secciones del módulo, en el orden de la pestaña: Resumen · Trayectoria · Iniciativas · Escenarios · Seguimiento · Metodología.
 * Cada unidad que construye una pantalla suma UNA entrada aquí, en su lugar; el contenedor no cambia.
 */
export const REDUCTION_TABS: readonly ReductionTab[] = [
  { id: 'summary', label: 'Resumen', component: ReductionSummaryComponent },
  { id: 'pathway', label: 'Trayectoria', component: ReductionPathwayComponent },
  { id: 'initiatives', label: 'Iniciativas', component: ReductionInitiativesComponent },
  { id: 'scenarios', label: 'Escenarios', component: ReductionScenariosComponent },
  { id: 'tracking', label: 'Seguimiento', component: ReductionTrackingComponent },
  { id: 'methodology', label: 'Metodología', component: ReductionMethodologyComponent },
];
