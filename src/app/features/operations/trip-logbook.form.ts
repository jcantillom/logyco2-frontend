import { Signal, computed, signal } from '@angular/core';
import { DeclaredDistanceSource, ManualFuel, ManualLastTrip, ManualOptions, ManualTripInput, ManualVehicle, TripPreview } from '../../domain/models/manual-trips';
import { FrequentRoute } from '../../domain/models/frequent-routes';
import { fuelOf } from './registration.view';
import { LogbookDraft } from './trip-logbook.draft';
import { canRepeat, distanceRequired, logbookProblems, todayIso } from './trip-logbook.view';

/** Un lugar elegido de la lista: su código y cómo se muestra. */
export interface Chosen {
  readonly code: string;
  readonly label: string;
}

/** Lo que el formulario necesita saber de fuera: las opciones del servidor (combustibles y unidades) y la vista previa (para saber si pidió los km). */
export interface LogbookFormSources {
  readonly options: Signal<ManualOptions | null>;
  readonly preview: Signal<TripPreview | null>;
}

/**
 * Estado y validación del formulario de «Registrar viaje»: lo que la persona eligió o escribió, lo que de ahí se deriva (combustible, unidades, qué falta) y el cuerpo que viaja a la
 * vista previa y al guardado. No pide nada al servidor ni sabe de borradores, listas o vistas previas: eso lo orquesta `TripLogbookFacade`.
 */
export class LogbookForm {
  readonly date = signal(todayIso());
  readonly vehicleText = signal('');
  readonly vehicle = signal<ManualVehicle | null>(null);
  readonly originText = signal('');
  readonly origin = signal<Chosen | null>(null);
  readonly destinationText = signal('');
  readonly destination = signal<Chosen | null>(null);
  readonly cargo = signal('');
  readonly consumption = signal('');
  readonly consumptionUnit = signal('');
  readonly fuelChoice = signal('');
  readonly distance = signal('');
  readonly distanceSource = signal<DeclaredDistanceSource>('USER');
  /** La persona abrió el campo de km aunque el servidor no lo pida. */
  readonly distanceOpen = signal(false);
  /** Rendimiento declarado de este viaje («Más datos»): solo si la persona lo conoce; si no, el servidor usa el valor de referencia del tipo de vehículo. */
  readonly efficiency = signal('');
  readonly efficiencyUnit = signal('');
  readonly moreOpen = signal(false);
  /** Ruta frecuente elegida: viaja como `route_id` y, si tiene km declarados y no se escribieron otros, el servidor los aplica. */
  readonly route = signal<FrequentRoute | null>(null);
  readonly fieldErrors = signal<Readonly<Record<string, string>>>({});

  readonly fuelCode: Signal<string | null>;
  readonly fuel: Signal<ManualFuel | null>;
  /** El vehículo elegido no tiene combustible registrado: el viaje debe indicarlo. */
  readonly needsFuel: Signal<boolean>;
  readonly consumptionUnits: Signal<ManualFuel['consumptionUnits']>;
  readonly efficiencyUnits: Signal<ManualFuel['efficiencyUnits']>;
  readonly moreVisible: Signal<boolean>;
  /** El servidor pidió la distancia (o la ruta no respondió): el campo de km pasa al primer plano. */
  readonly distanceRequired: Signal<boolean>;
  readonly distanceVisible: Signal<boolean>;
  /** Se puede repetir el último viaje del vehículo elegido y la ruta aún no es esa. */
  readonly repeatable: Signal<ManualLastTrip | null>;
  /** Lo que falta elegir para poder pedir la vista previa, en palabras; vacío si ya se puede. */
  readonly waitingFor: Signal<readonly string[]>;
  /** El cuerpo de la vista previa y del guardado; `null` mientras falte lo mínimo para calcular. */
  readonly input: Signal<ManualTripInput | null>;
  /** Lo que se guarda como borrador en el navegador. */
  readonly draft: Signal<LogbookDraft>;

