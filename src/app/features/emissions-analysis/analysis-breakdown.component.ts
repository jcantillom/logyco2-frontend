import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, input, signal, viewChild } from '@angular/core';
import { BodyHeightDirective } from './body-height.directive';
import { RouterLink } from '@angular/router';
import { hasUnclassified, UNCLASSIFIED_HELP } from '../../shared/ui/scope/scope.view';
import { EmissionsAnalysis } from '../../domain/models/emissions-analysis';
import { BLOCK_STYLES } from './emissions-analysis.styles';
import { BREAKDOWN_ROWS, AnalysisTier, BreakdownView, DONUT_RADIUS, ROW_PX, UNIT_T, breakdownRows, deltaView, kgText, donutArcs, donutTotalSize, rowCapacity, tonnesText } from './emissions-analysis.view';

/**
 * «Emisiones por configuración de vehículo»: dona con las t CO₂ totales en el centro y tabla (nombre, emisiones, participación), con «Otras» al final. El botón
 * «Por configuración | Por ruta | Por alcance» cambia los datos entre `by_configuration`, `by_route` y `by_scope` del servidor («Por alcance» solo existe si el servidor entrega `by_scope`). SVG propio y accesible: `role="img"` con resumen y la tabla
 * visible es el canal textual (el color solo refuerza el orden). Presentacional; las filas salen de `breakdownRows` (puras y probadas).
 */
