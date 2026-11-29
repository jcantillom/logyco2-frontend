import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, expand, map, of, reduce, switchMap } from 'rxjs';
import {
  BaselinePreview,
  BaselineRecalculated,
  BaselineRecalculation,
  BaselineVersions,
  Estimate,
  EstimateRequest,
  Initiative,
  InitiativeChanges,
  InitiativeDetail,
  InitiativeDraft,
  InitiativeTransition,
  Lever,
  Pathway,
  PathwayGranularity,
  PathwayReference,
  PlanChanges,
  PlanDraft,
  PlanExportFile,
  PlanSummary,
  Progress,
  ReductionPlan,
  Scenarios,
} from '../../domain/models/reduction';
import { ReductionRepository } from '../../domain/repositories/reduction.repositories';
import {
  BaselinePreviewDto,
  BaselineVersionsDto,
  EstimateDto,
  InitiativeDetailDto,
  InitiativeDto,
  LeverDto,
  PathwayDto,
  PathwayReferenceDto,
  PlanDto,
  PlanSummaryDto,
  ProgressDto,
  RecalculatedDto,
  ScenariosDto,
} from '../dto/reduction.dto';
import { PaginatedResponseDto } from '../../core/http/api-envelope';
import { ApiClient } from '../http/api-client';
import {
  toBaselinePreview,
  toBaselineRecalculated,
  toBaselineVersions,
  toEstimate,
  toEstimateBody,
  toInitiative,
  toInitiativeChangesBody,
  toInitiativeDetail,
  toInitiativeDraftBody,
  toLever,
  toPathway,
  toPathwayReference,
  toPlan,
  toPlanChangesBody,
  toPlanDraftBody,
  toPlanSummary,
  toProgress,
  toRecalculationBody,
  toScenarios,
  toTransitionBody,
} from '../mappers/reduction.mappers';

/** El servidor limita `page_size` a 100: los listados del módulo (planes e iniciativas de una empresa, pocas decenas) se piden completos página a página. */
const PAGE_SIZE = 100;

const org = (organizationId: string): string => `/organizations/${encodeURIComponent(organizationId)}/reduction`;
const planPath = (organizationId: string, planId: string): string => `${org(organizationId)}/plans/${encodeURIComponent(planId)}`;
const initiativePath = (organizationId: string, planId: string, initiativeId: string): string =>
  `${planPath(organizationId, planId)}/initiatives/${encodeURIComponent(initiativeId)}`;

@Injectable()
export class HttpReductionRepository extends ReductionRepository {
  private readonly api = inject(ApiClient);

  private allPages<T>(path: string): Observable<readonly T[]> {
    const page = (n: number): Observable<PaginatedResponseDto<T>> => this.api.getPage<T>(path, { page: n, page_size: PAGE_SIZE });

    return page(1).pipe(
      expand((response) => (response.meta.pagination.has_next ? page(response.meta.pagination.page + 1) : EMPTY)),
      reduce((all: readonly T[], response) => [...all, ...response.data], []),
    );
  }

  /**
   * Solo el DETALLE completa el resumen de la línea base con la versión vigente y su deriva (`baseline/versions?include_drift=true`). Las acciones (crear, editar, activar,
   * archivar) devuelven el plan con el resumen y el facade vuelve a pedir el detalle, así no se piden versiones que nadie usa.
   */
  private withBaseline(organizationId: string, dto: PlanDto): Observable<ReductionPlan> {
    if (dto.baseline === null) return of(toPlan(dto));

    return this.api
      .get<BaselineVersionsDto>(`${planPath(organizationId, dto.id)}/baseline/versions`, { include_drift: true })
      .pipe(map((versions) => toPlan(dto, toBaselineVersions(versions))));
  }

  levers(): Observable<readonly Lever[]> {
    return this.api.get<readonly LeverDto[]>('/reduction/levers').pipe(map((items) => items.map(toLever)));
  }

  pathwayReferences(): Observable<readonly PathwayReference[]> {
    return this.api.get<readonly PathwayReferenceDto[]>('/reduction/pathway-references').pipe(map((items) => items.map(toPathwayReference)));
  }

  baselinePreview(organizationId: string, year?: number): Observable<BaselinePreview> {
    return this.api.get<BaselinePreviewDto>(`${org(organizationId)}/baseline-preview`, { year }).pipe(map(toBaselinePreview));
  }

  plans(organizationId: string): Observable<readonly PlanSummary[]> {
    return this.allPages<PlanSummaryDto>(`${org(organizationId)}/plans`).pipe(map((items) => items.map(toPlanSummary)));
  }

