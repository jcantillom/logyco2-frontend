import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { AppError } from '../../core/errors/app-error';
import { ResourceStatus } from '../../core/org/scoped-resource';

/**
 * Cuerpo de una pestaña de «Mis emisiones»: los estados de carga (esqueleto compacto) y error (mensaje del catálogo y «Reintentar») de SU recurso. Así una sección
 * que falla no deja en blanco a las demás. Con datos, proyecta su contenido. La pestaña ya nombra la sección: no repite encabezado (ahorra alto, la vista no tiene scroll).
 */
@Component({
  selector: 'app-me-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; min-width: 0; }
      .sk { display: grid; gap: 10px; }
      .sk .skeleton { height: 56px; border-radius: var(--radius-sm); }
      .sk .skeleton.s { height: 20px; width: 40%; }
      .err { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
      .err strong { flex: 1 1 260px; min-width: 0; }
      .btn:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
    `,
  ],
  template: `
    <div [attr.aria-label]="title()" role="group" [attr.aria-busy]="status() === 'loading'" [attr.data-testid]="testId()">
      @switch (status()) {
        @case ('error') {
          <div class="alert alert-danger err" role="alert" data-testid="section-error">
            <strong>{{ error()?.message ?? 'No se pudo cargar esta sección.' }}</strong>
            <button type="button" class="btn btn-secondary btn-sm" data-testid="section-retry" (click)="retry.emit()">Reintentar</button>
          </div>
        }
        @case ('ready') { <ng-content /> }
        @default {
          <div class="sk" role="status" aria-busy="true" data-testid="section-loading">
            <span class="sr-only">Cargando {{ title() }}…</span>
            <span class="skeleton s"></span>
            <span class="skeleton"></span>
            <span class="skeleton"></span>
          </div>
        }
      }
    </div>
  `,
})
export class MySectionComponent {
  readonly title = input.required<string>();
  readonly status = input<ResourceStatus>('idle');
  readonly error = input<AppError | null>(null);
  readonly testId = input('');
  readonly retry = output();
}
