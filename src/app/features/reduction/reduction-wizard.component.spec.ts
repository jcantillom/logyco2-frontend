import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { provideTestApp, signInAs } from '../../../testing/providers';
import { PLAN_ID, PLAN_URL, REDUCTION_CATALOG_URL, REDUCTION_URL, baselineFiguresDto, baselinePreviewDto, baselineVersionsDto, leverDto, pathwayDto, pathwayReferenceDto, planDto, planSummaryDto, progressDto } from '../../../testing/reduction';
import { SessionStore } from '../../core/auth/session.store';
import { ConfirmService } from '../../core/notifications/confirm.service';
import { BaselinePreviewDto, PlanDto } from '../../infrastructure/dto/reduction.dto';
import { REDUCED_MOTION } from '../reports/reports-motion';
import { ReductionWizardComponent } from './reduction-wizard.component';
import { WizardViewportService } from './reduction-wizard.viewport';
import { ReductionComponent } from './reduction.component';
import { ReductionPlanFacade } from './reduction.facade';
import { PlanWizardLauncher } from './reduction.wizard';

const ok = (data: unknown): { data: unknown; meta: object } => ({
  data,
  meta: Array.isArray(data) ? { pagination: { page: 1, page_size: 100, total: data.length, total_pages: 1, has_next: false, has_previous: false } } : {},
});
/** Un año completo: el peor caso de alto para el paso 1. */
const MONTHS = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, kg_co2: 60000 + i * 4000, share: 1 / 12 }));
const PREVIEW: BaselinePreviewDto = baselinePreviewDto({
  baseline: baselineFiguresDto({ monthly: MONTHS, by_fuel: [{ fuel_code: 'DIESEL_B2', name: 'Diésel B2', kg_co2: 900000, pct: 90 }, { fuel_code: 'GASOLINE', name: 'Gasolina', kg_co2: 100000, pct: 10 }] }),
});
const REFS = [
  pathwayReferenceDto(),
  pathwayReferenceDto({ id: 'pw-2', code: 'SBTI_S3', label: 'SBTi alcance 3, 2 °C', value: '3.000', applies_to: 'BOTH', base_year: 2025, caveats: 'Año base 2025.' }),
  pathwayReferenceDto({ id: 'pw-ctx', code: 'NDC', label: 'NDC Colombia', kind: 'CONTEXT_NATIONAL', value: '51.000', applies_to: 'BOTH' }),
];

