import { NgComponentOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, ElementRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { reloadOnContextChange } from '../../core/org/organization-context';
import { ResourceStatus } from '../../core/org/scoped-resource';
import { ProgressStatusComponent } from '../../shared/ui/charts/progress-status.component';
import { OrgRequiredComponent } from '../../shared/ui/org-required.component';
import { PageHeroComponent } from '../../shared/ui/page-hero.component';
import { TabStripComponent } from '../../shared/ui/tabs/tab-strip.component';
import { ReductionEmptyComponent } from './reduction-empty.component';
import { ReductionStateComponent } from './reduction-state.component';
import { ReductionWizardComponent } from './reduction-wizard.component';
import { ReductionFrame } from './reduction.frame';
import { ReductionPlanFacade } from './reduction.facade';
import { REDUCTION_STYLES } from './reduction.styles';
import { REDUCTION_TABS } from './reduction.tabs';
import { PLAN_STATUS_TEXT, planSubtitle } from './reduction.view';
import { PlanWizardLauncher } from './reduction.wizard';

/** Id de sección válido para un `?tab=`; lo desconocido o ausente es la primera. */
function tabFromQuery(value: string | null): string {
  return REDUCTION_TABS.find((t) => t.id === value)?.id ?? REDUCTION_TABS[0].id;
}

const INTRO = 'Define tu meta, mira tu trayectoria y comprueba si vas al ritmo.';

/**
 * «Plan de reducción»: contenedor del módulo. Cabe en el alto de la ventana sin scroll (ruta `fit`): cabecera con el plan y su estado, pestañas y la sección activa.
 * Sin plan muestra el estado vacío que guía el primero. Las secciones salen de `REDUCTION_TABS` (cada unidad suma la suya) y cada una pide sus datos a
 * `ReductionPlanFacade`; aquí solo se decide qué se ve. Mide el alto del marco y lo comparte (`ReductionFrame`) para que cada sección ajuste cuánto muestra.
 */
@Component({
  selector: 'app-reduction',
  imports: [NgComponentOutlet, OrgRequiredComponent, PageHeroComponent, ProgressStatusComponent, TabStripComponent, ReductionEmptyComponent, ReductionStateComponent, ReductionWizardComponent],
  providers: [ReductionFrame],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    REDUCTION_STYLES,
    `
      :host { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }
      app-org-required { display: contents; }
      .page { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; gap: 10px; }
      .top { display: flex; flex: none; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; }
      .top app-page-hero { flex: 1 1 360px; min-width: 0; }
      .chips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
      .badge-plan { padding: 2px 10px; border-radius: 999px; background: var(--c-s3); color: var(--c-text2); font-size: 0.78rem; font-weight: 700; }
      .badge-plan.active { background: var(--c-ok-soft); color: var(--c-accent); }
      app-tab-strip { flex: none; }
      .body { display: flex; flex-direction: column; flex: 1 1 0; min-height: 0; }
      .panel { display: flex; flex-direction: column; flex: 1 1 0; min-height: 0; }
      .panel:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; border-radius: 8px; }
      :host(.compact) .page { gap: 6px; }
    `,
  ],
  host: { '[class.compact]': "frame.tier() === 'compact'", '(window:resize)': 'measure()' },
  template: `
    <div class="page">
      <app-org-required>
        <header class="top">
          <app-page-hero title="Plan de reducción" [subtitle]="subtitle()" [dense]="true" [art]="false" />
          @if (facade.plan.data(); as p) {
            @if (!showEmpty()) {
              <div class="chips" data-testid="plan-chips">
                <span class="badge-plan" [class.active]="p.status === 'ACTIVE'" data-testid="plan-status">{{ statusText[p.status] }}</span>
                @if (p.status === 'ACTIVE' && p.progressStatus) { <app-progress-status [status]="p.progressStatus" /> }
                @if (facade.canManage() && p.status === 'DRAFT') { <button type="button" class="btn btn-secondary btn-sm" data-testid="new-plan" (click)="wizard.request(null)">Nuevo plan</button> }
              </div>
            }
          }
        </header>

        @if (showEmpty()) {
          <app-reduction-empty [preview]="facade.preview.data()" [status]="facade.preview.status()" [canManage]="facade.canManage()" (create)="wizard.request($event)" (retry)="facade.loadPreview()" />
        } @else {
          <div class="body">
            <app-reduction-state [status]="gate()" [error]="gateError()" (retry)="facade.load()">
              <app-tab-strip [tabs]="tabs" [selected]="active().id" ariaLabel="Secciones del plan de reducción" idBase="rd" data-testid="tabs" (selectedChange)="selectTab($event)" />
              <div class="panel" id="rd-panel" role="tabpanel" [attr.aria-labelledby]="'rd-tab-' + active().id" tabindex="-1" data-testid="panel">
                <ng-container *ngComponentOutlet="active().component" />
              </div>
            </app-reduction-state>
          </div>
        }
      </app-org-required>
      <app-reduction-wizard />
    </div>
  `,
})
export class ReductionComponent {
  protected readonly facade = inject(ReductionPlanFacade);
  protected readonly frame = inject(ReductionFrame);
  protected readonly wizard = inject(PlanWizardLauncher);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly tabs = REDUCTION_TABS;
  protected readonly statusText = PLAN_STATUS_TEXT;
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  /** La sección activa vive en la URL (`?tab=<id>`): enlace profundo, recarga y atrás/adelante; un valor desconocido cae en la primera. */
  private readonly query = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  protected readonly tab = signal(tabFromQuery(this.route.snapshot.queryParamMap.get('tab')));
  protected readonly active = computed(() => REDUCTION_TABS.find((t) => t.id === this.tab()) ?? REDUCTION_TABS[0]);

