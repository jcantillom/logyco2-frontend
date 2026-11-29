import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, input, signal, viewChild } from '@angular/core';
import { Maybe, Point, bandPath, clamp, focusPoint, isFiniteNumber, labelIndices, linePath, observeSize, rovingIndex, scaleLinear, uniqueId } from './chart-geometry';
import { formatDecimal } from '../number-format';
import { PathwayBand, PathwayData, normalizeBand, pathwayAxis, pathwayRows, pathwaySummary, toleranceRange } from './pathway-chart.model';
import { REDUCTION_CHART_STYLES } from './reduction-chart.styles';

const PAD = { top: 14, right: 16, bottom: 28 };
const MIN = { w: 240, h: 120 };

/**
 * Trayectoria de reducción: línea base, meta (con zona de tolerancia ± y hitos), plan con medidas, real y banda de
 * proyección, con marcador de «hoy». Presentacional y sin datos propios: recibe series alineadas con `labels`
 * (`null` = período sin dato: la línea se corta, no se interpola).
 *
 * Codificación (el color nunca es el único canal): línea base punteada gris · meta continua verde azulado con rombos
 * en los hitos · plan guiones largos grises · real continua naranja con círculos · proyección guiones cortos naranja
 * sobre una banda rayada. El tamaño sale del contenedor (`ResizeObserver`); con `fill` ocupa su alto.
 * Teclado: Tab entra al gráfico; ← → Inicio Fin recorren los períodos.
 */
