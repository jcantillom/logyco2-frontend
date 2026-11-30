import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, Subscription, tap } from 'rxjs';
import { AccessPolicy } from '../../core/auth/access-policy';
import { AppError } from '../../core/errors/app-error';
import { toAppError } from '../../core/errors/http-error-mapper';
import { ToastService } from '../../core/notifications/toast.service';
import { ContextResetRegistry } from '../../core/org/context-reset';
import { OrganizationContext } from '../../core/org/organization-context';
import { ScopedResource } from '../../core/org/scoped-resource';
import {
  BaselinePreview,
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
  PlanSummary,
  Progress,
  ReductionPlan,
  Scenarios,
} from '../../domain/models/reduction';
import { ReductionRepository } from '../../domain/repositories/reduction.repositories';
import { saveFile } from '../imports/save-file';

const EXPORT_FILE_NAME = 'plan-de-reduccion.xlsx';

/**
 * Estado del «Plan de reducción» de la empresa activa.
 *
 * - El plan en pantalla es el activo; si no hay, el borrador más reciente del listado. Cada recurso (listado, plan, iniciativas, trayectoria,
 *   seguimiento, escenarios, versiones de línea base, iniciativa abierta, estimación en seco) carga, falla y se vacía por su cuenta.
 * - Trayectoria, seguimiento, escenarios y versiones se piden cuando la pantalla las necesita; si ya tienen datos, se vuelven a pedir solos al
 *   cambiar el plan o sus iniciativas.
 * - Sin datos propios: todo lo calcula el servidor. Tras cada acción se vuelve a pedir lo afectado (sin actualizar a ciegas) y los errores salen del catálogo.
 * - Permisos: leer `reduction_plans:read`; crear/editar borradores e iniciativas y estimar `:manage`; activar, archivar, recalcular y editar un plan activo `:approve`.
 *   Sin el permiso los métodos no hacen nada (el servidor responde 403 igualmente). Al cambiar de empresa todo se descarta (`ContextResetRegistry`).
 */
@Injectable({ providedIn: 'root' })
export class ReductionPlanFacade {
  private readonly repository = inject(ReductionRepository);
  private readonly context = inject(OrganizationContext);
  private readonly access = inject(AccessPolicy);
  private readonly toast = inject(ToastService);
  private readonly registry = inject(ContextResetRegistry);
  private readonly document = inject(DOCUMENT);

  readonly levers = this.registry.track(new ScopedResource<readonly Lever[]>());
  readonly pathwayReferences = this.registry.track(new ScopedResource<readonly PathwayReference[]>());
  readonly preview = this.registry.track(new ScopedResource<BaselinePreview>());
  readonly plans = this.registry.track(new ScopedResource<readonly PlanSummary[]>());
  readonly plan = this.registry.track(new ScopedResource<ReductionPlan>());
  readonly initiatives = this.registry.track(new ScopedResource<readonly Initiative[]>());
  readonly selectedInitiative = this.registry.track(new ScopedResource<InitiativeDetail>());
  readonly baselineVersions = this.registry.track(new ScopedResource<BaselineVersions>());
  readonly pathway = this.registry.track(new ScopedResource<Pathway>());
  readonly progress = this.registry.track(new ScopedResource<Progress>());
  readonly scenarios = this.registry.track(new ScopedResource<Scenarios>());
  /** Estimación en seco del formulario de iniciativa: la última petición gana, nada se guarda. */
  readonly estimate = this.registry.track(new ScopedResource<Estimate>());

  /** Plan en pantalla (`null` mientras no se sabe cuál o si no hay ninguno). */
  readonly planId = signal<string | null>(null);
  readonly saving = signal(false);
  readonly actionError = signal<AppError | null>(null);
  readonly exporting = signal(false);

