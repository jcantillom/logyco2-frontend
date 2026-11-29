import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FrequentRoute } from '../../domain/models/frequent-routes';
import { routeKmLabel } from './frequent-routes.view';

/**
 * «Rutas frecuentes»: atajos de una línea del formulario (favoritas primero, luego las más usadas). Elegir uno pone origen y destino; los km, solo si la empresa los declaró.
 * Presentacional: avisa qué ruta se eligió y si se quiere gestionar.
 */
@Component({
  selector: 'app-frequent-route-chips',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; min-width: 0; }
      .chips { display: flex; align-items: center; gap: 6px; min-width: 0; overflow: hidden; }
      .lbl { flex: none; font-size: 0.74rem; font-weight: 650; color: var(--c-mu); }
      .chip { flex: 0 1 auto; min-width: 0; max-width: 13rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-height: 28px; padding: 0 11px; border: 1px solid var(--c-bd); border-radius: 999px; background: var(--c-sf); font: inherit; font-size: 0.78rem; font-weight: 650; color: var(--c-head); cursor: pointer; }
      .chip:hover { border-color: var(--c-primary); }
      .chip[aria-pressed='true'] { border-color: var(--c-primary); background: color-mix(in srgb, var(--c-primary) 14%, var(--c-sf)); }
      .chip small { font-size: 0.7rem; font-weight: 600; color: var(--c-text2); }
      .link { flex: none; margin-left: auto; padding: 0; border: 0; background: none; font: inherit; font-size: 0.76rem; font-weight: 650; color: var(--c-accent); text-decoration: underline; cursor: pointer; white-space: nowrap; }
      @media (max-height: 700px) { .chip { min-height: 26px; } }
    `,
  ],
  template: `
    <div class="chips" role="group" aria-label="Rutas frecuentes" data-testid="route-chips">
      @if (routes().length > 0) { <span class="lbl">Rutas frecuentes</span> }
      @for (route of routes(); track route.id) {
        <button type="button" class="chip" [attr.aria-pressed]="route.id === selectedId()" [attr.title]="title(route)" data-testid="route-chip" (click)="picked.emit(route)">
          @if (route.favourite) { <span aria-hidden="true">★ </span><span class="sr-only">Favorita: </span> }{{ route.name }}@if (kmLabel(route); as km) { <small> · {{ km }}</small> }
        </button>
      }
      <button type="button" class="link" data-testid="routes-manage" (click)="manage.emit()">{{ routes().length > 0 ? 'Gestionar rutas' : 'Guardar rutas frecuentes' }}</button>
    </div>
  `,
})
export class FrequentRouteChipsComponent {
  readonly routes = input<readonly FrequentRoute[]>([]);
  readonly selectedId = input<string | null>(null);
  readonly picked = output<FrequentRoute>();
  readonly manage = output<void>();

  protected readonly kmLabel = routeKmLabel;

  protected title(route: FrequentRoute): string {
    const km = routeKmLabel(route);

    return `${route.origin.label} → ${route.destination.label}${km ? ` · ${km}` : ''}`;
  }
}