@Component({
  selector: 'app-pathway-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.fill]': 'fill()' },
  styles: [REDUCTION_CHART_STYLES, `.today { stroke: var(--c-text2); stroke-width: 1.2; }`],
  template: `
    <div class="plot" #plot [style.height.px]="fill() ? null : height()">
      <svg [attr.viewBox]="'0 0 ' + width() + ' ' + canvasHeight()" role="img" [attr.aria-label]="summary()" (pointerleave)="hover.set(null)" (keydown)="onKey($event)">
        <defs>
          <pattern [attr.id]="hatchId" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" stroke="var(--c-primary)" stroke-width="1.4" opacity="0.5" />
          </pattern>
        </defs>

        @if (axis(); as ax) {
          @for (tick of ticks(); track tick) {
            <line class="grid" [attr.x1]="left()" [attr.x2]="width() - pad.right" [attr.y1]="y(tick)" [attr.y2]="y(tick)" />
            <text class="tick" [attr.x]="left() - 6" [attr.y]="y(tick) + 4" text-anchor="end">{{ fmt(tick) }}</text>
          }
          @for (i of xTicks(); track i) {
            <text class="tick" [attr.x]="x(i)" [attr.y]="canvasHeight() - 8" [attr.text-anchor]="i === 0 ? 'start' : i === count() - 1 ? 'end' : 'middle'">{{ labels()[i] }}</text>
          }

          @if (toleranceArea(); as zone) { <path [attr.d]="zone" fill="var(--c-secondary)" opacity="0.16" /> }
          @if (isFinite(baseline())) { <line [attr.x1]="left()" [attr.x2]="width() - pad.right" [attr.y1]="y(baseline()!)" [attr.y2]="y(baseline()!)" stroke="var(--c-gray-400)" stroke-width="2" stroke-dasharray="1 5" stroke-linecap="round" /> }
          @if (bandArea(); as band) {
            <path [attr.d]="band" fill="var(--c-primary)" opacity="0.1" />
            <path [attr.d]="band" [attr.fill]="'url(#' + hatchId + ')'" />
          }
          @if (todayX(); as tx) {
            <line class="today" [attr.x1]="tx" [attr.x2]="tx" [attr.y1]="pad.top" [attr.y2]="canvasHeight() - pad.bottom" />
            <text class="direct halo" [attr.x]="tx + 4" [attr.y]="pad.top + 9">Hoy</text>
            <text class="direct" [attr.x]="tx + 4" [attr.y]="pad.top + 9">Hoy</text>
          }

          @if (plannedPath()) { <path [attr.d]="plannedPath()" fill="none" stroke="var(--c-gray-700)" stroke-width="2.2" stroke-dasharray="7 4" /> }
          @if (targetPath()) { <path [class.reveal-line]="reveal()" [attr.d]="targetPath()" fill="none" stroke="var(--c-secondary)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" /> }
          @if (projectionPath()) { <path [attr.d]="projectionPath()" fill="none" stroke="var(--c-primary)" stroke-width="2" stroke-dasharray="2 4" stroke-linecap="round" /> }
          @if (actualPath()) { <path [class.reveal-line]="reveal()" [attr.d]="actualPath()" fill="none" stroke="var(--c-primary)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" /> }

          @for (m of milestonePoints(); track m.index) {
            <path [attr.d]="diamond(m.x, m.y)" fill="var(--c-secondary)" stroke="var(--c-sf)" stroke-width="2" />
          }
          @if (count() <= 40) {
            @for (p of actualPoints(); track p.index) { <circle [attr.cx]="p.x" [attr.cy]="p.y" r="3.5" fill="var(--c-primary)" stroke="var(--c-sf)" stroke-width="2" /> }
          }

          @if (endLabels(); as ends) {
            @if (ends.target) { <text class="direct halo" [attr.x]="ends.target.x" [attr.y]="ends.target.y" text-anchor="end">{{ ends.target.text }}</text><text class="direct" [attr.x]="ends.target.x" [attr.y]="ends.target.y" text-anchor="end">{{ ends.target.text }}</text> }
            @if (ends.actual) { <text class="direct halo" [attr.x]="ends.actual.x" [attr.y]="ends.actual.y" text-anchor="end">{{ ends.actual.text }}</text><text class="direct" [attr.x]="ends.actual.x" [attr.y]="ends.actual.y" text-anchor="end">{{ ends.actual.text }}</text> }
          }

          @if (hover() !== null) {
            <line class="cursor" [attr.x1]="x(hover()!)" [attr.x2]="x(hover()!)" [attr.y1]="pad.top" [attr.y2]="canvasHeight() - pad.bottom" />
          }
          @for (row of rows(); track $index; let i = $index) {
            <rect class="hit" [attr.data-i]="i" [attr.x]="slotX(i)" [attr.y]="pad.top" [attr.width]="slotW()" [attr.height]="plotH()" role="img" [attr.aria-label]="rowText(i)"
              [attr.tabindex]="i === active() ? 0 : -1" (pointerenter)="hover.set(i)" (focus)="onFocus(i)" (blur)="hover.set(null)" />
          }
        } @else {
          <text class="empty" [attr.x]="width() / 2" [attr.y]="canvasHeight() / 2" text-anchor="middle">Sin datos para dibujar</text>
        }
      </svg>

      @if (hover() !== null && rows()[hover()!]; as row) {
        <div class="tooltip" aria-hidden="true" [style.left.px]="tipLeft()">
          <strong>{{ row.label }}{{ row.milestone ? ' · Hito' : '' }}</strong>
          @if (hasBaseline() && hover() === 0) { <div class="row">Línea base <b>{{ row.baseline }}</b></div> }
          @if (hasTarget()) { <div class="row">Meta <b>{{ row.target }}</b></div> }
          @if (hasPlanned()) { <div class="row">Plan <b>{{ row.planned }}</b></div> }
          @if (hasActual()) { <div class="row">Real <b>{{ row.actual }}</b></div> }
          @if (hasProjection()) { <div class="row">Proyección <b>{{ row.projection }}</b></div> }
        </div>
      }
    </div>
    <div class="sr-only" role="status" aria-live="polite">{{ hover() === null ? '' : rowText(hover()!) }}</div>

    @if (axis()) {
      <ul class="legend" aria-label="Leyenda">
        @if (hasBaseline()) { <li><svg viewBox="0 0 22 12" aria-hidden="true"><line x1="1" y1="6" x2="21" y2="6" stroke="var(--c-gray-400)" stroke-width="2" stroke-dasharray="1 5" stroke-linecap="round" /></svg>Línea base</li> }
        @if (hasTarget()) { <li><svg viewBox="0 0 22 12" aria-hidden="true"><line x1="0" y1="6" x2="22" y2="6" stroke="var(--c-secondary)" stroke-width="2.6" /><path d="M11 2 15 6 11 10 7 6Z" fill="var(--c-secondary)" /></svg>Meta{{ milestones().length ? ' (rombos: hitos)' : '' }}</li> }
        @if (toleranceArea()) { <li><svg viewBox="0 0 22 12" aria-hidden="true"><rect x="0" y="1" width="22" height="10" fill="var(--c-secondary)" opacity="0.16" /></svg>Zona «vas al ritmo» ±{{ tolText() }} %</li> }
        @if (hasPlanned()) { <li><svg viewBox="0 0 22 12" aria-hidden="true"><line x1="0" y1="6" x2="22" y2="6" stroke="var(--c-gray-700)" stroke-width="2.2" stroke-dasharray="7 4" /></svg>Plan con medidas</li> }
        @if (hasActual()) { <li><svg viewBox="0 0 22 12" aria-hidden="true"><line x1="0" y1="6" x2="22" y2="6" stroke="var(--c-primary)" stroke-width="2.6" /><circle cx="11" cy="6" r="3.3" fill="var(--c-primary)" /></svg>Real</li> }
        @if (hasProjection()) { <li><svg viewBox="0 0 22 12" aria-hidden="true"><rect x="0" y="1" width="22" height="10" fill="var(--c-primary)" opacity="0.1" /><rect x="0" y="1" width="22" height="10" [attr.fill]="'url(#' + hatchId + ')'" /><line x1="0" y1="6" x2="22" y2="6" stroke="var(--c-primary)" stroke-width="2" stroke-dasharray="2 4" /></svg>Proyección (rango)</li> }
      </ul>
    }

    <table class="sr-only">
      <caption>{{ summary() }}</caption>
      <thead><tr><th scope="col">Período</th><th scope="col">Línea base</th><th scope="col">Meta</th><th scope="col">Plan</th><th scope="col">Real</th><th scope="col">Proyección</th><th scope="col">Hito</th></tr></thead>
      <tbody>
        @for (row of rows(); track $index) {
          <tr><th scope="row">{{ row.label }}</th><td>{{ row.baseline }}</td><td>{{ row.target }}</td><td>{{ row.planned }}</td><td>{{ row.actual }}</td><td>{{ row.projection }}</td><td>{{ row.milestone ? 'Sí' : 'No' }}</td></tr>
        }
      </tbody>
    </table>
  `,
})
export class PathwayChartComponent {
  /** Etiquetas de los períodos (p. ej. años o meses), una por punto. */
  readonly labels = input.required<readonly string[]>();
  readonly baseline = input<Maybe>(null);
  readonly target = input<readonly Maybe[]>([]);
  readonly planned = input<readonly Maybe[]>([]);
  readonly actual = input<readonly Maybe[]>([]);
  readonly projection = input<readonly (PathwayBand | null | undefined)[]>([]);
  /** ±% alrededor de la meta («vas al ritmo»); `null` = sin zona. */
  readonly tolerancePct = input<Maybe>(null);
  /** Índices de `labels` que son hitos de la meta. */
  readonly milestones = input<readonly number[]>([]);
  /** Índice del período actual («Hoy»); `null` = sin marcador. */
  readonly todayIndex = input<number | null>(null);
  readonly unit = input('kg CO₂');
  /** Decimales máximos de las cifras (es-CO). */
  readonly decimals = input(0);
  readonly height = input(250);
  /** Ocupa el alto de su contenedor (con tope lo pone el contenedor). */
  readonly fill = input(false);
  /** Eje Y desde cero; por defecto se ajusta al rango real (las trayectorias parten de una base alta). */
  readonly zeroBased = input(false);
  /** Dibuja las líneas de meta y real una vez al montarse (respeta `prefers-reduced-motion`). */
  readonly reveal = input(false);
  readonly ariaLabel = input('Trayectoria de reducción');

