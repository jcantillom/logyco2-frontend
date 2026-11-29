import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, input, signal, viewChild } from '@angular/core';
import { clamp, focusPoint, formatValue, isFiniteNumber, labelIndices, observeSize, rovingIndex, scaleLinear, uniqueId } from './chart-geometry';
import { formatDecimal } from '../number-format';
import { REDUCTION_CHART_STYLES } from './reduction-chart.styles';
import { SCENARIO_TONES, ScenarioSeries, ScenarioTone, scenarioAxis, scenarioSummary, toneSpec } from './scenario-bars.model';

const PAD = { top: 18, right: 12, bottom: 26 };
const MIN = { w: 240, h: 120 };
const TONES = Object.keys(SCENARIO_TONES) as ScenarioTone[];

/**
 * Comparador de escenarios por período: barras agrupadas (hasta 5 series: sin medidas, comprometido, plan, meta,
 * real). Presentacional. Cada rol tiene color y textura propios (rayado, trama de puntos, liso) y el nombre
 * completo en la leyenda y la tabla; las cifras directas solo aparecen cuando la barra es lo bastante ancha.
 * Teclado: ← → Inicio Fin recorren los períodos.
 */
@Component({
  selector: 'app-scenario-bars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.fill]': 'fill()' },
  styles: [REDUCTION_CHART_STYLES],
  template: `
    <div class="plot" #plot [style.height.px]="fill() ? null : height()">
      <svg [attr.viewBox]="'0 0 ' + width() + ' ' + canvasHeight()" role="img" [attr.aria-label]="summary()" (pointerleave)="hover.set(null)" (keydown)="onKey($event)">
        <defs>
          @for (t of usedTones(); track t.tone) {
            @switch (t.spec.texture) {
              @case ('hatch45') { <pattern [attr.id]="pid(t.tone)" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" [attr.fill]="t.spec.soft" /><line x1="0" y1="0" x2="0" y2="6" [attr.stroke]="t.spec.color" stroke-width="2" /></pattern> }
              @case ('hatch135') { <pattern [attr.id]="pid(t.tone)" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(135)"><rect width="6" height="6" [attr.fill]="t.spec.soft" /><line x1="0" y1="0" x2="0" y2="6" [attr.stroke]="t.spec.color" stroke-width="2" /></pattern> }
              @case ('dots') { <pattern [attr.id]="pid(t.tone)" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" [attr.fill]="t.spec.soft" /><circle cx="3" cy="3" r="1.4" [attr.fill]="t.spec.color" /></pattern> }
            }
          }
        </defs>

        @if (axis(); as ax) {
          @for (tick of ticks(); track tick) {
            <line class="grid" [attr.x1]="left()" [attr.x2]="width() - pad.right" [attr.y1]="y(tick)" [attr.y2]="y(tick)" />
            <text class="tick" [attr.x]="left() - 6" [attr.y]="y(tick) + 4" text-anchor="end">{{ fmt(tick) }}</text>
          }
          <line class="axis-line" [attr.x1]="left()" [attr.x2]="width() - pad.right" [attr.y1]="y(0)" [attr.y2]="y(0)" />
          @for (i of xTicks(); track i) {
            <text class="tick" [attr.x]="cx(i)" [attr.y]="canvasHeight() - 8" text-anchor="middle">{{ categories()[i] }}</text>
          }

          @for (s of series(); track s.id; let si = $index) {
            @for (c of categories(); track $index; let ci = $index) {
              @if (has(s, ci)) {
                <rect [attr.x]="barX(ci, si)" [attr.y]="y(h(s, ci))" [attr.width]="barW()" [attr.height]="barHeight(s, ci)" rx="2" [class.reveal]="reveal()"
                  [attr.fill]="fillFor(s.tone)" [attr.stroke]="strokeFor(s.tone)" stroke-width="1" />
                @if (showValues()) {
                  <text class="direct halo" [attr.x]="barX(ci, si) + barW() / 2" [attr.y]="y(h(s, ci)) - 4" text-anchor="middle">{{ fmt(s.values[ci]!) }}</text>
                  <text class="direct" [attr.x]="barX(ci, si) + barW() / 2" [attr.y]="y(h(s, ci)) - 4" text-anchor="middle">{{ fmt(s.values[ci]!) }}</text>
                }
              }
            }
          }

          @if (hover() !== null) { <line class="cursor" [attr.x1]="cx(hover()!)" [attr.x2]="cx(hover()!)" [attr.y1]="pad.top" [attr.y2]="y(0)" /> }
          @for (c of categories(); track $index; let ci = $index) {
            <rect class="hit" [attr.data-i]="ci" [attr.x]="slotX(ci)" [attr.y]="pad.top" [attr.width]="slotW()" [attr.height]="y(0) - pad.top" role="img" [attr.aria-label]="rowText(ci)"
              [attr.tabindex]="ci === active() ? 0 : -1" (pointerenter)="hover.set(ci)" (focus)="onFocus(ci)" (blur)="hover.set(null)" />
          }
        } @else {
          <text class="empty" [attr.x]="width() / 2" [attr.y]="canvasHeight() / 2" text-anchor="middle">Sin datos para dibujar</text>
        }
      </svg>

      @if (hover() !== null && categories()[hover()!] !== undefined) {
        <div class="tooltip" aria-hidden="true" [style.left.px]="tipLeft()">
          <strong>{{ categories()[hover()!] }}</strong>
          @for (s of series(); track s.id) { <div class="row"><svg viewBox="0 0 18 10"><rect width="18" height="10" rx="2" [attr.fill]="fillFor(s.tone)" [attr.stroke]="strokeFor(s.tone)" /></svg>{{ s.label }} <b>{{ fmtMaybe(s.values[hover()!]) }}</b></div> }
        </div>
      }
    </div>
    <div class="sr-only" role="status" aria-live="polite">{{ hover() === null ? '' : rowText(hover()!) }}</div>

    @if (axis() && series().length > 0) {
      <ul class="legend" aria-label="Leyenda">
        @for (s of series(); track s.id) { <li><svg viewBox="0 0 22 12" aria-hidden="true"><rect x="1" y="1" width="20" height="10" rx="2" [attr.fill]="fillFor(s.tone)" [attr.stroke]="strokeFor(s.tone)" /></svg>{{ s.label }}</li> }
      </ul>
    }

    <table class="sr-only">
      <caption>{{ summary() }}</caption>
      <thead><tr><th scope="col">Período</th>@for (s of series(); track s.id) { <th scope="col">{{ s.label }}</th> }</tr></thead>
      <tbody>
        @for (c of categories(); track $index; let ci = $index) {
          <tr><th scope="row">{{ c }}</th>@for (s of series(); track s.id) { <td>{{ fmtMaybe(s.values[ci]) }}</td> }</tr>
        }
      </tbody>
    </table>
  `,
})
export class ScenarioBarsComponent {
  /** Etiquetas de los períodos (p. ej. años). */
  readonly categories = input.required<readonly string[]>();
  readonly series = input.required<readonly ScenarioSeries[]>();
  readonly unit = input('kg CO₂');
  readonly decimals = input(0);
  readonly height = input(260);
  readonly fill = input(false);
  readonly reveal = input(false);
  readonly ariaLabel = input('Comparador de escenarios');

