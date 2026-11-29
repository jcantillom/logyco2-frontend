import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { GRANULARITY_TEXT, Granularity } from '../../domain/models/granularity';
import { ReportRow } from '../../domain/models/reports';
import { observeSize, rovingIndex, uniqueId } from '../../shared/ui/charts/chart-geometry';
import { formatCount, formatDecimal } from '../../shared/ui/number-format';
import {
  Annotation, ENTER_MS, MORPH_MS, Transition, areaStrokes, annotationPlan, barWidthOf, centerX, chartPoints, chartStats, clampCenter, fitLabels, indexAtX, kindFor, labelPlan, niceAxis, plotBox,
  plotHeight, plotWidth, pointText, staggerStep, tickTarget, tickText, tipPosition, transitionFor, valueY,
} from './reports-chart.model';
import { REDUCED_MOTION } from './reports-motion';

/** Alto mínimo del SVG si la caja medida es degenerada (el área de dibujo queda de ~54 px). */
const FLOOR_H = 110;
const TIP_W = 204;
const TIP_H = 118;
const LABEL_NAME = { peak: 'Pico', last: 'Último', min: 'Mín.' } as const;
const kg = (n: number): string => formatCount(Math.round(n));

/**
 * Gráfica de «Reportes»: emisiones (kg CO₂) por periodo, dibujada del tamaño real de su caja (`ResizeObserver`, 1 unidad = 1 px: el texto nunca se encoge).
 * Hasta 40 periodos son barras de punta redondeada; con más (días y semanas de rangos largos, hasta ~366) es un área con línea suave. Marca el pico, el mínimo y el
 * último periodo, la línea del promedio, y lleva globo (kg CO₂, viajes, km y participación), navegación con flechas, resumen accesible y tabla alternativa.
 * Solo dibuja lo que el servidor calculó: no hay comparación con el periodo anterior porque el endpoint no la entrega.
 *
 * Movimiento (decoración, nunca retrasa el dato): entrada escalonada al cargar o cambiar de forma (barras que suben, línea que se dibuja, área que aparece), los
 * valores se deslizan si cambian con la misma forma, y al pasar el puntero la barra se eleva con un halo suave. Solo `transform`, `opacity` y
 * `stroke-dashoffset`; con `prefers-reduced-motion` (o el valor inyectado en pruebas) todo se aplica al instante; un cambio de tamaño no anima.
 */
