import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { BiConnectionStatus } from '../../../domain/models/analytics-bi';
import { ResourceStateComponent } from '../../../shared/ui/resource-state.component';
import { TabItem, TabStripComponent } from '../../../shared/ui/tabs/tab-strip.component';
import { dateTimeText } from '../../analytics-bi/analytics-bi.view';
import { BiConnectionComponent } from './bi-connection.component';
import { BiDashboardsAdminComponent } from './bi-dashboards-admin.component';
import { PlatformBiFacade } from './platform-bi.facade';

export type PlatformBiTab = 'dashboards' | 'connection';

const TABS: readonly (TabItem & { readonly id: PlatformBiTab })[] = [
  { id: 'dashboards', label: 'Tableros' },
  { id: 'connection', label: 'Conexión de datos' },
];

export const CONNECTION_STATUS_TEXT: Readonly<Record<BiConnectionStatus, string>> = {
  not_connected: 'Sin conexión',
  token_created: 'Clave creada',
  pulling: 'Extrayendo datos',
};

/**
 * Consola › «Analítica BI» (solo super administradores). «Tableros»: registrar los informes de Power BI y asignarlos a empresas (lo que las personas de empresa ven).
 * «Conexión de datos»: por empresa, las claves del feed, el catálogo de conjuntos, el script de Power Query M y la última extracción. Nada de esto lo ve una persona de empresa.
 */
@Component({
  selector: 'app-platform-bi',
  imports: [TabStripComponent, ResourceStateComponent, BiDashboardsAdminComponent, BiConnectionComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      h1 { margin: 0; }
      .lead { margin: 4px 0 12px; color: var(--c-mu); max-width: 70ch; }
      .panel { margin-top: 12px; }
      .split { display: grid; grid-template-columns: minmax(240px, 320px) minmax(0, 1fr); gap: 12px; align-items: start; }
      .card { padding: 10px 12px; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); min-width: 0; }
      .card h2 { margin: 0 0 6px; font-size: 1rem; color: var(--c-head); }
      ul { display: grid; gap: 2px; margin: 8px 0 0; padding: 0; list-style: none; max-height: 60dvh; overflow: auto; }
      .org { all: unset; box-sizing: border-box; display: grid; gap: 2px; width: 100%; padding: 7px 8px; border-radius: 10px; cursor: pointer; }
      .org:hover { background: var(--c-s3); }
      .org[aria-pressed='true'] { background: var(--c-ok-soft); }
      .org:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 1px; }
      .org strong { font-size: 0.88rem; color: var(--c-head); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .org span { font-size: 0.76rem; color: var(--c-text2); }
      .st { justify-self: start; padding: 0 8px; border-radius: 999px; font-weight: 700; }
      .st.pulling { background: var(--c-success-bg); color: var(--c-success); }
      .st.token_created { background: var(--c-warning-bg); color: var(--c-warning); }
      .st.not_connected { background: var(--c-s3); color: var(--c-text2); }
      .hint { margin: 0; padding: 24px 8px; text-align: center; color: var(--c-text2); }
      .muted { margin: 6px 0 0; font-size: 0.78rem; color: var(--c-text2); }
      @media (max-width: 900px) { .split { grid-template-columns: minmax(0, 1fr); } }
    `,
  ],
  template: `
    <h1>Analítica BI</h1>
    <p class="lead">Registra los tableros de Power BI que verán las empresas y conecta los datos de cada una. La entrada «Analítica BI» aparece a las personas de una empresa solo cuando le asignas al menos un tablero activo.</p>
    <app-tab-strip [tabs]="tabs" [selected]="tab()" ariaLabel="Secciones de Analítica BI" idBase="pbi" (selectedChange)="select($event)" />
    <div class="panel" role="tabpanel" id="pbi-panel" [attr.aria-labelledby]="'pbi-tab-' + tab()" data-testid="panel">
      @if (tab() === 'dashboards') {
        <app-bi-dashboards-admin />
      } @else {
        <div class="split">
          <section class="card" aria-label="Empresas">
            <h2>Empresas</h2>
            <input class="input" type="search" aria-label="Buscar empresa" placeholder="Buscar empresa…" data-testid="org-filter" [value]="facade.query()" (input)="onFilter($event)" />
            <app-resource-state [status]="facade.organizations.status()" [error]="facade.organizations.error()" (retry)="facade.loadOrganizations()">
              <ul data-testid="orgs">
                @for (o of facade.organizations.data()?.items ?? []; track o.id) {
                  <li>
                    <button type="button" class="org" [attr.aria-pressed]="o.id === facade.selectedOrganization()" [attr.data-testid]="'conn-' + o.id" (click)="facade.selectOrganization(o.id)">
                      <strong>{{ o.name }}</strong>
                      <span class="st" [class]="'st ' + o.status">{{ statusText(o.status) }}</span>
                      <span>{{ o.dashboardsCount === 1 ? '1 tablero asignado' : o.dashboardsCount + ' tableros asignados' }}@if (o.lastPullAt) { · última extracción {{ time(o.lastPullAt) }} }</span>
                    </button>
                  </li>
                }
              </ul>
              @if ((facade.organizations.data()?.total ?? 0) > (facade.organizations.data()?.items?.length ?? 0)) { <p class="muted">Primeras {{ facade.organizations.data()?.items?.length }} de {{ facade.organizations.data()?.total }}: busca por nombre.</p> }
            </app-resource-state>
          </section>
          <section aria-label="Conexión de la empresa elegida">
            @if (facade.selectedOrganization()) {
              <h2 data-testid="conn-title">Conexión de datos de {{ facade.selectedOrganizationName() }}</h2>
              <app-bi-connection />
            } @else {
              <p class="hint card" data-testid="pick-org">Elige una empresa para crear sus claves, copiar el script de Power BI y ver su última extracción.</p>
            }
          </section>
        </div>
      }
    </div>
  `,
})
export class PlatformBiComponent {
  protected readonly facade = inject(PlatformBiFacade);

  protected readonly tabs = TABS;
  protected readonly tab = signal<PlatformBiTab>('dashboards');

  private filterTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);

    this.facade.loadOrganizations('');
    destroyRef.onDestroy(() => {
      if (this.filterTimer) clearTimeout(this.filterTimer);

      this.facade.stop();
    });
  }

  protected select(id: string): void {
    this.tab.set(id === 'connection' ? 'connection' : 'dashboards');

    if (id === 'connection') this.facade.loadOrganizations();
    else this.facade.stop();
  }

  protected onFilter(event: Event): void {
    const value = (event.target as HTMLInputElement).value;

    if (this.filterTimer) clearTimeout(this.filterTimer);

    this.filterTimer = setTimeout(() => this.facade.loadOrganizations(value), 250);
  }

  protected statusText(status: BiConnectionStatus): string {
    return CONNECTION_STATUS_TEXT[status];
  }

  protected time(iso: string): string {
    return dateTimeText(iso);
  }
}
