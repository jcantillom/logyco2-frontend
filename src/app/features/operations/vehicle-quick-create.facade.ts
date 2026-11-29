import { Injectable, computed, inject, signal } from '@angular/core';
import { AccessPolicy } from '../../core/auth/access-policy';
import { AppError } from '../../core/errors/app-error';
import { toAppError } from '../../core/errors/http-error-mapper';
import { ContextResetRegistry } from '../../core/org/context-reset';
import { OrganizationContext } from '../../core/org/organization-context';
import { ManualVehicle } from '../../domain/models/manual-trips';
import { ManualTripsRepository } from '../../domain/repositories/manual-trips.repositories';
import { VehiclesFacade } from '../vehicles/vehicles.facade';

/** Mensaje cuando la persona no tiene permiso de registrar vehículos (el servidor responde 403). */
export const ASK_ADMIN_TEXT = 'Pídele a un administrador que lo registre.';

/**
 * «Registrar vehículo nuevo» desde el registro de viajes (alta rápida): solo placa, configuración, combustible y capacidad opcional; el resto se completa en «Mis vehículos».
 * Exige `vehicles:manage`; sin él la pantalla solo dice a quién pedirlo.
 */
@Injectable({ providedIn: 'root' })
export class VehicleQuickCreateFacade {
  private readonly repository = inject(ManualTripsRepository);
  private readonly context = inject(OrganizationContext);
  private readonly access = inject(AccessPolicy);
  private readonly registry = inject(ContextResetRegistry);
  private readonly vehicles = inject(VehiclesFacade);

  readonly isOpen = signal(false);
  readonly plate = signal('');
  readonly configurationCode = signal('');
  readonly fuelType = signal('');
  readonly capacity = signal('');
  readonly saving = signal(false);
  readonly fieldErrors = signal<Readonly<Record<string, string>>>({});
  readonly error = signal<AppError | null>(null);

  readonly canCreate = computed(() => this.access.can('vehicles:manage'));
  /** Configuraciones del catálogo normativo, tal como las entrega el servidor. */
  readonly configurations = computed(() => (this.vehicles.catalog.data()?.items ?? []).map((item) => ({ value: item.code, label: `${item.code} · ${item.shortName}` })));
  readonly catalogStatus = this.vehicles.catalog.status;

  constructor() {
    this.registry.track({ reset: () => this.close() });
  }

  /** Abre el alta con la placa que la persona venía escribiendo. Sin permiso no hace nada. */
  open(plate: string): void {
    if (!this.canCreate()) return;

    this.close();
    this.plate.set(plate.trim().toUpperCase());
    this.isOpen.set(true);
    this.vehicles.loadCatalog();
  }

  close(): void {
    this.isOpen.set(false);
    this.plate.set('');
    this.configurationCode.set('');
    this.fuelType.set('');
    this.capacity.set('');
    this.saving.set(false);
    this.fieldErrors.set({});
    this.error.set(null);
  }

  /** Registra el vehículo y lo entrega ya elegido; los errores por campo (`409`, `422`) quedan bajo su campo. */
  submit(onCreated: (vehicle: ManualVehicle) => void): void {
    const organizationId = this.context.activeOrganizationId();

    if (!organizationId || this.saving()) return;

    const problems: Record<string, string> = {};

    if (!this.plate().trim()) problems['plate'] = 'Escribe la placa.';

    if (!this.configurationCode()) problems['configuration'] = 'Elige la configuración.';

    if (!this.fuelType()) problems['fuel'] = 'Elige el combustible.';

    this.fieldErrors.set(problems);

    if (Object.keys(problems).length > 0) return;

    const capacity = this.capacity().trim().replace(',', '.');

    this.saving.set(true);
    this.error.set(null);
    this.repository.createVehicle(organizationId, { plate: this.plate().trim(), configurationCode: this.configurationCode(), fuelType: this.fuelType(), ...(capacity ? { capacityTons: capacity } : {}) }).subscribe({
      next: (vehicle) => {
        this.close();
        onCreated(vehicle);
      },
      error: (error: unknown) => {
        const failure = toAppError(error);

        this.saving.set(false);

        if (failure.code === 'VEHICLE_ALREADY_REGISTERED' || failure.code === 'INVALID_PLATE') this.fieldErrors.set({ plate: failure.message });
        else if (failure.status === 403) this.error.set(new AppError(failure.kind, failure.code, failure.status, ASK_ADMIN_TEXT, failure.requestId));
        else if (failure.details.some((detail) => detail.field.endsWith('configuration_code'))) this.fieldErrors.set({ configuration: 'Elige una configuración del catálogo.' });
        else this.error.set(failure);
      },
    });
  }
}
