import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { EMPTY, Observable, Subscription, catchError, map, of, switchMap } from 'rxjs';
import { AccessPolicy } from '../../core/auth/access-policy';
import { SessionStore } from '../../core/auth/session.store';
import { AppError } from '../../core/errors/app-error';
import { toAppError } from '../../core/errors/http-error-mapper';
import { ContextResetRegistry } from '../../core/org/context-reset';
import { OrganizationContext } from '../../core/org/organization-context';
import { ScopedResource } from '../../core/org/scoped-resource';
import { FrequentRoute } from '../../domain/models/frequent-routes';
import { DeclaredDistanceSource, ManualOptions, ManualTemplate, ManualTripOutcome, ManualVehicle, RepeatedTrip, ReplaceOutcome, TemplateMode } from '../../domain/models/manual-trips';
import { TripDetail } from '../../domain/models/operations';
import { ManualTripsRepository } from '../../domain/repositories/manual-trips.repositories';
import { OperationsRepository } from '../../domain/repositories/operations.repositories';
import { AttemptKey } from './attempt-key';
import { OperationsFacade } from './operations.facade';
import { correctionErrorText, correctionHeadline, logbookFieldErrors, registrationAnnouncement } from './registration.view';
import { CorrectionStatus, CorrectionTarget, LogbookCorrection, correctionRefusal, correctionValues } from './trip-logbook.correction';
import { LogbookDrafts } from './trip-logbook.drafts';
import { LogbookForm } from './trip-logbook.form';
import { LogbookLookups, PlaceKind, VEHICLE_OPTIONS } from './trip-logbook.lookups';
import { LogbookPreview, PreviewStatus } from './trip-logbook.preview';
import { LogbookSession, SESSION_LIMIT } from './trip-logbook.session';
import { LogbookTemplate, plateKey, templateValues } from './trip-logbook.template';
import { SessionTrip, canRepeat } from './trip-logbook.view';

export type { CorrectionStatus, CorrectionTarget, PlaceKind, PreviewStatus, SessionTrip };
export { PLACE_OPTIONS } from './trip-logbook.lookups';
export { PREVIEW_DEBOUNCE_MS, ROUTE_MAX_RETRIES, ROUTE_RETRY_MS } from './trip-logbook.preview';
export { SESSION_LIMIT };

/**
 * «Registrar viaje» (bitácora): el formulario de un viaje manual con su vista previa en vivo. Todo lo calcula el servidor; aquí solo se guardan las elecciones y se pide.
 *
 * Esta clase es la fachada que usan las pantallas y orquesta a sus colaboradores, cada uno con una sola responsabilidad:
 * - `LogbookForm` (`trip-logbook.form.ts`): lo elegido y escrito, lo que de ahí se deriva y el cuerpo de la petición.
 * - `LogbookLookups`: búsquedas de vehículos y lugares mientras se escribe.
 * - `LogbookPreview`: la vista previa en vivo (300 ms de espera, `switchMap`, reintentos con la ruta pendiente) y las decisiones sobre «viaje repetido».
 * - `LogbookDrafts`: el borrador local por persona y empresa, que nunca se envía solo y se borra al guardar.
 * - `LogbookSession`: los últimos viajes guardados.
 * - `LogbookCorrection` y `LogbookTemplate`: los modos «Corregir viaje» y «Duplicar» / «Viaje de regreso».
 *
 * Guardar: `Idempotency-Key` por intento (la misma solo para reintentar el mismo cuerpo); un 409 de «viaje repetido» pide confirmar de forma explícita y reenvía `confirm_distinct`.
 */
@Injectable({ providedIn: 'root' })
export class TripLogbookFacade {
  private readonly repository = inject(ManualTripsRepository);
  private readonly operations = inject(OperationsFacade);
  private readonly operationsRepository = inject(OperationsRepository);
  private readonly context = inject(OrganizationContext);
  private readonly access = inject(AccessPolicy);
  private readonly session = inject(SessionStore);
  private readonly registry = inject(ContextResetRegistry);
  private readonly destroyRef = inject(DestroyRef);