@Component({
  selector: 'app-reports-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.still]': 'still()' },
  styles: [
    `
      :host { display: flex; flex-direction: column; gap: 8px; min-width: 0; min-height: 0; }
      .top { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 2px 16px; }
      h2 { margin: 0; font-size: 1rem; letter-spacing: -0.01em; color: var(--c-head); }
      .sub { margin: 0; font-size: 0.8rem; color: var(--c-text2); }
      .facts { display: flex; flex-wrap: wrap; gap: 2px 18px; margin: 0; font-size: 0.8rem; color: var(--c-text2); }
      .facts div { display: inline-flex; gap: 5px; align-items: baseline; }
      .facts dt { font-weight: 600; }
      .facts dd { margin: 0; font-weight: 700; color: var(--c-head); font-variant-numeric: tabular-nums; }
      .plot { position: relative; flex: 1 1 0; min-height: 96px; min-width: 0; }
      svg { position: absolute; inset: 0; display: block; overflow: visible; touch-action: pan-y; }
      svg:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; border-radius: 6px; }
      text { font-variant-numeric: tabular-nums; }
      .grid { stroke: var(--c-bd); stroke-width: 1; opacity: 0.55; }
      .base { stroke: var(--c-bd); stroke-width: 1.5; }
      .tick, .xl { fill: var(--c-text2); font-size: 12px; }
      .tick { text-anchor: end; }
      .xl { text-anchor: middle; }
      .xl.partial { font-style: italic; }
      .unit { fill: var(--c-text2); font-size: 12px; font-weight: 700; }
      .stop-a { stop-color: var(--c-primary-600); }
      .stop-b { stop-color: var(--c-primary); }
      .stop-c { stop-color: var(--c-primary); }
      .stop-d { stop-color: var(--c-primary-700); }
      .stop-e { stop-color: var(--c-primary); stop-opacity: 0.34; }
      .stop-f { stop-color: var(--c-primary); stop-opacity: 0.02; }
      .stop-s0, .stop-s2 { stop-color: var(--c-sf); stop-opacity: 0; }
      .stop-s1 { stop-color: var(--c-sf); stop-opacity: 0.5; }
      .bar, .fx { transform: translate(var(--x), var(--y)); }
      .bar { transition: opacity 150ms ease; translate: 0 0; }
      .bar.partial { stroke: var(--c-primary-700); stroke-width: 1.5; stroke-dasharray: 4 3; }
      .bar.on { translate: 0 -3px; transition: opacity 150ms ease, translate 180ms cubic-bezier(0.22, 1, 0.36, 1); }
      .bar.dim { opacity: 0.42; }
      .glow { fill: var(--c-primary); opacity: 0; filter: blur(8px); transform: translate(var(--x), var(--y)); transition: opacity 200ms ease; pointer-events: none; }
      .glow.show { opacity: 0.38; }
      .shine { pointer-events: none; opacity: 0; }
      .avg { stroke: var(--c-head); stroke-width: 1.3; stroke-dasharray: 5 4; opacity: 0.6; }
      .halo { paint-order: stroke; stroke: var(--c-sf); stroke-width: 4px; stroke-linejoin: round; }
      .note { fill: var(--c-head); font-size: 12px; font-weight: 700; text-anchor: middle; }
      .avgl { fill: var(--c-text2); font-size: 12px; font-weight: 600; text-anchor: end; }
      .line { fill: none; stroke: var(--c-primary); stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
      .mk { fill: var(--c-primary-700); stroke: var(--c-sf); stroke-width: 2; }
      .mk.min { fill: var(--c-sf); stroke: var(--c-primary-700); stroke-width: 2; }
      .pulse { fill: none; stroke: var(--c-primary); stroke-width: 2; opacity: 0; transform-box: fill-box; transform-origin: center; }
      .cross { stroke: var(--c-head); stroke-width: 1; stroke-dasharray: 3 3; opacity: 0; transition: opacity 150ms ease, transform 90ms linear; }
      .cursor { fill: var(--c-sf); stroke: var(--c-primary-700); stroke-width: 2.5; opacity: 0; transition: opacity 150ms ease, transform 90ms linear; }
      .cross.show, .cursor.show { opacity: 1; }
      .tip { position: absolute; left: 0; top: 0; z-index: 2; box-sizing: border-box; width: ${TIP_W}px; padding: 8px 10px; border: 1px solid var(--c-bd); border-radius: 10px; background: var(--c-sf); box-shadow: 0 10px 28px color-mix(in srgb, var(--c-head) 22%, transparent); color: var(--c-text2); font-size: 0.8rem; line-height: 1.35; pointer-events: none; opacity: 0; scale: 0.96; transition: opacity 150ms ease, scale 150ms ease, transform 90ms linear; }
      .tip.show { opacity: 1; scale: 1; }
      .tip b { display: block; margin-bottom: 3px; color: var(--c-head); font-size: 0.86rem; }
      .tip dl { display: grid; grid-template-columns: auto auto; gap: 1px 12px; margin: 0; }
      .tip dt { margin: 0; }
      .tip dd { margin: 0; text-align: right; font-weight: 700; color: var(--c-head); font-variant-numeric: tabular-nums; }
      .tip small { display: block; margin-top: 3px; font-style: italic; }
      .legend { display: flex; flex-wrap: wrap; gap: 2px 16px; margin: 0; padding: 0; list-style: none; font-size: 0.78rem; color: var(--c-text2); }
      .legend li { display: inline-flex; align-items: center; gap: 6px; }
      .legend i { display: inline-block; box-sizing: border-box; flex: none; }
      .legend .sw { width: 12px; height: 12px; border-radius: 4px; background: linear-gradient(var(--c-primary-600), var(--c-primary)); }
      .legend .pk { width: 12px; height: 12px; border-radius: 4px; background: linear-gradient(var(--c-primary), var(--c-primary-700)); }
      .legend .pt { width: 12px; height: 12px; border-radius: 4px; border: 1.5px dashed var(--c-primary-700); }
      .legend .av { width: 18px; height: 0; border-top: 2px dashed var(--c-head); opacity: 0.7; }
      .legend .lt { width: 10px; height: 10px; border-radius: 50%; background: var(--c-primary-700); border: 2px solid var(--c-sf); box-shadow: 0 0 0 1.5px var(--c-primary-700); }
      .none { margin: auto; color: var(--c-text2); font-size: 0.9rem; }

      .morph .bar, .morph .fx { transition: transform ${MORPH_MS}ms cubic-bezier(0.22, 1, 0.36, 1), opacity 150ms ease; }
      .morph .glow { transition: opacity 200ms ease, transform ${MORPH_MS}ms cubic-bezier(0.22, 1, 0.36, 1); }
      .enter-a .bar, .enter-a .fx { animation: rise-a ${ENTER_MS}ms cubic-bezier(0.22, 1, 0.36, 1) backwards; }
      .enter-b .bar, .enter-b .fx { animation: rise-b ${ENTER_MS}ms cubic-bezier(0.22, 1, 0.36, 1) backwards; }
      .enter-a .shine { animation: shine-a 900ms ease-in-out 700ms 1 both; }
      .enter-b .shine { animation: shine-b 900ms ease-in-out 700ms 1 both; }
      .enter-a .line { stroke-dasharray: 1; animation: draw-a 760ms cubic-bezier(0.22, 1, 0.36, 1) backwards; }
      .enter-b .line { stroke-dasharray: 1; animation: draw-b 760ms cubic-bezier(0.22, 1, 0.36, 1) backwards; }
      .enter-a .area { animation: fade-a 620ms ease-out 140ms backwards; }
      .enter-b .area { animation: fade-b 620ms ease-out 140ms backwards; }
      .enter-a .late { animation: fade-a 320ms ease-out 560ms backwards; }
      .enter-b .late { animation: fade-b 320ms ease-out 560ms backwards; }
      .enter-a .pulse { animation: pulse-a 2.6s ease-out 900ms 2 both; }
      .enter-b .pulse { animation: pulse-b 2.6s ease-out 900ms 2 both; }
      @keyframes rise-a { from { transform: translate(var(--x), var(--y0)); } }
      @keyframes rise-b { from { transform: translate(var(--x), var(--y0)); } }
      @keyframes shine-a { 0% { opacity: 0; transform: translateX(-60%); } 30% { opacity: 1; } 100% { opacity: 0; transform: translateX(160%); } }
      @keyframes shine-b { 0% { opacity: 0; transform: translateX(-60%); } 30% { opacity: 1; } 100% { opacity: 0; transform: translateX(160%); } }
      @keyframes draw-a { from { stroke-dashoffset: 1; } }
      @keyframes draw-b { from { stroke-dashoffset: 1; } }
      @keyframes fade-a { from { opacity: 0; translate: 0 8px; } }
      @keyframes fade-b { from { opacity: 0; translate: 0 8px; } }
      @keyframes pulse-a { 0% { opacity: 0.7; transform: scale(1); } 100% { opacity: 0; transform: scale(3); } }
      @keyframes pulse-b { 0% { opacity: 0.7; transform: scale(1); } 100% { opacity: 0; transform: scale(3); } }
      :host(.still) * { animation: none !important; transition: none !important; }
      @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
    `,
  ],
  template: `
    <header class="top">
      <div>
        <h2>Emisiones por periodo</h2>
        <p class="sub" data-testid="chart-sub">{{ subtitle() }}</p>
      </div>
      @if (stats().peak; as peak) {
        <dl class="facts" data-testid="chart-facts">
          <div><dt>Pico</dt><dd>{{ points()[peak.index].label }} · {{ kg(peak.value) }}</dd></div>
          @if (stats().withData > 1) { <div><dt>Promedio</dt><dd>{{ kg(stats().mean ?? 0) }}</dd></div> }
          @if (stats().last; as last) { <div><dt>Último</dt><dd>{{ points()[last.index].label }} · {{ kg(last.value) }}</dd></div> }
        </dl>
      }
    </header>

    <div class="plot" #plot>
      @if (stats().withData === 0) {
        <p class="none" data-testid="chart-none">Sin viajes en este rango</p>
      } @else {
        <svg #svg [attr.viewBox]="'0 0 ' + geo().box.width + ' ' + geo().box.height" [attr.width]="geo().box.width" [attr.height]="geo().box.height" role="img" tabindex="0" [attr.aria-label]="summary()" [attr.aria-describedby]="uid + '-live'"
          (keydown)="onKey($event)" (focus)="onFocus()" (blur)="clear()" (pointermove)="onMove($event)" (pointerleave)="clear()" data-testid="chart-svg">
          <defs>
            <linearGradient [attr.id]="uid + '-bar'" x1="0" y1="0" x2="0" y2="1"><stop class="stop-a" offset="0" /><stop class="stop-b" offset="1" /></linearGradient>
            <linearGradient [attr.id]="uid + '-peak'" x1="0" y1="0" x2="0" y2="1"><stop class="stop-c" offset="0" /><stop class="stop-d" offset="1" /></linearGradient>
            <linearGradient [attr.id]="uid + '-area'" x1="0" y1="0" x2="0" y2="1"><stop class="stop-e" offset="0" /><stop class="stop-f" offset="1" /></linearGradient>
            <linearGradient [attr.id]="uid + '-shine'" x1="0" y1="0" x2="1" y2="0"><stop class="stop-s0" offset="0" /><stop class="stop-s1" offset="0.5" /><stop class="stop-s2" offset="1" /></linearGradient>
            <clipPath [attr.id]="uid + '-clip'"><rect [attr.x]="geo().box.left" [attr.y]="geo().box.top - 1" [attr.width]="geo().plotW" [attr.height]="geo().plotH + 1" /></clipPath>
            @if (geo().peakBar; as pb) { <clipPath [attr.id]="uid + '-pk'"><rect x="0" y="0" [attr.width]="pb.w" [attr.height]="geo().plotH + 8" [attr.rx]="geo().rx" /></clipPath> }
          </defs>

          <text class="unit" x="0" y="11">{{ unitText() }}</text>
          @for (t of geo().ticks; track t.value) {
            <line class="grid" [attr.x1]="geo().box.left" [attr.x2]="geo().box.left + geo().plotW" [attr.y1]="t.y" [attr.y2]="t.y" />
            <text class="tick" [attr.x]="geo().box.left - 10" [attr.y]="t.y + 4" data-testid="chart-tick">{{ t.label }}</text>
          }
          <line class="base" [attr.x1]="geo().box.left" [attr.x2]="geo().box.left + geo().plotW" [attr.y1]="geo().baseY" [attr.y2]="geo().baseY" />
          @for (l of geo().xlabels; track l.i) { <text class="xl" [class.partial]="points()[l.i].partial" [attr.x]="l.x" [attr.y]="geo().baseY + 20" data-testid="chart-xlabel">{{ points()[l.i].label }}</text> }

          <g [class.morph]="morphing()" [class.enter-a]="enter() && gen() % 2 === 0" [class.enter-b]="enter() && gen() % 2 === 1">
            <g [attr.clip-path]="'url(#' + uid + '-clip)'">
              @if (kind() === 'bars') {
                @if (glow(); as g) { <rect class="glow" [class.show]="active() !== null" x="0" y="0" [attr.width]="g.w" [attr.height]="geo().plotH + 8" [attr.rx]="geo().rx" [style.--x]="g.x + 'px'" [style.--y]="g.y + 'px'" /> }
                @for (b of geo().bars; track b.i) {
                  <rect class="bar" data-testid="chart-bar" [class.peak]="b.peak" [class.partial]="b.partial" [class.on]="active() === b.i" [class.dim]="active() !== null && active() !== b.i" x="0" y="0" [attr.width]="b.w" [attr.height]="geo().plotH + 8" [attr.rx]="geo().rx"
                    [attr.fill]="'url(#' + uid + (b.peak ? '-peak)' : '-bar)')" [style.--x]="b.x + 'px'" [style.--y]="b.y + 'px'" [style.--y0]="geo().baseY + 'px'" [style.animation-delay.ms]="b.i * stagger()" />
                }
                @if (geo().peakBar; as pb) {
                  <g class="fx" [style.--x]="pb.x + 'px'" [style.--y]="pb.y + 'px'" [style.--y0]="geo().baseY + 'px'" [style.animation-delay.ms]="pb.i * stagger()" [attr.clip-path]="'url(#' + uid + '-pk)'" aria-hidden="true">
                    <rect class="shine" [attr.fill]="'url(#' + uid + '-shine)'" x="0" y="0" [attr.width]="pb.w" [attr.height]="geo().plotH + 8" />
                  </g>
                }
              } @else {
                @for (a of geo().strokes.areas; track $index) { <path class="area" [attr.d]="a" [attr.fill]="'url(#' + uid + '-area)'" /> }
                @for (l of geo().strokes.lines; track $index) { <path class="line" [attr.d]="l" pathLength="1" data-testid="chart-line" /> }
              }
            </g>

            @if (geo().avgY !== null && stats().withData > 1) {
              <line class="avg late" [attr.x1]="geo().box.left" [attr.x2]="geo().box.left + geo().plotW" [attr.y1]="geo().avgY" [attr.y2]="geo().avgY" data-testid="chart-avg" />
              <text class="avgl halo late" [attr.x]="geo().box.left + geo().plotW - 2" [attr.y]="(geo().avgY ?? 0) - 6">Promedio {{ kg(stats().mean ?? 0) }}</text>
            }
            @for (n of geo().notes; track n.index) {
              @if (n.markerY !== null) {
                <g class="late">
                  @if (n.kinds.includes('last')) { <circle class="pulse" [attr.cx]="n.x" [attr.cy]="n.markerY" r="6" /> }
                  <circle class="mk" [class.min]="!n.kinds.includes('peak') && !n.kinds.includes('last')" [attr.cx]="n.x" [attr.cy]="n.markerY" [attr.r]="n.kinds.includes('min') ? 4.5 : 5" data-testid="chart-marker" />
                </g>
              }
              @if (n.show) { <text class="note halo late" [attr.x]="n.tx" [attr.y]="n.ty" data-testid="chart-note">{{ n.text }}</text> }
            }

            @if (kind() === 'area') {
              <line class="cross" [class.show]="active() !== null" [attr.y1]="geo().box.top" [attr.y2]="geo().baseY" x1="0" x2="0" [style.transform]="'translateX(' + cursor().x + 'px)'" />
              <circle class="cursor" [class.show]="active() !== null && cursor().y !== null" r="5.5" cx="0" cy="0" [style.transform]="'translate(' + cursor().x + 'px,' + (cursor().y ?? 0) + 'px)'" />
            }
          </g>
        </svg>
        <div class="tip" [class.show]="active() !== null" aria-hidden="true" [style.transform]="'translate(' + tip().x + 'px,' + tip().y + 'px)'" data-testid="chart-tip">
          @if (shown(); as p) {
            <b>{{ p.label }}</b>
            @if (p.empty || p.value === null) { <span>Sin viajes</span> } @else {
              <dl>
                <dt>Emisiones</dt><dd>{{ kg(p.value) }} kg CO₂</dd>
                <dt>Viajes</dt><dd>{{ count(p.trips) }}</dd>
                <dt>Distancia</dt><dd>{{ p.distanceKm === null ? '—' : kg(p.distanceKm) + ' km' }}</dd>
                <dt>Participación</dt><dd>{{ p.sharePct === null ? '—' : dec(p.sharePct) + ' %' }}</dd>
              </dl>
              @if (p.partial) { <small>Periodo parcial</small> }
            }
          }
        </div>
        <div class="sr-only" [id]="uid + '-live'" aria-live="polite" data-testid="chart-live">{{ live() }}</div>
      }
    </div>

    <ul class="legend" aria-label="Leyenda" data-testid="chart-legend">
      <li><i class="sw" aria-hidden="true"></i>kg CO₂ por periodo</li>
      @if (kind() === 'bars' && stats().peak) { <li><i class="pk" aria-hidden="true"></i>Pico</li> }
      @if (stats().withData > 1) { <li><i class="av" aria-hidden="true"></i>Promedio</li> }
      <li><i class="lt" aria-hidden="true"></i>Último periodo</li>
      @if (hasPartial()) { <li data-testid="chart-legend-partial"><i class="pt" aria-hidden="true"></i>Periodo parcial</li> }
    </ul>

    <div class="sr-only"><table data-testid="chart-table">
      <caption>Emisiones por periodo</caption>
      <thead><tr><th scope="col">Periodo</th><th scope="col">kg CO₂</th><th scope="col">Viajes</th><th scope="col">Distancia km</th><th scope="col">% del total</th></tr></thead>
      <tbody>@for (p of points(); track p.key) {
        <tr><th scope="row">{{ p.label }}</th><td>{{ p.value === null ? 'Sin viajes' : kg(p.value) }}</td><td>{{ p.empty ? '—' : count(p.trips) }}</td><td>{{ p.distanceKm === null ? '—' : kg(p.distanceKm) }}</td><td>{{ p.sharePct === null ? '—' : dec(p.sharePct) }}</td></tr>
      }</tbody>
    </table></div>
  `,
})
export class ReportsChartComponent {
  /** Filas del servidor, en orden; el periodo sin viajes queda como hueco. */
  readonly rows = input.required<readonly ReportRow[]>();
  /** Total de kg CO₂ del rango (el del servidor): de él sale la participación de cada periodo. */
  readonly totalKg = input.required<number>();
  readonly granularity = input.required<Granularity>();
  /** Rango pedido, ya en texto («1 ene 2026 – 31 dic 2026»); vacío si el servidor no lo dio. */
  readonly periodText = input('');