  /** Ya se sabe que no hay plan en pantalla: la empresa no tiene ninguno (o solo archivados). */
  protected readonly showEmpty = computed(() => this.facade.plans.status() === 'ready' && this.facade.planId() === null);
  protected readonly gate = computed<ResourceStatus>(() => (this.facade.plans.status() !== 'ready' ? this.facade.plans.status() : this.facade.plan.status()));
  protected readonly gateError = computed(() => (this.facade.plans.status() === 'error' ? this.facade.plans.error() : this.facade.plan.error()));
  protected readonly subtitle = computed(() => {
    const plan = this.facade.plan.data();

    return plan && !this.showEmpty() ? planSubtitle(plan) : INTRO;
  });

  constructor() {
    const destroyRef = inject(DestroyRef);

    reloadOnContextChange(() => this.facade.load());

    effect(() => {
      const id = tabFromQuery(this.query().get('tab'));

      untracked(() => this.tab.set(id));
    });
    destroyRef.onDestroy(() => this.facade.stop());

    // Sin plan: la huella en vivo del año sugerido es lo que se le muestra a quien va a crear el primero.
    effect(() => {
      if (this.showEmpty()) untracked(() => this.facade.loadPreview());
    });

    afterNextRender(() => this.observeFrame(destroyRef));
  }

  /** Cambia de sección y lo deja en la URL sin sumar entradas al historial. */
  protected selectTab(id: string): void {
    this.tab.set(tabFromQuery(id));
    void this.router.navigate([], { relativeTo: this.route, queryParams: { tab: tabFromQuery(id) }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected measure(): void {
    const main = this.host.closest('main');
    const style = main ? getComputedStyle(main) : null;
    const scrolls = !!style && /auto|scroll/.test(style.overflowY);
    const inner = main && style && scrolls ? main.clientHeight - (parseFloat(style.paddingTop) || 0) - (parseFloat(style.paddingBottom) || 0) : null;

    this.frame.update(inner, typeof window === 'undefined' ? undefined : window.innerHeight);
  }

  /** Mide el marco (el `main` del shell) al montar y cuando cambia de tamaño; sin `ResizeObserver` queda la medida inicial. */
  private observeFrame(destroyRef: DestroyRef): void {
    this.measure();

    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(() => this.measure());
    const main = this.host.closest('main');

    observer.observe(this.host);
    if (main) observer.observe(main);
    destroyRef.onDestroy(() => observer.disconnect());
  }
}