  readonly options = this.registry.track(new ScopedResource<ManualOptions>());

  private readonly form: LogbookForm = new LogbookForm({ options: this.options.data, preview: computed(() => this.previewState.preview()) });
  private readonly lookups = new LogbookLookups(this.repository, () => this.context.activeOrganizationId(), this.destroyRef);
  private readonly previewState: LogbookPreview = new LogbookPreview(
    this.repository,
    {
      input: this.form.input,
      organizationId: () => this.context.activeOrganizationId(),
      originalId: () => this.fix.target()?.id ?? null,
      addFieldErrors: (fields) => this.form.fieldErrors.update((current) => ({ ...current, ...fields })),
    },
    this.destroyRef,
  );
  private readonly drafts = new LogbookDrafts(
    {
      draft: this.form.draft,
      organizationId: () => this.context.activeOrganizationId(),
      userId: () => this.session.user()?.id ?? null,
      suspended: () => this.fix.status() !== 'idle' || this.template.banner() !== null,
    },
    this.destroyRef,
  );
  private readonly sessionList = new LogbookSession();
  private readonly fix = new LogbookCorrection();
  private readonly template = new LogbookTemplate();

  // ------------------------------------------------------------------ formulario
  readonly date = this.form.date;
  readonly vehicleText = this.form.vehicleText;
  readonly vehicle = this.form.vehicle;
  readonly originText = this.form.originText;
  readonly origin = this.form.origin;
  readonly destinationText = this.form.destinationText;
  readonly destination = this.form.destination;
  readonly cargo = this.form.cargo;
  readonly consumption = this.form.consumption;
  readonly consumptionUnit = this.form.consumptionUnit;
  readonly fuelChoice = this.form.fuelChoice;
  readonly distance = this.form.distance;
  readonly distanceSource = this.form.distanceSource;
  readonly distanceOpen = this.form.distanceOpen;
  readonly efficiency = this.form.efficiency;
  readonly efficiencyUnit = this.form.efficiencyUnit;
  readonly moreOpen = this.form.moreOpen;
  readonly route = this.form.route;
  readonly fieldErrors = this.form.fieldErrors;
  readonly fuelCode = this.form.fuelCode;
  readonly fuel = this.form.fuel;
  readonly needsFuel = this.form.needsFuel;
  readonly consumptionUnits = this.form.consumptionUnits;
  readonly efficiencyUnits = this.form.efficiencyUnits;
  readonly moreVisible = this.form.moreVisible;
  readonly distanceRequired = this.form.distanceRequired;
  readonly distanceVisible = this.form.distanceVisible;
  readonly repeatable = this.form.repeatable;
  readonly waitingFor = this.form.waitingFor;

  // ------------------------------------------------------------------ corregir, duplicar y regreso
  readonly correction = this.fix.target;
  readonly correctionStatus = this.fix.status;
  readonly correctionError = this.fix.error;
  readonly correctionStale = this.fix.stale;
  readonly lastCorrection = this.fix.last;
  /** «Duplicar» / «Viaje de regreso»: se está pidiendo la estructura del viaje original. */
  readonly templateStatus = this.template.status;
  readonly templateError = this.template.error;
  /** De dónde viene lo copiado («Copiado del viaje M-000123»); `null` fuera de «Duplicar» y «Viaje de regreso». */
  readonly banner = this.template.banner;

  // ------------------------------------------------------------------ búsquedas
  readonly vehicles = this.lookups.vehicles;
  readonly recentPlaces = this.lookups.recentPlaces;
  readonly cataloguePlaces = this.lookups.cataloguePlaces;
  readonly placeField = this.lookups.placeField;
  readonly placeOptions = this.lookups.placeOptions;
  readonly recentCodes = this.lookups.recentCodes;
  readonly placesLoading = this.lookups.placesLoading;

  // ------------------------------------------------------------------ vista previa
  readonly preview = this.previewState.preview;
  readonly previewStatus = this.previewState.status;
  readonly previewError = this.previewState.error;
  readonly routeAttempt = this.previewState.routeAttempt;
  readonly distinctConfirmed = this.previewState.distinctConfirmed;
  readonly pendingRepeat = this.previewState.pendingRepeat;