@Component({
  selector: 'app-analysis-breakdown',
  imports: [BodyHeightDirective, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    BLOCK_STYLES,
    `
      .seg { display: inline-flex; flex: none; padding: 2px; border: 1px solid var(--c-bd); border-radius: 999px; background: var(--c-s2); }
      .seg button { min-height: 24px; padding: 0 12px; border: 0; border-radius: 999px; background: transparent; color: var(--c-text2); font: inherit; font-size: 0.78rem; font-weight: 650; cursor: pointer; white-space: nowrap; }
      .seg button[aria-pressed='true'] { background: var(--c-ok-soft); color: var(--c-accent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c-primary) 45%, transparent); }
      .seg button:hover:not([aria-pressed='true']) { color: var(--c-head); }
      .content { display: flex; align-items: center; gap: 14px; height: 100%; min-height: 0; }
      .donut { flex: none; height: 100%; max-height: 190px; aspect-ratio: 1; min-height: 0; }
      svg { display: block; width: 100%; height: 100%; }
      .blk { position: relative; }
      .slice { fill: none; stroke-width: 14; transform: rotate(-90deg); transform-origin: 56px 56px; transition: opacity 0.15s, transform 0.15s; cursor: pointer; outline: none; }
      .slice.on { transform: rotate(-90deg) scale(1.06); filter: drop-shadow(0 0 1.5px var(--c-head)); }
      .slice.dim { opacity: 0.32; }
      .slice:focus-visible { filter: drop-shadow(0 0 1.5px var(--c-head)) drop-shadow(0 0 1px var(--c-focus)); }
      tbody tr { transition: background-color 0.15s; }
      tbody tr.on { background: var(--c-row-hover, var(--c-s2)); }
      tbody tr.on th { color: var(--c-head); }
      .tip { position: absolute; z-index: 3; max-width: 240px; padding: 6px 10px; border: 1px solid var(--c-bd); border-radius: 10px; background: var(--c-sf); color: var(--c-head); box-shadow: var(--shadow); font-size: 0.8rem; line-height: 1.3; pointer-events: none; opacity: 0; transform: translateY(4px); transition: opacity 0.12s ease-out, transform 0.12s ease-out; }
      .tip.show { opacity: 1; transform: none; }
      .tip b { display: block; font-weight: 750; overflow-wrap: anywhere; }
      .tip .n { display: block; font-variant-numeric: tabular-nums; color: var(--c-text2); }
      .tip .d { display: block; font-variant-numeric: tabular-nums; color: var(--c-text2); }
      @media (prefers-reduced-motion: reduce) { .slice, tbody tr, .tip { transition: none; } .tip { transform: none; } }
      .halo { fill: none; stroke: var(--c-s3); stroke-width: 14; }
      .total { text-anchor: middle; fill: var(--c-head); font-weight: 800; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
      .cap { text-anchor: middle; fill: var(--c-text2); font-size: 6.4px; font-weight: 600; }
      .tw { flex: 1 1 0; min-width: 0; align-self: stretch; display: flex; flex-direction: column; justify-content: center; }
      table { width: 100%; border-collapse: collapse; font-size: 0.84rem; }
      th, td { padding: 0 6px; text-align: left; border-bottom: 1px solid var(--c-bd); color: var(--c-text2); white-space: nowrap; }
      tbody th, tbody td { height: var(--row, 25px); }
      thead th { height: 22px; font-size: 0.74rem; font-weight: 700; }
      tbody th { font-weight: 600; color: var(--c-head); max-width: 0; width: 100%; overflow: hidden; text-overflow: ellipsis; }
      tbody tr:last-child > * { border-bottom: 0; }
      tr.other th { font-style: italic; font-weight: 500; }
      td.n, th.n { text-align: right; font-variant-numeric: tabular-nums; }
      .dot { display: inline-block; width: 10px; height: 10px; margin-right: 8px; border-radius: 50%; background: var(--seg); box-shadow: 0 0 0 1px color-mix(in srgb, var(--c-head) 18%, transparent); vertical-align: -1px; }
      .sk-body { display: block; height: 100%; min-height: 60px; }
      .hint { margin: 6px 0 0; font-size: 0.78rem; line-height: 1.3; color: var(--c-text2); }
      .hint .lnk { color: var(--c-accent); font-weight: 650; text-decoration: underline; text-underline-offset: 2px; }
      .empty { margin: 0; font-size: 0.86rem; color: var(--c-mu); }
      @container (max-width: 400px) { .content { flex-direction: column; } .donut { height: 130px; } }
    `,
  ],
  host: { '[class.tall]': "tier() === 'tall'", '[style.--row.px]': 'rowPx()', '(document:pointerdown)': 'outside($event)' },
  template: `
    <section class="blk" #blk aria-labelledby="bd-title" data-testid="breakdown" [attr.aria-busy]="busy()">
      <div class="head">
        <h2 id="bd-title">{{ view() === 'scope' ? 'Emisiones por alcance GHG' : 'Emisiones por configuración de vehículo' }}</h2>
        <div class="seg" role="group" aria-label="Ver por">
          <button type="button" [attr.aria-pressed]="view() === 'configuration'" data-testid="view-configuration" (click)="chosen.set('configuration')">Por configuración</button>
          <button type="button" [attr.aria-pressed]="view() === 'route'" data-testid="view-route" (click)="chosen.set('route')">Por ruta</button>
          @if (hasScope()) { <button type="button" [attr.aria-pressed]="view() === 'scope'" data-testid="view-scope" (click)="chosen.set('scope')">Por alcance</button> }
        </div>
      </div>
      <div class="body" appBodyHeight [class.busy]="busy()">
        @if (!analysis()) {
          <span class="skeleton sk-body" role="status" aria-busy="true"><span class="sr-only">Cargando…</span></span>
        } @else if (rows().length === 0) {
          <p class="empty" data-testid="breakdown-empty">{{ emptyText() }}</p>
        } @else {
          <div class="content">
            <div class="donut" role="group" [attr.aria-label]="summary()" (keydown.escape)="hide()">
              <svg viewBox="0 0 112 112" data-testid="donut-svg" (pointerleave)="leave($event)">
                <circle class="halo" cx="56" cy="56" [attr.r]="radius" />
                @for (a of arcs(); track a.key; let i = $index) {
                  <circle class="slice" [class.on]="active() === a.key" [class.dim]="active() !== null && active() !== a.key" cx="56" cy="56" [attr.r]="radius" [attr.stroke]="a.color" [attr.stroke-dasharray]="a.dash" [attr.stroke-dashoffset]="a.offset"
                    role="img" [attr.aria-label]="describe(a.key)" [attr.tabindex]="tabStop() === a.key || (tabStop() === null && i === 0) ? 0 : -1" data-testid="donut-slice"
                    (pointerenter)="enter($event, a.key)" (pointermove)="move($event, a.key)" (pointerdown)="down($event, a.key)" (focus)="focused(a.key)" (blur)="hide()" (keydown)="key($event, i)" />
                }
                <text class="total" x="56" y="55" [attr.font-size]="totalSize()" data-testid="donut-total">{{ totalText() }}</text>
                <text class="cap" x="56" y="64">{{ unit }}</text>
                <text class="cap" x="56" y="72">Emisiones totales</text>
              </svg>
            </div>
            <div class="tw">
              <table data-testid="breakdown-table">
                <caption class="sr-only">Emisiones por {{ noun() }}</caption>
                <thead><tr><th scope="col">{{ view() === 'route' ? 'Ruta' : view() === 'scope' ? 'Alcance' : 'Configuración' }}</th><th scope="col" class="n">Emisiones ({{ unit }})</th><th scope="col" class="n">Participación</th></tr></thead>
                <tbody>
                  @for (r of rows(); track r.key) {
                    <tr [class.other]="r.isOther" [class.on]="active() === r.key" (pointerenter)="rowEnter(r.key)" (pointerleave)="hide()" data-testid="breakdown-row">
                      <th scope="row" [attr.title]="r.title"><i class="dot" [style.--seg]="r.color" aria-hidden="true"></i>{{ r.name }}</th>
                      <td class="n">{{ r.tonnes }}</td>
                      <td class="n">{{ r.shareText }}</td>
                    </tr>
                  }
                </tbody>
              </table>
              @if (view() === 'scope' && unclassified()) {
                <p class="hint" data-testid="scope-hint">{{ help }} <a class="lnk" routerLink="/vehiculos">Ir a Mis vehículos</a></p>
              }
            </div>
          </div>
        }
      </div>
      <div #tip class="tip" [class.show]="active() !== null" [style.left.px]="pos().left" [style.top.px]="pos().top" aria-hidden="true" data-testid="donut-tip">
        @if (tipRow(); as r) {
          <b data-testid="tip-name">{{ r.label }}</b>
          <span class="n" data-testid="tip-value">{{ r.tonnes }} {{ unit }} ({{ kg(r.kg) }} kg) · {{ r.shareText }}</span>
          @if (tipDelta(); as d) { <span class="d" data-testid="tip-delta">{{ d.arrow }} {{ d.text }} frente a la comparación</span> }
        }
      </div>
      <span class="sr-only" role="status" aria-live="polite" data-testid="donut-live">{{ announce() }}</span>
    </section>
  `,
})
export class AnalysisBreakdownComponent {
  readonly analysis = input<EmissionsAnalysis | null>(null);
  readonly tier = input<AnalysisTier>('normal');
  readonly busy = input(false);