  protected readonly pad = PAD;
  protected readonly hatchId = uniqueId('pw-hatch');
  protected readonly hover = signal<number | null>(null);
  protected readonly active = signal(0);

  private readonly plot = viewChild.required<ElementRef<HTMLElement>>('plot');
  private readonly size = signal({ w: 560, h: 250 });
  protected readonly width = computed(() => Math.max(MIN.w, this.size().w));
  protected readonly canvasHeight = computed(() => Math.max(MIN.h, this.fill() ? this.size().h : this.height()));
  protected readonly count = computed(() => this.labels().length);

  private readonly data = computed<PathwayData>(() => ({ labels: this.labels(), baseline: this.baseline(), target: this.target(), planned: this.planned(), actual: this.actual(), projection: this.projection(), tolerancePct: this.tolerancePct() }));
  protected readonly axis = computed(() => (this.count() === 0 ? null : pathwayAxis(this.data(), this.zeroBased())));
  protected readonly ticks = computed(() => {
    const ax = this.axis();

    if (!ax || ax.step <= 0) return [];

    return Array.from({ length: Math.min(12, Math.round((ax.top - ax.bottom) / ax.step) + 1) }, (_, i) => ax.bottom + i * ax.step);
  });
  protected readonly left = computed(() => Math.max(34, Math.max(0, ...this.ticks().map((t) => this.fmt(t).length)) * 6.6 + 14));
  protected readonly plotH = computed(() => Math.max(10, this.canvasHeight() - PAD.top - PAD.bottom));
  protected readonly plotW = computed(() => Math.max(10, this.width() - this.left() - PAD.right));
  protected readonly slotW = computed(() => (this.count() <= 1 ? this.plotW() : this.plotW() / (this.count() - 1)));
  protected readonly xTicks = computed(() => labelIndices(this.count(), this.plotW() / 72));