  // ------------------------------------------------------------------ guardar
  readonly saving = signal(false);
  readonly saveError = signal<AppError | null>(null);
  /** El último guardado, para la confirmación en línea. */
  readonly lastSaved = signal<ManualTripOutcome | null>(null);
  readonly sessionTrips = this.sessionList.trips;
  /** Sube cada vez que la pantalla debe llevar el foco al primer campo. */
  readonly focusFirst = signal(0);
  readonly announcement = signal('');
  readonly notice = signal<string | null>(null);

  readonly draftSaved = this.drafts.saved;

  readonly canRegister = computed(() => this.access.can('imports:create'));
  readonly canCreateVehicle = computed(() => this.access.can('vehicles:manage'));

  private readonly attempt = new AttemptKey();
  private saveRequest: Subscription | null = null;
  private vehicleRefresh: Subscription | null = null;
  private restoreRequest: Subscription | null = null;
  private templateRequest: Subscription | null = null;
  private repeatAnother = false;

  constructor() {
    this.registry.track({ reset: () => this.reset() });
  }

  /** Al entrar a la pantalla: pide las opciones y, si el formulario está en blanco, recupera el borrador de esta persona y empresa. */
  enter(): void {
    const organizationId = this.context.activeOrganizationId();

    if (!organizationId) return;

    this.options.load(this.repository.options(organizationId), { keepData: true });

    if (!this.drafts.hasContent()) this.restore();
  }

  // ------------------------------------------------------------------ vehículo y lugares

  typeVehicle(text: string): void {
    this.form.vehicleText.set(text);
    this.form.dropError('vehicle');

    if (this.form.vehicle() && this.form.vehicle()?.plate !== text) this.form.forgetVehicle();

    if (text.trim()) this.lookups.vehicles.search(text.trim());
    else this.lookups.vehicles.clear();
  }

  /** Al enfocar el campo sin sugerencias a la vista se piden las primeras (activos primero). */
  openVehicles(): void {
    if (!this.form.vehicle()) this.lookups.vehicles.search(this.form.vehicleText().trim(), true);
  }

  pickVehicle(plate: string): void {
    const vehicle = this.lookups.vehicles.results().find((item) => item.plate === plate);

    if (vehicle) this.selectVehicle(vehicle);
  }

  /** El vehículo elegido o recién registrado queda en el formulario con lo que el servidor sabe de él. */
  selectVehicle(vehicle: ManualVehicle): void {
    this.form.selectVehicle(vehicle);
    this.lookups.vehicles.clear();
  }

  /** «Repetir último viaje»: pone la ruta del último viaje calculado de la placa. Nunca fecha, consumo ni rendimiento. */
  repeatLast(): void {
    const last = this.form.vehicle()?.lastTrip;

    if (!canRepeat(last ?? null) || !last) return;

    this.chooseCode('origin', { code: last.origin.code as string, label: last.origin.label ?? (last.origin.code as string) });
    this.chooseCode('destination', { code: last.destination.code as string, label: last.destination.label ?? (last.destination.code as string) });
    this.announcement.set('Se puso la ruta del último viaje. Revisa la carga antes de guardar.');
  }

  typePlace(kind: PlaceKind, text: string): void {
    this.lookups.placeField.set(kind);
    this.form.typePlace(kind, text);
    this.lookups.recentPlaces.search(text.trim());

    if (text.trim()) this.lookups.cataloguePlaces.search(text.trim());
    else this.lookups.cataloguePlaces.clear();
  }

  pickPlace(kind: PlaceKind, code: string): void {
    const place = this.lookups.placeOptions().find((item) => item.code === code);

    if (place) this.chooseCode(kind, { code: place.code, label: place.label });
  }

  /** Al enfocar un campo de municipio: sus recientes arriba (con lo escrito, si hay algo) y el catálogo si hay texto. */
  openPlaces(kind: PlaceKind): void {
    this.lookups.placeField.set(kind);
    this.lookups.clearPlaces();
    const text = (kind === 'origin' ? this.form.originText() : this.form.destinationText()).trim();
    const chosen = kind === 'origin' ? this.form.origin() : this.form.destination();

    if (chosen) return;

    this.lookups.recentPlaces.search(text, true);

    if (text) this.lookups.cataloguePlaces.search(text, true);
  }

