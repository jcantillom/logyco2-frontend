import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { heightBelow, watchFit } from '../../shared/ui/fit-height';
import { ResourceStateComponent } from '../../shared/ui/resource-state.component';
import { AnalyticsBiFacade } from './analytics-bi.facade';
import { FRAME_FLOOR_PX, UNAVAILABLE_TEXT, freshnessText, frameHeight } from './analytics-bi.view';
import { TabStripComponent } from '../../shared/ui/tabs/tab-strip.component';

/** Segundos tras los cuales, si el informe no avisó que cargó, se ofrece abrirlo en Power BI (el marco sigue ahí: solo es un aviso). */
const SLOW_LOAD_MS = 9000;

const ICONS = {
  open: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  info: 'M12 17v-5M12 8h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  chart: 'M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6',
} as const;

/**
 * El informe de Power BI elegido (solo los asignados a la empresa; su dirección se revalida en el cliente) en un `iframe` que llena el alto disponible.
 * Con más de un tablero, un selector con el nombre (pestañas hasta 5; una lista desplegable si hay más). Sin tableros dice que aún no hay disponibles; si el informe tarda o el navegador lo bloquea, ofrece «Abrir en Power BI» en otra pestaña.
 * La pantalla de la persona de empresa va limpia: no lleva avisos de privacidad (los ve quien decide qué se publica, en la consola de la plataforma).
 * `sandbox` mínimo (scripts, mismo origen del marco, ventanas emergentes y formularios: lo que Power BI necesita) y `referrerpolicy` acotada.
 */
@Component({
  selector: 'app-bi-dashboard',
  imports: [ResourceStateComponent, TabStripComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:fullscreenchange)': 'syncFullscreen()', '(window:resize)': 'measure()' },
  styles: [
    `
      :host { display: flex; flex: 1 1 0; flex-direction: column; min-height: 0; }
      .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; padding-bottom: 6px; }
      .fresh { display: flex; align-items: center; gap: 6px; margin: 0; flex: 1 1 260px; min-width: 0; font-size: 0.84rem; color: var(--c-text2); }
      .fresh svg, .btn svg { width: 16px; height: 16px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
      .fresh span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .btn { min-height: 34px; padding: 0 12px; gap: 8px; text-decoration: none; white-space: nowrap; }
      .stage { position: relative; flex: 1 1 0; min-height: 0; overflow: hidden; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); }
      .stage:fullscreen { border: 0; border-radius: 0; }
      iframe { display: block; width: 100%; height: 100%; border: 0; }
      .slow { position: absolute; z-index: 2; left: 12px; right: 12px; bottom: 12px; margin: 0; box-shadow: 0 10px 28px color-mix(in srgb, var(--c-head) 22%, transparent); }
      .slow .btn { margin-left: auto; }
      .picker { display: flex; align-items: center; gap: 8px; padding-bottom: 6px; font-size: 0.84rem; color: var(--c-text2); }
      .picker .input { min-height: 34px; width: auto; min-width: 200px; max-width: 100%; }
      .empty { display: grid; place-items: center; flex: 1 1 0; min-height: 0; padding: 16px; border: 1px dashed var(--c-bd); border-radius: 14px; background: var(--c-sf); }
      .empty div { max-width: 52ch; text-align: center; }
      .empty svg { width: 36px; height: 36px; margin-bottom: 6px; fill: none; stroke: var(--c-primary-700); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
      .empty h2 { margin: 0 0 4px; font-size: 1.05rem; color: var(--c-head); }
      .empty p { margin: 0; color: var(--c-text2); }
      @media (prefers-reduced-motion: no-preference) { .slow { animation: rise 0.2s cubic-bezier(0.16, 1, 0.3, 1); } }
      @keyframes rise { from { opacity: 0; transform: translateY(6px); } }
    `,
  ],
  template: `
    <app-resource-state [status]="facade.status()" [error]="facade.error()" [fill]="true" (retry)="facade.load()">
      @if (facade.dashboards().length > 1) {
        @if (facade.dashboards().length <= maxTabs) {
          <app-tab-strip [tabs]="tabItems()" [selected]="facade.selected()?.id ?? ''" ariaLabel="Tableros de Power BI" idBase="bi-dash" (selectedChange)="choose($event)" />
        } @else {
          <label class="picker">
            <span>Tablero</span>
            <select class="input" data-testid="dashboard-select" aria-label="Tablero de Power BI" (change)="choose(value($event))">
              @for (d of facade.dashboards(); track d.id) { <option [value]="d.id" [selected]="d.id === facade.selected()?.id">{{ d.name }}</option> }
            </select>
          </label>
        }
      }
      @if (url(); as src) {
        <div class="bar">
          @if (facade.lastDataChange()) {
            <p class="fresh" data-testid="freshness" aria-live="polite">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.chart" /></svg>
              <span>{{ freshness() }}</span>
            </p>
          } @else {
            <span class="fresh"></span>
          }
          <a class="btn btn-secondary" data-testid="open-powerbi" [href]="src" target="_blank" rel="noopener noreferrer">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.open" /></svg>Abrir en Power BI
          </a>
          @if (canFullscreen) {
            <button type="button" class="btn btn-secondary" data-testid="fullscreen" [attr.aria-pressed]="fullscreen()" (click)="toggleFullscreen()">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.full" /></svg>{{ fullscreen() ? 'Salir de pantalla completa' : 'Pantalla completa' }}
            </button>
          }
        </div>
        <div #stage class="stage" data-testid="stage" [style.min-height.px]="minHeight()" [attr.role]="tabbed() ? 'tabpanel' : null" [attr.id]="tabbed() ? 'bi-dash-panel' : null" [attr.aria-labelledby]="tabbed() ? 'bi-dash-tab-' + facade.selected()?.id : null">
          <iframe
            data-testid="frame"
            [title]="'Tablero de Power BI: ' + (facade.selected()?.name ?? '')"
            [src]="safeSrc()"
            [attr.data-dashboard]="facade.selected()?.id"
            sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
            referrerpolicy="strict-origin-when-cross-origin"
            loading="lazy"
            allowfullscreen
            (load)="loaded.set(true)"
          ></iframe>
          @if (slow() && !loaded()) {
            <p class="alert alert-warning slow" role="status" data-testid="slow">
              ¿El informe no carga? Puede que tu navegador o red lo bloquee.
              <a class="btn btn-secondary" [href]="src" target="_blank" rel="noopener noreferrer">Abrir en Power BI</a>
            </p>
          }
        </div>
      } @else {
        <div class="empty" data-testid="not-configured">
          <div>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.chart" /></svg>
            <h2>{{ facade.embedRejected() ? 'La dirección del informe no es válida' : 'Aún no hay tableros disponibles' }}</h2>
            <p>{{ facade.embedRejected() ? 'Solo se muestran informes de Power BI publicados en la web (https://app.powerbi.com/view…). Avisa a la administración de LoGyCO₂.' : unavailable }}</p>
          </div>
        </div>
      }
    </app-resource-state>
  `,
})
export class BiDashboardComponent {
  protected readonly facade = inject(AnalyticsBiFacade);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly stage = viewChild<ElementRef<HTMLElement>>('stage');