describe('ReductionWizardComponent (asistente de creación del plan)', () => {
  let fixture: ComponentFixture<ReductionWizardComponent>;
  let http: HttpTestingController;
  let launcher: PlanWizardLauncher;
  let viewport: WizardViewportService;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(s: string): T | null => el().querySelector<T>(s);
  const all = (s: string): HTMLElement[] => Array.from(el().querySelectorAll<HTMLElement>(s));
  const text = (s: string): string => (q(s)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const dialog = (): HTMLDialogElement => q<HTMLDialogElement>('dialog')!;
  const click = (s: string): void => q(s)!.click();
  const confirm = (): ConfirmService => TestBed.inject(ConfirmService);

  async function settle(): Promise<void> {
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
  }
  const type = async (s: string, value: string): Promise<void> => {
    const input = q<HTMLInputElement>(s)!;

    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  };
  const press = async (s: string): Promise<void> => {
    click(s);
    await settle();
  };
  const previewReq = (): TestRequest => http.expectOne((r) => r.url === `${REDUCTION_URL}/baseline-preview`);

  function create(roles: string[] = ['ORG_ADMIN']): void {
    TestBed.configureTestingModule({ imports: [ReductionWizardComponent], providers: [...provideTestApp({ routes: [{ path: 'vehiculos', children: [] }] })] });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles)] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    launcher = TestBed.inject(PlanWizardLauncher);
    viewport = TestBed.inject(WizardViewportService);
    fixture = TestBed.createComponent(ReductionWizardComponent);
    fixture.detectChanges();
    viewport.set(1280, 800);
  }

  /** Abre el asistente con el año sugerido y responde lo que pide: catálogo y vista previa del año. */
  async function open(options: { roles?: string[]; year?: number | null; preview?: BaselinePreviewDto; refs?: unknown[]; plans?: unknown[] } = {}): Promise<void> {
    create(options.roles);
    launcher.request(options.year === undefined ? 2025 : options.year);
    await settle();
    http.expectOne(`${REDUCTION_CATALOG_URL}/levers`).flush(ok([leverDto()]));
    http.expectOne(`${REDUCTION_CATALOG_URL}/pathway-references`).flush(ok(options.refs ?? REFS));
    previewReq().flush(ok(options.preview ?? PREVIEW));
    await settle();
  }

  async function toStep(n: 2 | 3 | 4): Promise<void> {
    for (let i = 1; i < n; i++) {
      if (i === 1) await press('[data-testid=wizard-next]');
      else if (i === 2) {
        await type('[data-testid=pct-input]', '21');
        await press('[data-testid=wizard-next]');
      } else await press('[data-testid=wizard-next]');
    }
  }

  /** Responde las lecturas que dispara el facade tras crear o activar (listado, plan, iniciativas…). */
  async function flushReads(status: 'DRAFT' | 'ACTIVE', overrides: Partial<PlanDto> = {}): Promise<void> {
    for (let round = 0; round < 2; round++) {
      for (const r of http.match((x) => x.method === 'GET').filter((t) => !t.cancelled)) {
        if (r.request.url === `${REDUCTION_URL}/plans`) r.flush(ok([planSummaryDto({ status })]));
        else if (r.request.url === PLAN_URL) r.flush(ok(planDto({ status, ...overrides })));
        else if (r.request.url === `${PLAN_URL}/initiatives`) r.flush(ok([]));
        else if (r.request.url === `${PLAN_URL}/baseline/versions`) r.flush(ok({ plan_id: PLAN_ID, baseline_year: 2025, significance_threshold_pct: 5, versions: [], drift: null, methodology: { version: 'v1', scope_label: 'x', unit: 'kg CO₂' } }));
      }
      await settle();
    }
  }

  afterEach(() => {
    http?.match(() => true);
    if (dialog()?.open) dialog().close();
  });

  describe('apertura y paso 1 · Base', () => {
    it('no se ve hasta que alguien lo pide; al pedirlo se abre como diálogo modal y pide el catálogo y la línea base del año sugerido', async () => {
      create();
      await settle();
      expect(dialog().open).toBeFalse();
      expect(q('[data-testid=wizard-panel]')).toBeNull();

      launcher.request(2025);
      await settle();

      expect(dialog().open).toBeTrue();
      expect(dialog().getAttribute('aria-labelledby')).toBe('wz-title');
      expect(text('#wz-title')).toBe('Nuevo plan de reducción');
      http.expectOne(`${REDUCTION_CATALOG_URL}/levers`).flush(ok([]));
      http.expectOne(`${REDUCTION_CATALOG_URL}/pathway-references`).flush(ok(REFS));
      const req = previewReq();

      expect(req.request.params.get('year')).toBe('2025');
      req.flush(ok(PREVIEW));
    });

    it('muestra en vivo lo que dicen tus viajes: emisiones, t·km, intensidad, viajes, cobertura, mes a mes, origen del dato y calidad', async () => {
      await open();

      expect(text('[data-testid=base-kg]')).toBe('1.000 t CO₂');
      expect(text('[data-testid=base-intensity]')).toBe('0,333');
      expect(text('[data-testid=base-trips]')).toBe('500');
      expect(text('[data-testid=base-coverage]')).toBe('95,9 %');
      expect(text('[data-testid=base-tkm]')).toContain('3');
      expect(q('app-reduction-wizard-months svg')?.getAttribute('aria-label')).toContain('Emisiones por mes de 2025');
      expect(all('app-reduction-wizard-months tbody tr').length).toBe(12);
      expect(q('[data-testid=origin-mix]')?.getAttribute('aria-label')).toContain('Rendimiento de referencia 100 %');
      expect(text('[data-testid=note-reference-only]')).toContain('no se verán en el seguimiento');
      expect(q('[data-testid=note-reference-only] a')?.getAttribute('href')).toBe('/vehiculos');
      expect(text('[data-testid=verdict]')).toContain('Calidad del dato: Media.');
      expect(text('[data-testid=scope-card]')).toBe('');
    });

    it('ofrece los años y deja elegir solo los cerrados; el año en curso queda deshabilitado', async () => {
      await open();

      const years = all('[data-testid=year]');

      expect(years.map((y) => y.dataset['year'])).toEqual(['2026', '2025']);
      expect(years[1].getAttribute('aria-checked')).toBe('true');
      expect(years[0].getAttribute('aria-disabled')).toBe('true');
      expect(years[0].textContent).toContain('Año en curso');
      expect(years[1].textContent).toContain('Sugerido');
      years[0].click();
      await settle();
      http.expectNone((r) => r.url === `${REDUCTION_URL}/baseline-preview`);
      expect(years[1].getAttribute('aria-checked')).toBe('true');
    });

    it('elegir otro año pide su vista previa y mientras llega muestra el esqueleto, sin cifras del año anterior', async () => {
      await open({ preview: { ...PREVIEW, available_years: [...PREVIEW.available_years, { year: 2024, trips: 300, months_with_data: 12, coverage_pct: 99, closed: true }] } });
      all('[data-testid=year]').find((y) => y.dataset['year'] === '2024')!.click();
      await settle();
      const req = previewReq();

      expect(req.request.params.get('year')).toBe('2024');
      expect(q('[data-testid=preview-loading]')).not.toBeNull();
      expect(q('[data-testid=base-kg]')).toBeNull();
      req.flush(ok({ ...PREVIEW, year: 2024 }));
      await settle();
      expect(q('[data-testid=base-kg]')).not.toBeNull();
    });

    it('las flechas cambian el año entre los cerrados', async () => {
      await open({ preview: { ...PREVIEW, available_years: [...PREVIEW.available_years, { year: 2024, trips: 300, months_with_data: 12, coverage_pct: 99, closed: true }] } });
      const current = q('[data-year="2025"]')!;

      current.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
      await settle();
      expect(previewReq().request.params.get('year')).toBe('2024');
    });

    it('si no hay año cerrado con viajes lo dice y no deja avanzar', async () => {
      await open({ year: null, preview: { ...PREVIEW, year: null, baseline: null, has_data: false, available_years: [], suggested_year: null } });

      expect(text('[data-testid=no-years]')).toContain('Aún no tienes un año cerrado');
      expect(q<HTMLButtonElement>('[data-testid=wizard-next]')!.disabled).toBeFalse();
      await press('[data-testid=wizard-next]');
      expect(text('[data-testid=error-baselineYear]')).toContain('Elige el año');
      expect(text('[data-testid=step-count]')).toBe('Paso 1 de 4');
    });

    it('si la vista previa falla, ofrece reintentar', async () => {
      create();
      launcher.request(2025);
      await settle();
      http.expectOne(`${REDUCTION_CATALOG_URL}/levers`).flush(ok([]));
      http.expectOne(`${REDUCTION_CATALOG_URL}/pathway-references`).flush(ok([]));
      previewReq().flush({ error: { code: 'X', message: 'x' } }, { status: 500, statusText: 'Error' });
      await settle();

      expect(text('[data-testid=preview-error]')).toContain('No pudimos leer tus viajes');
      click('[data-testid=preview-error] button');
      await settle();
      previewReq().flush(ok(PREVIEW));
    });

    it('sin año propuesto, adopta el sugerido por la línea base sin contarlo como un cambio', async () => {
      await open({ year: null });
      expect(q('[data-year="2025"]')?.getAttribute('aria-checked')).toBe('true');

      dialog().dispatchEvent(new Event('cancel', { cancelable: true }));
      await settle();
      expect(confirm().pending()).toBeNull();
      expect(launcher.current()).toBeNull();
    });

    it('quien solo puede ver no abre el asistente', async () => {
      create(['ORG_VIEWER']);
      launcher.request(2025);
      await settle();

      expect(launcher.current()).toBeNull();
      expect(dialog().open).toBeFalse();
    });
  });

  describe('paso 2 · Objetivo', () => {
    it('empieza sin porcentaje ni plantilla elegidos, con el año meta propuesto, y avisa lo que falta al intentar avanzar', async () => {
      await open();
      await toStep(2);

      expect(text('[data-testid=step-count]')).toBe('Paso 2 de 4');
      expect(q<HTMLInputElement>('[data-testid=target-year]')!.value).toBe('2030');
      expect(q<HTMLInputElement>('[data-testid=pct-input]')!.value).toBe('');
      expect(all('[data-testid=template]').every((t) => t.getAttribute('aria-pressed') === 'false')).toBeTrue();
      expect(q('[data-testid=chart-empty]')).not.toBeNull();
      expect(q('[data-testid=error-reductionPct]')).toBeNull();

      await press('[data-testid=wizard-next]');

      expect(text('[data-testid=error-reductionPct]')).toContain('Indica cuánto quieres reducir');
      expect(text('[data-testid=step-count]')).toBe('Paso 2 de 4');
      expect(el().ownerDocument.activeElement).toBe(q('[data-testid=pct-input]'));
    });

    it('con tu propio porcentaje dibuja la trayectoria y dice lo que implica y cómo se compara con las referencias', async () => {
      await open();
      await toStep(2);
      await type('[data-testid=pct-input]', '10');

      expect(q('app-pathway-chart')).not.toBeNull();
      expect(text('[data-testid=implication]')).toContain('Reducirás 100 t CO₂ en 5 años');
      expect(text('[data-testid=ambition]')).toContain('más suave que SBTi 1,5 °C (4,2 %/año)');
      expect(q<HTMLInputElement>('[data-testid=pct-slider]')!.value).toBe('10');

      await type('[data-testid=pct-input]', '30');
      expect(text('[data-testid=ambition]')).toContain('iguala o supera');
    });

    it('el control deslizante y el campo van juntos', async () => {
      await open();
      await toStep(2);
      const slider = q<HTMLInputElement>('[data-testid=pct-slider]')!;

      slider.value = '25';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();

      expect(q<HTMLInputElement>('[data-testid=pct-input]')!.value).toBe('25');
    });

    it('las plantillas son opcionales: muestran el % que resulta, no incluyen el contexto nacional y adoptarlas fija el %', async () => {
      await open();
      await toStep(2);

      const templates = all('[data-testid=template]');

      expect(templates.map((t) => t.dataset['code'])).toEqual(['SBTI_15C', 'SBTI_S3']);
      expect(templates[0].textContent).toContain('−21 %');
      expect(templates[1].textContent).toContain('−15 %');
      expect(templates[0].textContent).toContain('4,2 %/año');

      templates[0].click();
      await settle();

      expect(templates[0].getAttribute('aria-pressed')).toBe('true');
      expect(q<HTMLInputElement>('[data-testid=pct-input]')!.value).toBe('21');
      expect(q<HTMLInputElement>('[data-testid=pct-input]')!.readOnly).toBeTrue();
      expect(q<HTMLInputElement>('[data-testid=pct-slider]')!.disabled).toBeTrue();
      expect(text('[data-testid=implication]')).toContain('Reducirás 210 t CO₂');
      templates[1].click();
      await settle();
      expect(text('[data-testid=template-caveats]')).toBe('Año base 2025.');

      templates[1].click();
      await settle();
      expect(templates[1].getAttribute('aria-pressed')).toBe('false');
    });

    it('el resultado de la plantilla cambia con los años', async () => {
      await open();
      await toStep(2);
      await type('[data-testid=target-year]', '2027');

      expect(all('[data-testid=template]')[0].textContent).toContain('−8,4 %');
    });

    it('valida el año meta mientras escribes', async () => {
      await open();
      await toStep(2);
      await type('[data-testid=target-year]', '2051');
      expect(text('[data-testid=error-targetYear]')).toContain('No puede pasar de 2050');
      expect(q('[data-testid=target-year]')?.getAttribute('aria-invalid')).toBe('true');

      await type('[data-testid=target-year]', '2025');
      expect(text('[data-testid=error-targetYear]')).toContain('Debe ser posterior a 2025');
    });

    it('intensidad: cambia la medida de la vista previa y no se ofrece si el año no tiene t·km', async () => {
      await open();
      await toStep(2);
      await type('[data-testid=pct-input]', '10');
      await press('[data-testid=kind-intensity]');

      expect(text('[data-testid=implication]')).toContain('kg CO₂/t·km');
      expect(all('[data-testid=template]').map((t) => t.dataset['code'])).toEqual(['SBTI_S3']);
    });

    it('intensidad no disponible sin t·km', async () => {
      await open({ preview: { ...PREVIEW, baseline: baselineFiguresDto({ kg_per_tkm: null, monthly: MONTHS }) } });
      await toStep(2);

      expect(q<HTMLButtonElement>('[data-testid=kind-intensity]')!.disabled).toBeTrue();
      expect(text('[data-testid=no-intensity]')).toContain('no tiene t·km');
    });

    it('por hitos: edita hitos, valida y dibuja con los hitos marcados', async () => {
      await open();
      await toStep(2);
      await press('[data-testid=path-custom]');

      expect(q('[data-testid=pct-input]')).toBeNull();
      expect(q('[data-testid=template]')).toBeNull();
      expect(text('[data-testid=ms-final-year]')).toBe('2030');

      await type('[data-testid=ms-final]', '800');
      await press('[data-testid=ms-add]');
      await type('[data-testid=ms-year]', '2027');
      await type('[data-testid=ms-value]', '900');

      expect(q('[data-testid=error-milestones]')).toBeNull();
      expect(q('app-pathway-chart')).not.toBeNull();
      expect(text('[data-testid=implication]')).toContain('de 1.000 a 800 t CO₂');

      await type('[data-testid=ms-year]', '2024');
      expect(text('[data-testid=error-milestones]')).toContain('posterior a 2025');

      await press('[data-testid=ms-remove]');
      expect(q('[data-testid=ms-year]')).toBeNull();
      expect(q('[data-testid=error-milestones]')).toBeNull();
    });

    it('los hitos intermedios tienen tope', async () => {
      await open();
      await toStep(2);
      await press('[data-testid=path-custom]');
      for (let i = 0; i < 4; i++) await press('[data-testid=ms-add]');

      expect(q<HTMLButtonElement>('[data-testid=ms-add]')!.disabled).toBeTrue();
      expect(all('[data-testid=ms-year]').length).toBe(4);
    });
  });

  describe('paso 3 · Alcance y reglas', () => {
    it('muestra el alcance de la medición y las reglas con sus valores por defecto y su explicación', async () => {
      await open();
      await toStep(3);

      expect(text('[data-testid=scope-card]')).toContain('kg CO₂ por combustión en el vehículo (TTW)');
      expect(['significance', 'tolOk', 'tolRisk', 'minCoverage', 'bauGrowth'].map((k) => q<HTMLInputElement>(`[data-testid=rule-${k}]`)!.value)).toEqual(['5', '2', '10', '50', '']);
      expect(text('#wz-rule-tolOk-help')).toContain('Por defecto: 2 %');
      expect(text('[data-testid=tolerance-example]')).toContain('2 % son 20 t CO₂');
      expect(q('[data-testid=reset-tolOk]')).toBeNull();
    });

    it('«en riesgo» no puede ser menor que «vas al ritmo»; cambiar una regla ofrece restablecerla', async () => {
      await open();
      await toStep(3);
      await type('[data-testid=rule-tolOk]', '12');

      expect(text('[data-testid=error-tolRisk]')).toContain('menor que la de «vas al ritmo»');
      expect(q('[data-testid=zone]')).toBeNull();
      await press('[data-testid=wizard-next]');
      expect(text('[data-testid=step-count]')).toBe('Paso 3 de 4');

      await press('[data-testid=reset-tolOk]');
      expect(q<HTMLInputElement>('[data-testid=rule-tolOk]')!.value).toBe('2');
      expect(q('[data-testid=error-tolRisk]')).toBeNull();
      expect(q('[data-testid=zone]')).not.toBeNull();
    });

    it('un porcentaje inválido en una regla se marca y no deja avanzar', async () => {
      await open();
      await toStep(3);
      await type('[data-testid=rule-minCoverage]', '150');
      await press('[data-testid=wizard-next]');

      expect(text('[data-testid=error-minCoverage]')).toContain('entre 0 y 100');
      expect(text('[data-testid=step-count]')).toBe('Paso 3 de 4');
    });
  });

  describe('paso 4 · Revisar y crear', () => {
    it('resume la base, el objetivo, cómo llegas y las reglas, y explica qué congela la activación', async () => {
      await open();
      await toStep(4);

      expect(text('[data-testid=plan-name]')).toBe('');
      expect(q<HTMLInputElement>('[data-testid=plan-name]')!.value).toBe('Plan de reducción 2025–2030');
      expect(text('[data-testid=sum-base]')).toContain('2025 · 1.000 t CO₂');
      expect(text('[data-testid=sum-target]')).toContain('Absoluto · −21 % en 2030');
      expect(text('[data-testid=sum-target]')).toContain('≈ 4,2 %/año');
      expect(text('[data-testid=sum-route]')).toBe('Tu propio porcentaje, en línea recta');
      expect(text('[data-testid=sum-rules]')).toBe('Valores por defecto');
      expect(text('[data-testid=freeze-card]')).toContain('Congelamos tu línea base 2025: 1.000 t CO₂, versión 1');
      expect(text('[data-testid=note-reference-only]')).toContain('no se verán en el seguimiento');
    });

    it('con permiso de aprobar ofrece «Crear y activar» y «Crear borrador»; solo gestionar, solo borrador', async () => {
      await open();
      await toStep(4);
      expect(q('[data-testid=wizard-create-activate]')).not.toBeNull();
      expect(q('[data-testid=wizard-create-draft]')).not.toBeNull();
      expect(text('[data-testid=mode-note]')).toContain('activarlo ahora');
      dialog().close();

      TestBed.resetTestingModule();
      await open({ roles: ['ORG_ANALYST'] });
      await toStep(4);
      expect(q('[data-testid=wizard-create-activate]')).toBeNull();
      expect(text('[data-testid=mode-note]')).toContain('Un administrador de tu empresa podrá activarlo');
    });

    it('con otro plan ya activo, solo borrador y lo explica', async () => {
      create();
      TestBed.inject(ReductionPlanFacade).plans.replace([{ id: 'x', name: 'Otro', status: 'ACTIVE', targetKind: 'ABSOLUTE', pathwayKind: 'LINEAR', baselineYear: 2024, targetYear: 2029, targetReductionPct: 20, progressStatus: null, rowVersion: 1, updatedAt: '' }]);
      launcher.request(2025);
      await settle();
      http.expectOne(`${REDUCTION_CATALOG_URL}/levers`).flush(ok([]));
      http.expectOne(`${REDUCTION_CATALOG_URL}/pathway-references`).flush(ok(REFS));
      previewReq().flush(ok(PREVIEW));
      await settle();
      await toStep(4);

      expect(q('[data-testid=wizard-create-activate]')).toBeNull();
      expect(text('[data-testid=mode-note]')).toContain('Ya tienes un plan activo');
    });

    it('el nombre es obligatorio', async () => {
      await open();
      await toStep(4);
      await type('[data-testid=plan-name]', '  ');
      await press('[data-testid=wizard-create-draft]');

      expect(text('[data-testid=error-name]')).toContain('nombre');
      http.expectNone((r) => r.method === 'POST');
    });

    it('«Crear borrador» envía solo lo esencial (las reglas por defecto no viajan) y muestra el momento de éxito', async () => {
      await open();
      await toStep(4);
      await type('[data-testid=plan-name]', 'Plan 2030');
      await press('[data-testid=wizard-create-draft]');

      const post = http.expectOne((r) => r.method === 'POST' && r.url === `${REDUCTION_URL}/plans`);

      expect(post.request.body).toEqual({ name: 'Plan 2030', baseline_year: 2025, target_kind: 'ABSOLUTE', pathway_kind: 'LINEAR', target_year: 2030, target_reduction_pct: 21 });
      expect(q('[data-testid=wizard-busy]')).not.toBeNull();
      post.flush(ok(planDto({ status: 'DRAFT' })));
      await settle();
      await flushReads('DRAFT');

      expect(q('[data-testid=wizard-done]')).not.toBeNull();
      expect(text('#wz-done-title')).toBe('Tu plan quedó como borrador');
      expect(text('[data-testid=done-figures]')).toContain('Plan 2030 · 2025 → 2030');
      expect(el().ownerDocument.activeElement).toBe(q('[data-testid=wizard-panel]'));
      expect(TestBed.inject(ReductionPlanFacade).planId()).toBe(PLAN_ID);

      await press('[data-testid=wizard-finish]');
      expect(launcher.current()).toBeNull();
      expect(dialog().open).toBeFalse();
    });

    it('adoptar una plantilla envía la plantilla y no el porcentaje', async () => {
      await open();
      await press('[data-testid=wizard-next]');
      await press('[data-testid=template][data-code=SBTI_15C]');
      await press('[data-testid=wizard-next]');
      await press('[data-testid=wizard-next]');
      expect(text('[data-testid=sum-route]')).toBe('SBTi 1,5 °C');
      await press('[data-testid=wizard-create-draft]');

      expect(http.expectOne((r) => r.method === 'POST').request.body).toEqual(jasmine.objectContaining({ pathway_reference_id: 'pw-1' }));
    });

    it('«Crear y activar» pide confirmar que se congela la línea base, crea y luego activa', async () => {
      await open();
      await toStep(4);
      click('[data-testid=wizard-create-activate]');
      await settle();

      expect(confirm().pending()?.message).toContain('se congela tu línea base 2025');
      http.expectNone((r) => r.method === 'POST');
      confirm().pending()!.resolve(true);
      await settle();

      http.expectOne((r) => r.method === 'POST' && r.url === `${REDUCTION_URL}/plans`).flush(ok(planDto({ status: 'DRAFT' })));
      await settle();
      expect(q('[data-testid=wizard-busy]')?.textContent).toContain('Activando');
      http.expectOne((r) => r.method === 'POST' && r.url === `${PLAN_URL}/activate`).flush(ok(planDto({ status: 'ACTIVE' })));
      await settle();
      await flushReads('ACTIVE');

      expect(text('#wz-done-title')).toBe('Tu plan quedó activo');
      expect(text('.done')).toContain('Tu línea base quedó congelada');
    });

    it('si no confirmas la activación no se envía nada', async () => {
      await open();
      await toStep(4);
      click('[data-testid=wizard-create-activate]');
      await settle();
      confirm().pending()!.resolve(false);
      await settle();

      http.expectNone((r) => r.method === 'POST');
      expect(q('[data-testid=step-review]')).not.toBeNull();
    });

    it('si el servidor avisa que la meta es muy exigente, el momento de éxito lo dice', async () => {
      await open();
      await toStep(4);
      await press('[data-testid=wizard-create-draft]');
      http.expectOne((r) => r.method === 'POST').flush(ok(planDto({ status: 'DRAFT' })));
      await settle();
      await flushReads('DRAFT', { warnings: ['VERY_DEMANDING'] });

      expect(text('[data-testid=done-warning]')).toContain('esfuerzo por año mayor al habitual');
    });
  });

  describe('errores del servidor', () => {
    const rejectCreate = async (code: string, message = 'x', status = 422): Promise<void> => {
      await press('[data-testid=wizard-create-draft]');
      http.expectOne((r) => r.method === 'POST').flush({ error: { code, message } }, { status, statusText: 'Error' });
      await settle();
    };

    it('INVALID_TARGET vuelve al paso del campo y lo explica ahí', async () => {
      await open();
      await toStep(4);
      // El servidor rechaza algo que el formulario no vio: el año meta cambió bajo sus pies.
      TestBed.inject(ReductionPlanFacade);
      await rejectCreate('INVALID_TARGET');

      expect(text('[data-testid=wizard-busy]')).toBe('');
      expect(q('[data-testid=create-error]')?.textContent).toContain('Tu meta no es válida');
      expect(text('[data-testid=step-count]')).toBe('Paso 4 de 4');
      expect(q<HTMLButtonElement>('[data-testid=wizard-create-draft]')!.disabled).toBeFalse();
      expect(q('[data-testid=wizard-done]')).toBeNull();
    });

    it('BASELINE_YEAR_NOT_CLOSED devuelve al paso 1 con el mensaje en el año', async () => {
      await open();
      await toStep(4);
      await rejectCreate('BASELINE_YEAR_NOT_CLOSED');

      expect(text('[data-testid=step-count]')).toBe('Paso 1 de 4');
      expect(text('[data-testid=error-baselineYear]')).toContain('aún no termina');
      expect(q('[data-year="2025"]')).not.toBeNull();
    });

    it('REFERENCE_NOT_VERIFIED devuelve al paso 2 con el mensaje en la plantilla; al cambiarla el error se limpia', async () => {
      await open();
      await press('[data-testid=wizard-next]');
      await press('[data-testid=template][data-code=SBTI_15C]');
      await press('[data-testid=wizard-next]');
      await press('[data-testid=wizard-next]');
      await rejectCreate('REFERENCE_NOT_VERIFIED');

      expect(text('[data-testid=step-count]')).toBe('Paso 2 de 4');
      expect(text('[data-testid=error-template]')).toContain('ya no está disponible');
      await press('[data-testid=template][data-code=SBTI_S3]');
      expect(q('[data-testid=error-template]')).toBeNull();
    });

    it('un error de red queda como mensaje general y se puede reintentar', async () => {
      await open();
      await toStep(4);
      await press('[data-testid=wizard-create-draft]');
      http.expectOne((r) => r.method === 'POST').error(new ProgressEvent('error'), { status: 0 });
      await settle();

      expect(q('[data-testid=create-error]')).not.toBeNull();
      expect(q<HTMLButtonElement>('[data-testid=wizard-create-draft]')!.disabled).toBeFalse();
    });

    it('si la activación falla, el borrador ya está creado: no se vuelve a crear y se ofrece reintentar', async () => {
      await open();
      await toStep(4);
      click('[data-testid=wizard-create-activate]');
      await settle();
      confirm().pending()!.resolve(true);
      await settle();
      http.expectOne((r) => r.method === 'POST' && r.url === `${REDUCTION_URL}/plans`).flush(ok(planDto({ status: 'DRAFT' })));
      await settle();
      await flushReads('DRAFT');
      http.expectOne((r) => r.method === 'POST' && r.url === `${PLAN_URL}/activate`).flush({ error: { code: 'PLAN_ALREADY_ACTIVE', message: 'x' } }, { status: 422, statusText: 'Error' });
      await settle();

      expect(q('[data-testid=create-error]')?.textContent).toContain('Tu plan quedó como borrador');
      expect(q('[data-testid=wizard-create-draft]')).toBeNull();
      expect(q('[data-testid=wizard-back]')).toBeNull();
      expect(text('[data-testid=mode-note]')).toContain('Ya tienes un plan activo');

      await press('[data-testid=wizard-retry-activate]');
      http.expectOne((r) => r.method === 'POST' && r.url === `${PLAN_URL}/activate`).flush(ok(planDto({ status: 'ACTIVE' })));
      await settle();
      await flushReads('ACTIVE');
      expect(text('#wz-done-title')).toBe('Tu plan quedó activo');
    });
  });

  describe('cerrar, teclado y foco', () => {
    it('sin cambios, Esc cierra sin preguntar', async () => {
      await open();
      dialog().dispatchEvent(new Event('cancel', { cancelable: true }));
      await settle();

      expect(confirm().pending()).toBeNull();
      expect(launcher.current()).toBeNull();
      expect(dialog().open).toBeFalse();
    });

    it('con cambios, Esc pide confirmar el descarte; «Seguir editando» conserva todo y «Descartar» cierra', async () => {
      await open();
      await toStep(2);
      await type('[data-testid=pct-input]', '15');
      const cancel = new Event('cancel', { cancelable: true });

      dialog().dispatchEvent(cancel);
      await settle();
      expect(cancel.defaultPrevented).toBeTrue();
      expect(confirm().pending()).toEqual(jasmine.objectContaining({ title: 'Descartar el plan', cancelLabel: 'Seguir editando', danger: true }));

      confirm().pending()!.resolve(false);
      await settle();
      expect(dialog().open).toBeTrue();
      expect(q<HTMLInputElement>('[data-testid=pct-input]')!.value).toBe('15');

      click('[data-testid=wizard-close]');
      await settle();
      confirm().pending()!.resolve(true);
      await settle();
      expect(launcher.current()).toBeNull();
      expect(dialog().open).toBeFalse();
    });

    it('al reabrirlo parte de cero', async () => {
      await open();
      await toStep(2);
      await type('[data-testid=pct-input]', '15');
      click('[data-testid=wizard-cancel]');
      await settle();
      confirm().pending()!.resolve(true);
      await settle();

      launcher.request(2025);
      await settle();
      http.match((r) => r.url.startsWith(REDUCTION_CATALOG_URL)).forEach((r) => r.flush(ok([])));
      previewReq().flush(ok(PREVIEW));
      await settle();

      expect(text('[data-testid=step-count]')).toBe('Paso 1 de 4');
    });

    it('el foco queda dentro del diálogo y pasa al panel en cada paso; el avance se anuncia', async () => {
      await open();
      const doc = el().ownerDocument;

      expect(dialog().contains(doc.activeElement)).toBeTrue();
      await press('[data-testid=wizard-next]');

      expect(doc.activeElement).toBe(q('[data-testid=wizard-panel]'));
      expect(text('[data-testid=step-announce]')).toBe('Paso 2 de 4: Objetivo');
      expect(q('[data-testid=wizard-panel]')?.getAttribute('aria-labelledby')).toBe('wz-step-title');
      await press('[data-testid=wizard-back]');
      expect(doc.activeElement).toBe(q('[data-testid=wizard-panel]'));
      expect(text('[data-testid=step-announce]')).toBe('Paso 1 de 4: Base');
    });

    it('el indicador de progreso marca el paso actual y los hechos, y deja volver a los ya alcanzados', async () => {
      await open();
      await toStep(3);

      expect(q('[data-testid=stepper-rules]')?.getAttribute('aria-current')).toBe('step');
      expect(q('[data-testid=stepper-base]')?.getAttribute('data-done')).toBe('true');
      expect(q('[data-testid=stepper-review]')?.getAttribute('aria-disabled')).toBe('true');

      await press('[data-testid=stepper-target]');
      expect(text('[data-testid=step-count]')).toBe('Paso 2 de 4');
      await press('[data-testid=stepper-review]');
      expect(text('[data-testid=step-count]')).toBe('Paso 2 de 4');
    });

    it('atrás y siguiente conservan lo escrito', async () => {
      await open();
      await toStep(3);
      await type('[data-testid=rule-tolOk]', '3');
      await press('[data-testid=wizard-back]');
      expect(q<HTMLInputElement>('[data-testid=pct-input]')!.value).toBe('21');
      await press('[data-testid=wizard-next]');
      expect(q<HTMLInputElement>('[data-testid=rule-tolOk]')!.value).toBe('3');
    });

    it('Intro avanza desde un campo de texto, pero no crea el plan', async () => {
      await open();
      await press('[data-testid=wizard-next]');
      const input = q<HTMLInputElement>('[data-testid=pct-input]')!;

      input.value = '21';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      await settle();
      expect(text('[data-testid=step-count]')).toBe('Paso 3 de 4');

      await press('[data-testid=wizard-next]');
      q<HTMLInputElement>('[data-testid=plan-name]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      await settle();
      http.expectNone((r) => r.method === 'POST');
    });

    it('un enlace del asistente (Ir a Vehículos) lo cierra sin preguntar', async () => {
      await open();
      await press('[data-testid=wizard-next]');
      await type('[data-testid=pct-input]', '10');
      await press('[data-testid=stepper-base]');
      const link = q<HTMLAnchorElement>('[data-testid=note-reference-only] a')!;

      link.addEventListener('click', (e) => e.preventDefault());
      link.click();
      await settle();

      expect(confirm().pending()).toBeNull();
      expect(launcher.current()).toBeNull();
    });
  });

  describe('cabe en la ventana, sin scroll', () => {
    const SIZES: readonly (readonly [number, number, 'compact' | 'normal' | 'tall'])[] = [
      [650, 1280, 'compact'],
      [700, 1280, 'normal'],
      [800, 1280, 'normal'],
      [1000, 1280, 'tall'],
      [1200, 1280, 'tall'],
    ];

    async function measure(): Promise<void> {
      await new Promise((resolve) => setTimeout(resolve, 80));
      await settle();
    }

    function fits(label: string): void {
      const panel = q('[data-testid=wizard-panel]')!;
      const step = panel.firstElementChild as HTMLElement;

      expect(panel.scrollHeight).withContext(`${label}: panel`).toBeLessThanOrEqual(panel.clientHeight + 1);
      expect(step.scrollHeight).withContext(`${label}: paso`).toBeLessThanOrEqual(step.clientHeight + 1);
      for (const node of Array.from(step.querySelectorAll<HTMLElement>('.col'))) expect(node.scrollHeight).withContext(`${label}: columna`).toBeLessThanOrEqual(node.clientHeight + 1);
    }

    for (const [height, width, tier] of SIZES) {
      it(`a ${height} px de alto (${tier}) el diálogo cabe en la ventana y ningún paso necesita scroll`, async () => {
        await open();
        viewport.set(width, height);
        await measure();

        const box = dialog().getBoundingClientRect();

        expect(dialog().dataset['tier']).toBe(tier);
        expect(box.height).toBeLessThanOrEqual(height - 24);
        expect(box.width).toBeLessThanOrEqual(width - 32);

        fits('paso 1');
        await toStep(2);
        await measure();
        await type('[data-testid=pct-input]', '21');
        await measure();
        fits('paso 2');
        await press('[data-testid=path-custom]');
        await type('[data-testid=ms-final]', '800');
        for (let i = 0; i < 4; i++) await press('[data-testid=ms-add]');
        await measure();
        fits('paso 2 por hitos');
        await press('[data-testid=path-linear]');
        await press('[data-testid=wizard-next]');
        await measure();
        fits('paso 3');
        await press('[data-testid=wizard-next]');
        await measure();
        fits('paso 4');
        expect(q('[data-testid=wizard-create-activate]')).not.toBeNull();
        expect(dialog().getBoundingClientRect().height).toBeLessThanOrEqual(height - 24);
      });
    }

    it('las ventanas altas suman contenido real (composición, tabla de años, trayectoria en el resumen); las bajas no', async () => {
      await open();
      viewport.set(1280, 1000);
      await measure();
      expect(q('[data-testid=composition]')).not.toBeNull();
      await toStep(2);
      await type('[data-testid=pct-input]', '21');
      expect(q('[data-testid=years-table]')?.querySelectorAll('tbody tr').length).toBe(5);
      await press('[data-testid=wizard-next]');
      await press('[data-testid=wizard-next]');
      expect(q('[data-testid=step-review] app-pathway-chart')).not.toBeNull();
      await press('[data-testid=stepper-base]');
      viewport.set(1280, 700);
      await measure();
      expect(q('[data-testid=composition]')).toBeNull();
    });

    it('sin una medida válida usa la ventana (innerHeight) o 1280×800', async () => {
      await open();
      viewport.set(NaN, 'x');
      expect(viewport.viewport()).toEqual({ width: 1280, height: 800 });
      const height = Object.getOwnPropertyDescriptor(window, 'innerHeight');
      const width = Object.getOwnPropertyDescriptor(window, 'innerWidth');

      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 777 });
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1111 });
      try {
        viewport.measure();
        expect(viewport.viewport()).toEqual({ width: 1111, height: 777 });
      } finally {
        if (height) Object.defineProperty(window, 'innerHeight', height);
        if (width) Object.defineProperty(window, 'innerWidth', width);
      }
    });
  });
});