  readonly canRead = computed(() => this.access.can('reduction_plans:read'));
  readonly canManage = computed(() => this.access.can('reduction_plans:manage'));
  readonly canApprove = computed(() => this.access.can('reduction_plans:approve'));
  /** Un borrador lo edita quien gestiona; un plan activo, quien aprueba (con motivo); uno archivado, nadie. */
  readonly canEditPlan = computed(() => {
    const status = this.plan.data()?.status;

    return status === 'DRAFT' ? this.canManage() : status === 'ACTIVE' ? this.canApprove() : false;
  });
  /** El listado ya llegó y la empresa aún no tiene ningún plan: estado vacío que guía el primero. */
  readonly empty = computed(() => this.plans.status() === 'ready' && (this.plans.data()?.length ?? 0) === 0);

  private epoch = 0;
  private granularity: PathwayGranularity = 'year';
  private asOf: string | undefined;
  private export$: Subscription | null = null;

  constructor() {
    this.registry.track({ reset: () => this.resetState() });
  }

  /** Catálogo de palancas y plantillas de trayectoria (se piden al abrir el asistente o el formulario). */
  loadCatalog(): void {
    if (!this.canRead()) return;

    this.levers.load(this.repository.levers(), { keepData: true });
    this.pathwayReferences.load(this.repository.pathwayReferences(), { keepData: true });
  }

  /** Línea base en vivo de un año (sin año, el servidor propone el sugerido). */
  loadPreview(year?: number): void {
    const organizationId = this.readableOrganization();

    if (organizationId) this.preview.load(this.repository.baselinePreview(organizationId, year), { keepData: true });
  }

  /** Pide el listado de planes y, con él, el plan en pantalla y sus iniciativas. */
  load(): void {
    const organizationId = this.readableOrganization();

    if (!organizationId) return this.resetResources();

    this.plans.load(this.repository.plans(organizationId).pipe(tap((list) => this.openPlan(chooseCurrent(list, this.planId())))), { keepData: true });
  }

  /** Cambia el plan en pantalla (los recursos del plan anterior se descartan). */
  selectPlan(planId: string): void {
    this.openPlan(planId);
  }

  loadBaselineVersions(): void {
    const target = this.planTarget();

    if (target) this.baselineVersions.load(this.repository.baselineVersions(target.organizationId, target.planId, true), { keepData: true });
  }

  loadPathway(granularity: PathwayGranularity = this.granularity): void {
    const target = this.planTarget();

    this.granularity = granularity;
    if (target) this.pathway.load(this.repository.pathway(target.organizationId, target.planId, granularity), { keepData: true });
  }

  loadProgress(asOf: string | undefined = this.asOf): void {
    const target = this.planTarget();

    this.asOf = asOf;
    if (target) this.progress.load(this.repository.progress(target.organizationId, target.planId, asOf), { keepData: true });
  }

  loadScenarios(): void {
    const target = this.planTarget();

    if (target) this.scenarios.load(this.repository.scenarios(target.organizationId, target.planId), { keepData: true });
  }

  openInitiative(initiativeId: string): void {
    const target = this.planTarget();

    if (target) this.selectedInitiative.load(this.repository.initiative(target.organizationId, target.planId, initiativeId));
  }

  closeInitiative(): void {
    this.selectedInitiative.reset();
  }

  /** Vista previa de una iniciativa sin guardar (formulario vivo). */
  previewEstimate(request: EstimateRequest): void {
    const target = this.planTarget();

    if (target && this.canManage()) this.estimate.load(this.repository.estimate(target.organizationId, target.planId, request));
  }

  clearEstimate(): void {
    this.estimate.reset();
  }

  createPlan(draft: PlanDraft): void {
    const organizationId = this.context.activeOrganizationId();

    if (!organizationId || !this.canManage()) return;

    this.mutate(this.repository.createPlan(organizationId, draft), 'Plan creado como borrador.', (created) => {
      this.planId.set(created.id);
      this.load();
    });
  }

  updatePlan(changes: PlanChanges): void {
    const target = this.planTarget();

    if (target && this.canEditPlan()) this.mutate(this.repository.updatePlan(target.organizationId, target.planId, changes), 'Plan actualizado.', () => this.load());
  }

  activatePlan(): void {
    const target = this.planTarget();

    if (target && this.canApprove()) {
      this.mutate(this.repository.activatePlan(target.organizationId, target.planId), 'Plan activado. Tu línea base quedó congelada.', () => this.load());
    }
  }