  protected readonly icons = ICONS;
  protected readonly unavailable = UNAVAILABLE_TEXT;
  protected readonly maxTabs = 5;
  protected readonly canFullscreen = typeof document !== 'undefined' && typeof document.fullscreenEnabled === 'boolean' && document.fullscreenEnabled;
  protected readonly loaded = signal(false);
  protected readonly slow = signal(false);
  protected readonly fullscreen = signal(false);
  protected readonly minHeight = signal<number>(0);

  protected readonly url = this.facade.embedUrl;
  protected readonly tabbed = computed(() => this.facade.dashboards().length > 1 && this.facade.dashboards().length <= this.maxTabs);
  protected readonly tabItems = computed(() => this.facade.dashboards().map((item) => ({ id: item.id, label: item.name })));
  /** La frescura solo se muestra si la empresa tiene una conexión de datos con clave vigente. */
  protected readonly freshness = computed(() => freshnessText(this.facade.lastDataChange()));
  /** La URL ya pasó `validatePowerBiUrl` (https y host de Power BI): es la única que se marca como segura para el marco. */
  protected readonly safeSrc = computed<SafeResourceUrl | null>(() => {
    const url = this.url();

    return url ? this.sanitizer.bypassSecurityTrustResourceUrl(url) : null;
  });

  constructor() {
    const timer = setTimeout(() => this.slow.set(true), SLOW_LOAD_MS);

    this.destroyRef.onDestroy(() => clearTimeout(timer));
    effect(() => {
      if (this.stage()) queueMicrotask(() => untracked(() => this.measure()));
    });
    afterNextRender(() => {
      const stop = watchFit(this.host.nativeElement, this.host.nativeElement, [], () => this.measure());

      this.destroyRef.onDestroy(stop);
    });
  }

  /** Alto de reserva cuando la página se desplaza sola (ventanas bajas): lo que queda de la ventana desde el borde superior del marco. */
  protected measure(): void {
    const stage = this.stage()?.nativeElement;

    if (!stage) return;

    const top = stage.getBoundingClientRect().top;
    const below = heightBelow(stage);

    this.minHeight.set(frameHeight(below, typeof window === 'undefined' ? undefined : window.innerHeight, top, FRAME_FLOOR_PX));
  }

  protected choose(id: string): void {
    this.loaded.set(false);
    this.facade.select(id);
  }

  protected value(event: Event): string {
    return (event.target as HTMLSelectElement).value;
  }

  protected toggleFullscreen(): void {
    const stage = this.stage()?.nativeElement;

    if (!stage) return;

    if (document.fullscreenElement) void document.exitFullscreen();
    else void stage.requestFullscreen?.();
  }

  protected syncFullscreen(): void {
    this.fullscreen.set(document.fullscreenElement !== null);
  }
}
