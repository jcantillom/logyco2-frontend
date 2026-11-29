import { Observable } from 'rxjs';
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
  PathwayGranularity,
  Pathway,
  PathwayReference,
  PlanChanges,
  PlanDraft,
  PlanExportFile,
  PlanSummary,
  Progress,
  ReductionPlan,
  Scenarios,
} from '../models/reduction';

/** Puerto del «Plan de reducción»: catálogo, línea base, planes, iniciativas, trayectoria, seguimiento y escenarios de la empresa. */
export abstract class ReductionRepository {
  abstract levers(): Observable<readonly Lever[]>;
  abstract pathwayReferences(): Observable<readonly PathwayReference[]>;
  abstract baselinePreview(organizationId: string, year?: number): Observable<BaselinePreview>;

  abstract plans(organizationId: string): Observable<readonly PlanSummary[]>;
  abstract plan(organizationId: string, planId: string): Observable<ReductionPlan>;
  abstract createPlan(organizationId: string, draft: PlanDraft): Observable<ReductionPlan>;
  abstract updatePlan(organizationId: string, planId: string, changes: PlanChanges): Observable<ReductionPlan>;
  abstract activatePlan(organizationId: string, planId: string): Observable<ReductionPlan>;
  abstract archivePlan(organizationId: string, planId: string): Observable<ReductionPlan>;
  /** Versiones congeladas (la más reciente primero); `includeDrift` pide también la deriva de la vigente. */
  abstract baselineVersions(organizationId: string, planId: string, includeDrift?: boolean): Observable<BaselineVersions>;
  abstract recalculateBaseline(organizationId: string, planId: string, request: BaselineRecalculation): Observable<BaselineRecalculated>;

  abstract initiatives(organizationId: string, planId: string): Observable<readonly Initiative[]>;
  abstract initiative(organizationId: string, planId: string, initiativeId: string): Observable<InitiativeDetail>;
  abstract createInitiative(organizationId: string, planId: string, draft: InitiativeDraft): Observable<Initiative>;
  abstract updateInitiative(organizationId: string, planId: string, initiativeId: string, changes: InitiativeChanges): Observable<Initiative>;
  abstract transitionInitiative(organizationId: string, planId: string, initiativeId: string, transition: InitiativeTransition): Observable<Initiative>;
  abstract estimate(organizationId: string, planId: string, request: EstimateRequest): Observable<Estimate>;

  abstract pathway(organizationId: string, planId: string, granularity: PathwayGranularity): Observable<Pathway>;
  abstract progress(organizationId: string, planId: string, asOf?: string): Observable<Progress>;
  abstract scenarios(organizationId: string, planId: string): Observable<Scenarios>;
  abstract exportPlan(organizationId: string, planId: string): Observable<PlanExportFile>;
}
