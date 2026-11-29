import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { buildUser, membership, ORG_COORDINADORA, ORG_ENVIA } from '../../../testing/builders';
import { provideTestApp, signInAs } from '../../../testing/providers';
import {
  PLAN_ID,
  PLAN_URL,
  REDUCTION_CATALOG_URL,
  REDUCTION_URL,
  baselinePreviewDto,
  baselineVersionsDto,
  estimateDto,
  initiativeDetailDto,
  initiativeDto,
  leverDto,
  pathwayDto,
  pathwayReferenceDto,
  planDto,
  planSummaryDto,
  progressDto,
  recalculatedDto,
  scenariosDto,
} from '../../../testing/reduction';
import { switchCompany } from '../../../testing/switch-company';
import { SessionStore } from '../../core/auth/session.store';
import { ToastService } from '../../core/notifications/toast.service';
import { PlanDraft } from '../../domain/models/reduction';
import { ReductionPlanFacade } from './reduction.facade';

/** Una lista llega paginada (`meta.pagination`); aquí, siempre en una sola página. */
const ok = (data: unknown): { data: unknown; meta: object } => ({
  data,
  meta: Array.isArray(data) ? { pagination: { page: 1, page_size: 100, total: data.length, total_pages: 1, has_next: false, has_previous: false } } : {},
});
const DRAFT: PlanDraft = { name: 'Plan', baselineYear: 2025, targetKind: 'ABSOLUTE', pathwayKind: 'LINEAR', targetYear: 2030, targetReductionPct: 21 };
const SCOPE = { fuelCodes: ['DIESEL'], configurationCodes: [], vehicleIds: [], modelYearMax: null };

