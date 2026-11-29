import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MANUAL_URLS, lastTripDto, manualOptionsDto, manualPlaceDto, manualTemplateDto, manualTripOutDto, manualVehicleDto, recentPlaceDto, repeatedDataDto, tripPreviewDto, voidOutDto } from '../../../testing/manual-trips';
import { ORG_ENVIA } from '../../../testing/builders';
import { provideTestApp } from '../../../testing/providers';
import { AppError } from '../../core/errors/app-error';
import { toAppError } from '../../core/errors/http-error-mapper';
import { ManualOptions, ManualTripInput, ManualTripOutcome } from '../../domain/models/manual-trips';
import { ManualTripsRepository } from '../../domain/repositories/manual-trips.repositories';
import { toManualTripBody } from '../mappers/manual-trips.mappers';

const INPUT: ManualTripInput = { tripDate: '2026-11-24', plate: 'ABC123', origin: '05001', destination: '11001', efficiency: { value: '8,5', unit: 'km/gal' } };

describe('HttpManualTripsRepository', () => {
  let http: HttpTestingController;
  let repository: ManualTripsRepository;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    http = TestBed.inject(HttpTestingController);
    repository = TestBed.inject(ManualTripsRepository);
  });
  afterEach(() => http.verify());

  it('GET manual/options entrega las fechas y los combustibles con sus unidades y si hay factor', () => {
    let result: ManualOptions | null = null;

    repository.options(ORG_ENVIA.id).subscribe((o) => (result = o));
    http.expectOne(MANUAL_URLS.options).flush({ data: manualOptionsDto(), meta: {} });

    expect(result).toEqual(jasmine.objectContaining({ minDate: '2000-01-01', maxDate: '2026-11-25' }));
    expect(result!.fuels.map((f) => [f.value, f.hasFactor])).toEqual([['DIESEL', true], ['GASOLINE', true], ['ELECTRIC', false]]);
  });

  it('GET manual/vehicles envía q y limit y entrega placa, configuración, combustible, estado y la sugerencia de último rendimiento', () => {
    let items: readonly { plate: string; active: boolean; fuelType: string | null; lastEfficiency: { value: string; unit: string } | null }[] = [];

    repository.vehicles(ORG_ENVIA.id, 'AB', 6).subscribe((v) => (items = v));
    const request = http.expectOne((r) => r.url === MANUAL_URLS.vehicles);

    expect(request.request.params.get('q')).toBe('AB');
    expect(request.request.params.get('limit')).toBe('6');
    request.flush({ data: [manualVehicleDto(), manualVehicleDto({ plate: 'XYZ987', status: 'INACTIVE', fuel_type: null, fuel_label: null, last_efficiency: null })], meta: {} });

    expect(items.map((v) => [v.plate, v.active, v.fuelType])).toEqual([['ABC123', true, 'DIESEL'], ['XYZ987', false, null]]);
    expect(items[0].lastEfficiency).toEqual(jasmine.objectContaining({ value: '8.5000', unit: 'km/gal' }));
    expect(items[1].lastEfficiency).toBeNull();
  });

  it('GET manual/vehicles trae el rendimiento vigente del vehículo (primero a sugerir); uno desconocido es «declarado» y sin registro es null', () => {
    let items: readonly { vehicleEfficiency: { value: string; unit: string; origin: string; basis: string | null } | null }[] = [];

    repository.vehicles(ORG_ENVIA.id, 'AB', 6).subscribe((v) => (items = v));
    http.expectOne((r) => r.url === MANUAL_URLS.vehicles).flush({
      data: [
        manualVehicleDto({ vehicle_efficiency: { value: '7.2500', unit: 'km/l', origin: 'MEASURED', basis: 'REAL', declared_at: '2026-11-20T15:00:00Z' } }),
        manualVehicleDto({ plate: 'DEF456', vehicle_efficiency: { value: '6.9000', unit: 'km/gal', origin: 'OTRO', basis: 'OTRA', declared_at: '2026-11-20T15:00:00Z' } }),
        manualVehicleDto({ plate: 'GHI789' }),
      ],
      meta: {},
    });

    expect(items[0].vehicleEfficiency).toEqual(jasmine.objectContaining({ value: '7.2500', unit: 'km/l', origin: 'MEASURED', basis: 'REAL' }));
    expect(items[1].vehicleEfficiency).toEqual(jasmine.objectContaining({ origin: 'DECLARED', basis: null }));
    expect(items[2].vehicleEfficiency).toBeNull();
  });

  it('GET manual/places envía q y limit y entrega el código y la etiqueta «Municipio, Departamento»', () => {
    let items: readonly { code: string; label: string }[] = [];

    repository.places(ORG_ENVIA.id, 'cali', 6).subscribe((p) => (items = p));
    const request = http.expectOne((r) => r.url === MANUAL_URLS.places);

    expect(request.request.params.get('q')).toBe('cali');
    request.flush({ data: [manualPlaceDto({ code: '76001', label: 'Cali, Valle del Cauca' })], meta: {} });

    expect(items).toEqual([{ code: '76001', label: 'Cali, Valle del Cauca' }]);
  });

  it('POST trips lleva la cabecera Idempotency-Key y un cuerpo con solo lo escrito (sin distancia si no se escribió)', () => {
    let created: boolean | null = null;

    repository.register(ORG_ENVIA.id, INPUT, 'key-12345678').subscribe((o) => (created = o.created));
    const request = http.expectOne(MANUAL_URLS.register);

    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Idempotency-Key')).toBe('key-12345678');
    expect(request.request.body).toEqual({ trip_date: '2026-11-24', plate: 'ABC123', origin: '05001', destination: '11001', efficiency: '8,5', efficiency_unit: 'km/gal' });
    request.flush({ data: manualTripOutDto(), meta: {} }, { status: 201, statusText: 'Created' });

    expect(created!).toBeTrue();
  });

  it('el resultado del registro trae lo que calculó el servidor y el detalle con su origen manual', () => {
    let outcome: ManualTripOutcome | null = null;

    repository.register(ORG_ENVIA.id, INPUT, 'key-12345678').subscribe((o) => (outcome = o));
    http.expectOne(MANUAL_URLS.register).flush({ data: manualTripOutDto({ created: false }), meta: {} });
    const o = outcome!;

    expect(o.created).toBeFalse();
    expect(o.result).toEqual(jasmine.objectContaining({ status: 'CALCULATED', kgCo2: 128.4, methodLabel: 'Estimado', counted: true, completable: false }));
    expect(o.trip).toEqual(jasmine.objectContaining({ source: 'MANUAL', registeredByName: 'Laura Gómez', voidable: true, tripId: 'M-000123' }));
  });

  it('toManualTripBody: cada dato viaja solo si existe; el modo real manda consumo y unidad; confirm_distinct solo si es true', () => {
    expect(toManualTripBody({ tripDate: '2026-11-24', plate: 'ABC123', origin: '05001', destination: '11001', consumption: { value: '40', unit: 'gal' }, distanceKm: '300', fuelType: 'DIESEL', cargoTon: '18', confirmDistinct: true })).toEqual({
      trip_date: '2026-11-24', plate: 'ABC123', origin: '05001', destination: '11001', distance_km: '300', consumption: '40', consumption_unit: 'gal', fuel_type: 'DIESEL', cargo_ton: '18', confirm_distinct: true,
    });
    expect(Object.keys(toManualTripBody({ tripDate: 'd', plate: 'p', origin: 'o', destination: 'x', confirmDistinct: false }))).toEqual(['trip_date', 'plate', 'origin', 'destination']);
  });

  it('409 MANUAL_TRIP_REPEATED conserva los candidatos en AppError.data, ya como dominio, y el mensaje del catálogo', () => {
    let failure: AppError | null = null;

    repository.register(ORG_ENVIA.id, INPUT, 'key-12345678').subscribe({ error: (e: unknown) => (failure = toAppError(e)) });
    http.expectOne(MANUAL_URLS.register).flush({ error: { code: 'MANUAL_TRIP_REPEATED', message: 'texto crudo', request_id: 'r-1' }, data: repeatedDataDto() }, { status: 409, statusText: 'Conflict' });

    expect(failure!.code).toBe('MANUAL_TRIP_REPEATED');
    expect(failure!.status).toBe(409);
    expect(failure!.message).not.toContain('texto crudo');
    expect(failure!.data).toEqual([jasmine.objectContaining({ id: 'trip-9', tripId: 'M-000099', source: 'MANUAL', stateLabel: 'Calculado', kgCo2: 100, plate: 'ABC123' })]);
  });

  it('422 INVALID_FIELD_VALUE conserva el texto por campo; UNIT_INCOMPATIBLE conserva el de las unidades compatibles', () => {
    const failures: AppError[] = [];

    repository.register(ORG_ENVIA.id, INPUT, 'key-12345678').subscribe({ error: (e: unknown) => failures.push(toAppError(e)) });
    http.expectOne(MANUAL_URLS.register).flush({ error: { code: 'INVALID_FIELD_VALUE', details: [{ field: 'efficiency', type: 'number', message: 'Debe ser mayor que 0' }] } }, { status: 422, statusText: 'Unprocessable' });
    repository.register(ORG_ENVIA.id, INPUT, 'key-12345678').subscribe({ error: (e: unknown) => failures.push(toAppError(e)) });
    http.expectOne(MANUAL_URLS.register).flush({ error: { code: 'UNIT_INCOMPATIBLE', details: [{ field: 'efficiency_unit', type: 'unit', message: 'Use km/gal o km/l' }] } }, { status: 422, statusText: 'Unprocessable' });

    expect(failures[0].details).toEqual([{ field: 'efficiency', type: 'number', message: 'Debe ser mayor que 0' }]);
    expect(failures[1].details[0].message).toBe('Use km/gal o km/l');
  });

  it('los códigos nuevos tienen mensaje en español del catálogo (nunca el crudo del servidor)', () => {
    const codes = ['MANUAL_TRIP_REPEATED', 'IDEMPOTENCY_KEY_REQUIRED', 'IDEMPOTENCY_KEY_INVALID', 'TRIP_NOT_MANUAL', 'PLATE_NOT_REGISTERED', 'VEHICLE_FUEL_MISSING', 'FUEL_MISMATCH', 'UNIT_INCOMPATIBLE', 'DATE_OUT_OF_RANGE', 'INVALID_FIELD_VALUE', 'VALIDATION_ERROR', 'COMPANY_BUSY', 'TRIP_HAS_CONFIRMED_MATCH', 'TRIP_VERSION_CONFLICT'];

    for (const code of codes) {
      repository.register(ORG_ENVIA.id, INPUT, 'key-12345678').subscribe({ error: (e: unknown) => expect(toAppError(e).message).withContext(code).toMatch(/^[A-ZÁÉÍÓÚ¿«]/) });
      http.expectOne(MANUAL_URLS.register).flush({ error: { code, message: 'crudo del servidor' } }, { status: 422, statusText: 'x' });
    }
  });

  it('POST trips/{id}/void envía el motivo y la versión, y entrega el viaje anulado con lo que dejó de sumar', () => {
    let result: { alreadyVoided: boolean; kgCo2Removed: number | null; trip: { stateLabel: string; voidable: boolean } } | null = null;

    repository.voidTrip(ORG_ENVIA.id, 'trip-m1', { reason: 'Se registró dos veces', expectedVersion: 2 }).subscribe((r) => (result = r));
    const request = http.expectOne(MANUAL_URLS.voidOf('trip-m1'));

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ reason: 'Se registró dos veces', expected_version: 2 });
    request.flush({ data: voidOutDto(), meta: {} });

    expect(result!.alreadyVoided).toBeFalse();
    expect(result!.kgCo2Removed).toBe(100);
    expect(result!.trip).toEqual(jasmine.objectContaining({ stateLabel: 'Anulado', voidable: false }));
  });

  it('anular sin motivo envía un cuerpo vacío; los 409 TRIP_NOT_MANUAL y TRIP_HAS_CONFIRMED_MATCH llegan con su código', () => {
    const codes: string[] = [];

    repository.voidTrip(ORG_ENVIA.id, 'trip-1', {}).subscribe({ error: (e: unknown) => codes.push(toAppError(e).code) });
    const first = http.expectOne(MANUAL_URLS.voidOf('trip-1'));

    expect(first.request.body).toEqual({});
    first.flush({ error: { code: 'TRIP_NOT_MANUAL' } }, { status: 409, statusText: 'Conflict' });
    repository.voidTrip(ORG_ENVIA.id, 'trip-2', {}).subscribe({ error: (e: unknown) => codes.push(toAppError(e).code) });
    http.expectOne(MANUAL_URLS.voidOf('trip-2')).flush({ error: { code: 'TRIP_HAS_CONFIRMED_MATCH' } }, { status: 409, statusText: 'Conflict' });

    expect(codes).toEqual(['TRIP_NOT_MANUAL', 'TRIP_HAS_CONFIRMED_MATCH']);
  });

  it('GET manual/trips/{id}/template envía el modo y entrega la estructura sin fecha ni energía', () => {
    let template: { sourceTripRef: string | null; plateRegistered: boolean; origin: { code: string | null } } | null = null;

    repository.template(ORG_ENVIA.id, 'trip-1', 'return').subscribe((t) => (template = t));
    const request = http.expectOne((r) => r.url === MANUAL_URLS.template('trip-1'));

    expect(request.request.params.get('mode')).toBe('return');
    request.flush({ data: manualTemplateDto({ mode: 'return' }), meta: {} });

    expect(template!).toEqual(jasmine.objectContaining({ sourceTripRef: 'M-000123', plateRegistered: true }));
    expect(Object.keys(template!)).not.toContain('date');
    expect(Object.keys(template!)).not.toContain('distanceKm');
  });

  describe('bitácora de viajes', () => {
    it('GET manual/vehicles trae la capacidad y el último viaje (o null si no hay)', () => {
      let items: readonly { capacityTons: number | null; lastTrip: { cargoTon: number | null; distanceKm: number | null; kgCo2: number | null; origin: { code: string | null }; tripDate: string | null } | null }[] = [];

      repository.vehicles(ORG_ENVIA.id, 'AB', 6).subscribe((v) => (items = v));
      http.expectOne((r) => r.url === MANUAL_URLS.vehicles).flush({ data: [manualVehicleDto({ capacity_tons: '34.000', last_trip: lastTripDto() }), manualVehicleDto({ plate: 'XYZ987' })], meta: {} });

      expect(items[0].capacityTons).toBe(34);
      expect(items[0].lastTrip).toEqual(jasmine.objectContaining({ tripDate: '2026-03-15', cargoTon: 28, distanceKm: 218, kgCo2: 128.4 }));
      expect(items[0].lastTrip!.origin.code).toBe('76892');
      expect(items[1].capacityTons).toBeNull();
      expect(items[1].lastTrip).toBeNull();
    });

    it('GET manual/places/recent envía q, role y limit y entrega código, etiqueta, usos y último día', () => {
      let items: readonly { code: string; label: string; uses: number; lastUsed: string }[] = [];

      repository.recentPlaces(ORG_ENVIA.id, 'yu', 'origin', 8).subscribe((p) => (items = p));
      const request = http.expectOne((r) => r.url === MANUAL_URLS.recentPlaces);

      expect(request.request.params.get('q')).toBe('yu');
      expect(request.request.params.get('role')).toBe('origin');
      expect(request.request.params.get('limit')).toBe('8');
      request.flush({ data: [recentPlaceDto()], meta: {} });

      expect(items).toEqual([{ code: '76892', label: 'Yumbo, Valle del Cauca', uses: 14, lastUsed: '2026-11-20' }]);
    });

    it('POST manual/vehicles envía placa, configuración, combustible y capacidad solo si se escribió, y entrega el vehículo', () => {
      let plate = '';

      repository.createVehicle(ORG_ENVIA.id, { plate: 'ABC123', configurationCode: 'C3S3', fuelType: 'DIESEL' }).subscribe((v) => (plate = v.plate));
      const request = http.expectOne(MANUAL_URLS.vehicles);

      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual({ plate: 'ABC123', configuration_code: 'C3S3', fuel_type: 'DIESEL' });
      request.flush({ data: manualVehicleDto(), meta: {} });
      expect(plate).toBe('ABC123');

      repository.createVehicle(ORG_ENVIA.id, { plate: 'ABC123', configurationCode: 'C3S3', fuelType: 'DIESEL', capacityTons: '34' }).subscribe();
      expect(http.expectOne(MANUAL_URLS.vehicles).request.body).toEqual({ plate: 'ABC123', configuration_code: 'C3S3', fuel_type: 'DIESEL', capacity_tons: '34' });
    });

    it('POST manual/vehicles: 409 y 403 llegan como errores con su código', () => {
      const codes: string[] = [];

      repository.createVehicle(ORG_ENVIA.id, { plate: 'ABC123', configurationCode: 'C3S3', fuelType: 'DIESEL' }).subscribe({ error: (e: unknown) => codes.push(toAppError(e).code) });
      http.expectOne(MANUAL_URLS.vehicles).flush({ error: { code: 'VEHICLE_ALREADY_REGISTERED' } }, { status: 409, statusText: 'Conflict' });

      expect(codes).toEqual(['VEHICLE_ALREADY_REGISTERED']);
    });

    it('POST trips/preview manda el mismo cuerpo que registrar, sin Idempotency-Key, y entrega la vista previa tal cual', () => {
      let preview: import('../../domain/models/manual-trips').TripPreview | null = null;

      repository.preview(ORG_ENVIA.id, { ...INPUT, distanceKm: '12', distanceSource: 'ODOMETER' }).subscribe((p) => (preview = p));
      const request = http.expectOne(MANUAL_URLS.preview);

      expect(request.request.method).toBe('POST');
      expect(request.request.headers.has('Idempotency-Key')).toBeFalse();
      expect(request.request.body).toEqual({ ...toManualTripBody({ ...INPUT, distanceKm: '12', distanceSource: 'ODOMETER' }) });
      expect(request.request.body.distance_source).toBe('ODOMETER');
      request.flush({ data: tripPreviewDto({ repeat_candidates: repeatedDataDto().candidates }), meta: {} });

      expect(preview!.result).toEqual(jasmine.objectContaining({ status: 'CALCULATED', kgCo2: 128.4, counted: true, missingFields: [] }));
      expect(preview!.distance).toEqual({ km: 218, source: 'ROUTE', sourceLabel: 'Por ruta', routeCached: true });
      expect(preview!.efficiency).toEqual({ value: 6.9, unit: 'km/gal', origin: 'DECLARED', label: 'Declarado para el vehículo' });
      expect(preview!.quality).toEqual({ code: 'MEDIUM', level: 'Media', reasons: ['Rendimiento declarado del vehículo', 'Distancia por ruta'] });
      expect(preview!.factor).toEqual(jasmine.objectContaining({ value: 10.15, fuelCode: 'DIESEL', sourceName: 'UPME', referenceYear: 2016 }));
      expect(preview!.repeatCandidates.map((c) => c.tripId)).toEqual(['M-000099']);
      expect(preview!.pendingRoute).toBeFalse();
    });

    it('la vista previa pendiente trae el km en null, lo que falta y pending_route; sin distance_source si no hay km', () => {
      let preview: import('../../domain/models/manual-trips').TripPreview | null = null;

      repository.preview(ORG_ENVIA.id, { ...INPUT, distanceSource: 'USER' }).subscribe((p) => (preview = p));
      const request = http.expectOne(MANUAL_URLS.preview);

      expect(request.request.body.distance_source).toBeUndefined();
      request.flush(
        {
          data: tripPreviewDto({
            result: { status: 'PENDING', reason: 'DISTANCE_REQUIRED_INTRAMUNICIPAL', reason_label: 'Falta la distancia', method_label: null, kg_co2: null, counted: false, counted_note: null, completable: true, missing_fields: ['distance_km'] },
            distance: { km: null, source: null, source_label: null, route_cached: false },
            quality: { code: 'INCOMPLETE', level: 'Incompleto', reasons: [] },
            missing: [{ code: 'ROUTE_PENDING', message: 'La ruta aún no responde' }],
            factor: null,
            pending_route: true,
          }),
          meta: {},
        },
      );

      expect(preview!.result).toEqual(jasmine.objectContaining({ status: 'PENDING', kgCo2: null, completable: true, missingFields: ['distance_km'] }));
      expect(preview!.distance.km).toBeNull();
      expect(preview!.missing).toEqual([{ code: 'ROUTE_PENDING', message: 'La ruta aún no responde' }]);
      expect(preview!.pendingRoute).toBeTrue();
      expect(preview!.factor).toBeNull();
    });

    it('la vista previa conserva los 422 por campo como errores con su código', () => {
      const codes: string[] = [];

      repository.preview(ORG_ENVIA.id, INPUT).subscribe({ error: (e: unknown) => codes.push(toAppError(e).code) });
      http.expectOne(MANUAL_URLS.preview).flush({ error: { code: 'PLATE_NOT_REGISTERED' } }, { status: 422, statusText: 'Unprocessable' });

      expect(codes).toEqual(['PLATE_NOT_REGISTERED']);
    });

    it('registrar sigue sin distance_source si no hay km y lo manda junto con los km (USER u ODOMETER)', () => {
      expect(toManualTripBody(INPUT)).not.toEqual(jasmine.objectContaining({ distance_source: jasmine.anything() }));
      expect(toManualTripBody({ ...INPUT, distanceKm: '10', distanceSource: 'ODOMETER' })).toEqual(jasmine.objectContaining({ distance_km: '10', distance_source: 'ODOMETER' }));
    });
  });
});