  constructor(sources: LogbookFormSources) {
    this.fuelCode = computed(() => this.vehicle()?.fuelType ?? (this.fuelChoice() || null));
    this.fuel = computed<ManualFuel | null>(() => fuelOf(sources.options(), this.fuelCode()));
    this.needsFuel = computed(() => this.vehicle() !== null && this.vehicle()?.fuelType === null);
    this.consumptionUnits = computed(() => this.fuel()?.consumptionUnits ?? []);
    this.efficiencyUnits = computed(() => this.fuel()?.efficiencyUnits ?? []);
    this.moreVisible = computed(() => this.moreOpen() || this.efficiency().trim() !== '');
    this.distanceRequired = computed(() => distanceRequired(sources.preview()));
    this.distanceVisible = computed(() => this.distanceRequired() || this.distanceOpen() || this.distance().trim() !== '');
    this.repeatable = computed(() => {
      const last = this.vehicle()?.lastTrip ?? null;

      return canRepeat(last) && (this.origin()?.code !== last.origin.code || this.destination()?.code !== last.destination.code) ? last : null;
    });
    this.waitingFor = computed(() => {
      const missing: string[] = [];

      if (!this.vehicle()) missing.push('el vehículo');
      else if (this.needsFuel() && !this.fuelChoice()) missing.push('el combustible');

      if (!this.origin()) missing.push('el origen');

      if (!this.destination()) missing.push('el destino');

      if (!this.date()) missing.push('la fecha');

      return missing;
    });
    this.input = computed<ManualTripInput | null>(() => {
      const [vehicle, origin, destination] = [this.vehicle(), this.origin(), this.destination()];
      const value = this.consumption().trim();
      const unit = this.consumptionUnit();
      const distance = this.distance().trim();
      const cargo = this.cargo().trim();

      if (!this.date() || !vehicle || !origin || !destination || (this.needsFuel() && !this.fuelChoice())) return null;

      return {
        tripDate: this.date(),
        plate: vehicle.plate,
        origin: origin.code,
        destination: destination.code,
        ...(distance ? { distanceKm: distance, distanceSource: this.distanceSource() } : {}),
        ...(value && unit ? { consumption: { value, unit } } : {}),
        ...(this.efficiency().trim() && this.efficiencyUnit() ? { efficiency: { value: this.efficiency().trim(), unit: this.efficiencyUnit() } } : {}),
        ...(this.route() ? { routeId: this.route()?.id } : {}),
        ...(this.needsFuel() && this.fuelChoice() ? { fuelType: this.fuelChoice() } : {}),
        ...(cargo ? { cargoTon: cargo } : {}),
      };
    });
    this.draft = computed<LogbookDraft>(() => ({
      version: 1,
      date: this.date(),
      plate: this.vehicle()?.plate ?? this.vehicleText().trim(),
      origin: this.origin(),
      destination: this.destination(),
      cargo: this.cargo(),
      consumption: this.consumption(),
      consumptionUnit: this.consumptionUnit(),
      fuel: this.fuelChoice(),
      distance: this.distance(),
      distanceSource: this.distanceSource(),
      efficiency: this.efficiency(),
      efficiencyUnit: this.efficiencyUnit(),
    }));
  }

  /** Lo que falta o está mal antes de guardar, por campo; vacío si se puede guardar. */
  problems(): Record<string, string> {
    return logbookProblems({
      date: this.date(),
      vehicle: this.vehicle(),
      needsFuel: this.needsFuel(),
      fuelChoice: this.fuelChoice(),
      origin: this.origin(),
      destination: this.destination(),
      consumption: this.consumption(),
      consumptionUnit: this.consumptionUnit(),
      efficiency: this.efficiency(),
      efficiencyUnit: this.efficiencyUnit(),
    });
  }

  dropError(field: string): void {
    if (this.fieldErrors()[field]) this.fieldErrors.update((current) => Object.fromEntries(Object.entries(current).filter(([name]) => name !== field)));
  }

  // ------------------------------------------------------------------ vehículo y lugares

  /** El vehículo elegido o recién registrado queda en el formulario con lo que el servidor sabe de él. */
  selectVehicle(vehicle: ManualVehicle): void {
    this.vehicle.set(vehicle);
    this.vehicleText.set(vehicle.plate);
    this.fuelChoice.set('');
    this.consumptionUnit.set('');
    this.efficiencyUnit.set('');
    this.dropError('vehicle');
    this.dropError('fuel');
  }

  forgetVehicle(): void {
    this.vehicle.set(null);
    this.fuelChoice.set('');
    this.consumptionUnit.set('');
    this.efficiencyUnit.set('');
  }

