import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ScopeBreakdown } from '../../../domain/models/ghg-scope';
import { ScopeRowView, scopeRows, scopeSummary } from './scope.view';

/**
 * Barra apilada del reparto por alcance: un tramo por alcance con kg (ancho = su porcentaje del servidor) y un globo con kg, viajes y % al pasar el puntero o enfocar.
 * El color solo refuerza: la lectura (`role="img"` con el resumen) y las tablas que la acompañan llevan el mensaje. Con `legend` agrega la leyenda con los porcentajes.
 * Presentacional: no calcula nada, pinta lo que entrega el servidor. Sin kg en ningún alcance muestra la pista vacía.
 */
@Component({
  selector: 'app-scope-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; min-width: 0; }
      .bar { display: flex; gap: 2px; height: var(--scope-bar-h, 12px); border-radius: 999px; background: var(--c-s3); }
      .seg { position: relative; display: block; min-width: 3px; height: 100%; border-radius: 999px; outline: none; }
      .seg:focus-visible { box-shadow: 0 0 0 3px var(--c-focus); }
      .seg::after { content: attr(data-tip); position: absolute; z-index: 5; bottom: calc(100% + 6px); left: 50%; transform: translateX(-50%); width: max-content; max-width: 240px; padding: 5px 9px; border: 1px solid var(--c-bd); border-radius: 8px; background: var(--c-sf); color: var(--c-head); box-shadow: var(--shadow); font-size: 0.78rem; font-weight: 600; line-height: 1.3; white-space: normal; pointer-events: none; opacity: 0; visibility: hidden; }
      .seg:hover::after, .seg:focus-visible::after { opacity: 1; visibility: visible; }
      .legend { display: flex; flex-wrap: wrap; gap: 2px 14px; margin: 6px 0 0; padding: 0; list-style: none; font-size: 0.8rem; color: var(--c-text2); }
      .legend li { display: inline-flex; align-items: center; gap: 5px; font-variant-numeric: tabular-nums; }
      .legend i { width: 9px; height: 9px; border-radius: 3px; }
      @media (prefers-reduced-motion: no-preference) { .seg::after { transition: opacity 0.12s; } }
    `,
  ],
  template: `
    <div class="bar" role="img" [attr.aria-label]="summary()" data-testid="scope-bar">
      @for (r of segments(); track r.scope) {
        <i class="seg" [attr.tabindex]="interactive() ? 0 : null" [style.flex]="r.pct + ' 1 0'" [style.background]="r.color" [attr.data-tip]="r.description" [attr.data-testid]="'scope-seg-' + r.scope" [attr.aria-label]="r.description"></i>
      }
    </div>
    @if (legend()) {
      <ul class="legend" aria-hidden="true" data-testid="scope-legend">
        @for (r of rows(); track r.scope) { <li><i [style.background]="r.color"></i>{{ r.shortLabel }} {{ r.pctText }}</li> }
      </ul>
    }
  `,
})
export class ScopeBarComponent {
  readonly scope = input.required<ScopeBreakdown>();
  readonly legend = input(false);
  /** Con `false` los tramos no entran en el tabulador (tablas con muchas barras): el globo sigue saliendo al pasar el puntero y la lectura la da el resumen de la barra. */
  readonly interactive = input(true);

  protected readonly rows = computed(() => scopeRows(this.scope()));
  /** Solo los tramos con kg y porcentaje: un alcance en cero no ocupa ancho ni se enfoca. */
  protected readonly segments = computed<readonly (ScopeRowView & { readonly pct: number })[]>(() => this.rows().filter((r): r is ScopeRowView & { readonly pct: number } => r.kg > 0 && r.pct !== null && r.pct > 0));
  protected readonly summary = computed(() => scopeSummary(this.scope()));
}
