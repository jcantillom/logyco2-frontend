import { Injectable, inject, signal } from '@angular/core';
import { ContextResetRegistry } from '../../core/org/context-reset';
import { OrganizationContext } from '../../core/org/organization-context';
import { ScopedResource } from '../../core/org/scoped-resource';
import { PossibleDuplicate } from '../../domain/models/duplicates';
import { Page } from '../../domain/models/pagination';
import { DuplicatesRepository } from '../../domain/repositories/duplicates.repositories';

/**
 * «Resueltos automáticamente»: pares que el sistema resolvió solo (regla R3a). Es de solo lectura y vive aparte de la bandeja por revisar:
 * no tiene selección ni decisiones y su total nunca alimenta el aviso de la campana ni el contador de pendientes. El tamaño de página lo calcula la pantalla
 * según el alto disponible (`applyFit`); `AUTO_RESOLVED_PAGE_SIZE` es el de la primera carga, antes de medir.
 */
/** Filas de la primera carga, antes de que la pantalla mida cuántas caben. */
export const AUTO_RESOLVED_PAGE_SIZE = 10;

@Injectable({ providedIn: 'root' })
export class AutoResolvedFacade {
  private readonly repository = inject(DuplicatesRepository);
  private readonly context = inject(OrganizationContext);
  private readonly registry = inject(ContextResetRegistry);

  readonly list = this.registry.track(new ScopedResource<Page<PossibleDuplicate>>());
  readonly page = signal(1);
  readonly pageSize = signal(AUTO_RESOLVED_PAGE_SIZE);

  constructor() {
    this.registry.track({
      reset: () => {
        this.page.set(1);
        this.pageSize.set(AUTO_RESOLVED_PAGE_SIZE);
      },
    });
  }

  /**
   * Ajusta las filas por página a las que caben en pantalla, conservando la primera fila visible; no hace nada si el tamaño no cambia o si todo ya cabe
   * (`total` no pasa de lo que se muestra), para no pedir de nuevo lo que ya se tiene. Se conserva la lista visible mientras llega la nueva.
   */
  applyFit(size: number): void {
    const current = this.pageSize();
    const total = this.list.data()?.total ?? 0;

    if (size === current || total <= Math.min(current, size)) return;

    const firstRow = (this.page() - 1) * current;

    this.pageSize.set(size);
    this.page.set(Math.floor(firstRow / size) + 1);
    this.load();
  }

  /** Pide una página; cambiar el tamaño vuelve a la primera. Se conserva la lista visible mientras llega la nueva. */
  load(options: { page?: number; pageSize?: number } = {}): void {
    const id = this.context.activeOrganizationId();

    if (!id) return this.list.reset();

    if (options.pageSize !== undefined) {
      this.pageSize.set(options.pageSize);
      this.page.set(1);
    }

    if (options.page !== undefined) this.page.set(options.page);

    this.list.load(this.repository.list(id, { page: this.page(), pageSize: this.pageSize() }, { resolution: 'auto' }), { keepData: this.list.data() !== null });
  }
}