  protected readonly uid = uniqueId('rpc');
  protected readonly kg = kg;
  protected readonly count = formatCount;
  protected readonly dec = (n: number): string => formatDecimal(n, 1);

  private readonly reducedFn = inject(REDUCED_MOTION);
  private readonly plotRef = viewChild<ElementRef<HTMLElement>>('plot');
  private readonly svgRef = viewChild<ElementRef<SVGSVGElement>>('svg');
  private readonly size = signal({ w: 640, h: 280 });
  protected readonly still = signal(false);
  protected readonly gen = signal(0);
  protected readonly enter = signal(false);
  protected readonly morphing = signal(false);
  protected readonly active = signal<number | null>(null);
  /** Posición del puntero en el SVG; `null` si el índice lo movió el teclado. */
  private readonly pointer = signal<{ x: number; y: number } | null>(null);
  /** Último periodo mostrado en el globo: se conserva mientras el globo se desvanece. */
  private readonly lastShown = signal(0);
  private previous: { count: number; granularity: string } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  protected readonly points = computed(() => chartPoints(this.rows(), this.totalKg()));
  protected readonly stats = computed(() => chartStats(this.points().map((p) => p.value)));
  protected readonly kind = computed(() => kindFor(this.points().length));
  protected readonly stagger = computed(() => (this.enter() ? staggerStep(this.points().length) : 0));
  protected readonly hasPartial = computed(() => this.points().some((p) => p.partial));
  protected readonly subtitle = computed(() => {
    const unit = GRANULARITY_TEXT[this.granularity()].adjective;
    const n = this.points().length;

    return `Serie ${unit} · ${formatCount(n)} ${n === 1 ? 'periodo' : 'periodos'}${this.periodText() ? ` · ${this.periodText()}` : ''}`;
  });
  protected readonly unitText = computed(() => (this.geo().axis.divisor === 1 ? 'kg CO₂' : 'kg CO₂ (M = millones)'));

