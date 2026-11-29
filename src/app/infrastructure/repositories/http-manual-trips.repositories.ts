import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, throwError } from 'rxjs';
import { AppError } from '../../core/errors/app-error';
import { toAppError } from '../../core/errors/http-error-mapper';
import { BatchItem, BatchPreviewOutcome, BatchSaveOutcome, ManualOptions, ManualPlace, ManualTemplate, ManualTripInput, ManualTripOutcome, ManualVehicle, NewManualVehicle, PlaceRole, RecentPlace, ReplaceInput, ReplaceOutcome, TemplateMode, TripPreview, VoidInput, VoidOutcome } from '../../domain/models/manual-trips';
import { ManualTripsRepository } from '../../domain/repositories/manual-trips.repositories';
import { BatchPreviewOutDto, BatchSaveOutDto, ManualOptionsDto, ManualPlaceDto, ManualTemplateDto, ManualTripOutDto, ManualVehicleDto, RecentPlaceDto, ReplaceOutDto, RepeatedDataDto, TripPreviewDto, VoidOutDto } from '../dto/manual-trips.dto';
import { ApiClient } from '../http/api-client';
import { toBatchBody, toBatchPreviewOutcome, toBatchSaveOutcome, toManualOptions, toManualPlace, toManualTemplate, toManualTripBody, toManualTripOutcome, toManualVehicle, toQuickVehicleBody, toRecentPlace, toRepeatedTrips, toReplaceBody, toReplaceOutcome, toTripPreview, toVoidBody, toVoidOutcome } from '../mappers/manual-trips.mappers';

const operationsBase = (organizationId: string): string => `/organizations/${encodeURIComponent(organizationId)}/operations`;

/** El 409 de «viaje repetido» trae los candidatos: se entregan ya como dominio para que la pantalla los compare sin otra petición. */
const withRepeatCandidates = (error: unknown): Observable<never> => {
  const failure = toAppError(error);
  const candidates = failure.code === 'MANUAL_TRIP_REPEATED' && failure.data ? toRepeatedTrips(failure.data as RepeatedDataDto) : null;

  return throwError(() => (candidates ? new AppError(failure.kind, failure.code, failure.status, failure.message, failure.requestId, failure.details, failure.retryAfterSeconds, candidates) : failure));
};

@Injectable()
export class HttpManualTripsRepository extends ManualTripsRepository {
  private readonly api = inject(ApiClient);

  options(organizationId: string): Observable<ManualOptions> {
    return this.api.get<ManualOptionsDto>(`${operationsBase(organizationId)}/manual/options`).pipe(map(toManualOptions));
  }

  vehicles(organizationId: string, query: string, limit: number): Observable<ManualVehicle[]> {
    return this.api.get<ManualVehicleDto[]>(`${operationsBase(organizationId)}/manual/vehicles`, { q: query, limit }).pipe(map((items) => items.map(toManualVehicle)));
  }

  places(organizationId: string, query: string, limit: number): Observable<ManualPlace[]> {
    return this.api.get<ManualPlaceDto[]>(`${operationsBase(organizationId)}/manual/places`, { q: query, limit }).pipe(map((items) => items.map(toManualPlace)));
  }

  recentPlaces(organizationId: string, query: string, role: PlaceRole, limit: number): Observable<RecentPlace[]> {
    return this.api.get<RecentPlaceDto[]>(`${operationsBase(organizationId)}/manual/places/recent`, { q: query, role, limit }).pipe(map((items) => items.map(toRecentPlace)));
  }

  createVehicle(organizationId: string, input: NewManualVehicle): Observable<ManualVehicle> {
    return this.api.post<ManualVehicleDto>(`${operationsBase(organizationId)}/manual/vehicles`, toQuickVehicleBody(input)).pipe(map(toManualVehicle));
  }

  register(organizationId: string, input: ManualTripInput, idempotencyKey: string): Observable<ManualTripOutcome> {
    return this.api.post<ManualTripOutDto>(`${operationsBase(organizationId)}/trips`, toManualTripBody(input), { 'Idempotency-Key': idempotencyKey }).pipe(
      map(toManualTripOutcome),
      catchError(withRepeatCandidates),
    );
  }

  preview(organizationId: string, input: ManualTripInput): Observable<TripPreview> {
    return this.api.post<TripPreviewDto>(`${operationsBase(organizationId)}/trips/preview`, toManualTripBody(input)).pipe(map(toTripPreview));
  }

  voidTrip(organizationId: string, tripId: string, input: VoidInput): Observable<VoidOutcome> {
    return this.api.post<VoidOutDto>(`${operationsBase(organizationId)}/trips/${encodeURIComponent(tripId)}/void`, toVoidBody(input)).pipe(map(toVoidOutcome));
  }

  template(organizationId: string, tripId: string, mode: TemplateMode): Observable<ManualTemplate> {
    return this.api.get<ManualTemplateDto>(`${operationsBase(organizationId)}/manual/trips/${encodeURIComponent(tripId)}/template`, { mode }).pipe(map(toManualTemplate));
  }

  replace(organizationId: string, tripId: string, input: ReplaceInput, idempotencyKey: string): Observable<ReplaceOutcome> {
    return this.api
      .post<ReplaceOutDto>(`${operationsBase(organizationId)}/trips/${encodeURIComponent(tripId)}/replace`, toReplaceBody(input), { 'Idempotency-Key': idempotencyKey })
      .pipe(map(toReplaceOutcome), catchError(withRepeatCandidates));
  }

  registerBatch(organizationId: string, items: readonly BatchItem[]): Observable<BatchSaveOutcome> {
    return this.api.post<BatchSaveOutDto>(`${operationsBase(organizationId)}/trips/batch`, toBatchBody(items)).pipe(map(toBatchSaveOutcome));
  }

  previewBatch(organizationId: string, items: readonly BatchItem[]): Observable<BatchPreviewOutcome> {
    return this.api.post<BatchPreviewOutDto>(`${operationsBase(organizationId)}/trips/batch/preview`, toBatchBody(items)).pipe(map(toBatchPreviewOutcome));
  }
}