  /** «⇄»: intercambia origen y destino. */
  swap(): void {
    this.form.swap();
    this.lookups.clearPlaces();
  }

  /** Un atajo de «Rutas frecuentes»: pone origen y destino de la ruta y la manda como `route_id`; los km, si la ruta los tiene, los aplica el servidor. */
  applyRoute(route: FrequentRoute): void {
    this.form.applyRoute(route);
    this.lookups.clearPlaces();
    this.announcement.set(`Se puso la ruta ${route.name}.${route.declaredKm !== null ? ' Tiene km declarados.' : ''}`);
  }

  // ------------------------------------------------------------------ resto de datos

  setDate(value: string): void {
    this.form.setDate(value);
  }

  setCargo(value: string): void {
    this.form.setCargo(value);
  }

  setConsumption(value: string): void {
    this.form.setConsumption(value);
  }

  setConsumptionUnit(unit: string): void {
    this.form.setConsumptionUnit(unit);
  }

  setFuel(code: string): void {
    this.form.setFuel(code);
  }

  setEfficiency(value: string): void {
    this.form.setEfficiency(value);
  }

  setEfficiencyUnit(unit: string): void {
    this.form.setEfficiencyUnit(unit);
  }

  setDistance(value: string): void {
    this.form.setDistance(value);
  }

  setDistanceSource(source: DeclaredDistanceSource): void {
    this.form.distanceSource.set(source);
  }

  openMore(): void {
    this.form.moreOpen.set(true);
  }

  openDistance(): void {
    this.form.distanceOpen.set(true);
  }

  /** El posible repetido es otro viaje: se guardará confirmándolo. Si el servidor ya lo había frenado, se guarda ahora. */
  confirmDistinct(): void {
    this.previewState.distinctConfirmed.set(true);

    if (this.previewState.pendingRepeat().length > 0) this.submit(true, this.repeatAnother);
  }

  // ------------------------------------------------------------------ guardar

  /** Guarda. `another`: después de guardar el formulario queda listo para el siguiente con el mismo vehículo y la misma fecha. */
  save(another = false): void {
    if (this.saving() || !this.canRegister()) return;

    const problems = this.form.problems();

    if (Object.keys(problems).length > 0) {
      this.form.fieldErrors.set(problems);
      this.announcement.set('Hay datos por completar. Revisa los campos marcados.');

      return;
    }

    this.submit(this.previewState.distinctConfirmed(), another);
  }

  /** «Descartar borrador»: deja el formulario en blanco y borra lo guardado en el navegador. */
  discardDraft(): void {
    this.blank();
    this.drafts.remove();
    this.focusFirst.update((tick) => tick + 1);
    this.announcement.set('Borrador descartado.');
  }

  // ------------------------------------------------------------------ corregir un viaje manual

  /** «Editar»: abre el formulario con los datos del viaje manual para corregirlo. Solo viajes manuales que el servidor deja anular (mismas reglas). */
  startCorrection(tripId: string): void {
    const organizationId = this.context.activeOrganizationId();

    if (!organizationId) return;

    this.blank();
    this.fix.begin();
    this.restoreRequest?.unsubscribe();
    this.restoreRequest = this.operationsRepository.detail(organizationId, tripId).subscribe({
      next: (detail) => this.prefill(detail),
      error: (error: unknown) => this.fix.fail(toAppError(error)),
    });
  }

  /** Vuelve a cargar el viaje que se corrige (alguien más lo cambió); lo escrito se reemplaza por lo vigente. */
  reloadCorrection(): void {
    const target = this.fix.target();

    if (target) this.startCorrection(target.id);
  }

  /** «Cancelar corrección»: el viaje original no se toca y el formulario queda en blanco. */
  cancelCorrection(): void {
    this.blank();
    this.fix.end();
    this.focusFirst.update((tick) => tick + 1);
    this.announcement.set('Corrección cancelada.');
  }

