import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { AppError } from '../../core/errors/app-error';
import { ResourceStatus } from '../../core/org/scoped-resource';
import { REDUCTION_STYLES } from './reduction.styles';

/**
 * Carga, error y contenido de una sección del módulo. A diferencia de `app-resource-state`, llena el alto que le dejan sin fijar uno mínimo: el esqueleto
 * y el error caben en cualquier alto del marco (la pantalla no tiene scroll). El contenido se proyecta solo con datos.
 */
@Component({
  selector: 'app-reduction-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    REDUCTION_STYLES,
    `
      :host { display: flex; flex-direction: column; flex: 1 1 0; min-width: 0; min-height: 0; }
      .sk { flex: 1 1 0; min-height: 40px; border-radius: 14px; }
      .fail { align-items: center; }
    `,
  ],
  template: `
    @switch (status()) {
      @case ('error') {
        <div class="card fail" role="alert" data-testid="section-error">
          <strong>{{ error()?.message ?? 'No se pudo cargar esta sección.' }}</strong>
          <button type="button" class="btn btn-secondary btn-sm" data-testid="section-retry" (click)="retry.emit()">Reintentar</button>
        </div>
      }
      @case ('ready') { <ng-content /> }
      @default { <span class="skeleton sk" role="status" aria-busy="true" aria-live="polite" data-testid="section-loading"><span class="sr-only">Cargando…</span></span> }
    }
  `,
})
export class ReductionStateComponent {
  readonly status = input.required<ResourceStatus>();
  readonly error = input<AppError | null>(null);
  readonly retry = output<void>();
}
