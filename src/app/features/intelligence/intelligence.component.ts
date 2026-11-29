import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { PlatformAccess } from '../../core/auth/platform-access';
import { IntelligenceCostsComponent } from './intelligence-costs.component';
import { IntelligenceEnergyComponent } from './intelligence-energy.component';
import { IntelligenceOverviewComponent } from './intelligence-overview.component';
import { IntelligenceSourcesDialogComponent } from './intelligence-sources-dialog.component';
import { IntelligenceFacade } from './intelligence.facade';
import { PANEL_STYLES } from './intelligence.styles';

type TabId = 'overview' | 'energy' | 'costs';

/** Encabezado de cada sección; la sección activa la define la ruta (`data.section`), no una pestaña interna. */
const SECTIONS: Readonly<Record<TabId, { title: string; subtitle: string }>> = {
  overview: { title: 'LoGyCO₂ Intelligence', subtitle: 'Inteligencia logística, energética y ambiental para el transporte de carga en Colombia.' },
  energy: { title: 'Mercado energético', subtitle: 'Precios de referencia de los combustibles: ACPM y gasolina por ciudad (CREG) y gas natural vehicular (MinEnergía).' },
  costs: { title: 'Costos de transporte', subtitle: 'Evolución del Índice de Costos del Transporte de Carga por Carretera (ICTC) del DANE.' },
};

/** LoGyCO₂ Intelligence: encabezado, aviso general de error y la sección que la ruta indica (`data.section`). */
@Component({
  selector: 'app-intelligence',
  imports: [DatePipe, RouterLink, IntelligenceOverviewComponent, IntelligenceEnergyComponent, IntelligenceCostsComponent, IntelligenceSourcesDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    PANEL_STYLES,
    `
      :host { display: flex; flex-direction: column; flex: 1 1 0; }
      /* Cadena de cajas flexibles: en una ruta «fit» (espacio de empresa) la pantalla mide el alto de la zona de contenido y los gráficos toman el sobrante
         (entre un mínimo y ≈320 px); en la consola (sin «fit») mide al menos el alto de la ventana y crece si hace falta. */
      .intel { container: intel / inline-size; display: flex; flex-direction: column; gap: 8px; flex: 1 1 0; }
      .intel:not(.fit) { min-height: calc(100dvh - var(--header-h) - 56px); }
      .top { display: flex; align-items: flex-start; justify-content: space-between; gap: 6px 14px; flex-wrap: wrap; }
      .top h1 { margin: 0; font-size: 1.45rem; letter-spacing: -0.03em; }
      .top h1 sub { font-size: 0.6em; }
      .top p { margin: 0; color: var(--c-mu); font-size: 0.86rem; max-width: 760px; }
      .admin-link { display: inline-flex; align-items: center; gap: 8px; background: var(--c-sf); }
      .admin-link svg { width: 16px; height: 16px; }
      .area { display: flex; flex-direction: column; gap: 8px; flex: 1 1 0; }
      .tab-panel { display: flex; flex-direction: column; flex: 1 1 0; }
      .foot-note { display: flex; align-items: center; justify-content: space-between; gap: 4px 12px; flex-wrap: wrap; margin: 0; font-size: max(var(--fs-floor, 0rem), 0.72rem); color: var(--c-mu); }
      .foot-note span { display: inline-flex; align-items: center; gap: 8px; }
      .foot-note svg { width: 16px; height: 16px; }
    `,
  ],
  template: `
    <div class="page intel" [class.fit]="fit()">
      <header class="top">
        <div>
          @if (tab() === 'overview') { <h1>LoGyCO<sub>2</sub> Intelligence</h1> } @else { <h1 data-testid="section-title">{{ heading().title }}</h1> }
          <p>{{ heading().subtitle }}</p>
        </div>
        @if (isAdmin()) {
          <a class="btn btn-secondary admin-link" routerLink="/plataforma/intelligence/fuentes" data-testid="intelligence-admin">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14 3h-4l-.6 2.7a7 7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-1c.6.5 1.3.9 2 1.2L10 21h4l.6-2.7c.7-.3 1.4-.7 2-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z" /></svg>Administrar fuentes
          </a>
        }
      </header>

      @if (sharedError(); as e) {
        <div class="alert alert-danger" role="alert" data-testid="shared-error">
          <div class="stack" style="gap: 4px; flex: 1">
            <strong>No se pudo cargar LoGyCO₂ Intelligence.</strong>
            <span>{{ e.message }}</span>
            @if (e.requestId) { <span class="small">Identificador de solicitud: <code>{{ e.requestId }}</code></span> }
          </div>
          <button type="button" class="btn btn-secondary btn-sm" (click)="facade.loadAll()" data-testid="shared-retry">Reintentar</button>
        </div>
      }

      <div class="area">
        <section class="tab-panel" [id]="'panel-' + tab()">
          @switch (tab()) {
            @case ('energy') { <app-intelligence-energy /> }
            @case ('costs') { <app-intelligence-costs /> }
            @default { <app-intelligence-overview (sources)="sourcesDialog().open()" /> }
          }
        </section>
      </div>

      <p class="foot-note">
        <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 8h.01M11 12h1v5h1" /></svg>Valores de fuentes oficiales; consulta la metodología y las condiciones de uso en cada fuente. Variaciones calculadas.</span>
        @if (lastUpdate(); as moment) { <span data-testid="last-update">Última actualización general: {{ moment | date: 'medium' }}</span> }
      </p>
    </div>

    <app-intelligence-sources-dialog />
  `,
})
export class IntelligenceComponent {
  protected readonly facade = inject(IntelligenceFacade);
  protected readonly sourcesDialog = viewChild.required(IntelligenceSourcesDialogComponent);
  protected readonly isAdmin = inject(PlatformAccess).isSuperAdmin;
  protected readonly sharedError = this.facade.sharedError;
  private readonly route = inject(ActivatedRoute);
  protected readonly tab = toSignal<TabId, TabId>(this.route.data.pipe(map((data) => (data['section'] as TabId | undefined) ?? 'overview')), { initialValue: 'overview' });
  /** Ruta «fit» (espacio de empresa): la pantalla cabe en la zona de contenido sin scroll de página. */
  protected readonly fit = toSignal(this.route.data.pipe(map((data) => data['fit'] === true)), { initialValue: false });
  protected readonly heading = computed(() => SECTIONS[this.tab()]);
  /** Última actualización exitosa de cualquier fuente. */
  protected readonly lastUpdate = computed(() => {
    const times = (this.facade.sources.data() ?? []).flatMap((s) => (s.lastSuccessAt ? [s.lastSuccessAt.getTime()] : []));

    return times.length ? new Date(Math.max(...times)) : null;
  });

  constructor() {
    this.facade.loadAll();
  }
}
