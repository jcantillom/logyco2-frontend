import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, signal, viewChild } from '@angular/core';
import { DualDatum, layoutDualAxis } from './dual-axis-chart.model';
import { countText, tonnesText } from './emissions-analysis.view';

const FALLBACK = { w: 560, h: 170 };

/**
 * Barras de CO₂ por mes (eje izquierdo, t CO₂) y línea de distancia (eje derecho, miles de km). Los dos ejes llevan su unidad escrita arriba y la leyenda nombra cada
 * marca; la línea es de otra tonalidad (verde) y de otra forma (trazo y puntos) que las barras (terracota), así no se confunden. Con comparación, una barra fantasma
 * punteada por mes. Mide su propio tamaño (se ajusta al alto que le deja la pantalla). Accesible: `role="img"` con resumen y tabla `sr-only` con kg, t y km exactos.
 */
@Component({
  selector: 'app-dual-axis-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: flex; flex-direction: column; min-width: 0; min-height: 0; height: 100%; }
      .box { position: relative; flex: 1 1 0; min-height: 0; }
      svg { position: absolute; inset: 0; display: block; overflow: visible; }
      .grid { stroke: var(--c-bd); stroke-width: 1; stroke-dasharray: 2 4; }
      .base { stroke: var(--c-bd); stroke-width: 1; }
      .tick { fill: var(--c-text2); font-size: 11px; font-variant-numeric: tabular-nums; }
      .unit { fill: var(--c-text2); font-size: 11px; font-weight: 650; }
      .bar { fill: color-mix(in srgb, var(--c-primary) 78%, var(--c-sf)); }
      .bar.partial { fill: color-mix(in srgb, var(--c-primary) 46%, var(--c-sf)); stroke: var(--c-primary); stroke-width: 1.5; stroke-dasharray: 4 3; }
      .ghost { fill: color-mix(in srgb, var(--c-mu) 14%, transparent); stroke: var(--c-mu); stroke-width: 1.5; stroke-dasharray: 3 3; }
      .val { fill: var(--c-head); font-size: 11px; font-weight: 700; font-variant-numeric: tabular-nums; text-anchor: middle; }
      .line { fill: none; stroke: var(--c-success); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
      .dot { fill: var(--c-sf); stroke: var(--c-success); stroke-width: 2; }
      .xl { fill: var(--c-text2); font-size: 11.5px; text-anchor: middle; }
      .hit { fill: transparent; }
      .legend { display: flex; flex-wrap: wrap; justify-content: center; gap: 2px 16px; margin: 2px 0 0; padding: 0; list-style: none; font-size: 0.78rem; color: var(--c-text2); }
      .legend li { display: inline-flex; align-items: center; gap: 6px; }
      .sw { width: 12px; height: 10px; border-radius: 2px; background: color-mix(in srgb, var(--c-primary) 78%, var(--c-sf)); }
      .sw.g { background: color-mix(in srgb, var(--c-mu) 14%, transparent); border: 1.5px dashed var(--c-mu); box-sizing: border-box; }
      .sw.l { position: relative; width: 18px; height: 2px; border-radius: 1px; background: var(--c-success); }
      .sw.l::after { content: ''; position: absolute; left: 5px; top: -3px; width: 6px; height: 6px; border-radius: 50%; background: var(--c-sf); border: 2px solid var(--c-success); box-sizing: content-box; margin: -1px 0 0 -1px; }
    `,
  ],
  template: `
    <div class="box" #box>
      <svg [attr.width]="layout().width" [attr.height]="layout().height" role="img" [attr.aria-label]="summary()" data-testid="dual-svg">
        <text class="unit" x="0" y="9">t CO₂</text>
        @if (layout().hasDistance) { <text class="unit" [attr.x]="layout().width" y="9" text-anchor="end">mil km</text> }
        @for (t of layout().leftTicks; track t.value) {
          <line [class]="t.value === 0 ? 'base' : 'grid'" [attr.x1]="layout().plot.left" [attr.x2]="layout().plot.right" [attr.y1]="t.y" [attr.y2]="t.y" />
          <text class="tick" [attr.x]="layout().plot.left - 6" [attr.y]="t.y + 4" text-anchor="end">{{ t.label }}</text>
        }
        @if (layout().hasDistance) {
          @for (t of layout().rightTicks; track t.value) { <text class="tick" [attr.x]="layout().plot.right + 6" [attr.y]="t.y + 4">{{ t.label }}</text> }
        }
        @for (b of layout().bars; track b.index) {
          @if (b.ghost; as g) { <rect class="ghost" [attr.x]="g.x" [attr.y]="g.y" [attr.width]="g.width" [attr.height]="g.height" rx="3" data-testid="dual-ghost" /> }
          <rect class="bar" [class.partial]="b.partial" [attr.x]="b.x" [attr.y]="b.y" [attr.width]="b.width" [attr.height]="b.height" rx="3" data-testid="dual-bar"><title>{{ tip(b.index) }}</title></rect>
          @if (b.valueText; as v) { <text class="val" [attr.x]="b.x + b.width / 2" [attr.y]="b.y - 4">{{ v }}</text> }
          @if (b.index % layout().labelEvery === 0) { <text class="xl" [attr.x]="b.cx" [attr.y]="layout().height - 6">{{ b.label }}</text> }
        }
        @if (layout().line) { <path class="line" [attr.d]="layout().line" data-testid="dual-line" /> }
        @for (d of layout().dots; track d.index) { <circle class="dot" [attr.cx]="d.x" [attr.cy]="d.y" r="3.5" data-testid="dual-dot"><title>{{ tip(d.index) }}</title></circle> }
      </svg>
    </div>
    <ul class="legend" data-testid="dual-legend">
      <li><i class="sw" aria-hidden="true"></i>Emisiones (t CO₂)</li>
      @if (comparison()) { <li><i class="sw g" aria-hidden="true"></i>Periodo comparado</li> }
      @if (layout().hasDistance) { <li><i class="sw l" aria-hidden="true"></i>Distancia (mil km)</li> }
    </ul>
    <table class="sr-only" data-testid="dual-table">
      <caption>Emisiones y distancia por mes</caption>
      <thead><tr><th scope="col">Mes</th><th scope="col">kg CO₂</th><th scope="col">t CO₂</th><th scope="col">Distancia (km)</th>@if (comparison()) { <th scope="col">kg CO₂ del periodo comparado</th> }</tr></thead>
      <tbody>
        @for (p of points(); track $index) {
          <tr><th scope="row">{{ p.label }}{{ p.partial ? ' (mes parcial)' : '' }}</th><td>{{ kg(p.kg) }}</td><td>{{ t(p.kg) }}</td><td>{{ p.km === null ? 'sin dato' : kg(p.km) }}</td>@if (comparison(); as c) { <td>{{ kg(c[$index].kg) }}</td> }</tr>
        }
      </tbody>
    </table>
  `,
})
export class DualAxisChartComponent {
  readonly points = input.required<readonly DualDatum[]>();
  readonly comparison = input<readonly DualDatum[] | null>(null);

  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  private readonly size = signal(FALLBACK);

  protected readonly layout = computed(() => layoutDualAxis({ points: this.points(), comparison: this.comparison() }, this.size().w, this.size().h));
  protected readonly summary = computed(() => {
    const pts = this.points();

    return pts.length === 0
      ? 'Sin meses con datos'
      : `Emisiones por mes en toneladas de CO₂: ${pts.map((p) => `${p.label} ${tonnesText(p.kg)}`).join('; ')}. Distancia en kilómetros: ${pts.map((p) => `${p.label} ${p.km === null ? 'sin dato' : countText(p.km)}`).join('; ')}.`;
  });

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const el = this.box().nativeElement;
      const measure = (): void => {
        const { width, height } = el.getBoundingClientRect();

        if (width > 0 && height > 0) this.size.set({ w: Math.round(width), h: Math.round(height) });
      };

      measure();

      if (typeof ResizeObserver === 'undefined') return;

      const observer = new ResizeObserver(measure);

      observer.observe(el);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  protected kg = countText;
  protected t = tonnesText;

  protected tip(index: number): string {
    const p = this.points()[index];
    const c = this.comparison()?.[index];

    return `${p.label}${p.partial ? ' (mes parcial)' : ''}: ${tonnesText(p.kg)} t CO₂ (${countText(p.kg)} kg) · ${p.km === null ? 'sin distancia' : `${countText(p.km)} km`}${c ? ` · periodo comparado: ${tonnesText(c.kg)} t CO₂` : ''}`;
  }
}