  private readonly injector = inject(Injector);
  private readonly blk = viewChild<ElementRef<HTMLElement>>('blk');
  private readonly tip = viewChild<ElementRef<HTMLElement>>('tip');
  /** La vista que eligió la persona; «Por alcance» solo existe si el servidor entregó `by_scope` (si no, se vuelve a configuración). */
  protected readonly chosen = signal<BreakdownView>('configuration');
  protected readonly hasScope = computed(() => !!this.analysis()?.byScope);
  protected readonly view = computed<BreakdownView>(() => (this.chosen() === 'scope' && !this.hasScope() ? 'configuration' : this.chosen()));
  protected readonly noun = computed(() => (this.view() === 'route' ? 'ruta' : this.view() === 'scope' ? 'alcance GHG' : 'configuración de vehículo'));
  protected readonly emptyText = computed(() => (this.view() === 'route' ? 'Sin rutas identificadas con estos filtros.' : this.view() === 'scope' ? 'Sin emisiones por alcance con estos filtros.' : 'Sin configuraciones con estos filtros.'));
  protected readonly unclassified = computed(() => hasUnclassified(this.analysis()?.byScope));
  protected readonly help = UNCLASSIFIED_HELP;
  /** Porción resaltada (puntero, foco o fila de la tabla): las demás se atenúan y su fila se marca. */
  protected readonly active = signal<string | null>(null);
  /** Última porción mostrada: el globo conserva su texto mientras se desvanece. */
  private readonly last = signal<string | null>(null);
  protected readonly tabStop = signal<string | null>(null);
  protected readonly pos = signal({ left: 0, top: 0 });
  /** Solo el teclado se anuncia: con el puntero el globo basta y no se satura al lector. */
  private readonly viaKeyboard = signal(false);
  protected kg = kgText;
  protected readonly radius = DONUT_RADIUS;
  protected readonly unit = UNIT_T;
  private readonly bodyHeight = viewChild(BodyHeightDirective);
  protected readonly rowPx = computed(() => ROW_PX[this.tier()]);
  /** Cuántas filas caben en el cuerpo del bloque (medido); lo que no cabe se agrupa en «Otras», con sus kg reales. */
  protected readonly capacity = computed(() => rowCapacity(this.bodyHeight()?.height() ?? null, this.rowPx(), 22, BREAKDOWN_ROWS[this.tier()]));
  protected readonly rows = computed(() => {
    const a = this.analysis();

    return a ? breakdownRows(a, this.view(), this.capacity()) : [];
  });
  protected readonly arcs = computed(() => donutArcs(this.rows()));
  protected readonly totalText = computed(() => tonnesText(this.analysis()?.totals.kgCo2 ?? 0));
  protected readonly totalSize = computed(() => donutTotalSize(this.totalText()));
  protected readonly summary = computed(() => `Emisiones por ${this.noun()}: ${this.rows().map((r) => `${r.name} ${r.shareText}, ${r.tonnes} ${UNIT_T}`).join('; ')}. Total ${this.totalText()} ${UNIT_T}`);