  archivePlan(): void {
    const target = this.planTarget();

    if (target && this.canApprove()) this.mutate(this.repository.archivePlan(target.organizationId, target.planId), 'Plan archivado.', () => this.load());
  }

  /** Recalcula la línea base con su motivo; `onDone` corre solo si el servidor la aceptó (la pantalla cierra su diálogo ahí). */
  recalculateBaseline(request: BaselineRecalculation, onDone?: () => void): void {
    const target = this.planTarget();

    if (target && this.canApprove()) {
      this.mutate(this.repository.recalculateBaseline(target.organizationId, target.planId, request), 'Línea base recalculada. Tus iniciativas deben reestimarse.', () => {
        this.refreshPlan();
        onDone?.();
      });
    }
  }

  createInitiative(draft: InitiativeDraft): void {
    const target = this.planTarget();

    if (target && this.canManage()) this.mutate(this.repository.createInitiative(target.organizationId, target.planId, draft), 'Iniciativa creada.', () => this.refreshPlan());
  }

  updateInitiative(initiativeId: string, changes: InitiativeChanges): void {
    const target = this.planTarget();

    if (target && this.canManage()) {
      this.mutate(this.repository.updateInitiative(target.organizationId, target.planId, initiativeId, changes), 'Iniciativa actualizada.', () => this.refreshPlan());
    }
  }

  transitionInitiative(initiativeId: string, transition: InitiativeTransition): void {
    const target = this.planTarget();

    if (target && this.canManage()) {
      this.mutate(this.repository.transitionInitiative(target.organizationId, target.planId, initiativeId, transition), 'Estado de la iniciativa actualizado.', () => this.refreshPlan());
    }
  }

  /**
   * Pone en marcha una iniciativa que no tenía fecha de inicio: primero guarda la fecha (PATCH con la versión vista) y luego pasa el estado (POST con la versión NUEVA).
   * Si la fecha ya estaba guardada (un intento anterior falló en el paso 2) solo hace el paso 2. Si el paso 2 falla, la fecha queda guardada: se recarga el plan para verla
   * y el error queda en `actionError`. Una sola acción a la vez; un conflicto de versión recarga lo vigente como en los demás flujos.
   */
  startInitiative(initiative: Pick<Initiative, 'id' | 'rowVersion' | 'startDate'>, startDate: string): void {
    const target = this.planTarget();

    if (!target || !this.canManage() || this.saving()) return;

    const epoch = this.epoch;
    const fail = (error: unknown): void => {
      if (epoch !== this.epoch) return;

      const app = toAppError(error);

      this.saving.set(false);
      this.actionError.set(app);
      this.toast.error(app);
      this.refreshPlan(); // lo vigente: la fecha guardada (si el paso 1 ya pasó) o lo que cambió otra persona
    };
    const transition = (rowVersion: number): void => {
      this.repository.transitionInitiative(target.organizationId, target.planId, initiative.id, { status: 'IN_PROGRESS', rowVersion }).subscribe({
        next: () => {
          if (epoch !== this.epoch) return;

          this.saving.set(false);
          this.refreshPlan();
          this.toast.success('Estado de la iniciativa actualizado.');
        },
        error: fail,
      });
    };

    this.saving.set(true);
    this.actionError.set(null);

    if (initiative.startDate === startDate) {
      transition(initiative.rowVersion);
      return;
    }

    this.repository.updateInitiative(target.organizationId, target.planId, initiative.id, { rowVersion: initiative.rowVersion, startDate }).subscribe({
      next: (updated) => (epoch === this.epoch ? transition(updated.rowVersion) : undefined),
      error: fail,
    });
  }

