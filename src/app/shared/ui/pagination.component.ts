import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Page } from '../../domain/models/pagination';
import { formatCount } from './number-format';

@Component({
  selector: 'app-pagination',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (page(); as p) {
      @if (p.totalPages > 1 || always()) {
        <nav class="row between" aria-label="Paginación">
          <span class="muted small" aria-live="polite">
            Página {{ count(p.page) }} de {{ count(p.totalPages) }} · {{ count(p.total) }} registros
          </span>
          <span class="row">
            <button type="button" class="btn btn-secondary btn-sm" [disabled]="!p.hasPrevious" (click)="pageChange.emit(p.page - 1)">
              Anterior
            </button>
            <button type="button" class="btn btn-secondary btn-sm" [disabled]="!p.hasNext" (click)="pageChange.emit(p.page + 1)">
              Siguiente
            </button>
          </span>
        </nav>
      }
    }
  `,
})
export class PaginationComponent {
  readonly page = input.required<Page<unknown> | null>();
  readonly pageChange = output<number>();
  /** Muestra el paginador también con una sola página (pantallas que reservan su sitio para que el alto no cambie). */
  readonly always = input(false);
  protected readonly count = formatCount;
}
