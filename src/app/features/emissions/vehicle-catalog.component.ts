import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FreightVehicle } from '../../domain/models/emissions';
import { formatCount } from '../../shared/ui/number-format';
import { ResourceStateComponent } from '../../shared/ui/resource-state.component';
import { CardHeadComponent } from './card-head.component';
import { EmissionsFacade } from './emissions.facade';
import { VehicleDetailComponent } from './vehicle-detail.component';
import { VehicleTableComponent } from './vehicle-table.component';

/** Tarjeta «Tipos de vehículos de carga»: una sola tabla de configuraciones que usa el alto disponible, y el detalle de cada una en un diálogo. */
@Component({
  selector: 'app-vehicle-catalog',
  imports: [ResourceStateComponent, CardHeadComponent, VehicleDetailComponent, VehicleTableComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    :host { display: block; }
    section { display: flex; flex-direction: column; height: 100%; padding: clamp(10px, 1.6vh, 16px) clamp(12px, 1.3vw, 18px); border-radius: 16px; }
  `],
  template: `
    <section class="card" aria-labelledby="vehicles-title" data-testid="section-vehicles">
      <app-card-head icon="truck" titleId="vehicles-title" title="Tipos de vehículos de carga" [subtitle]="subtitle()" />
      <app-resource-state [fill]="true" [status]="facade.vehicles.status()" [error]="facade.vehicles.error()" (retry)="facade.loadVehicles()">
        @if (facade.vehicles.data(); as catalog) {
          <app-vehicle-table [vehicles]="catalog.items" [regulation]="catalog.regulation" (chosen)="open($event.vehicle, $event.event)" />
          @if (selected(); as vehicle) { <app-vehicle-detail [vehicle]="vehicle" [catalog]="catalog" (closed)="close()" /> }
        }
      </app-resource-state>
    </section>
  `,
})
export class VehicleCatalogComponent {
  protected readonly facade = inject(EmissionsFacade);
  protected readonly selected = signal<FreightVehicle | null>(null);
  private opener: HTMLElement | null = null;

  protected readonly subtitle = computed(() => {
    const data = this.facade.vehicles.data();
    const regulation = data?.regulation;
    const name = regulation ? (regulation.number ? `la Resolución ${regulation.number}` : regulation.name) : 'la norma vigente';

    return `${data ? `${formatCount(data.items.length)} configuraciones` : 'Configuraciones'} según ${name}. Elige una para ver su detalle.`;
  });

  protected open(vehicle: FreightVehicle, event: Event): void {
    this.opener = event.currentTarget instanceof HTMLElement ? event.currentTarget : event.target instanceof HTMLElement ? event.target : null;
    this.selected.set(vehicle);
  }

  protected close(): void {
    this.selected.set(null);
    this.opener?.focus();
    this.opener = null;
  }
}
