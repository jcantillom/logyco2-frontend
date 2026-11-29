import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { reloadOnContextChange } from '../../core/org/organization-context';
import { OrgRequiredComponent } from '../../shared/ui/org-required.component';
import { AnalyticsBiFacade } from './analytics-bi.facade';
import { BiDashboardComponent } from './bi-dashboard.component';

/**
 * «Analítica BI» (`/analitica`, permiso `bi:read`): los tableros de Power BI que la administración de la plataforma asignó a la empresa.
 * No tiene pestañas ni administración: la conexión de datos y el registro de tableros son de la consola de la plataforma. Cabe en la ventana sin scroll (ruta `fit`).
 */
@Component({
  selector: 'app-analytics-bi',
  imports: [OrgRequiredComponent, BiDashboardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; height: 100%; min-height: 0; }
      app-org-required { display: contents; }
      .page { display: flex; flex-direction: column; gap: 8px; height: 100%; min-height: 0; }
      .head h1 { margin: 0; font-size: 1.5rem; letter-spacing: -0.03em; color: var(--c-head); }
      .head p { margin: 0; font-size: 0.86rem; color: var(--c-mu); }
      .panel { display: flex; flex: 1 1 0; flex-direction: column; min-height: 0; }
    `,
  ],
  template: `
    <div class="page">
      <header class="head">
        <h1>Analítica BI</h1>
        <p>Los tableros de Power BI de tu empresa</p>
      </header>
      <app-org-required>
        <div class="panel" data-testid="panel"><app-bi-dashboard /></div>
      </app-org-required>
    </div>
  `,
})
export class AnalyticsBiComponent {
  protected readonly facade = inject(AnalyticsBiFacade);

  constructor() {
    reloadOnContextChange(() => this.facade.load());
  }
}
