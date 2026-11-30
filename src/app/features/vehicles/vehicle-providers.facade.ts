import { Injectable, computed, inject, signal } from '@angular/core';
import { ContextResetRegistry } from '../../core/org/context-reset';
import { OrganizationContext } from '../../core/org/organization-context';
import { ScopedResource } from '../../core/org/scoped-resource';
import { Page } from '../../domain/models/pagination';
import { PeriodRange } from '../../domain/models/period';
import { VehicleProvider } from '../../domain/models/vehicle-providers';
import { VehiclesRepository } from '../../domain/repositories/vehicles.repositories';
import { CalendarPreset, PeriodPreset, presetRange, validCustomRange } from '../my-emissions/my-emissions.period';
import { PROVIDERS_DEFAULT_ROWS } from './vehicle-providers.fit';

/**
 * Proveedores (transportistas) de los vehículos de la empresa activa, con los kg de CO₂ y los viajes de sus vehículos en el periodo elegido. Reutiliza los atajos de periodo de «Mis emisiones»
 * (`presetRange`); abre en «Todo el historial» (sin `from`/`to`). Un rango a mano solo se pide con las dos fechas válidas. Todo lo que muestra lo entrega el servidor; cambiar de empresa descarta todo.
 */
@Injectable({ providedIn: 'root' })
export class VehicleProvidersFacade {
  private readonly repository = inject(VehiclesRepository);
  private readonly context = inject(OrganizationContext);
  private readonly registry = inject(ContextResetRegistry);

  readonly providers = this.registry.track(new ScopedResource<Page<VehicleProvider>>());

  readonly preset = signal<PeriodPreset>('all');
  readonly customFrom = signal('');
  readonly customTo = signal('');
  readonly page = signal(1);
  /** Registros por página: la pantalla lo ajusta al alto disponible (ver `setPageSize`). */
  readonly pageSize = signal(PROVIDERS_DEFAULT_ROWS);

  /** `true` con el rango a mano incompleto o inválido: no se pide nada y la pantalla lo explica. */
  readonly customInvalid = computed(() => this.preset() === 'custom' && !validCustomRange(this.customFrom(), this.customTo()));
  /** Periodo pedido; `null` = todo el historial (o rango a mano inválido, que no se pide). */
  readonly period = computed<PeriodRange | null>(() => {
    const preset = this.preset();

    if (preset === 'custom') return validCustomRange(this.customFrom(), this.customTo()) ? { from: this.customFrom(), to: this.customTo() } : null;
    if (preset === 'data') return null;

    const range = presetRange(preset as CalendarPreset, new Date());

    return range === 'ALL' ? null : range;
  });

  constructor() {
    this.registry.track({
      reset: () => {
        this.preset.set('all');
        this.customFrom.set('');
        this.customTo.set('');
        this.page.set(1);
      },
    });
  }

  load(options: { page?: number } = {}): void {
    const id = this.context.activeOrganizationId();

    if (!id) return this.providers.reset();

    if (options.page !== undefined) this.page.set(options.page);
    if (this.customInvalid()) return;

    this.providers.load(this.repository.providers(id, { page: this.page(), pageSize: this.pageSize() }, { period: this.period(), includeEmissions: true }), { keepData: true });
  }

  /** Tras crear o editar un vehículo la propiedad o el proveedor pueden haber cambiado: si ya hay una lista pedida, se vuelve a pedir en segundo plano. */
  refresh(): void {
    if (this.providers.status() !== 'idle') this.load();
  }

  selectPreset(preset: PeriodPreset): void {
    this.preset.set(preset);
    this.page.set(1);
    this.load();
  }

  setCustomRange(from: string, to: string): void {
    this.customFrom.set(from);
    this.customTo.set(to);
    this.page.set(1);
    this.load();
  }

  /** Cambia cuántas filas caben en la pantalla; si cambió y ya hay una lista pedida, vuelve a la primera página con el nuevo tamaño. */
  setPageSize(size: number): void {
    if (size === this.pageSize()) return;

    this.pageSize.set(size);

    if (this.providers.status() !== 'idle') this.load({ page: 1 });
  }
}