  protected readonly tipRow = computed(() => this.rows().find((r) => r.key === (this.active() ?? this.last())) ?? null);
  protected readonly tipDelta = computed(() => deltaView(this.tipRow()?.deltaPct));
  protected readonly announce = computed(() => (this.viaKeyboard() && this.active() !== null ? this.describe(this.active()!) : ''));

  /** Texto completo de una porción (etiqueta accesible y anuncio): nombre, t y kg, participación y variación. */
  protected describe(key: string): string {
    const r = this.rows().find((x) => x.key === key);

    if (!r) return '';

    const d = deltaView(r.deltaPct);

    return `${r.label}: ${r.tonnes} ${UNIT_T} (${kgText(r.kg)} kg), ${r.shareText} del total${d ? `. ${d.label}` : ''}`;
  }

  protected enter(event: PointerEvent, key: string): void {
    this.viaKeyboard.set(false);
    this.show(key);
    this.follow(event.clientX, event.clientY);
  }

  protected move(event: PointerEvent, key: string): void {
    if (this.active() === key) this.follow(event.clientX, event.clientY);
  }

  /** Toque: muestra el globo y lo deja hasta tocar fuera (no hay «salir» con el dedo). */
  protected down(event: PointerEvent, key: string): void {
    if (event.pointerType !== 'touch') return;

    this.viaKeyboard.set(false);
    this.show(key);
    this.follow(event.clientX, event.clientY);
  }

  protected leave(event: PointerEvent): void {
    if (event.pointerType !== 'touch') this.hide();
  }

  protected outside(event: Event): void {
    const target = event.target as Element | null;

    if ((event as PointerEvent).pointerType === 'touch' && !target?.closest('[data-testid="donut-slice"]')) this.hide();
  }

  protected rowEnter(key: string): void {
    this.viaKeyboard.set(false);
    this.show(key);
    this.anchor(key);
  }

  protected focused(key: string): void {
    this.tabStop.set(key);
    this.viaKeyboard.set(true);
    this.show(key);
    this.anchor(key);
  }

  protected hide(): void {
    this.active.set(null);
  }

  /** Flechas: pasan de una porción a otra (tabulación móvil); Escape oculta el globo. */
  protected key(event: KeyboardEvent, index: number): void {
    const slices = Array.from((event.currentTarget as Element).closest('svg')?.querySelectorAll<SVGElement>('[data-testid="donut-slice"]') ?? []);
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;

    if (event.key === 'Escape') return this.hide();
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      slices.at(event.key === 'Home' ? 0 : -1)?.focus();

      return;
    }
    if (step === 0 || slices.length === 0) return;

    event.preventDefault();
    slices[(index + step + slices.length) % slices.length].focus();
  }

  private show(key: string): void {
    this.last.set(key);
    this.active.set(key);
  }

  /** Coloca el globo junto al puntero, dentro de la tarjeta (sin recortes ni scroll). */
  private follow(clientX: number, clientY: number): void {
    const box = this.blk()?.nativeElement.getBoundingClientRect();

    if (box) this.place(clientX - box.left, clientY - box.top);
  }

  /** Sin puntero (foco o fila de la tabla): junto al punto medio de la porción. */
  private anchor(key: string): void {
    const svg = this.blk()?.nativeElement.querySelector('svg');
    const box = this.blk()?.nativeElement.getBoundingClientRect();
    const arc = this.arcs().find((a) => a.key === key);

    if (!svg || !box || !arc) return;

    const rect = svg.getBoundingClientRect();
    const scale = rect.width / 112;
    const angle = arc.mid * 2 * Math.PI;

    this.place(rect.left - box.left + (56 + this.radius * Math.sin(angle)) * scale, rect.top - box.top + (56 - this.radius * Math.cos(angle)) * scale);
  }

  private target = { x: 0, y: 0 };

  private place(x: number, y: number): void {
    this.target = { x, y };
    this.clamp();
    // El texto del globo cambia con la porción: se vuelve a medir y acotar cuando ya se pintó.
    afterNextRender(() => this.clamp(), { injector: this.injector });
  }

  private clamp(): void {
    const box = this.blk()?.nativeElement;
    const tip = this.tip()?.nativeElement;

    if (!box || !tip) return;

    const w = tip.offsetWidth || 200;
    const h = tip.offsetHeight || 60;
    const above = this.target.y - h - 10;
    const left = Math.round(Math.min(Math.max(this.target.x + 12, 4), Math.max(box.clientWidth - w - 4, 4)));
    const top = Math.round(Math.min(Math.max(above >= 4 ? above : this.target.y + 16, 4), Math.max(box.clientHeight - h - 4, 4)));
    const now = this.pos();

    if (now.left !== left || now.top !== top) this.pos.set({ left, top });
  }
}

