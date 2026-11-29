import { Injectable, computed, inject } from '@angular/core';
import { BiCompanyDashboards } from '../../domain/models/analytics-bi';
import { AnalyticsBiRepository } from '../../domain/repositories/analytics-bi.repositories';
import { AccessPolicy } from '../auth/access-policy';
import { ContextResetRegistry } from './context-reset';
import { OrganizationContext } from './organization-context';
import { ScopedResource } from './scoped-resource';

/**
 * Tableros de Power BI de la empresa activa (solo los activos que la administración de la plataforma le asignó). Es la ÚNICA fuente de dos cosas:
 * la pantalla «Analítica BI» y el menú, que muestra la entrada solo cuando la persona tiene `bi:read` Y la empresa tiene al menos un tablero (nadie ve un módulo muerto).
 * Sin `bi:read` no se hace ninguna petición. Se descarta al cambiar de empresa o cerrar sesión (`ContextResetRegistry`).
 */
@Injectable({ providedIn: 'root' })
export class BiAvailabilityStore {
  private readonly repository = inject(AnalyticsBiRepository);
  private readonly context = inject(OrganizationContext);
  private readonly access = inject(AccessPolicy);

  readonly resource = inject(ContextResetRegistry).track(new ScopedResource<BiCompanyDashboards>());

  readonly dashboards = computed(() => this.resource.data()?.dashboards ?? []);
  readonly lastDataChange = computed(() => this.resource.data()?.lastDataChange ?? null);
  /** El menú muestra «Analítica BI» solo si es verdadero. */
  readonly available = computed(() => this.access.can('bi:read') && this.dashboards().length > 0);

  load(): void {
    const organizationId = this.context.activeOrganizationId();

    if (!organizationId || !this.access.can('bi:read')) {
      this.resource.reset();

      return;
    }

    this.resource.load(this.repository.dashboards(organizationId), { keepData: true });
  }
}