  protected readonly rows = computed(() => pathwayRows(this.data(), this.milestones(), this.decimals()));
  protected readonly summary = computed(() => pathwaySummary(this.ariaLabel(), this.data(), this.unit(), this.decimals()));
  protected readonly hasBaseline = computed(() => isFiniteNumber(this.baseline()));
  protected readonly hasTarget = computed(() => this.target().some(isFiniteNumber));
  protected readonly hasPlanned = computed(() => this.planned().some(isFiniteNumber));
  protected readonly hasActual = computed(() => this.actual().some(isFiniteNumber));
  protected readonly hasProjection = computed(() => this.projection().some((b) => normalizeBand(b) !== null));
  protected readonly tolText = computed(() => formatDecimal(this.tolerancePct() ?? 0, 1));

  protected readonly isFinite = isFiniteNumber;

  /** Punto `i` del eje X: los extremos coinciden con los bordes del área de trazado. */
  protected x(i: number): number {
    const n = this.count();

    return n <= 1 ? this.left() + this.plotW() / 2 : this.left() + (i / (n - 1)) * this.plotW();
  }
  protected slotX(i: number): number {
    return this.x(i) - this.slotW() / 2;
  }
  /** Eje Y recortado al área de trazado: ningún valor sale del lienzo ni produce `NaN`. */
  protected y(value: number): number {
    const ax = this.axis();

    if (!ax) return PAD.top + this.plotH();

    const scale = scaleLinear([ax.bottom, ax.top], [PAD.top + this.plotH(), PAD.top]);

    return clamp(scale(value), PAD.top, PAD.top + this.plotH());
  }
  protected fmt(value: number): string {
    return formatDecimal(value, this.decimals());
  }
  protected diamond(cx: number, cy: number): string {
    return `M${cx.toFixed(1)} ${(cy - 6).toFixed(1)} L${(cx + 6).toFixed(1)} ${cy.toFixed(1)} L${cx.toFixed(1)} ${(cy + 6).toFixed(1)} L${(cx - 6).toFixed(1)} ${cy.toFixed(1)} Z`;
  }

