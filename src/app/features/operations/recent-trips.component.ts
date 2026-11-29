import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AccessPolicy } from '../../core/auth/access-policy';
import { OrganizationContext } from '../../core/org/organization-context';
import { OperationTrip } from '../../domain/models/operations';
import { OperationsRepository } from '../../domain/repositories/operations.repositories';
import { co2Display, shortDay } from './trip-logbook.view';

/** Cuántos viajes se piden: la pantalla muestra los que caben según el alto de la ventana (ver los `nth-child` de abajo). */
const RECENT_LIMIT = 20;

/**
 * «Últimos viajes de tu empresa»: los más recientes que ya cuentan en el inventario (datos reales del listado de Viajes), junto al registro, para comparar
 * y no repetir. Solo lectura. Se pide al entrar y cada vez que `refresh` cambia (se guardó o anuló un viaje); sin permiso de indicadores o si falla, no se muestra.
 * Las filas que sobran en ventanas bajas se ocultan por CSS: nunca hay scroll interno.
 */
@Component({
  selector: 'app-recent-trips',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; min-width: 0; }
      section { display: grid; gap: 4px; padding: 10px 14px 8px; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); }
      header { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
      h2 { margin: 0; font-size: 0.8125rem; font-weight: 750; color: var(--c-head); }
      a { font-size: 0.8125rem; font-weight: 650; color: var(--c-accent); }
      table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 0.8125rem; }
      th { height: 26px; text-align: left; font-size: 0.75rem; font-weight: 700; color: var(--c-text2); border-bottom: 1px solid var(--c-bd); }
      td { height: 30px; padding: 0 6px 0 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--c-head); border-bottom: 1px solid color-mix(in srgb, var(--c-bd) 40%, transparent); font-variant-numeric: tabular-nums; }
      .c-date { width: 4.6rem; } .c-plate { width: 5.6rem; } .c-kg { width: 5.4rem; text-align: right; padding-right: 0; }
      th.c-kg { text-align: right; }
      .empty { margin: 0; padding: 4px 0; font-size: 0.8125rem; color: var(--c-text2); }
      tbody tr:nth-child(n + 7) { display: none; }
      @media (min-height: 860px) { tbody tr:nth-child(n + 7):nth-child(-n + 9) { display: table-row; } }
      @media (min-height: 1000px) { tbody tr:nth-child(n + 10):nth-child(-n + 14) { display: table-row; } }
      @media (min-height: 1120px) { tbody tr:nth-child(n + 15) { display: table-row; } }
    `,
  ],
  template: `
    @if (visible()) {
      <section aria-labelledby="recent-title" data-testid="recent-trips">
        <header>
          <h2 id="recent-title">Últimos viajes de tu empresa</h2>
          <a routerLink="/operaciones" data-testid="recent-all">Ver todos</a>
        </header>
        @if (rows().length > 0) {
          <table>
            <caption class="sr-only">Los viajes más recientes que cuentan en tus emisiones</caption>
            <thead><tr><th scope="col" class="c-date">Fecha</th><th scope="col" class="c-plate">Placa</th><th scope="col">Ruta</th><th scope="col" class="c-kg">kg CO₂</th></tr></thead>
            <tbody>
              @for (t of rows(); track t.id) {
                <tr data-testid="recent-row">
                  <td class="c-date">{{ day(t) }}</td>
                  <td class="c-plate">{{ t.plate ?? '—' }}</td>
                  <td [attr.title]="route(t)">{{ route(t) }}</td>
                  <td class="c-kg">{{ kg(t) }}</td>
                </tr>
              }
            </tbody>
          </table>
        } @else if (loaded()) {
          <p class="empty" data-testid="recent-empty">Aún no hay viajes que cuenten en tus emisiones.</p>
        }
      </section>
    }
  `,
})
export class RecentTripsComponent {
  private readonly repository = inject(OperationsRepository);
  private readonly context = inject(OrganizationContext);
  private readonly access = inject(AccessPolicy);

  /** Cambia cuando se guarda o anula un viaje en esta pantalla: vuelve a pedir la lista. */
  readonly refresh = input<number>(0);

  protected readonly rows = signal<readonly OperationTrip[]>([]);
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);
  protected readonly visible = computed(() => this.access.can('indicators:read') && !this.failed());

  constructor() {
    effect((onCleanup) => {
      const organizationId = this.context.activeOrganizationId();

      void this.refresh();
      if (!organizationId || !untracked(() => this.access.can('indicators:read'))) return;
      const subscription = this.repository.list(organizationId, {}, { view: 'all', limit: RECENT_LIMIT, cursor: undefined }).subscribe({
        next: (page) => {
          this.rows.set(page.items);
          this.loaded.set(true);
          this.failed.set(false);
        },
        error: () => this.failed.set(true),
      });

      onCleanup(() => subscription.unsubscribe());
    });
  }

  protected day(t: OperationTrip): string {
    return shortDay(t.tripDate);
  }

  protected route(t: OperationTrip): string {
    return [t.origin.label, t.destination.label].filter(Boolean).join(' → ');
  }

  protected kg(t: OperationTrip): string {
    return t.status === 'CALCULATED' ? (co2Display(t.kgCo2)?.kg ?? '—') : '—';
  }
}