  protected readonly pad = PAD;
  private readonly uid = uniqueId('sb');
  protected readonly hover = signal<number | null>(null);
  protected readonly active = signal(0);

  private readonly plot = viewChild.required<ElementRef<HTMLElement>>('plot');
  private readonly size = signal({ w: 560, h: 260 });
  protected readonly width = computed(() => Math.max(MIN.w, this.size().w));
  protected readonly canvasHeight = computed(() => Math.max(MIN.h, this.fill() ? this.size().h : this.height()));

  protected readonly axis = computed(() => (this.categories().length === 0 ? null : scenarioAxis(this.series())));
  protected readonly ticks = computed(() => {
    const ax = this.axis();

    return ax && ax.step > 0 ? Array.from({ length: Math.min(12, Math.round(ax.top / ax.step) + 1) }, (_, i) => i * ax.step) : [];
  });
  protected readonly left = computed(() => Math.max(34, Math.max(0, ...this.ticks().map((t) => this.fmt(t).length)) * 6.6 + 14));
  protected readonly slotW = computed(() => Math.max(10, (this.width() - this.left() - PAD.right) / Math.max(this.categories().length, 1)));
  protected readonly barW = computed(() => clamp((this.slotW() * 0.78) / Math.max(this.series().length, 1), 3, 40));
  protected readonly showValues = computed(() => this.barW() >= 30);
  protected readonly xTicks = computed(() => labelIndices(this.categories().length, (this.width() - this.left()) / 60));
  protected readonly usedTones = computed(() => TONES.filter((t) => this.series().some((s) => s.tone === t)).map((tone) => ({ tone, spec: SCENARIO_TONES[tone] })));
  protected readonly summary = computed(() => scenarioSummary(this.ariaLabel(), this.categories(), this.series(), this.unit(), this.decimals()));

