import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, input, signal, viewChild } from '@angular/core';
import { Maybe, clamp, focusPoint, formatSigned, isFiniteNumber, observeSize, rovingIndex, scaleLinear, uniqueId } from './chart-geometry';
import { formatDecimal } from '../number-format';
import { REDUCTION_CHART_STYLES } from './reduction-chart.styles';
import { WaterfallBar, WaterfallStep, barText, waterfallAxis, waterfallBars, waterfallSummary, wrapLabel } from './waterfall-chart.model';

const PAD = { top: 22, right: 14, bottom: 44 };
const MIN = { w: 240, h: 140 };

/**
 * Cascada de reducción: una barra de total (línea base), cuñas flotantes por iniciativa y un total final, con la
 * línea de meta. Presentacional: recibe `steps` ya calculados. Codificación: totales gris sólido · reducción naranja
 * sólida con «−» · aumento rayado con «+»; cada barra lleva su cifra directa y el nombre completo está en la tabla.
 * Teclado: ← → Inicio Fin recorren las barras.
 */
@Component({
  selector: 'app-waterfall-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.fill]': 'fill()' },
  styles: [REDUCTION_CHART_STYLES, `.link { stroke: var(--c-gray-400); stroke-width: 1; stroke-dasharray: 2 2; }`],
  template: `
    <div class="plot" #plot [style.height.px]="fill() ? null : height()">
      <svg [attr.viewBox]="'0 0 ' + width() + ' ' + canvasHeight()" role="img" [attr.aria-label]="summary()" (pointerleave)="hover.set(null)" (keydown)="onKey($event)">
        <defs>
          <pattern [attr.id]="hatchId" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="var(--c-bad-soft)" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="var(--c-danger)" stroke-width="2" />
          </pattern>
        </defs>

        @if (axis(); as ax) {
          @for (tick of ticks(); track tick) {
            <line class="grid" [attr.x1]="left()" [attr.x2]="width() - pad.right" [attr.y1]="y(tick)" [attr.y2]="y(tick)" />
            <text class="tick" [attr.x]="left() - 6" [attr.y]="y(tick) + 4" text-anchor="end">{{ fmt(tick) }}</text>
          }
          @if (!zeroBased()) { <text class="tick-sub" [attr.x]="left()" [attr.y]="pad.top - 8">Eje desde {{ fmt(ax.bottom) }}</text> }

          @for (b of bars(); track b.index; let i = $index) {
            @if (b.direction !== 'none') {
              @if (i < bars().length - 1 && bars()[i + 1].direction !== 'none') {
                <line class="link" [attr.x1]="barX(i) + barW()" [attr.x2]="barX(i + 1)" [attr.y1]="y(b.to)" [attr.y2]="y(b.to)" />
              }
              <rect [attr.x]="barX(i)" [attr.y]="barTop(b)" [attr.width]="barW()" [attr.height]="barH(b)" rx="3"
                [attr.fill]="b.direction === 'total' ? 'var(--c-gray-700)' : b.direction === 'up' ? 'url(#' + hatchId + ')' : 'var(--c-primary)'"
                [attr.stroke]="b.direction === 'up' ? 'var(--c-danger)' : 'none'" [class.reveal]="reveal()" />
              <text class="direct halo" [attr.x]="barX(i) + barW() / 2" [attr.y]="barTop(b) - 5" text-anchor="middle">{{ valueText(b) }}</text>
              <text class="direct" [attr.x]="barX(i) + barW() / 2" [attr.y]="barTop(b) - 5" text-anchor="middle">{{ valueText(b) }}</text>
            }
            @for (line of wrapped()[i]; track $index; let li = $index) {
              <text class="tick" [attr.x]="barX(i) + barW() / 2" [attr.y]="canvasHeight() - pad.bottom + 15 + li * 12" text-anchor="middle">{{ line }}</text>
            }
          }

          @if (targetY(); as ty) {
            <line [attr.x1]="left()" [attr.x2]="width() - pad.right" [attr.y1]="ty" [attr.y2]="ty" stroke="var(--c-secondary)" stroke-width="2" stroke-dasharray="6 4" />
            <text class="direct halo" [attr.x]="width() - pad.right" [attr.y]="ty - 5" text-anchor="end">Meta {{ fmt(target()!) }}</text>
            <text class="direct" [attr.x]="width() - pad.right" [attr.y]="ty - 5" text-anchor="end">Meta {{ fmt(target()!) }}</text>
          }

          @if (hover() !== null) { <line class="cursor" [attr.x1]="cx(hover()!)" [attr.x2]="cx(hover()!)" [attr.y1]="pad.top" [attr.y2]="canvasHeight() - pad.bottom" /> }
          @for (b of bars(); track b.index; let i = $index) {
            <rect class="hit" [attr.data-i]="i" [attr.x]="slotX(i)" [attr.y]="pad.top" [attr.width]="slotW()" [attr.height]="canvasHeight() - pad.top - pad.bottom + 30" role="img" [attr.aria-label]="text(b)"
              [attr.tabindex]="i === active() ? 0 : -1" (pointerenter)="hover.set(i)" (focus)="onFocus(i)" (blur)="hover.set(null)" />
          }
        } @else {
          <text class="empty" [attr.x]="width() / 2" [attr.y]="canvasHeight() / 2" text-anchor="middle">Sin datos para dibujar</text>
        }
      </svg>

      @if (hover() !== null && bars()[hover()!]; as b) {
        <div class="tooltip" aria-hidden="true" [style.left.px]="tipLeft()">
          <strong>{{ b.label }}</strong>
          <div class="row">{{ b.kind === 'total' ? 'Total' : 'Cambio' }} <b>{{ b.direction === 'none' ? 'Sin dato' : b.kind === 'total' ? fmt(b.value!) : signed(b.value!) }}</b></div>
          @if (b.kind === 'delta' && b.direction !== 'none') { <div class="row">Acumulado <b>{{ fmt(b.to) }}</b></div> }
          @if (b.detail) { <div>{{ b.detail }}</div> }
        </div>
      }
    </div>
    <div class="sr-only" role="status" aria-live="polite">{{ hover() === null ? '' : text(bars()[hover()!]) }}</div>

    @if (axis()) {
      <ul class="legend" aria-label="Leyenda">
        <li><svg viewBox="0 0 22 12" aria-hidden="true"><rect x="1" y="1" width="20" height="10" rx="2" fill="var(--c-gray-700)" /></svg>Total</li>
        <li><svg viewBox="0 0 22 12" aria-hidden="true"><rect x="1" y="1" width="20" height="10" rx="2" fill="var(--c-primary)" /></svg>Reduce (−)</li>
        @if (hasUp()) { <li><svg viewBox="0 0 22 12" aria-hidden="true"><rect x="1" y="1" width="20" height="10" rx="2" [attr.fill]="'url(#' + hatchId + ')'" stroke="var(--c-danger)" /></svg>Aumenta (+)</li> }
        @if (targetY()) { <li><svg viewBox="0 0 22 12" aria-hidden="true"><line x1="0" y1="6" x2="22" y2="6" stroke="var(--c-secondary)" stroke-width="2" stroke-dasharray="6 4" /></svg>Meta</li> }
      </ul>
    }

    <table class="sr-only">
      <caption>{{ summary() }}</caption>
      <thead><tr><th scope="col">Paso</th><th scope="col">Tipo</th><th scope="col">Valor</th><th scope="col">Acumulado</th><th scope="col">Detalle</th></tr></thead>
      <tbody>
        @for (b of bars(); track b.index) {
          <tr><th scope="row">{{ b.label }}</th><td>{{ b.kind === 'total' ? 'Total' : 'Cambio' }}</td><td>{{ b.direction === 'none' ? 'Sin dato' : b.kind === 'total' ? fmt(b.value!) : signed(b.value!) }}</td><td>{{ b.direction === 'none' ? 'Sin dato' : fmt(b.to) }}</td><td>{{ b.detail ?? '' }}</td></tr>
        }
      </tbody>
    </table>
  `,
})
export class WaterfallChartComponent {
  readonly steps = input.required<readonly WaterfallStep[]>();
  /** Línea de meta (misma unidad); `null` = sin línea. */
  readonly target = input<Maybe>(null);
  readonly unit = input('kg CO₂');
  readonly decimals = input(0);
  readonly height = input(280);
  readonly fill = input(false);
  /** Eje desde cero (por defecto). Con `false` se ajusta al rango y el gráfico lo declara («Eje desde …»). */
  readonly zeroBased = input(true);
  /** Las barras aparecen una vez al montarse (respeta `prefers-reduced-motion`). */
  readonly reveal = input(false);
  readonly ariaLabel = input('Cascada de reducción');