  /** Descarga el Excel del plan en pantalla; lo puede quien lee el plan (`reduction_plans:read`), no solo quien lo gestiona. */
  exportPlan(): void {
    const target = this.planTarget();

    if (!target || !this.canRead() || this.exporting()) return;

    const epoch = this.epoch;

    this.exporting.set(true);
    this.export$ = this.repository.exportPlan(target.organizationId, target.planId).subscribe({
      next: (file) => {
        if (epoch !== this.epoch) return;

        const name = file.fileName ?? EXPORT_FILE_NAME;

        saveFile(this.document, file.blob, name);
        this.exporting.set(false);
        this.toast.success(`Descarga lista: ${name}`);
      },
      error: (error: unknown) => {
        if (epoch !== this.epoch) return;

        this.exporting.set(false);
        this.toast.error(toAppError(error));
      },
    });
  }

  /** Al salir de la pantalla: una descarga a medias se cancela. */
  stop(): void {
    this.export$?.unsubscribe();
    this.export$ = null;
    this.exporting.set(false);
    this.actionError.set(null);
  }

  /** Cambia o confirma el plan en pantalla y pide sus recursos; los que ya tenían datos se refrescan en segundo plano. */
  private openPlan(planId: string | null): void {
    if (planId !== this.planId()) {
      this.resetPlanResources();
      this.planId.set(planId);
    }

    const target = this.planTarget();

    if (!target) return;

    this.plan.load(this.repository.plan(target.organizationId, target.planId), { keepData: true });
    this.initiatives.load(this.repository.initiatives(target.organizationId, target.planId), { keepData: true });
    if (this.baselineVersions.data()) this.loadBaselineVersions();
    if (this.pathway.data()) this.loadPathway();
    if (this.progress.data()) this.loadProgress();
    if (this.scenarios.data()) this.loadScenarios();
    if (this.selectedInitiative.data()) this.openInitiative(this.selectedInitiative.data()!.id);
  }

  private refreshPlan(): void {
    this.openPlan(this.planId());
  }

  private mutate<T>(source$: Observable<T>, success: string, onDone: (result: T) => void): void {
    if (this.saving()) return;

    const epoch = this.epoch;

    this.saving.set(true);
    this.actionError.set(null);
    source$.subscribe({
      next: (result) => {
        if (epoch !== this.epoch) return;

        this.saving.set(false);
        onDone(result);
        this.toast.success(success);
      },
      error: (error: unknown) => {
        if (epoch !== this.epoch) return;

        const app = toAppError(error);

        this.saving.set(false);
        this.actionError.set(app);
        this.toast.error(app);
        // Otra persona guardó antes: se muestra lo vigente para que la persona decida con los datos actuales.
        if (app.code === 'ROW_VERSION_CONFLICT') this.refreshPlan();
      },
    });
  }

  private readableOrganization(): string | null {
    const organizationId = this.context.activeOrganizationId();

    return organizationId && this.canRead() ? organizationId : null;
  }

  private planTarget(): { organizationId: string; planId: string } | null {
    const organizationId = this.readableOrganization();
    const planId = this.planId();

    return organizationId && planId ? { organizationId, planId } : null;
  }

  private resetPlanResources(): void {
    for (const resource of [this.plan, this.initiatives, this.selectedInitiative, this.baselineVersions, this.pathway, this.progress, this.scenarios, this.estimate]) resource.reset();
  }

  private resetResources(): void {
    this.planId.set(null);
    this.plans.reset();
    this.preview.reset();
    this.resetPlanResources();
  }

  private resetState(): void {
    this.epoch++;
    this.export$?.unsubscribe();
    this.export$ = null;
    this.planId.set(null);
    this.saving.set(false);
    this.actionError.set(null);
    this.exporting.set(false);
    this.granularity = 'year';
    this.asOf = undefined;
  }
}

/** El plan que ya estaba en pantalla si sigue vigente (no archivado); si no, el activo y, en su defecto, el borrador más reciente. */
function chooseCurrent(list: readonly PlanSummary[], current: string | null): string | null {
  if (current && list.some((plan) => plan.id === current && plan.status !== 'ARCHIVED')) return current;

  const active = list.find((plan) => plan.status === 'ACTIVE');
  const drafts = list.filter((plan) => plan.status === 'DRAFT').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return (active ?? drafts[0])?.id ?? null;
}