  protected readonly geo = computed(() => {
    const pts = this.points();
    const count = pts.length;
    const height = Math.max(this.size().h, FLOOR_H);
    const peakValue = Math.max(0, ...pts.map((p) => p.value ?? 0));
    const axis = niceAxis(peakValue, tickTarget(height - 56));
    const box = plotBox(Math.max(this.size().w, 240), height, axis);
    const plotW = plotWidth(box);
    const plotH = plotHeight(box);
    const baseY = box.top + plotH;
    const bw = barWidthOf(count, box);
    const rx = Math.min(7, bw / 2);
    const peakIndex = this.stats().peak?.index ?? -1;
    const bars = pts.flatMap((p, i) => {
      if (p.value === null) return [];

      const y = Math.min(valueY(p.value, axis, box), p.value > 0 ? baseY - 3 : baseY);

      return [{ i, x: centerX(i, count, box) - bw / 2, y, w: bw, partial: p.partial, peak: i === peakIndex && this.kind() === 'bars' }];
    });
    const coords = pts.map((p, i) => (p.value === null ? null : { x: centerX(i, count, box), y: valueY(p.value, axis, box) }));
    const slot = plotW / Math.max(1, count);
    const plan = annotationPlan(pts.map((p) => p.value), slot);
    const raw = plan.map((a: Annotation) => {
      const c = coords[a.index]!;
      const text = this.noteText(a, pts[a.index].value ?? 0);
      const w = text.length * 7.4 + 8;
      const tx = clampCenter(c.x, w, box.left, box.left + plotW);

      return { index: a.index, kinds: a.kinds, text, w, x: c.x, tx, ty: Math.max(14, c.y - 11), markerY: this.kind() === 'area' || a.kinds.includes('last') || a.kinds.includes('min') ? c.y : null };
    });
    // Prioridad de rótulo: pico, último, mínimo; un rótulo que se encima con otro ya aceptado se omite (su marcador se conserva).
    const order = [...raw].sort((a, b) => rank(a.kinds) - rank(b.kinds));
    const fits = fitLabels(order.map((n) => ({ x: n.tx, w: n.w })));
    const shown = new Set(order.filter((_, i) => fits[i]).map((n) => n.index));
    const notes = raw.map((n) => ({ ...n, show: shown.has(n.index) }));
    const mean = this.stats().mean;
    const peakBar = bars.find((b) => b.peak) ?? null;

    return {
      box, axis, plotW, plotH, baseY, rx, bars, peakBar, notes,
      ticks: axis.ticks.map((value) => ({ value, y: valueY(value, axis, box), label: tickText(value, axis) })),
      xlabels: labelPlan(pts.map((p) => p.label), box).map((i) => ({ i, x: centerX(i, count, box) })),
      strokes: areaStrokes(coords, baseY),
      avgY: mean === null ? null : valueY(mean, axis, box),
      coords,
    };
  });