  /** Escribir en un campo de municipio descarta el lugar elegido, la ruta frecuente y los km escritos. */
  typePlace(kind: 'origin' | 'destination', text: string): void {
    this.dropError(kind);

    if (kind === 'origin') {
      this.originText.set(text);
      this.origin.set(null);
    } else {
      this.destinationText.set(text);
      this.destination.set(null);
    }

    this.resetDistanceChoice();
    this.route.set(null);
  }

  chooseCode(kind: 'origin' | 'destination', chosen: Chosen): void {
    if (kind === 'origin') {
      this.origin.set(chosen);
      this.originText.set(chosen.label);
    } else {
      this.destination.set(chosen);
      this.destinationText.set(chosen.label);
    }

    this.dropError(kind);
    this.route.set(null);
    this.resetDistanceChoice();
  }

  /** «⇄»: intercambia origen y destino. */
  swap(): void {
    const [origin, destination, originText, destinationText] = [this.destination(), this.origin(), this.destinationText(), this.originText()];

    this.origin.set(origin);
    this.destination.set(destination);
    this.originText.set(originText);
    this.destinationText.set(destinationText);
    this.route.set(null);
    this.dropError('origin');
    this.dropError('destination');
  }

  /** Cambiar de lugar descarta la distancia escrita: era de otro trayecto. */
  private resetDistanceChoice(): void {
    this.distance.set('');
    this.distanceOpen.set(false);
  }

  // ------------------------------------------------------------------ resto de datos

  setDate(value: string): void {
    this.date.set(value);
    this.dropError('date');
  }

  setCargo(value: string): void {
    this.cargo.set(value);
    this.dropError('cargo');
  }

  setConsumption(value: string): void {
    this.consumption.set(value);
    this.dropError('value');
  }

  setConsumptionUnit(unit: string): void {
    this.consumptionUnit.set(unit);
    this.dropError('unit');
  }

  setFuel(code: string): void {
    this.fuelChoice.set(code);
    this.consumptionUnit.set('');
    this.efficiencyUnit.set('');
    this.dropError('fuel');
  }

  setEfficiency(value: string): void {
    this.efficiency.set(value);
    this.dropError('efficiency');
  }

  setEfficiencyUnit(unit: string): void {
    this.efficiencyUnit.set(unit);
    this.dropError('efficiencyUnit');
  }

  setDistance(value: string): void {
    this.distance.set(value);
    this.dropError('distance');
  }

  /** Pone origen y destino de una ruta frecuente y la guarda como `route_id`. */
  applyRoute(route: FrequentRoute): void {
    this.chooseCode('origin', route.origin);
    this.chooseCode('destination', route.destination);
    this.route.set(route);
  }

  // ------------------------------------------------------------------ cargar y limpiar

  /** Los campos de un borrador recuperado; el vehículo se vuelve a pedir aparte. */
  restore(draft: LogbookDraft): void {
    this.date.set(draft.date || todayIso());
    this.vehicleText.set(draft.plate);
    this.origin.set(draft.origin);
    this.originText.set(draft.origin?.label ?? '');
    this.destination.set(draft.destination);
    this.destinationText.set(draft.destination?.label ?? '');
    this.cargo.set(draft.cargo);
    this.consumption.set(draft.consumption);
    this.consumptionUnit.set(draft.consumptionUnit);
    this.fuelChoice.set(draft.fuel);
    this.distance.set(draft.distance);
    this.distanceSource.set(draft.distanceSource);
    this.efficiency.set(draft.efficiency ?? '');
    this.efficiencyUnit.set(draft.efficiencyUnit ?? '');
  }

  /** Deja los campos listos para otro viaje; con `keepVehicle` conserva el vehículo y la fecha. */
  clear(keepVehicle = false): void {
    this.origin.set(null);
    this.originText.set('');
    this.destination.set(null);
    this.destinationText.set('');
    this.cargo.set('');
    this.consumption.set('');
    this.consumptionUnit.set('');
    this.distance.set('');
    this.distanceSource.set('USER');
    this.distanceOpen.set(false);
    this.efficiency.set('');
    this.efficiencyUnit.set('');
    this.moreOpen.set(false);
    this.route.set(null);
    this.fieldErrors.set({});

    if (keepVehicle) return;

    this.vehicle.set(null);
    this.vehicleText.set('');
    this.fuelChoice.set('');
    this.date.set(todayIso());
  }
}