  private points(values: readonly Maybe[]): (Point | null)[] {
    return Array.from({ length: this.count() }, (_, i) => (isFiniteNumber(values[i]) ? { x: this.x(i), y: this.y(values[i] as number) } : null));
  }
  protected readonly targetPath = computed(() => linePath(this.points(this.target())));
  protected readonly plannedPath = computed(() => linePath(this.points(this.planned())));
  protected readonly actualPath = computed(() => linePath(this.points(this.actual())));
  protected readonly projectionPath = computed(() => linePath(this.points(this.projection().map((b) => normalizeBand(b)?.mid))));
  protected readonly actualPoints = computed(() => this.points(this.actual()).flatMap((p, index) => (p ? [{ ...p, index }] : [])));
  protected readonly milestonePoints = computed(() =>
    this.milestones().flatMap((index) => {
      const p = this.points(this.target())[index];

      return p ? [{ ...p, index }] : [];
    }),
  );
  protected readonly bandArea = computed(() => {
    const bands = Array.from({ length: this.count() }, (_, i) => normalizeBand(this.projection()[i]));

    return bandPath(
      bands.map((b, i) => (b ? { x: this.x(i), y: this.y(b.high) } : null)),
      bands.map((b, i) => (b ? { x: this.x(i), y: this.y(b.low) } : null)),
    );
  });
  protected readonly toleranceArea = computed(() => {
    const ranges = Array.from({ length: this.count() }, (_, i) => toleranceRange(this.target()[i], this.tolerancePct()));

    return bandPath(
      ranges.map((r, i) => (r ? { x: this.x(i), y: this.y(r.high) } : null)),
      ranges.map((r, i) => (r ? { x: this.x(i), y: this.y(r.low) } : null)),
    );
  });
  protected readonly todayX = computed(() => {
    const i = this.todayIndex();

    return i !== null && Number.isInteger(i) && i >= 0 && i < this.count() ? this.x(i) : null;
  });
  /** Etiquetas directas solo en los extremos: valor final de la meta y último dato real. */
  protected readonly endLabels = computed(() => {
    const last = (values: readonly Maybe[]): number => {
      for (let i = Math.min(values.length, this.count()) - 1; i >= 0; i -= 1) if (isFiniteNumber(values[i])) return i;

      return -1;
    };
    const t = last(this.target());
    const a = last(this.actual());
    const ty = t >= 0 ? this.y(this.target()[t] as number) : 0;
    const ay = a >= 0 ? this.y(this.actual()[a] as number) : 0;
    const swap = a >= 0 && t >= 0 && ay < ty;
    const right = this.width() - PAD.right;

    return {
      target: t >= 0 ? { x: Math.min(this.x(t), right), y: clamp(swap ? ty + 16 : ty - 8, PAD.top + 10, PAD.top + this.plotH() - 2), text: `Meta ${this.fmt(this.target()[t] as number)}` } : null,
      actual: a >= 0 ? { x: Math.min(this.x(a), right), y: clamp(swap ? ay - 8 : ay + 16, PAD.top + 10, PAD.top + this.plotH() - 2), text: `Real ${this.fmt(this.actual()[a] as number)}` } : null,
    };
  });

  protected rowText(i: number): string {
    const r = this.rows()[i];

    if (!r) return '';

    const bits = [`Meta ${r.target}`];

    if (this.hasPlanned()) bits.push(`Plan ${r.planned}`);
    if (this.hasActual()) bits.push(`Real ${r.actual}`);
    if (this.hasProjection()) bits.push(`Proyección ${r.projection}`);

    return `${r.label}${r.milestone ? ' (hito)' : ''}: ${bits.join(', ')} ${this.unit()}`;
  }
  protected tipLeft(): number {
    const i = this.hover();

    return i === null ? 0 : clamp(this.x(i), 80, Math.max(80, this.width() - 80));
  }
  protected onFocus(i: number): void {
    this.active.set(i);
    this.hover.set(i);
  }
  protected onKey(event: KeyboardEvent): void {
    const next = rovingIndex(event.key, this.active(), this.count());

    if (next === null) return;

    event.preventDefault();
    this.onFocus(next);
    focusPoint(this.plot().nativeElement, next);
  }

  constructor() {
    observeSize(() => this.plot(), inject(DestroyRef), (w, h) => this.size.set({ w, h }));
  }
}