  /** Posición del halo: la de la última barra señalada (se queda ahí mientras se desvanece y se desliza de una a otra). */
  protected readonly glow = computed(() => {
    const i = this.active() ?? this.lastShown();
    const b = this.geo().bars.find((bar) => bar.i === i);

    return b ? { x: b.x, y: b.y, w: b.w } : null;
  });
  protected readonly shown = computed(() => this.points()[Math.min(this.lastShown(), this.points().length - 1)] ?? null);
  protected readonly cursor = computed(() => {
    const i = this.active() ?? this.lastShown();
    const c = this.geo().coords[i] ?? null;

    return { x: c?.x ?? centerX(i, this.points().length, this.geo().box), y: c?.y ?? null };
  });
  protected readonly tip = computed(() => {
    const g = this.geo();
    const i = this.active() ?? this.lastShown();
    const c = g.coords[i];
    const p = this.pointer();
    const anchor = p ?? { x: centerX(i, this.points().length, g.box), y: c ? c.y : g.box.top + g.plotH / 2 };

    return tipPosition(anchor.x, anchor.y, { w: TIP_W, h: TIP_H }, { w: g.box.width, h: g.box.height });
  });
  protected readonly live = computed(() => {
    const i = this.active();

    return i !== null && this.pointer() === null ? pointText(this.points()[i]) : '';
  });
  protected readonly summary = computed(() => {
    const s = this.stats();
    const pts = this.points();

    if (!s.peak || !s.last) return 'Emisiones por periodo: sin viajes en este rango.';

    return `Emisiones por periodo: ${formatCount(pts.length)} periodos, ${kg(s.total)} kg CO₂ en total. Pico: ${pts[s.peak.index].label}, ${kg(s.peak.value)} kg CO₂. Último periodo: ${pts[s.last.index].label}, ${kg(s.last.value)} kg CO₂. Usa las flechas para recorrer los periodos; los valores exactos están en la vista de tabla.`;
  });

