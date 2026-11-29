import { DestroyRef, Signal, computed, signal } from '@angular/core';
import { Observable, of } from 'rxjs';
import { ManualPlace, ManualVehicle, PlaceRole, RecentPlace } from '../../domain/models/manual-trips';
import { ManualTripsRepository } from '../../domain/repositories/manual-trips.repositories';
import { TypeAhead } from './type-ahead';

/** Cuántas opciones de lugar se piden y se muestran: la lista no tiene scroll. */
export const PLACE_OPTIONS = 8;
/** Cuántos vehículos se piden por búsqueda. */
export const VEHICLE_OPTIONS = 6;

export type PlaceKind = 'origin' | 'destination';

/**
 * Las búsquedas del formulario mientras se escribe: vehículos, lugares recientes del rol del campo y catálogo de municipios. Cada una espera y cancela la anterior (`TypeAhead`);
 * aquí solo se juntan en una lista de lugares sin repetir códigos y se piden con la empresa activa.
 */
export class LogbookLookups {
  readonly vehicles: TypeAhead<ManualVehicle>;
  readonly recentPlaces: TypeAhead<RecentPlace>;
  readonly cataloguePlaces: TypeAhead<ManualPlace>;
  /** Qué campo de municipio tiene la lista desplegada. */
  readonly placeField = signal<PlaceKind>('origin');
  /** Recientes primero y, debajo, el catálogo sin repetir códigos; la lista no pasa de 8. */
  readonly placeOptions: Signal<readonly ManualPlace[]>;
  readonly recentCodes: Signal<ReadonlySet<string>>;
  readonly placesLoading: Signal<boolean>;

  constructor(
    private readonly repository: ManualTripsRepository,
    private readonly organizationId: () => string | null,
    destroyRef: DestroyRef,
  ) {
    this.vehicles = new TypeAhead<ManualVehicle>((query) => this.searchVehicles(query), destroyRef);
    this.recentPlaces = new TypeAhead<RecentPlace>((query) => this.searchRecents(query), destroyRef);
    this.cataloguePlaces = new TypeAhead<ManualPlace>((query) => this.searchCatalogue(query), destroyRef);
    this.placeOptions = computed<readonly ManualPlace[]>(() => {
      const recents = this.recentPlaces.results();
      const known = new Set(recents.map((place) => place.code));

      return [...recents, ...this.cataloguePlaces.results().filter((place) => !known.has(place.code))].slice(0, PLACE_OPTIONS);
    });
    this.recentCodes = computed(() => new Set(this.recentPlaces.results().map((place) => place.code)));
    this.placesLoading = computed(() => this.recentPlaces.loading() || this.cataloguePlaces.loading());
  }

  /** Vacía las dos listas de lugares. */
  clearPlaces(): void {
    this.recentPlaces.clear();
    this.cataloguePlaces.clear();
  }

  private searchVehicles(query: string): Observable<readonly ManualVehicle[]> {
    const organizationId = this.organizationId();

    return organizationId ? this.repository.vehicles(organizationId, query, VEHICLE_OPTIONS) : of([]);
  }

  private searchRecents(query: string): Observable<readonly RecentPlace[]> {
    const organizationId = this.organizationId();
    const role: PlaceRole = this.placeField();

    return organizationId ? this.repository.recentPlaces(organizationId, query, role, PLACE_OPTIONS) : of([]);
  }

  private searchCatalogue(query: string): Observable<readonly ManualPlace[]> {
    const organizationId = this.organizationId();

    return organizationId ? this.repository.places(organizationId, query, PLACE_OPTIONS) : of([]);
  }
}
