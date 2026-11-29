import { signal } from '@angular/core';
import { ManualTripOutcome, ReplaceOutcome } from '../../domain/models/manual-trips';
import { TripDetail } from '../../domain/models/operations';
import { SessionTrip, sessionTripOf } from './trip-logbook.view';

/** Los últimos viajes guardados que muestra la pantalla: cantidad fija para que la página no crezca. */
export const SESSION_LIMIT = 5;

/** La lista de «Guardados en esta sesión»: lo último arriba, sin pasar de `SESSION_LIMIT`. */
export class LogbookSession {
  readonly trips = signal<readonly SessionTrip[]>([]);

  /** Un viaje recién guardado entra arriba. */
  add(outcome: ManualTripOutcome): void {
    this.trips.update((items) => [sessionTripOf(outcome), ...items].slice(0, SESSION_LIMIT));
  }

  /** El corregido entra arriba y el original queda marcado como reemplazado. */
  replace(originalId: string, outcome: ReplaceOutcome): void {
    const replaced: ManualTripOutcome = { created: outcome.created, trip: outcome.trip, result: outcome.result };

    this.trips.update((items) => [sessionTripOf(replaced), ...items.map((item) => (item.id === originalId ? { ...item, voided: true, detail: outcome.voided } : item))].slice(0, SESSION_LIMIT));
  }

  /** Marca como anulado un viaje de la lista tras anularlo (el servidor ya lo dejó fuera de las emisiones). */
  markVoided(trip: TripDetail): void {
    this.trips.update((items) => items.map((item) => (item.id === trip.id ? { ...item, voided: true, detail: trip } : item)));
  }

  clear(): void {
    this.trips.set([]);
  }
}