  protected readonly pad = PAD;
  protected readonly hatchId = uniqueId('wf-hatch');
  protected readonly hover = signal<number | null>(null);
  protected readonly active = signal(0);

  private readonly plot = viewChild.required<ElementRef<HTMLElement>>('plot');
  private readonly size = signal({ w: 600, h: 280 });
  protected readonly width = computed(() => Math.max(MIN.w, this.size().w));
  protected readonly canvasHeight = computed(() => Math.max(MIN.h, this.fill() ? this.size().h : this.height()));

  protected readonly bars = computed(() => waterfallBars(this.steps()));
  protected readonly axis = computed(() => (this.bars().length === 0 ? null : waterfallAxis(this.bars(), this.target(), this.zeroBased())));
  protected readonly ticks = computed(() => {
    const ax = this.axis();

    return ax && ax.step > 0 ? Array.from({ length: Math.min(12, Math.round((ax.top - ax.bottom) / ax.step) + 1) }, (_, i) => ax.bottom + i * ax.step) : [];
  });
  protected readonly left = computed(() => Math.max(34, Math.max(0, ...this.ticks().map((t) => this.fmt(t).length)) * 6.6 + 14));
  protected readonly plotW = computed(() => Math.max(10, this.width() - this.left() - PAD.right));
  protected readonly slotW = computed(() => this.plotW() / Math.max(this.bars().length, 1));
  protected readonly barW = computed(() => clamp(this.slotW() * 0.62, 6, 72));
  protected readonly wrapped = computed(() => this.bars().map((b) => wrapLabel(b.label, this.slotW() / 6.2, 2)));
  protected readonly summary = computed(() => waterfallSummary(this.ariaLabel(), this.bars(), this.target(), this.unit(), this.decimals()));
  protected readonly hasUp = computed(() => this.bars().some((b) => b.direction === 'up'));
  protected readonly targetY = computed(() => (isFiniteNumber(this.target()) && this.axis() ? this.y(this.target() as number) : null));