  protected pid(tone: ScenarioTone): string {
    return `${this.uid}-${tone}`;
  }
  protected fillFor(tone: ScenarioTone): string {
    const spec = toneSpec(tone);

    return spec.texture === 'solid' ? spec.color : `url(#${this.pid(SCENARIO_TONES[tone] ? tone : 'reference')})`;
  }
  protected strokeFor(tone: ScenarioTone): string {
    return toneSpec(tone).color;
  }
  protected has(s: ScenarioSeries, i: number): boolean {
    return isFiniteNumber(s.values[i]);
  }
  /** Valor dibujable (los negativos no producen alturas negativas). */
  protected h(s: ScenarioSeries, i: number): number {
    return Math.max(0, s.values[i] as number);
  }
  protected y(value: number): number {
    const ax = this.axis();
    const bottom = this.canvasHeight() - PAD.bottom;

    return ax ? clamp(scaleLinear([0, ax.top], [bottom, PAD.top])(value), PAD.top, bottom) : bottom;
  }
  protected barHeight(s: ScenarioSeries, i: number): number {
    return Math.max(this.h(s, i) > 0 ? 2 : 0, this.y(0) - this.y(this.h(s, i)));
  }
  protected slotX(i: number): number {
    return this.left() + this.slotW() * i;
  }
  protected cx(i: number): number {
    return this.slotX(i) + this.slotW() / 2;
  }
  protected barX(ci: number, si: number): number {
    return this.cx(ci) - (this.barW() * this.series().length) / 2 + si * this.barW();
  }
  protected fmt(value: number): string {
    return formatDecimal(value, this.decimals());
  }
  protected fmtMaybe(value: number | null | undefined): string {
    return formatValue(value, this.decimals());
  }
  protected rowText(i: number): string {
    return `${this.categories()[i] ?? ''}: ${this.series().map((s) => `${s.label} ${this.fmtMaybe(s.values[i])}`).join(', ')} ${this.unit()}`;
  }
  protected tipLeft(): number {
    const i = this.hover();

    return i === null ? 0 : clamp(this.cx(i), 90, Math.max(90, this.width() - 90));
  }
  protected onFocus(i: number): void {
    this.active.set(i);
    this.hover.set(i);
  }
  protected onKey(event: KeyboardEvent): void {
    const next = rovingIndex(event.key, this.active(), this.categories().length);

    if (next === null) return;

    event.preventDefault();
    this.onFocus(next);
    focusPoint(this.plot().nativeElement, next);
  }

  constructor() {
    observeSize(() => this.plot(), inject(DestroyRef), (w, h) => this.size.set({ w, h }));
  }
}