  private prefill(detail: TripDetail): void {
    const refusal = correctionRefusal(detail);

    if (refusal) {
      this.fix.fail(refusal);

      return;
    }

    const values = correctionValues(detail);

    this.fix.open({ id: detail.id, tripRef: detail.tripId, version: detail.correctionVersion });
    this.form.date.set(values.date);
    this.form.origin.set(values.origin);
    this.form.originText.set(values.origin?.label ?? '');
    this.form.destination.set(values.destination);
    this.form.destinationText.set(values.destination?.label ?? '');
    this.form.cargo.set(values.cargo);
    this.form.distance.set(values.distance);
    this.form.consumption.set(values.consumption);
    this.form.consumptionUnit.set(values.consumptionUnit);
    this.form.efficiency.set(values.efficiency);
    this.form.efficiencyUnit.set(values.efficiencyUnit);
    this.form.fuelChoice.set('');
    this.form.vehicleText.set(values.plate);
    this.announcement.set(`Corrigiendo el viaje ${detail.tripId ?? ''}. Cambia lo que sea necesario y guarda la corrección.`);
    this.focusFirst.update((tick) => tick + 1);
    this.selectCorrectedVehicle(detail.plate, detail.fuelType);
  }

  /** Trae el vehículo del viaje para tener sus datos vigentes (combustible, unidades); si ya no existe, el servidor lo dirá al guardar. */
  private selectCorrectedVehicle(plate: string | null, fuelType: string | null): void {
    const organizationId = this.context.activeOrganizationId();

    if (!plate || !organizationId) return;

    this.restoreRequest = this.findVehicle(organizationId, plate, (item) => item.plate === plate).subscribe((vehicle) => {
      if (!vehicle || this.form.vehicleText() !== plate) return;

      // `selectVehicle` limpia las unidades: se conservan las del viaje.
      const [consumptionUnit, efficiencyUnit] = [this.form.consumptionUnit(), this.form.efficiencyUnit()];

      this.selectVehicle(vehicle);
      this.form.consumptionUnit.set(consumptionUnit);
      this.form.efficiencyUnit.set(efficiencyUnit);

      if (vehicle.fuelType === null && fuelType) this.form.fuelChoice.set(fuelType);
    });
  }

  /** Marca como anulado un viaje de la lista tras anularlo (el servidor ya lo dejó fuera de las emisiones). */
  markVoided(trip: TripDetail): void {
    this.sessionList.markVoided(trip);
  }

  // ------------------------------------------------------------------ duplicar y viaje de regreso

  /**
   * «Duplicar» y «Viaje de regreso»: el formulario se llena con lo que el servidor armó del viaje original (vehículo, ruta y unidades). Nunca se copian valores de energía ni km; la fecha
   * queda en hoy. Lo que no se pudo copiar (un vehículo que ya no está registrado, un lugar sin municipio) se avisa y se elige de nuevo.
   */
  startFrom(tripId: string, mode: TemplateMode): void {
    const organizationId = this.context.activeOrganizationId();

    if (!this.canRegister() || !organizationId) return;

    this.blank();
    this.fix.end();
    this.template.begin();
    // El borrador guardado se conserva sin tocar (mientras dura «Duplicar» no se reescribe); no se ofrece descartarlo desde un formulario que no es el suyo.
    this.drafts.saved.set(false);
    this.restoreRequest?.unsubscribe();
    this.templateRequest?.unsubscribe();
    this.templateRequest = this.repository
      .template(organizationId, tripId, mode)
      .pipe(switchMap((template) => this.templateVehicle(organizationId, template).pipe(map((vehicle) => ({ template, vehicle })))))
      .subscribe({
        next: ({ template, vehicle }) => this.applyTemplate(template, vehicle),
        error: (error: unknown) => this.template.fail(toAppError(error)),
      });
  }

