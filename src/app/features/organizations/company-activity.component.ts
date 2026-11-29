import { ChangeDetectionStrategy, Component, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { AccessPolicy } from '../../core/auth/access-policy';
import { OrganizationContext } from '../../core/org/organization-context';
import { periodRangeLabel } from '../../domain/models/period';
import { ImportsRepository } from '../../domain/repositories/imports.repositories';
import { VehiclesRepository } from '../../domain/repositories/vehicles.repositories';
import { formatCount } from '../../shared/ui/number-format';

interface Fact {
  readonly label: string;
  readonly value: string;
  readonly hint: string;
  readonly link: string;
}

/**
 * «Tu empresa en LoGyCO₂»: lo que la empresa ya tiene en la plataforma (vehículos, cargas, filas leídas y periodo con datos), con el total real de cada
 * consulta y un enlace a donde se gestiona. Solo muestra lo que la persona puede ver: vehículos con `vehicles:read`, cargas con `imports:create`.
 */
@Component({
  selector: 'app-company-activity',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
      li { display: grid; gap: 2px; padding: 10px 12px; border: 1px solid var(--c-bd); border-radius: 12px; background: var(--c-s2); }
      .v { font-size: 1.35rem; font-weight: 750; letter-spacing: -0.02em; color: var(--c-head); font-variant-numeric: tabular-nums; }
      .l { font-size: 0.8125rem; font-weight: 650; color: var(--c-head); }
      small { font-size: 0.75rem; color: var(--c-text2); line-height: 1.35; }
      a { font-size: 0.8125rem; font-weight: 650; color: var(--c-accent); }
      .range { margin: 10px 0 0; font-size: 0.8125rem; color: var(--c-text2); }
    `,
  ],
  template: `
    @if (facts().length > 0) {
      <ul data-testid="company-activity">
        @for (f of facts(); track f.label) {
          <li>
            <span class="v">{{ f.value }}</span>
            <span class="l">{{ f.label }}</span>
            <small>{{ f.hint }}</small>
            <a [routerLink]="f.link">Ver</a>
          </li>
        }
      </ul>
      @if (range(); as r) { <p class="range" data-testid="activity-range">Periodo con datos cargados: {{ r }}.</p> }
    } @else if (loaded()) {
      <p class="range" data-testid="activity-empty">Cuando registres vehículos y cargues información, aquí verás un resumen de lo que ya tienes en LoGyCO₂.</p>
    }
  `,
})
export class CompanyActivityComponent {
  private readonly context = inject(OrganizationContext);
  private readonly access = inject(AccessPolicy);
  private readonly vehicles = inject(VehiclesRepository);
  private readonly imports = inject(ImportsRepository);

  protected readonly facts = signal<readonly Fact[]>([]);
  protected readonly range = signal<string | null>(null);
  protected readonly loaded = signal(false);

  constructor() {
    effect((onCleanup) => {
      const id = this.context.activeOrganizationId();

      if (!id) return;
      const canVehicles = untracked(() => this.access.can('vehicles:read'));
      const canImports = untracked(() => this.access.can('imports:create'));
      const subscription = forkJoin({
        vehicles: canVehicles ? this.vehicles.summary(id) : of(null),
        counts: canImports ? this.imports.counts(id) : of(null),
        periods: canImports ? this.imports.periods(id) : of([]),
      }).subscribe({
        next: ({ vehicles, counts, periods }) => {
          const facts: Fact[] = [];

          if (vehicles) facts.push({ label: 'Vehículos registrados', value: formatCount(vehicles.registered), hint: vehicles.inactive > 0 ? `${formatCount(vehicles.inactive)} inactivos.` : 'Todos activos.', link: '/vehiculos' });
          if (counts) {
            facts.push({ label: 'Cargas terminadas', value: formatCount(counts.completed), hint: counts.failed > 0 ? `${formatCount(counts.failed)} con error.` : 'Sin cargas con error.', link: '/cargas' });
            facts.push({ label: 'Filas leídas', value: formatCount(counts.rowsRead), hint: 'En todas las cargas terminadas.', link: '/operaciones' });
          }
          this.facts.set(facts);
          const from = periods.map((p) => p.from).sort()[0];
          const to = periods.map((p) => p.to).sort().at(-1);

          this.range.set(from && to ? periodRangeLabel(from, to) : null);
          this.loaded.set(true);
        },
        error: () => this.loaded.set(true),
      });

      onCleanup(() => subscription.unsubscribe());
    });
  }
}