  plan(organizationId: string, planId: string): Observable<ReductionPlan> {
    return this.api.get<PlanDto>(planPath(organizationId, planId)).pipe(switchMap((dto) => this.withBaseline(organizationId, dto)));
  }

  createPlan(organizationId: string, draft: PlanDraft): Observable<ReductionPlan> {
    return this.api.post<PlanDto>(`${org(organizationId)}/plans`, toPlanDraftBody(draft)).pipe(map((dto) => toPlan(dto)));
  }

  updatePlan(organizationId: string, planId: string, changes: PlanChanges): Observable<ReductionPlan> {
    return this.api.patch<PlanDto>(planPath(organizationId, planId), toPlanChangesBody(changes)).pipe(map((dto) => toPlan(dto)));
  }

  activatePlan(organizationId: string, planId: string): Observable<ReductionPlan> {
    return this.api.post<PlanDto>(`${planPath(organizationId, planId)}/activate`, {}).pipe(map((dto) => toPlan(dto)));
  }

  archivePlan(organizationId: string, planId: string): Observable<ReductionPlan> {
    return this.api.post<PlanDto>(`${planPath(organizationId, planId)}/archive`, {}).pipe(map((dto) => toPlan(dto)));
  }

  baselineVersions(organizationId: string, planId: string, includeDrift = false): Observable<BaselineVersions> {
    return this.api.get<BaselineVersionsDto>(`${planPath(organizationId, planId)}/baseline/versions`, { include_drift: includeDrift ? true : undefined }).pipe(map(toBaselineVersions));
  }

  recalculateBaseline(organizationId: string, planId: string, request: BaselineRecalculation): Observable<BaselineRecalculated> {
    return this.api.post<RecalculatedDto>(`${planPath(organizationId, planId)}/baseline/recalculate`, toRecalculationBody(request)).pipe(map(toBaselineRecalculated));
  }

  initiatives(organizationId: string, planId: string): Observable<readonly Initiative[]> {
    return this.allPages<InitiativeDto>(`${planPath(organizationId, planId)}/initiatives`).pipe(map((items) => items.map(toInitiative)));
  }

  initiative(organizationId: string, planId: string, initiativeId: string): Observable<InitiativeDetail> {
    return this.api.get<InitiativeDetailDto>(initiativePath(organizationId, planId, initiativeId)).pipe(map(toInitiativeDetail));
  }

  createInitiative(organizationId: string, planId: string, draft: InitiativeDraft): Observable<Initiative> {
    return this.api.post<InitiativeDto>(`${planPath(organizationId, planId)}/initiatives`, toInitiativeDraftBody(draft)).pipe(map(toInitiative));
  }

  updateInitiative(organizationId: string, planId: string, initiativeId: string, changes: InitiativeChanges): Observable<Initiative> {
    return this.api.patch<InitiativeDto>(initiativePath(organizationId, planId, initiativeId), toInitiativeChangesBody(changes)).pipe(map(toInitiative));
  }

  transitionInitiative(organizationId: string, planId: string, initiativeId: string, transition: InitiativeTransition): Observable<Initiative> {
    return this.api.post<InitiativeDto>(`${initiativePath(organizationId, planId, initiativeId)}/transition`, toTransitionBody(transition)).pipe(map(toInitiative));
  }

  estimate(organizationId: string, planId: string, request: EstimateRequest): Observable<Estimate> {
    return this.api.post<EstimateDto>(`${planPath(organizationId, planId)}/initiatives/estimate`, toEstimateBody(request)).pipe(map(toEstimate));
  }

  pathway(organizationId: string, planId: string, granularity: PathwayGranularity): Observable<Pathway> {
    return this.api.get<PathwayDto>(`${planPath(organizationId, planId)}/pathway`, { granularity }).pipe(map(toPathway));
  }

  progress(organizationId: string, planId: string, asOf?: string): Observable<Progress> {
    return this.api.get<ProgressDto>(`${planPath(organizationId, planId)}/progress`, { as_of: asOf }).pipe(map(toProgress));
  }

  scenarios(organizationId: string, planId: string): Observable<Scenarios> {
    return this.api.get<ScenariosDto>(`${planPath(organizationId, planId)}/scenarios`).pipe(map(toScenarios));
  }

  exportPlan(organizationId: string, planId: string): Observable<PlanExportFile> {
    return this.api.getFile(`${planPath(organizationId, planId)}/export`, { format: 'xlsx' });
  }
}