describe('ReductionPlanFacade', () => {
  let facade: ReductionPlanFacade;
  let http: HttpTestingController;
  let toast: ToastService;

  const plansRequest = (): TestRequest => http.expectOne((r) => r.method === 'GET' && r.url === `${REDUCTION_URL}/plans`);
  const planRequest = (id = PLAN_ID): TestRequest => http.expectOne(`${REDUCTION_URL}/plans/${id}`);
  const initiativesRequest = (id = PLAN_ID): TestRequest => http.expectOne((r) => r.method === 'GET' && r.url === `${REDUCTION_URL}/plans/${id}/initiatives`);
  /** El detalle de un plan con línea base congelada pide además sus versiones (la vigente completa y la deriva). */
  const flushPlan = (plan = planDto(), id = plan.id): void => {
    planRequest(id).flush(ok(plan));
    if (plan.baseline) {
      const versions = http.match((r) => r.url === `${REDUCTION_URL}/plans/${id}/baseline/versions`);

      expect(versions.length).toBeGreaterThan(0);
      versions.forEach((request) => request.flush(ok(baselineVersionsDto())));
    }
  };

  function setup(roles: string[] = ['ORG_ADMIN']): void {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles), membership(ORG_COORDINADORA, ['ORG_ADMIN'])] }), TestBed.inject(SessionStore));
    facade = TestBed.inject(ReductionPlanFacade);
    http = TestBed.inject(HttpTestingController);
    toast = TestBed.inject(ToastService);
  }

  /** Abre con un plan activo: listado, detalle e iniciativas. */
  function open(plan = planDto(), summaries = [planSummaryDto()]): void {
    facade.load();
    plansRequest().flush(ok(summaries));
    flushPlan(plan);
    initiativesRequest(plan.id).flush(ok([initiativeDto()]));
  }

  afterEach(() => http.match(() => true));

  describe('carga y estados', () => {
    it('pide el listado y, con él, el plan activo y sus iniciativas; cada recurso queda listo', () => {
      setup();
      facade.load();
      expect(facade.plans.status()).toBe('loading');
      plansRequest().flush(ok([planSummaryDto()]));
      expect(facade.planId()).toBe(PLAN_ID);
      expect([facade.plan.status(), facade.initiatives.status()]).toEqual(['loading', 'loading']);
      flushPlan(planDto());
      initiativesRequest().flush(ok([initiativeDto()]));

      expect([facade.plans.status(), facade.plan.status(), facade.initiatives.status()]).toEqual(['ready', 'ready', 'ready']);
      expect(facade.plan.data()?.baseline?.version).toBe(1);
      expect(facade.initiatives.data()?.map((i) => i.id)).toEqual(['ini-1']);
      expect(facade.empty()).toBeFalse();
    });

    it('sin planes: estado vacío y nada más que pedir', () => {
      setup();
      facade.load();
      plansRequest().flush(ok([]));

      expect(facade.empty()).toBeTrue();
      expect(facade.planId()).toBeNull();
      expect(facade.plan.status()).toBe('idle');
      http.expectNone(() => true);
    });

    it('con un borrador y uno archivado se muestra el borrador; solo archivados es estado vacío de plan', () => {
      setup();
      open(planDto({ id: 'plan-2', status: 'DRAFT' }), [planSummaryDto({ id: 'plan-1', status: 'ARCHIVED' }), planSummaryDto({ id: 'plan-2', status: 'DRAFT' })]);
      expect(facade.planId()).toBe('plan-2');

      facade.load();
      plansRequest().flush(ok([planSummaryDto({ status: 'ARCHIVED' })]));
      expect(facade.planId()).toBeNull();
      expect(facade.plan.data()).toBeNull();
    });

    it('el activo gana sobre un borrador más reciente', () => {
      setup();
      open(planDto(), [planSummaryDto({ id: 'plan-2', status: 'DRAFT', updated_at: '2026-11-20T00:00:00Z' }), planSummaryDto({ id: PLAN_ID, status: 'ACTIVE' })]);
      expect(facade.planId()).toBe(PLAN_ID);
    });

    it('un error del listado queda en `plans.error` con el mensaje del catálogo y no pide nada más', () => {
      setup();
      facade.load();
      plansRequest().flush({ error: { code: 'FORBIDDEN', message: 'x' } }, { status: 403, statusText: 'Forbidden' });

      expect(facade.plans.status()).toBe('error');
      expect(facade.plans.error()?.message).toBe('No tienes permisos para realizar esta acción.');
      http.expectNone(() => true);
    });

    it('un error del plan no tumba el listado ni las iniciativas', () => {
      setup();
      facade.load();
      plansRequest().flush(ok([planSummaryDto()]));
      planRequest().flush({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404, statusText: 'Not Found' });
      initiativesRequest().flush(ok([]));

      expect([facade.plans.status(), facade.plan.status(), facade.initiatives.status()]).toEqual(['ready', 'error', 'ready']);
    });

    it('sin reduction_plans:read no se pide nada', () => {
      setup(['GUILD_VIEWER']);
      facade.load();
      facade.loadCatalog();
      facade.loadPreview();
      http.expectNone(() => true);
      expect(facade.plans.status()).toBe('idle');
    });

    it('el catálogo y la vista previa se piden bajo demanda', () => {
      setup(['ORG_VIEWER']);
      facade.loadCatalog();
      http.expectOne(`${REDUCTION_CATALOG_URL}/levers`).flush(ok([leverDto()]));
      http.expectOne(`${REDUCTION_CATALOG_URL}/pathway-references`).flush(ok([pathwayReferenceDto()]));
      facade.loadPreview(2025);
      http.expectOne((r) => r.url === `${REDUCTION_URL}/baseline-preview` && r.params.get('year') === '2025').flush(ok(baselinePreviewDto()));

      expect([facade.levers.data()?.length, facade.pathwayReferences.data()?.length, facade.preview.data()?.year]).toEqual([1, 1, 2025]);
    });
  });

  describe('trayectoria, seguimiento, escenarios y versiones', () => {
    beforeEach(() => {
      setup();
      open();
    });

    it('se piden con el plan en pantalla; la granularidad y el as_of viajan', () => {
      facade.loadPathway('month');
      http.expectOne((r) => r.url === `${PLAN_URL}/pathway` && r.params.get('granularity') === 'month').flush(ok(pathwayDto({ granularity: 'month' })));
      facade.loadProgress('2026-10-31');
      http.expectOne((r) => r.url === `${PLAN_URL}/progress` && r.params.get('as_of') === '2026-10-31').flush(ok(progressDto()));
      facade.loadScenarios();
      http.expectOne(`${PLAN_URL}/scenarios`).flush(ok(scenariosDto()));
      facade.loadBaselineVersions();
      http.expectOne((r) => r.url === `${PLAN_URL}/baseline/versions` && r.params.get('include_drift') === 'true').flush(ok(baselineVersionsDto()));

      expect([facade.pathway.data()?.granularity, facade.progress.data()?.status, facade.scenarios.data()?.years.length, facade.baselineVersions.data()?.versions.length]).toEqual(['month', 'ON_TRACK', 1, 1]);
    });

    it('al refrescar el plan se vuelven a pedir solo los recursos que ya tenían datos, con la misma granularidad y fecha', () => {
      facade.loadPathway('month');
      http.expectOne((r) => r.url === `${PLAN_URL}/pathway`).flush(ok(pathwayDto({ granularity: 'month' })));
      facade.loadProgress('2026-10-31');
      http.expectOne((r) => r.url === `${PLAN_URL}/progress`).flush(ok(progressDto()));

      facade.createInitiative({ leverCode: 'ECO_DRIVING', name: 'Nueva', scopeFilter: SCOPE, inputs: { p: 5 } });
      http.expectOne(`${PLAN_URL}/initiatives`).flush(ok(initiativeDto({ id: 'ini-2' })));
      flushPlan(planDto());
      initiativesRequest().flush(ok([initiativeDto(), initiativeDto({ id: 'ini-2' })]));
      http.expectOne((r) => r.url === `${PLAN_URL}/pathway` && r.params.get('granularity') === 'month').flush(ok(pathwayDto()));
      http.expectOne((r) => r.url === `${PLAN_URL}/progress` && r.params.get('as_of') === '2026-10-31').flush(ok(progressDto()));
      http.expectNone(`${PLAN_URL}/scenarios`);

      expect(facade.initiatives.data()?.length).toBe(2);
    });

    it('abrir una iniciativa carga su detalle y cerrarla lo descarta', () => {
      facade.openInitiative('ini-1');
      http.expectOne(`${PLAN_URL}/initiatives/ini-1`).flush(ok(initiativeDetailDto({ observed_scope_delta_kg: '10' })));
      expect(facade.selectedInitiative.data()?.observedScopeDeltaKg).toBe(10);

      facade.closeInitiative();
      expect(facade.selectedInitiative.status()).toBe('idle');
    });

    it('cambiar de plan descarta lo del anterior y pide lo del nuevo', () => {
      facade.loadScenarios();
      http.expectOne(`${PLAN_URL}/scenarios`).flush(ok(scenariosDto()));
      facade.selectPlan('plan-9');

      expect([facade.planId(), facade.scenarios.status(), facade.plan.status()]).toEqual(['plan-9', 'idle', 'loading']);
      flushPlan(planDto({ id: 'plan-9' }), 'plan-9');
      initiativesRequest('plan-9').flush(ok([]));
    });
  });

  describe('estimación en seco', () => {
    it('la última petición gana y nada se guarda', () => {
      setup(['ORG_ANALYST']);
      open();
      facade.previewEstimate({ leverCode: 'ECO_DRIVING', scopeFilter: SCOPE, inputs: { p: 4 } });
      const first = http.expectOne(`${PLAN_URL}/initiatives/estimate`);

      facade.previewEstimate({ leverCode: 'ECO_DRIVING', scopeFilter: SCOPE, inputs: { p: 6 } });
      const second = http.expectOne(`${PLAN_URL}/initiatives/estimate`);

      expect(first.cancelled).toBeTrue();
      second.flush(ok(estimateDto({ delta_kg: '2' })));
      expect(facade.estimate.data()?.deltaKg).toBe(2);
      expect(second.request.body['inputs']).toEqual({ p: 6 });

      facade.clearEstimate();
      expect(facade.estimate.status()).toBe('idle');
    });

    it('un visor no estima', () => {
      setup(['ORG_VIEWER']);
      open();
      facade.previewEstimate({ leverCode: 'ECO_DRIVING', scopeFilter: SCOPE, inputs: {} });
      http.expectNone(`${PLAN_URL}/initiatives/estimate`);
      expect(facade.estimate.status()).toBe('idle');
    });
  });

  describe('acciones', () => {
    it('crear un borrador lo deja en pantalla y vuelve a pedir el listado', () => {
      setup();
      open();
      facade.createPlan(DRAFT);
      expect(facade.saving()).toBeTrue();
      http.expectOne((r) => r.method === 'POST' && r.url === `${REDUCTION_URL}/plans`).flush(ok(planDto({ id: 'plan-2', status: 'DRAFT' })));

      expect([facade.saving(), facade.planId()]).toEqual([false, 'plan-2']);
      plansRequest().flush(ok([planSummaryDto(), planSummaryDto({ id: 'plan-2', status: 'DRAFT' })]));
      flushPlan(planDto({ id: 'plan-2', status: 'DRAFT' }), 'plan-2');
      initiativesRequest('plan-2').flush(ok([]));
      expect(facade.plan.data()?.status).toBe('DRAFT');
    });

    it('activar y archivar son del aprobador, y tras el éxito se vuelve a pedir lo afectado', () => {
      setup();
      open(planDto({ status: 'DRAFT' }), [planSummaryDto({ status: 'DRAFT' })]);
      facade.activatePlan();
      http.expectOne(`${PLAN_URL}/activate`).flush(ok(planDto()));
      plansRequest().flush(ok([planSummaryDto()]));
      flushPlan(planDto());
      initiativesRequest().flush(ok([]));

      facade.archivePlan();
      http.expectOne(`${PLAN_URL}/archive`).flush(ok(planDto({ status: 'ARCHIVED' })));
      plansRequest().flush(ok([planSummaryDto({ status: 'ARCHIVED' })]));
      expect(facade.planId()).toBeNull();
    });

    it('recalcular la línea base envía motivo y nota y refresca plan y versiones ya cargadas', () => {
      setup();
      open();
      facade.loadBaselineVersions();
      http.expectOne((r) => r.url === `${PLAN_URL}/baseline/versions` && r.params.get('include_drift') === 'true').flush(ok(baselineVersionsDto()));
      facade.recalculateBaseline({ reason: 'DATA_COMPLETION', note: 'Se completaron viajes' });
      const request = http.expectOne(`${PLAN_URL}/baseline/recalculate`);

      expect(request.request.body).toEqual({ reason: 'DATA_COMPLETION', note: 'Se completaron viajes' });
      request.flush(ok(recalculatedDto()));
      flushPlan(planDto());
      initiativesRequest().flush(ok([]));
      expect([facade.baselineVersions.data()?.versions.length, facade.plan.data()?.baseline?.version, facade.plan.data()?.drift]).toEqual([1, 1, null]);
    });

    it('editar: un borrador lo edita quien gestiona; un plan activo solo quien aprueba', () => {
      setup(['ORG_ANALYST']);
      open();
      expect(facade.canEditPlan()).toBeFalse();
      facade.updatePlan({ rowVersion: 3, targetYear: 2031, reason: 'Nueva meta' });
      http.expectNone(PLAN_URL);

      TestBed.resetTestingModule();
      setup(['ORG_ANALYST']);
      open(planDto({ status: 'DRAFT' }), [planSummaryDto({ status: 'DRAFT' })]);
      expect(facade.canEditPlan()).toBeTrue();
      facade.updatePlan({ rowVersion: 3, targetYear: 2031 });
      const request = http.expectOne((r) => r.method === 'PATCH' && r.url === PLAN_URL);

      expect(request.request.body).toEqual({ target_year: 2031, row_version: 3 });
    });

    it('iniciativas: crear, editar y mover de estado piden el listado y el plan otra vez', () => {
      setup(['ORG_ANALYST']);
      open();
      const refetch = (): void => {
        flushPlan(planDto());
        initiativesRequest().flush(ok([initiativeDto()]));
      };

      facade.updateInitiative('ini-1', { rowVersion: 1, priority: 2 });
      http.expectOne((r) => r.method === 'PATCH' && r.url === `${PLAN_URL}/initiatives/ini-1`).flush(ok(initiativeDto()));
      refetch();
      facade.transitionInitiative('ini-1', { status: 'IN_PROGRESS' });
      http.expectOne(`${PLAN_URL}/initiatives/ini-1/transition`).flush(ok(initiativeDto({ status: 'IN_PROGRESS' })));
      refetch();
      expect(facade.saving()).toBeFalse();
    });

    it('un error del servidor queda en `actionError` con el catálogo (tuteo) y avisa; no cambia el estado en pantalla', () => {
      setup();
      open(planDto({ status: 'DRAFT' }), [planSummaryDto({ status: 'DRAFT' })]);
      const toasted = spyOn(toast, 'error');

      facade.activatePlan();
      http.expectOne(`${PLAN_URL}/activate`).flush({ error: { code: 'PLAN_ALREADY_ACTIVE', message: 'x' } }, { status: 422, statusText: 'Unprocessable' });

      expect(facade.saving()).toBeFalse();
      expect(facade.actionError()?.code).toBe('PLAN_ALREADY_ACTIVE');
      expect(facade.actionError()?.message).toBe('Tu empresa ya tiene un plan activo. Archívalo antes de activar otro.');
      expect(toasted).toHaveBeenCalledTimes(1);
      expect(facade.plan.data()?.status).toBe('DRAFT');
      http.expectNone(() => true);
    });

    it('un conflicto de versión (409) muestra el mensaje y vuelve a pedir lo vigente', () => {
      setup(['ORG_ANALYST']);
      open(planDto({ status: 'DRAFT' }), [planSummaryDto({ status: 'DRAFT' })]);
      facade.updatePlan({ rowVersion: 1, name: 'Otro' });
      http.expectOne((r) => r.method === 'PATCH').flush({ error: { code: 'ROW_VERSION_CONFLICT', message: 'x' } }, { status: 409, statusText: 'Conflict' });

      expect(facade.actionError()?.message).toBe('Alguien más modificó este registro al mismo tiempo. Revisa los datos actuales y vuelve a guardar.');
      flushPlan(planDto({ status: 'DRAFT', row_version: 4 }));
      initiativesRequest().flush(ok([]));
      expect(facade.plan.data()?.rowVersion).toBe(4);
    });

    it('permisos: el visor no escribe, el analista no aprueba y una acción en curso no se duplica', () => {
      setup(['ORG_VIEWER']);
      open();
      facade.createPlan(DRAFT);
      facade.createInitiative({ leverCode: 'X', name: 'x', scopeFilter: SCOPE, inputs: {} });
      facade.transitionInitiative('ini-1', { status: 'PLANNED' });
      facade.activatePlan();
      facade.archivePlan();
      facade.recalculateBaseline({ reason: 'ERROR', note: 'x' });
      http.expectNone((r) => r.method !== 'GET');

      TestBed.resetTestingModule();
      setup(['ORG_ANALYST']);
      open();
      facade.activatePlan();
      facade.archivePlan();
      facade.recalculateBaseline({ reason: 'ERROR', note: 'x' });
      http.expectNone((r) => r.method !== 'GET');
      facade.createPlan(DRAFT);
      facade.createPlan(DRAFT);
      expect(http.match((r) => r.method === 'POST').length).toBe(1);
    });

    it('descargar el Excel: basta con leer el plan (también un rol de solo lectura), un archivo con el nombre del servidor y aviso', () => {
      setup(['ORG_VIEWER']);
      open();
      const saved: string[] = [];

      spyOn(URL, 'createObjectURL').and.returnValue('blob:x');
      spyOn(URL, 'revokeObjectURL');
      spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function (this: HTMLAnchorElement) {
        saved.push(this.download);
      });
      facade.exportPlan();
      expect(facade.exporting()).toBeTrue();
      http.expectOne((r) => r.url === `${PLAN_URL}/export`).flush(new Blob(['x']), { headers: { 'Content-Disposition': 'attachment; filename="plan-2025-2030.xlsx"' } });

      expect([facade.exporting(), saved]).toEqual([false, ['plan-2025-2030.xlsx']]);
    });
  });

  describe('cambio de empresa', () => {
    it('descarta todo el estado y la respuesta tardía de la empresa anterior no se escribe', () => {
      setup();
      open();
      facade.loadScenarios();
      const late = http.expectOne(`${PLAN_URL}/scenarios`);

      facade.createPlan(DRAFT);
      const create = http.expectOne((r) => r.method === 'POST');

      switchCompany(ORG_COORDINADORA.id);
      expect(late.cancelled).toBeTrue();
      create.flush(ok(planDto({ id: 'plan-2', status: 'DRAFT' })));

      expect([facade.plans.status(), facade.plan.status(), facade.initiatives.status(), facade.scenarios.status()]).toEqual(['idle', 'idle', 'idle', 'idle']);
      expect([facade.planId(), facade.saving(), facade.actionError()]).toEqual([null, false, null]);
      http.expectNone(() => true);
    });
  });
});
