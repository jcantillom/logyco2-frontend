import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ORG_ENVIA } from '../../../testing/builders';
import { provideTestApp } from '../../../testing/providers';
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
  planBaselineDto,
  planDto,
  planSummaryDto,
  progressDto,
  recalculatedDto,
  scenariosDto,
} from '../../../testing/reduction';
import { AppError } from '../../core/errors/app-error';
import { PlanExportFile } from '../../domain/models/reduction';
import { ReductionRepository } from '../../domain/repositories/reduction.repositories';

const ok = (data: unknown): { data: unknown; meta: object } => ({ data, meta: {} });
const page = (data: unknown[], number: number, totalPages: number): { data: unknown[]; meta: object } => ({
  data,
  meta: { pagination: { page: number, page_size: 100, total: data.length * totalPages, total_pages: totalPages, has_next: number < totalPages, has_previous: number > 1 } },
});
const listing = (url: string) => (r: { url: string }): boolean => r.url === url;
const SCOPE = { fuelCodes: ['DIESEL'], configurationCodes: [], vehicleIds: [], modelYearMax: null };

describe('HttpReductionRepository', () => {
  let http: HttpTestingController;
  let repository: ReductionRepository;
  const org = ORG_ENVIA.id;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideTestApp() });
    http = TestBed.inject(HttpTestingController);
    repository = TestBed.inject(ReductionRepository);
  });
  afterEach(() => http.verify());

  it('catálogo: palancas y plantillas son GET sin empresa, bajo /reduction', () => {
    const seen: unknown[] = [];

    repository.levers().subscribe((r) => seen.push(r));
    http.expectOne(`${REDUCTION_CATALOG_URL}/levers`).flush(ok([leverDto()]));
    repository.pathwayReferences().subscribe((r) => seen.push(r));
    http.expectOne(`${REDUCTION_CATALOG_URL}/pathway-references`).flush(ok([pathwayReferenceDto()]));

    expect((seen[0] as { code: string }[])[0].code).toBe('ECO_DRIVING');
    expect((seen[1] as { value: number }[])[0].value).toBe(4.2);
  });

  it('línea base en vivo: el año va como parámetro `year` y sin año no se envía', () => {
    let kg = 0;

    repository.baselinePreview(org, 2025).subscribe((p) => (kg = p.baseline?.kgCo2 ?? 0));
    const withYear = http.expectOne((r) => r.url === `${REDUCTION_URL}/baseline-preview`);

    expect(withYear.request.method).toBe('GET');
    expect(withYear.request.params.get('year')).toBe('2025');
    withYear.flush(ok(baselinePreviewDto()));
    expect(kg).toBe(1000000.5);

    repository.baselinePreview(org).subscribe();
    const without = http.expectOne((r) => r.url === `${REDUCTION_URL}/baseline-preview`);

    expect(without.request.params.has('year')).toBeFalse();
    without.flush(ok(baselinePreviewDto()));
  });

  it('planes: el listado pide páginas de 100 hasta agotarlas y las junta', () => {
    const names: string[] = [];

    repository.plans(org).subscribe((r) => names.push(...r.map((p) => p.id)));
    const first = http.expectOne(listing(`${REDUCTION_URL}/plans`));

    expect([first.request.params.get('page'), first.request.params.get('page_size')]).toEqual(['1', '100']);
    first.flush(page([planSummaryDto({ id: 'a' })], 1, 2));
    const second = http.expectOne(listing(`${REDUCTION_URL}/plans`));

    expect(second.request.params.get('page')).toBe('2');
    second.flush(page([planSummaryDto({ id: 'b' })], 2, 2));
    expect(names).toEqual(['a', 'b']);
  });

  it('planes: el detalle trae la versión vigente completa; crear, editar, activar y archivar usan la ruta y el verbo del contrato (sin pedir versiones)', () => {
    const names: string[] = [];
    let kg = 0;

    repository.plan(org, PLAN_ID).subscribe((r) => {
      names.push(r.name);
      kg = r.baseline?.kgCo2 ?? 0;
    });
    http.expectOne(PLAN_URL).flush(ok(planDto()));
    const versions = http.expectOne((r) => r.url === `${PLAN_URL}/baseline/versions`);

    expect(versions.request.params.get('include_drift')).toBe('true');
    versions.flush(ok(baselineVersionsDto()));
    expect(kg).toBe(1000000.5);

    repository.createPlan(org, { name: 'Plan', baselineYear: 2025, targetKind: 'ABSOLUTE', pathwayKind: 'LINEAR', targetYear: 2030, targetReductionPct: 21 }).subscribe();
    const create = http.expectOne(`${REDUCTION_URL}/plans`);

    expect(create.request.method).toBe('POST');
    expect(create.request.body).toEqual({ name: 'Plan', baseline_year: 2025, target_kind: 'ABSOLUTE', pathway_kind: 'LINEAR', target_year: 2030, target_reduction_pct: 21 });
    create.flush(ok(planDto({ status: 'DRAFT' })));

    repository.updatePlan(org, PLAN_ID, { rowVersion: 3, targetYear: 2031 }).subscribe();
    const update = http.expectOne(PLAN_URL);

    expect(update.request.method).toBe('PATCH');
    expect(update.request.body).toEqual({ target_year: 2031, row_version: 3 });
    update.flush(ok(planDto()));

    repository.activatePlan(org, PLAN_ID).subscribe((r) => names.push(r.name));
    const activate = http.expectOne(`${PLAN_URL}/activate`);

    expect(activate.request.method).toBe('POST');
    activate.flush(ok(planDto()));
    repository.archivePlan(org, PLAN_ID).subscribe();
    const archive = http.expectOne(`${PLAN_URL}/archive`);

    expect(archive.request.method).toBe('POST');
    archive.flush(ok(planDto({ status: 'ARCHIVED' })));
    expect(names).toEqual(['Plan 2025-2030', 'Plan 2025-2030']);
  });

  it('línea base: versiones por GET (la deriva solo se pide cuando se quiere) y recálculo por POST con motivo y nota', () => {
    let versions = 0;
    let done = 0;

    repository.baselineVersions(org, PLAN_ID).subscribe((r) => (versions = r.versions.length));
    const plain = http.expectOne((r) => r.url === `${PLAN_URL}/baseline/versions`);

    expect(plain.request.params.has('include_drift')).toBeFalse();
    plain.flush(ok(baselineVersionsDto({ versions: [planBaselineDto(), planBaselineDto({ version: 2 })] })));
    repository.baselineVersions(org, PLAN_ID, true).subscribe();
    const withDrift = http.expectOne((r) => r.url === `${PLAN_URL}/baseline/versions`);

    expect(withDrift.request.params.get('include_drift')).toBe('true');
    withDrift.flush(ok(baselineVersionsDto()));
    repository.recalculateBaseline(org, PLAN_ID, { reason: 'ERROR', note: 'Corrección de datos' }).subscribe((r) => (done = r.version.version));
    const recalculate = http.expectOne(`${PLAN_URL}/baseline/recalculate`);

    expect(recalculate.request.method).toBe('POST');
    expect(recalculate.request.body).toEqual({ reason: 'ERROR', note: 'Corrección de datos' });
    recalculate.flush(ok(recalculatedDto({ version: planBaselineDto({ version: 3, reason: 'ERROR' }) })));
    expect([versions, done]).toEqual([2, 3]);
  });

  it('iniciativas: listado, detalle, crear, editar y transición cuelgan del plan', () => {
    const ids: string[] = [];

    repository.initiatives(org, PLAN_ID).subscribe((r) => ids.push(r[0].id));
    const list = http.expectOne(listing(`${PLAN_URL}/initiatives`));

    expect(list.request.params.get('page_size')).toBe('100');
    list.flush(page([initiativeDto()], 1, 1));
    repository.initiative(org, PLAN_ID, 'ini/1').subscribe((r) => ids.push(r.id));
    http.expectOne(`${PLAN_URL}/initiatives/ini%2F1`).flush(ok(initiativeDetailDto()));

    repository.createInitiative(org, PLAN_ID, { leverCode: 'ECO_DRIVING', name: 'Capacitación', scopeFilter: SCOPE, inputs: { p: 5 } }).subscribe();
    const create = http.expectOne(`${PLAN_URL}/initiatives`);

    expect(create.request.method).toBe('POST');
    expect(create.request.body).toEqual({
      lever_code: 'ECO_DRIVING', name: 'Capacitación', scope_filter: { fuel_codes: ['DIESEL'], configuration_codes: [], vehicle_ids: [], model_year_max: null }, inputs: { p: 5 },
    });
    create.flush(ok(initiativeDto()));

    repository.updateInitiative(org, PLAN_ID, 'ini-1', { rowVersion: 1, priority: 2 }).subscribe();
    const update = http.expectOne(`${PLAN_URL}/initiatives/ini-1`);

    expect(update.request.method).toBe('PATCH');
    expect(update.request.body).toEqual({ priority: 2, row_version: 1 });
    update.flush(ok(initiativeDto()));

    repository.transitionInitiative(org, PLAN_ID, 'ini-1', { status: 'IN_PROGRESS', note: 'Arrancó' }).subscribe();
    const transition = http.expectOne(`${PLAN_URL}/initiatives/ini-1/transition`);

    expect(transition.request.method).toBe('POST');
    expect(transition.request.body).toEqual({ status: 'IN_PROGRESS', note: 'Arrancó' });
    transition.flush(ok(initiativeDto({ status: 'IN_PROGRESS' })));
    expect(ids).toEqual(['ini-1', 'ini-1']);
  });

  it('estimación en seco: POST a initiatives/estimate con el alcance y las entradas', () => {
    let delta = 0;

    repository.estimate(org, PLAN_ID, { leverCode: 'ECO_DRIVING', scopeFilter: SCOPE, inputs: { p: 5 } }).subscribe((e) => (delta = e.deltaKg));
    const request = http.expectOne(`${PLAN_URL}/initiatives/estimate`);

    expect(request.request.method).toBe('POST');
    expect(request.request.body['lever_code']).toBe('ECO_DRIVING');
    expect(request.request.body['price_override_cop']).toBeNull();
    request.flush(ok(estimateDto()));
    expect(delta).toBe(45000.75);
  });

  it('trayectoria, seguimiento y escenarios: parámetros granularity y as_of solo cuando se pasan', () => {
    let months = 0;

    repository.pathway(org, PLAN_ID, 'month').subscribe();
    const pathway = http.expectOne((r) => r.url === `${PLAN_URL}/pathway`);

    expect(pathway.request.params.get('granularity')).toBe('month');
    pathway.flush(ok(pathwayDto({ granularity: 'month' })));

    repository.progress(org, PLAN_ID, '2026-10-31').subscribe((p) => (months = p.completeMonths));
    const progress = http.expectOne((r) => r.url === `${PLAN_URL}/progress`);

    expect(progress.request.params.get('as_of')).toBe('2026-10-31');
    progress.flush(ok(progressDto()));
    repository.progress(org, PLAN_ID).subscribe();
    const latest = http.expectOne((r) => r.url === `${PLAN_URL}/progress`);

    expect(latest.request.params.has('as_of')).toBeFalse();
    latest.flush(ok(progressDto()));

    repository.scenarios(org, PLAN_ID).subscribe();
    http.expectOne(`${PLAN_URL}/scenarios`).flush(ok(scenariosDto()));
    expect(months).toBe(10);
  });

  it('Excel del plan: GET export?format=xlsx como Blob con el nombre de Content-Disposition', () => {
    let file: PlanExportFile | null = null;

    repository.exportPlan(org, PLAN_ID).subscribe((f) => (file = f));
    const request = http.expectOne((r) => r.url === `${PLAN_URL}/export`);

    expect(request.request.responseType).toBe('blob');
    expect(request.request.params.get('format')).toBe('xlsx');
    request.flush(new Blob(['x']), { headers: { 'Content-Disposition': 'attachment; filename="plan-2025-2030.xlsx"' } });
    expect((file as PlanExportFile | null)?.fileName).toBe('plan-2025-2030.xlsx');
  });

  it('un error del servidor llega con su código estable (409 de versión, 422 de objetivo) para el catálogo de mensajes', () => {
    const errors: unknown[] = [];

    repository.updatePlan(org, PLAN_ID, { rowVersion: 1 }).subscribe({ error: (e: unknown) => errors.push(e) });
    http.expectOne(PLAN_URL).flush({ error: { code: 'ROW_VERSION_CONFLICT', message: 'x' } }, { status: 409, statusText: 'Conflict' });
    repository.createPlan(org, { name: 'P', baselineYear: 2025, targetKind: 'ABSOLUTE', pathwayKind: 'LINEAR', targetYear: 2060 }).subscribe({ error: (e: unknown) => errors.push(e) });
    http.expectOne(`${REDUCTION_URL}/plans`).flush({ error: { code: 'INVALID_TARGET', message: 'x' } }, { status: 422, statusText: 'Unprocessable' });

    expect(errors.map((e) => (e as { status: number }).status)).toEqual([409, 422]);
    expect(errors.every((e) => !(e instanceof AppError))).toBeTrue();
  });
});