  /** El vehículo de la plantilla con sus datos vigentes (combustible, configuración, último viaje); si ya no está registrado, ninguno. */
  private templateVehicle(organizationId: string, template: ManualTemplate): Observable<ManualVehicle | null> {
    const plate = template.plate;

    return plate && template.plateRegistered ? this.findVehicle(organizationId, plate, (item) => plateKey(item.plate) === plateKey(plate)) : of(null);
  }

  private applyTemplate(template: ManualTemplate, vehicle: ManualVehicle | null): void {
    const values = templateValues(template, vehicle, this.options.data());

    if (values.vehicle) this.selectVehicle(values.vehicle);

    if (values.origin) this.chooseCode('origin', values.origin);

    if (values.destination) this.chooseCode('destination', values.destination);

    if (values.consumptionUnit) this.form.consumptionUnit.set(values.consumptionUnit);

    if (values.efficiencyUnit) this.form.efficiencyUnit.set(values.efficiencyUnit);

    this.notice.set(values.notice);
    this.template.loaded(values.banner);
    this.announcement.set(values.banner);
    this.focusFirst.update((tick) => tick + 1);
  }

  // ------------------------------------------------------------------ privado: guardar

  private submit(confirmDistinct: boolean, another: boolean): void {
    const organizationId = this.context.activeOrganizationId();
    const input = this.form.input();

    if (!organizationId || !input) return;

    const body = confirmDistinct ? { ...input, confirmDistinct: true } : input;
    const target = this.fix.target();

    this.saving.set(true);
    this.saveError.set(null);
    this.form.fieldErrors.set({});

    if (target) {
      this.saveRequest = this.repository.replace(organizationId, target.id, { trip: body, expectedVersion: target.version }, this.attempt.keyFor(input)).subscribe({
        next: (outcome) => {
          this.saving.set(false);
          this.attempt.reset();
          this.afterCorrection(target, outcome);
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.fail(toAppError(error));
        },
      });

      return;
    }

    this.saveRequest = this.repository.register(organizationId, body, this.attempt.keyFor(input)).subscribe({
      next: (outcome) => {
        this.saving.set(false);
        this.attempt.reset();
        this.afterSave(outcome, another);
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.repeatAnother = another;
        this.fail(toAppError(error));
      },
    });
  }

  /** La corrección quedó guardada: el corregido entra a la lista de la sesión, el original se marca reemplazado y el formulario vuelve a su estado normal. */
  private afterCorrection(target: CorrectionTarget, outcome: ReplaceOutcome): void {
    this.fix.last.set(outcome);
    this.lastSaved.set(null);
    this.announcement.set(`${correctionHeadline(outcome)}`);
    this.sessionList.replace(target.id, outcome);
    this.operations.reload();
    this.blank();
    this.fix.end();
    this.focusFirst.update((tick) => tick + 1);
    this.refreshVehicle(outcome.trip.plate ?? '');
  }

  private afterSave(outcome: ManualTripOutcome, another: boolean): void {
    const plate = this.form.vehicle()?.plate ?? null;
    const fromTemplate = this.template.banner() !== null;

    this.lastSaved.set(outcome);
    this.announcement.set(registrationAnnouncement(outcome));
    this.sessionList.add(outcome);
    this.operations.reload();

    // Un viaje armado desde «Duplicar» / «Viaje de regreso» no es el borrador: el que la persona tenía se conserva.
    if (!fromTemplate) this.drafts.remove();

    this.blank(another);
    this.focusFirst.update((tick) => tick + 1);

    if (plate) this.refreshVehicle(plate);
  }

  /** Tras guardar, el último viaje de la placa cambió: se vuelve a pedir el vehículo para que «Repetir último viaje» ofrezca el de ahora. */
  private refreshVehicle(plate: string): void {
    const organizationId = this.context.activeOrganizationId();

    if (!organizationId) return;

    this.vehicleRefresh?.unsubscribe();
    this.vehicleRefresh = this.repository
      .vehicles(organizationId, plate, VEHICLE_OPTIONS)
      .pipe(catchError(() => EMPTY))
      .subscribe((items) => {
        const fresh = items.find((item) => item.plate === plate);

        if (fresh && this.form.vehicle()?.plate === plate) this.form.vehicle.set(fresh);
      });
  }