  constructor() {
    const destroyRef = inject(DestroyRef);

    destroyRef.onDestroy(() => this.clearTimer());
    observeSize(() => this.plotRef()!, destroyRef, (w, h) => {
      if (w > 0 && h > 0) this.size.set({ w, h });
    });
    // Cada cambio de datos decide su movimiento; un cambio de tamaño no pasa por aquí.
    effect(() => {
      const count = this.points().length;
      const granularity = this.granularity();

      untracked(() => {
        const reduced = this.reducedFn();
        let transition: Transition = transitionFor(this.previous, { count, granularity }, reduced);

        this.previous = { count, granularity };
        this.still.set(reduced);
        // El área no desliza valores: vuelve a dibujarse.
        if (transition === 'morph' && this.kind() === 'area') transition = 'enter';
        this.clearTimer();
        this.enter.set(transition === 'enter');
        this.morphing.set(transition === 'morph');
        if (transition === 'enter') this.gen.update((g) => g + 1);
        if (transition !== 'none') this.timer = setTimeout(() => this.morphing.set(false), 650);
      });
    });
    effect(() => {
      const i = this.active();

      if (i !== null) this.lastShown.set(i);
    });
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);

    this.timer = null;
  }

  private noteText(a: Annotation, value: number): string {
    const names = a.kinds.map((k) => LABEL_NAME[k]);

    return a.kinds.includes('last') && !a.kinds.includes('peak') ? names.join(' · ') : `${names.join(' · ')} ${kg(value)}`;
  }

  protected onMove(event: PointerEvent): void {
    const svg = this.svgRef()?.nativeElement;

    if (!svg) return;

    const r = svg.getBoundingClientRect();
    const x = event.clientX - r.left;
    const y = event.clientY - r.top;
    const i = indexAtX(x, this.points().length, this.geo().box);

    if (i < 0) return;

    this.pointer.set({ x, y });
    this.active.set(i);
  }

  protected clear(): void {
    this.active.set(null);
    this.pointer.set(null);
  }

  protected onFocus(): void {
    if (this.active() === null && this.points().length > 0) {
      this.pointer.set(null);
      this.active.set(this.points().length - 1);
    }
  }

  /** Flechas, Inicio y Fin recorren los periodos (foco único en el SVG); Escape oculta el globo. */
  protected onKey(event: KeyboardEvent): void {
    const count = this.points().length;

    if (event.key === 'Escape') {
      this.clear();

      return;
    }

    const next = rovingIndex(event.key, this.active() ?? count - 1, count);

    if (next === null) return;

    event.preventDefault();
    this.pointer.set(null);
    this.active.set(next);
  }
}

const rank = (kinds: readonly string[]): number => (kinds.includes('peak') ? 0 : kinds.includes('last') ? 1 : 2);