  protected y(value: number): number {
    const ax = this.axis();
    const bottom = this.canvasHeight() - PAD.bottom;

    if (!ax) return bottom;

    return clamp(scaleLinear([ax.bottom, ax.top], [bottom, PAD.top])(value), PAD.top, bottom);
  }
  protected slotX(i: number): number {
    return this.left() + this.slotW() * i;
  }
  protected barX(i: number): number {
    return this.slotX(i) + (this.slotW() - this.barW()) / 2;
  }
  protected cx(i: number): number {
    return this.slotX(i) + this.slotW() / 2;
  }
  protected barTop(b: WaterfallBar): number {
    return Math.min(this.y(b.from), this.y(b.to));
  }
  /** Altura nunca negativa; una cuña de valor 0 o muy pequeña conserva 2 px para que se vea. */
  protected barH(b: WaterfallBar): number {
    return Math.max(2, Math.abs(this.y(b.from) - this.y(b.to)));
  }
  protected fmt(value: number): string {
    return formatDecimal(value, this.decimals());
  }
  protected signed(value: number): string {
    return formatSigned(value, this.decimals());
  }
  protected valueText(b: WaterfallBar): string {
    return b.kind === 'total' ? this.fmt(b.value ?? 0) : this.signed(b.value ?? 0);
  }
  protected text(b: WaterfallBar | undefined): string {
    return b ? barText(b, this.unit(), this.decimals()) : '';
  }
  protected tipLeft(): number {
    const i = this.hover();

    return i === null ? 0 : clamp(this.cx(i), 80, Math.max(80, this.width() - 80));
  }
  protected onFocus(i: number): void {
    this.active.set(i);
    this.hover.set(i);
  }
  protected onKey(event: KeyboardEvent): void {
    const next = rovingIndex(event.key, this.active(), this.bars().length);

    if (next === null) return;

    event.preventDefault();
    this.onFocus(next);
    focusPoint(this.plot().nativeElement, next);
  }

  constructor() {
    observeSize(() => this.plot(), inject(DestroyRef), (w, h) => this.size.set({ w, h }));
  }
}