  private fail(failure: AppError): void {
    if (failure.code === 'MANUAL_TRIP_REPEATED') {
      this.previewState.pendingRepeat.set((failure.data as readonly RepeatedTrip[] | null) ?? []);
      this.announcement.set('Ya hay un viaje parecido. Revísalo o confirma que es otro.');

      return;
    }

    if (this.fix.target()) {
      const stale = failure.code === 'TRIP_VERSION_CONFLICT' || failure.code === 'TRIP_ALREADY_VOIDED';

      this.fix.stale.set(stale);

      if (!logbookFieldErrors(failure)) {
        this.saveError.set(new AppError(failure.kind, failure.code, failure.status, correctionErrorText(failure), failure.requestId, failure.details, failure.retryAfterSeconds, failure.data));

        return;
      }
    }

    const fields = logbookFieldErrors(failure);

    if (fields) {
      this.form.fieldErrors.set(fields);
      this.announcement.set(failure.code === 'INVALID_FIELD_VALUE' ? 'Hay datos no válidos. Revisa los campos marcados.' : failure.message);
    } else {
      // `COMPANY_BUSY`, red caída y demás: todo lo escrito se conserva y se puede reintentar (misma clave si el cuerpo no cambió).
      this.saveError.set(failure);
    }
  }

  // ------------------------------------------------------------------ privado: lugares y vehículos

  private chooseCode(kind: PlaceKind, chosen: { readonly code: string; readonly label: string }): void {
    this.form.chooseCode(kind, chosen);
    this.lookups.clearPlaces();
  }

  /** El vehículo de la empresa que coincide con la placa, con sus datos vigentes; `null` si no está o la petición falla. */
  private findVehicle(organizationId: string, plate: string, matches: (vehicle: ManualVehicle) => boolean): Observable<ManualVehicle | null> {
    return this.repository.vehicles(organizationId, plate, VEHICLE_OPTIONS).pipe(
      map((items) => items.find(matches) ?? null),
      catchError(() => of(null)),
    );
  }

  // ------------------------------------------------------------------ privado: borrador

  /** Recupera el borrador: los campos vuelven al instante y el vehículo se vuelve a pedir para tener sus datos vigentes (combustible, capacidad, último viaje). */
  private restore(): void {
    const draft = this.drafts.read();
    const organizationId = this.context.activeOrganizationId();

    if (!draft || !organizationId) return;

    this.form.restore(draft);
    this.drafts.markRestored();
    this.notice.set('Se recuperó el borrador que tenía sin guardar.');
    this.restoreRequest?.unsubscribe();

    if (draft.plate) {
      this.restoreRequest = this.findVehicle(organizationId, draft.plate, (item) => item.plate === draft.plate).subscribe((vehicle) => {
        if (vehicle && this.form.vehicleText() === vehicle.plate) this.form.vehicle.set(vehicle);
      });
    }
  }

  // ------------------------------------------------------------------ privado: limpiar

  /** Deja el formulario listo para otro viaje; con `keepVehicle` conserva el vehículo y la fecha. */
  private blank(keepVehicle = false): void {
    this.saveRequest?.unsubscribe();
    this.saveRequest = null;
    this.templateRequest?.unsubscribe();
    this.templateRequest = null;
    this.attempt.reset();
    this.form.clear(keepVehicle);
    this.saveError.set(null);
    this.previewState.pendingRepeat.set([]);
    this.previewState.distinctConfirmed.set(false);
    this.notice.set(null);
    this.template.clear();
    this.lookups.clearPlaces();

    if (!keepVehicle) this.lookups.vehicles.clear();
  }

  /** Cambio de empresa o cierre de sesión: nada de la anterior queda en pantalla ni en memoria (el borrador guardado es de su propia empresa). */
  private reset(): void {
    this.blank();
    this.vehicleRefresh?.unsubscribe();
    this.restoreRequest?.unsubscribe();
    this.previewState.reset();
    this.lastSaved.set(null);
    this.fix.last.set(null);
    this.fix.end();
    this.sessionList.clear();
    this.announcement.set('');
    this.drafts.saved.set(false);
  }
}