describe('ReductionWizardComponent montado en el módulo', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<ReductionComponent>;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(s: string): T | null => el().querySelector<T>(s);
  async function settle(): Promise<void> {
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
  }
  const reply = (url: string, body: unknown): void => http.expectOne((r) => r.url === url).flush(ok(body));

  async function mount(roles: string[], status: 'EMPTY' | 'DRAFT' | 'ACTIVE'): Promise<void> {
    TestBed.configureTestingModule({ imports: [ReductionComponent], providers: [...provideTestApp(), { provide: REDUCED_MOTION, useValue: () => true }] });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles)] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ReductionComponent);
    fixture.detectChanges();
    await settle();
    reply(`${REDUCTION_URL}/plans`, status === 'EMPTY' ? [] : [planSummaryDto({ status })]);
    if (status === 'EMPTY') {
      await settle();
      http.expectOne((r) => r.url === `${REDUCTION_URL}/baseline-preview`).flush(ok(PREVIEW));
    } else {
      reply(PLAN_URL, planDto({ status }));
      if (status === 'ACTIVE') reply(`${PLAN_URL}/baseline/versions`, baselineVersionsDto());
      reply(`${PLAN_URL}/initiatives`, []);
      await settle();
      if (status === 'ACTIVE') {
        reply(`${PLAN_URL}/pathway`, pathwayDto());
        reply(`${PLAN_URL}/progress`, progressDto());
      }
    }
    await settle();
  }

  afterEach(() => {
    http?.match(() => true);
    const d = q<HTMLDialogElement>('dialog');

    if (d?.open) d.close();
  });

  it('«Crear mi plan» del estado vacío abre el asistente (montado una sola vez en el contenedor) con el año sugerido', async () => {
    await mount(['ORG_ADMIN'], 'EMPTY');

    expect(el().querySelectorAll('app-reduction-wizard').length).toBe(1);
    expect(q<HTMLDialogElement>('dialog')!.open).toBeFalse();
    q('[data-testid=create-plan]')!.click();
    await settle();

    expect(q<HTMLDialogElement>('dialog')!.open).toBeTrue();
    expect(TestBed.inject(PlanWizardLauncher).current()).toEqual({ baselineYear: 2025 });
    http.expectOne(`${REDUCTION_CATALOG_URL}/pathway-references`).flush(ok(REFS));
    http.expectOne(`${REDUCTION_CATALOG_URL}/levers`).flush(ok([]));
    expect(http.expectOne((r) => r.url === `${REDUCTION_URL}/baseline-preview`).request.params.get('year')).toBe('2025');
  });

  it('con un borrador en pantalla, quien gestiona ve «Nuevo plan» y abre el asistente sin año propuesto', async () => {
    await mount(['ORG_ANALYST'], 'DRAFT');

    q('[data-testid=new-plan]')!.click();
    await settle();

    expect(TestBed.inject(PlanWizardLauncher).current()).toEqual({ baselineYear: null });
    expect(q<HTMLDialogElement>('dialog')!.open).toBeTrue();
  });

  it('«Nuevo plan» no aparece con un plan activo ni para quien solo puede ver', async () => {
    await mount(['ORG_ADMIN'], 'ACTIVE');
    expect(q('[data-testid=new-plan]')).toBeNull();
  });

  it('un visor con borrador no ve «Nuevo plan»', async () => {
    await mount(['ORG_VIEWER'], 'DRAFT');
    expect(q('[data-testid=new-plan]')).toBeNull();
  });
});
