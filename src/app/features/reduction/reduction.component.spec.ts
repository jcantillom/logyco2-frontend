import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { provideTestApp, signInAs } from '../../../testing/providers';
import {
  PLAN_URL,
  REDUCTION_URL,
  baselineFiguresDto,
  baselinePreviewDto,
  baselineVersionsDto,
  initiativeDto,
  pathwayDto,
  planDto,
  planSummaryDto,
  progressDto,
} from '../../../testing/reduction';
import { SessionStore } from '../../core/auth/session.store';
import { ConfirmService } from '../../core/notifications/confirm.service';
import { PlanDto, PathwayDto, ProgressDto } from '../../infrastructure/dto/reduction.dto';
import { REDUCED_MOTION } from '../reports/reports-motion';
import { ReductionComponent } from './reduction.component';
import { REDUCTION_TABS } from './reduction.tabs';
import { PlanWizardLauncher } from './reduction.wizard';

/** Una lista llega paginada (`meta.pagination`); aquí, siempre en una sola página. */
const ok = (data: unknown): { data: unknown; meta: object } => ({
  data,
  meta: Array.isArray(data) ? { pagination: { page: 1, page_size: 100, total: data.length, total_pages: 1, has_next: false, has_previous: false } } : {},
});
const ANNUAL: PathwayDto = pathwayDto({
  points: [
    { period: '2025', baseline: '1000000', target: '1000000', plan: '1000000', real: '1000000' },
    { period: '2026', baseline: '1000000', target: '958000', plan: '955000', real: null },
    { period: '2027', baseline: '1000000', target: '916000', plan: '910000', real: null },
    { period: '2030', baseline: '1000000', target: '790000', plan: '800000', real: null },
  ],
});
const MONTHLY: PathwayDto = pathwayDto({
  granularity: 'month',
  points: Array.from({ length: 12 }, (_, i) => ({ period: `2026-${String(i + 1).padStart(2, '0')}`, baseline: '83333', target: '80000', plan: '79000', real: i < 10 ? '81000' : null })),
});
const STATUSES: readonly (readonly [ProgressDto['status'], string, string | null])[] = [
  ['AHEAD', 'Adelantado', '-6.5'],
  ['ON_TRACK', 'Vas al ritmo', '1.2'],
  ['AT_RISK', 'En riesgo', '6.0'],
  ['OFF_TRACK', 'Fuera de ritmo', '14.0'],
  ['INSUFFICIENT_DATA', 'Faltan datos', null],
];

describe('ReductionComponent (módulo Plan de reducción)', () => {
  let fixture: ComponentFixture<ReductionComponent>;
  let http: HttpTestingController;
  let wizard: PlanWizardLauncher;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(s: string): T | null => el().querySelector<T>(s);
  const all = (s: string): HTMLElement[] => Array.from(el().querySelectorAll<HTMLElement>(s));
  const text = (s: string): string => (q(s)?.textContent ?? '').replace(/\s+/g, ' ').trim();

  async function settle(): Promise<void> {
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
  }
  const reply = (url: string, body: unknown): void => http.expectOne((r) => r.url === url).flush(ok(body));
  const fail = (url: string, status = 500): void => http.expectOne((r) => r.url === url).flush({ error: { code: 'X', message: 'x' } }, { status, statusText: 'Error' });

  function create(roles: string[] = ['ORG_ADMIN']): void {
    TestBed.configureTestingModule({ imports: [ReductionComponent], providers: [...provideTestApp(), { provide: REDUCED_MOTION, useValue: () => true }] });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, roles)] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    wizard = TestBed.inject(PlanWizardLauncher);
    fixture = TestBed.createComponent(ReductionComponent);
    fixture.detectChanges();
  }

  /** Abre con un plan en pantalla; el Resumen pide trayectoria anual y seguimiento (solo si el plan está activo). */
  async function open(options: { plan?: PlanDto; progress?: ProgressDto; pathway?: PathwayDto; initiatives?: unknown[]; roles?: string[] } = {}): Promise<void> {
    const plan = options.plan ?? planDto();

    create(options.roles);
    await settle();
    reply(`${REDUCTION_URL}/plans`, [planSummaryDto({ status: plan.status })]);
    reply(PLAN_URL, plan);
    if (plan.baseline) reply(`${PLAN_URL}/baseline/versions`, baselineVersionsDto());
    reply(`${PLAN_URL}/initiatives`, options.initiatives ?? [initiativeDto()]);
    await settle();
    if (plan.status === 'ACTIVE') {
      reply(`${PLAN_URL}/pathway`, options.pathway ?? ANNUAL);
      reply(`${PLAN_URL}/progress`, options.progress ?? progressDto());
      await settle();
    }
  }

  afterEach(() => {
    http?.match(() => true);
    frame?.remove();
  });

  /** Zona de contenido del shell: la ventana menos el menú superior y los márgenes (706 px a 800). */
  const usable = (innerHeight: number): number => innerHeight - 94;
  let frame: HTMLElement;

  /** Imita el `main` del shell (scroll propio, columna flex): el módulo se mide relativo a este marco y no a la ventana. */
  async function mount(height: number, width: number): Promise<void> {
    frame = document.createElement('main');
    frame.style.cssText = `position: fixed; left: 0; top: 0; box-sizing: border-box; width: ${width}px; height: ${height}px; padding-bottom: 16px; overflow-y: auto; display: flex; flex-direction: column;`;
    document.body.appendChild(frame);
    frame.appendChild(el());
    await new Promise((resolve) => setTimeout(resolve, 60));
    await settle();
  }
  afterEach(() => frame?.remove());

  describe('carga, error y permisos', () => {
    it('mientras llega el listado muestra el esqueleto y pide los planes de su empresa', async () => {
      create();
      await settle();

      expect(q('[data-testid="section-loading"]')).not.toBeNull();
      http.expectOne((r) => r.url === `${REDUCTION_URL}/plans`);
    });

    it('si el listado falla muestra el error y «Reintentar» lo vuelve a pedir', async () => {
      create();
      await settle();
      fail(`${REDUCTION_URL}/plans`);
      await settle();

      expect(text('[data-testid="section-error"]')).toContain('Ocurrió un error inesperado');
      q('[data-testid="section-retry"]')!.click();
      await settle();
      http.expectOne((r) => r.url === `${REDUCTION_URL}/plans`);
    });

    it('sin el permiso reduction_plans:read no pide nada (el guard de la ruta ya lo impide; el facade también)', async () => {
      create(['GUILD_VIEWER']);
      await settle();

      expect(http.match(() => true)).toEqual([]);
    });

    it('un ORG_VIEWER ve el plan pero no puede activar un borrador', async () => {
      await open({ plan: planDto({ status: 'DRAFT', activated_at: null, progress_status: null }), roles: ['ORG_VIEWER'] });

      expect(q('[data-testid="draft-card"]')).not.toBeNull();
      expect(q('[data-testid="activate"]')).toBeNull();
      expect(text('[data-testid="draft-approver"]')).toContain('Un administrador');
    });
  });

  describe('estado vacío (sin plan)', () => {
    async function openEmpty(roles: string[] = ['ORG_ADMIN'], preview = baselinePreviewDto()): Promise<void> {
      create(roles);
      await settle();
      reply(`${REDUCTION_URL}/plans`, []);
      await settle();
      reply(`${REDUCTION_URL}/baseline-preview`, preview);
      await settle();
    }

    it('parte de la huella real del año sugerido: toneladas, cobertura y el alcance de la medición', async () => {
      await openEmpty();

      expect(text('#rd-empty')).toBe('Tu 2025 emitió 1.000 t CO₂');
      expect(text('[data-testid="empty-lead"]')).toBe('Eso es el 95,9 % de tus viajes calculados. Define hasta dónde quieres llegar y cómo.');
      expect(text('[data-testid="scope"]')).toContain('kg CO₂ por combustión en el vehículo (TTW)');
      expect(all('ol[aria-label="Cómo funciona"] li').map((li) => li.querySelector('b')!.textContent)).toEqual(['Línea base', 'Meta', 'Iniciativas']);
    });

    it('es honesto con el dato: avisa que todo el rendimiento es de referencia (con atajo a Vehículos) y de los viajes por completar', async () => {
      await openEmpty();

      expect(text('[data-testid="note-reference-only"]')).toContain('El 100 % de tus viajes usa rendimiento de referencia');
      expect(q('[data-testid="note-reference-only"] a')!.getAttribute('href')).toBe('/vehiculos');
      expect(text('[data-testid="note-coverage"]')).toContain('faltan 21 por completar');
    });

    it('«Crear mi plan» pide el asistente con el año base sugerido', async () => {
      await openEmpty();

      expect(wizard.current()).toBeNull();
      q('[data-testid="create-plan"]')!.click();
      expect(wizard.current()).toEqual({ baselineYear: 2025 });
    });

    it('quien solo puede ver no tiene el botón y se le dice a quién pedirlo', async () => {
      await openEmpty(['ORG_VIEWER']);

      expect(q('[data-testid="create-plan"]')).toBeNull();
      expect(text('[data-testid="no-manage"]')).toContain('administrador o analista');
    });

    it('sin viajes calculados invita a cargarlos y no inventa cifras', async () => {
      await openEmpty(['ORG_ADMIN'], baselinePreviewDto({ suggested_year: null, available_years: [], baseline: baselineFiguresDto({ kg_co2: 0, t_co2: 0, trips: 0, coverage_pct: null, pending_trips: 0 }) }));

      expect(text('#rd-empty')).toBe('Aún no tienes un plan de reducción');
      expect(q('[data-testid="to-uploads"]')!.getAttribute('href')).toBe('/cargas');
      expect(text('[data-testid="empty-lead"]')).toContain('Carga tus viajes');
      expect(q('[data-testid="note-reference-only"]')).toBeNull();
    });

    it('si la huella no carga lo dice y sigue ofreciendo crear el plan; «Reintentar» la vuelve a pedir', async () => {
      create();
      await settle();
      reply(`${REDUCTION_URL}/plans`, []);
      await settle();
      fail(`${REDUCTION_URL}/baseline-preview`);
      await settle();

      expect(text('[data-testid="preview-error"]')).toContain('No pudimos leer tu huella');
      expect(q('[data-testid="create-plan"]')).not.toBeNull();
      q('[data-testid="preview-retry"]')!.click();
      await settle();
      http.expectOne((r) => r.url === `${REDUCTION_URL}/baseline-preview`);
    });
  });

  describe('Resumen', () => {
    it('encabezado: nombre del plan, objetivo, años y estado del plan con el estado de avance', async () => {
      await open();

      expect(text('app-page-hero')).toContain('Plan 2025-2030 · Absoluto −21 % · 2025 → 2030');
      expect(text('[data-testid="plan-status"]')).toBe('Activo');
      expect(text('[data-testid="plan-chips"] app-progress-status')).toContain('Vas al ritmo');
    });

    it('cifras clave: línea base y meta del plan, real y esperado a la fecha, brecha; todo en t CO₂ con es-CO', async () => {
      await open();
      const tiles = all('app-reduction-kpi').map((k) => ({ label: k.querySelector('.label')!.textContent!.trim(), value: k.querySelector('[data-testid="kpi-value"]')!.textContent!.replace(/\s+/g, ' ').trim(), caption: k.querySelector('.cap')!.textContent!.trim() }));

      expect(tiles.map((t) => t.label)).toEqual(['Línea base 2025', 'Meta 2030', 'Real 2026 ene–oct', 'Esperado a la fecha', 'Brecha']);
      expect(tiles[0].value).toContain('1.000');
      expect(tiles[0].value).toContain('t CO₂');
      expect(tiles[0].caption).toContain('Versión 1');
      expect(tiles[1].value).toContain('790');
      expect(tiles[1].caption).toBe('−21 % · 4,2 %/año');
      expect(tiles[2].value).toContain('810');
      expect(tiles[3].value).toContain('800');
      expect(tiles[4].value).toContain('+1,2 %');
    });

    it('la proyección al cierre y la confianza salen del servidor, con su motivo', async () => {
      await open();

      expect(text('[data-testid="projection"]')).toBe('972 t CO₂');
      expect(text('[data-testid="confidence"]')).toBe('Baja');
      expect(text('[data-testid="confidence-reason"]')).toBe('100 % de viajes con rendimiento de referencia.');
    });

    for (const [status, label, gap] of STATUSES) {
      it(`estado ${status}: el anillo y la ficha dicen «${label}» con texto y forma, no solo color`, async () => {
        await open({
          plan: planDto({ progress_status: status }),
          progress: progressDto(status === 'INSUFFICIENT_DATA'
            ? { status, status_label: label, gap_pct: null, expected_ytd_kg: null, actual_ytd_kg: null, projection_year_end_kg: null, complete_months: 0, months: [] }
            : { status, status_label: label, gap_pct: gap }),
        });
        const chip = q('[data-testid="status-card"] app-progress-status .chip')!;

        expect(chip.textContent).toContain(label);
        expect(chip.getAttribute('data-status')).toBe(status);
        expect(chip.querySelector('svg')).not.toBeNull();
        expect(q('[data-testid="status-card"] [role="img"]')!.getAttribute('aria-label')).toContain(`estado: ${label}`);
        expect(text('[data-testid="plan-chips"] app-progress-status')).toContain(label);

        const values = all('app-reduction-kpi [data-testid="kpi-value"]').map((n) => n.textContent!.replace(/\s+/g, ' ').trim());

        if (status === 'INSUFFICIENT_DATA') {
          expect(values.slice(2)).toEqual(['Sin dato', 'Sin dato', 'Sin dato']);
          expect(text('[data-testid="projection"]')).toBe('Sin dato');
          expect(text('app-reduction-kpi:nth-child(3) .cap')).toBe('Aún no hay un mes completo');
        } else {
          expect(values[4]).toContain(gap!.startsWith('-') ? '−6,5 %' : '+');
        }
      });
    }

    it('próximos pasos: el próximo hito de la meta y las alertas (deriva de la línea base, aviso del servidor con atajo, iniciativas sin responsable)', async () => {
      await open({ initiatives: [initiativeDto({ owner_label: null, owner_user_id: null })] });
      await mount(usable(1000), 988);

      expect(text('[data-testid="next-milestone"]')).toBe('Próximo hito: 2027 · meta de 916 t CO₂.');
      expect(text('[data-testid="note-drift"]')).toContain('Tu línea base cambió 6,2 %');
      expect(text('[data-testid="note-w-EFFICIENCY_BLIND_SPOT"]')).toContain('Tu rendimiento es de referencia.');
      expect(q('[data-testid="note-w-EFFICIENCY_BLIND_SPOT"] a')!.getAttribute('href')).toBe('/vehiculos');
      expect(text('[data-testid="note-owner"]')).toBe('Aviso: 1 iniciativa sin responsable.');
      expect(q('[data-testid="notes-more"]')).toBeNull();
    });

    it('en una ventana baja muestra un solo aviso (el más importante) y dice cuántos quedan', async () => {
      await open({ initiatives: [initiativeDto({ owner_label: null, owner_user_id: null })] });
      await mount(usable(700), 988);

      expect(all('[data-testid^="note-"]').map((n) => n.dataset['testid'])).toEqual(['note-drift']);
      expect(text('[data-testid="notes-more"]')).toBe('Hay 2 avisos más.');
    });

    it('la trayectoria anual se dibuja con la meta, el real, el plan y «Hoy» de la fecha de corte; el gráfico tiene nombre y tabla alternativa', async () => {
      await open();
      const chart = q('app-pathway-chart')!;

      expect(chart.querySelector('svg[role="img"]')!.getAttribute('aria-label')).toContain('Trayectoria de reducción del plan');
      expect(chart.querySelector('table.sr-only tbody')!.querySelectorAll('tr').length).toBe(4);
      expect(chart.textContent).toContain('Hoy');
    });

    it('si el seguimiento falla, las demás cifras siguen y «Reintentar» lo vuelve a pedir', async () => {
      create();
      await settle();
      reply(`${REDUCTION_URL}/plans`, [planSummaryDto()]);
      reply(PLAN_URL, planDto());
      reply(`${PLAN_URL}/baseline/versions`, baselineVersionsDto());
      reply(`${PLAN_URL}/initiatives`, [initiativeDto()]);
      await settle();
      reply(`${PLAN_URL}/pathway`, ANNUAL);
      fail(`${PLAN_URL}/progress`);
      await settle();

      expect(text('[data-testid="status-card"] [data-testid="section-error"]')).toContain('Ocurrió un error inesperado');
      expect(text('app-reduction-kpi:nth-child(1) [data-testid="kpi-value"]')).toContain('1.000');
      expect(text('app-reduction-kpi:nth-child(3) .cap')).toBe('No se pudo cargar');
      q('[data-testid="status-card"] [data-testid="section-retry"]')!.click();
      await settle();
      http.expectOne((r) => r.url === `${PLAN_URL}/progress`);
    });

    it('mientras llega el seguimiento las cifras de seguimiento muestran esqueleto, no «Sin dato»', async () => {
      create();
      await settle();
      reply(`${REDUCTION_URL}/plans`, [planSummaryDto()]);
      reply(PLAN_URL, planDto());
      reply(`${PLAN_URL}/baseline/versions`, baselineVersionsDto());
      reply(`${PLAN_URL}/initiatives`, []);
      await settle();

      expect(all('app-reduction-kpi .sk[role="status"]').length).toBe(3);
      expect(all('app-reduction-kpi [data-testid="kpi-value"]').length).toBe(2);
    });

    it('un plan en borrador muestra qué falta; activar pide confirmación y, si se acepta, activa', async () => {
      await open({ plan: planDto({ status: 'DRAFT', activated_at: null, progress_status: null }) });

      expect(text('[data-testid="draft-card"]')).toContain('Tu plan sigue en borrador');
      expect(text('[data-testid="draft-card"]')).toContain('2025 (1.000 t CO₂)');
      expect(q('[data-testid="kpis"]')).toBeNull();
      http.expectNone((r) => r.url === `${PLAN_URL}/progress`);

      q('[data-testid="activate"]')!.click();
      const confirm = TestBed.inject(ConfirmService);

      expect(confirm.pending()?.title).toBe('Activar el plan');
      confirm.pending()!.resolve(true);
      await settle();
      expect(http.expectOne(`${PLAN_URL}/activate`).request.method).toBe('POST');
    });

    it('si se rechaza la confirmación no se activa nada', async () => {
      await open({ plan: planDto({ status: 'DRAFT', activated_at: null, progress_status: null }) });
      q('[data-testid="activate"]')!.click();
      TestBed.inject(ConfirmService).pending()!.resolve(false);
      await settle();

      expect(http.match(`${PLAN_URL}/activate`).length).toBe(0);
    });
  });

  describe('Trayectoria', () => {
    async function toPathway(options: Parameters<typeof open>[0] = {}): Promise<void> {
      await open(options);
      q('[data-testid="tab-pathway"]')!.click();
      await settle();
      http.match((r) => r.url === `${PLAN_URL}/pathway`).forEach((r) => r.flush(ok(ANNUAL)));
      await settle();
    }

    it('muestra el objetivo tal como quedó, la línea base congelada y la explicación de la tolerancia con los umbrales del plan', async () => {
      await toPathway();

      const facts = all('[data-testid="goal-facts"] div').map((d) => `${d.querySelector('dt')!.textContent} ${d.querySelector('dd')!.textContent}`);

      expect(facts.slice(0, 3)).toEqual(['Objetivo Absoluto −21 %', 'Año meta 2030', 'Equivale a 4,2 %/año']);
      expect(text('[data-testid="baseline-line"]')).toContain('2025 · v1 · congelada el');
      expect(text('[data-testid="tolerance"]')).toBe('La franja verde es la zona «vas al ritmo»: hasta 2 % por encima o por debajo de la meta. Entre 2 % y 10 % por encima estás en riesgo; más de 10 %, fuera de ritmo.');
      expect(q('app-pathway-chart svg[role="img"]')).not.toBeNull();
    });

    it('mensual pide la serie por mes; trimestral usa esos mismos meses sumados sin otra petición; anual vuelve a pedir la anual', async () => {
      await toPathway();

      q('[data-testid="granularity-month"]')!.click();
      await settle();
      http.expectOne((r) => r.url === `${PLAN_URL}/pathway` && r.params.get('granularity') === 'month').flush(ok(MONTHLY));
      await settle();
      expect(q('app-pathway-chart table.sr-only tbody')!.querySelectorAll('tr').length).toBe(12);

      q('[data-testid="granularity-quarter"]')!.click();
      await settle();
      http.match((r) => r.url === `${PLAN_URL}/pathway`).forEach((r) => r.flush(ok(MONTHLY)));
      await settle();
      const rows = Array.from(q('app-pathway-chart table.sr-only tbody')!.querySelectorAll('tr')).map((tr) => tr.querySelector('th')!.textContent);

      expect(rows).toEqual(['T1 26', 'T2 26', 'T3 26', 'T4 26']);
      expect(q('[data-testid="granularity-quarter"]')!.getAttribute('aria-pressed')).toBe('true');
    });

    it('mientras llega la otra granularidad no dibuja la anterior', async () => {
      await toPathway();
      q('[data-testid="granularity-month"]')!.click();
      await settle();

      expect(q('app-pathway-chart')).toBeNull();
      expect(q('[data-testid="section-loading"]')).not.toBeNull();
      http.expectOne((r) => r.url === `${PLAN_URL}/pathway` && r.params.get('granularity') === 'month').flush(ok(MONTHLY));
    });

    it('una meta de intensidad no ofrece trimestral (no se puede sumar una intensidad)', async () => {
      await toPathway({ plan: planDto({ target_kind: 'INTENSITY_TKM' }) });

      expect(all('[data-testid^="granularity-"]').map((b) => b.textContent!.trim())).toEqual(['Mensual', 'Anual']);
    });

    it('la tabla alternativa trae período, meta, plan, real y brecha, marca el período actual y pagina sin scroll', async () => {
      await toPathway();
      q('[data-testid="granularity-month"]')!.click();
      await settle();
      http.expectOne((r) => r.url === `${PLAN_URL}/pathway` && r.params.get('granularity') === 'month').flush(ok(MONTHLY));
      await settle();
      q('[data-testid="view-table"]')!.click();
      await settle();

      expect(all('[data-testid="pathway-table"] thead th').map((t) => t.textContent)).toEqual(['Período', 'Meta', 'Plan', 'Real', 'Brecha']);
      expect(q('[data-testid="pathway-table"] tr.today th')!.textContent).toContain('oct 26 · hoy');
      expect(all('[data-testid="pathway-table"] tbody tr').length).toBeLessThanOrEqual(12);
      expect(text('[data-testid="pathway-table"] tbody tr:first-child td:nth-child(4)')).not.toBe('');
      expect(q('[data-testid="pathway-table"] tr.today td:nth-child(5)')!.textContent).toBe('+1,3 %');

      if (q('[data-testid="table-pager"]')) {
        q('[data-testid="page-prev"]')!.click();
        await settle();
        expect(q('[data-testid="page-next"]')).not.toBeNull();
      }
    });

    it('si la trayectoria falla, lo dice y «Reintentar» la vuelve a pedir', async () => {
      await open();
      q('[data-testid="tab-pathway"]')!.click();
      await settle();
      http.match((r) => r.url === `${PLAN_URL}/pathway`).forEach((r) => r.flush({ error: { code: 'X', message: 'x' } }, { status: 500, statusText: 'Error' }));
      await settle();

      expect(text('[data-testid="section-error"]')).toContain('Ocurrió un error inesperado');
      q('[data-testid="section-retry"]')!.click();
      await settle();
      http.expectOne((r) => r.url === `${PLAN_URL}/pathway`);
    });
  });

  describe('pestañas (accesibilidad y registro)', () => {
    it('solo se ofrecen las secciones registradas (Resumen primero, Metodología al final), en ARIA tablist, con el panel enlazado a su pestaña', async () => {
      await open();

      const registered = REDUCTION_TABS.map((t) => t.label);

      expect(registered.slice(0, 3)).toEqual(['Resumen', 'Trayectoria', 'Iniciativas']);
      expect(registered[registered.length - 1]).toBe('Metodología');
      expect(all('[role="tab"]').map((t) => t.textContent!.trim())).toEqual(registered);
      expect(q('[role="tablist"]')!.getAttribute('aria-label')).toBe('Secciones del plan de reducción');
      expect(q('[role="tabpanel"]')!.getAttribute('aria-labelledby')).toBe('rd-tab-summary');

      q('[data-testid="tab-pathway"]')!.click();
      await settle();
      expect(q('[role="tabpanel"]')!.getAttribute('aria-labelledby')).toBe('rd-tab-pathway');
      expect(q('[data-testid="tab-pathway"]')!.getAttribute('aria-selected')).toBe('true');
    });

    it('la sección activa vive en la URL: cambiar de pestaña escribe ?tab= (sin sumar historial), el enlace profundo la abre y un valor desconocido o ausente cae en Resumen', async () => {
      await open();

      const router = TestBed.inject(Router);
      const labelled = (): string | null => q('[role="tabpanel"]')!.getAttribute('aria-labelledby');
      const go = async (params: Record<string, string> | null): Promise<void> => {
        await router.navigate([], { queryParams: params ?? {} });
        await settle();
      };

      spyOn(router, 'navigate').and.callThrough();
      q('[data-testid="tab-pathway"]')!.click();
      await settle();
      expect(router.navigate).toHaveBeenCalledWith([], jasmine.objectContaining({ queryParams: { tab: 'pathway' }, replaceUrl: true }));
      expect(router.url).toContain('tab=pathway');

      await go({ tab: 'summary' });
      expect(labelled()).toBe('rd-tab-summary');
      await go({ tab: 'pathway' });
      expect(labelled()).toBe('rd-tab-pathway');
      await go({ tab: 'no-existe' });
      expect(labelled()).toBe('rd-tab-summary');
      await go({ tab: 'pathway' });
      await go(null);
      expect(labelled()).toBe('rd-tab-summary');
    });

    it('el anillo y los gráficos tienen nombre accesible y el estado nunca depende solo del color', async () => {
      await open();

      expect(q('app-progress-ring svg')!.getAttribute('role')).toBe('img');
      expect(q('app-progress-ring svg')!.getAttribute('aria-label')).toMatch(/Reducción lograda.*esperado a hoy 100 %.*estado: Vas al ritmo/);
      expect(q('app-pathway-chart svg')!.getAttribute('role')).toBe('img');
    });
  });

  describe('cabe en la pantalla sin scroll', () => {
    const fits = (label: string): void => {
      const top = frame.getBoundingClientRect().top;
      const bottom = Math.max(...Array.from(frame.querySelectorAll('.card, app-tab-strip, .note')).map((n) => n.getBoundingClientRect().bottom - top));

      const chart = frame.querySelector('app-pathway-chart');

      // Que no desborde no basta: la trayectoria no puede quedar aplastada para lograrlo.
      if (chart) expect(chart.getBoundingClientRect().height).withContext(`${label} (alto del gráfico)`).toBeGreaterThanOrEqual(200);
      expect(frame.scrollHeight).withContext(`${label} (scroll)`).toBeLessThanOrEqual(frame.clientHeight);
      expect(bottom).withContext(`${label} (último elemento)`).toBeLessThanOrEqual(frame.clientHeight - 16);
    };

    for (const width of [988, 1180]) {
      for (const innerHeight of [700, 800, 1000, 1200]) {
        it(`${width} px de ancho y ${innerHeight} px de alto: Resumen, Trayectoria (gráfico y tabla) y el estado vacío no desbordan`, async () => {
          create();
          await settle();
          reply(`${REDUCTION_URL}/plans`, [planSummaryDto()]);
          reply(PLAN_URL, planDto());
          reply(`${PLAN_URL}/baseline/versions`, baselineVersionsDto());
          reply(`${PLAN_URL}/initiatives`, [initiativeDto({ owner_label: null, owner_user_id: null })]);
          await mount(usable(innerHeight), width);
          reply(`${PLAN_URL}/pathway`, ANNUAL);
          reply(`${PLAN_URL}/progress`, progressDto());
          await settle();

          fits(`Resumen ${innerHeight}`);
          expect(q('[data-testid="months-card"]') !== null).withContext('tira mensual solo en ventanas altas').toBe(innerHeight >= 1000);

          q('[data-testid="tab-pathway"]')!.click();
          await settle();
          http.match((r) => r.url === `${PLAN_URL}/pathway`).forEach((r) => r.flush(ok(ANNUAL)));
          await settle();
          fits(`Trayectoria ${innerHeight}`);

          q('[data-testid="granularity-month"]')!.click();
          await settle();
          http.expectOne((r) => r.url === `${PLAN_URL}/pathway` && r.params.get('granularity') === 'month').flush(ok(MONTHLY));
          q('[data-testid="view-table"]')!.click();
          await settle();
          fits(`Tabla ${innerHeight}`);
        });

        it(`${width} px de ancho y ${innerHeight} px de alto: el estado vacío cabe`, async () => {
          create();
          await settle();
          reply(`${REDUCTION_URL}/plans`, []);
          await mount(usable(innerHeight), width);
          reply(`${REDUCTION_URL}/baseline-preview`, baselinePreviewDto());
          await settle();

          fits(`Vacío ${innerHeight}`);
        });
      }
    }

    it('mide el alto relativo al marco: un marco de 590 px compacta aunque la ventana de la prueba sea más alta', async () => {
      create();
      await settle();
      reply(`${REDUCTION_URL}/plans`, [planSummaryDto()]);
      reply(PLAN_URL, planDto());
      reply(`${PLAN_URL}/baseline/versions`, baselineVersionsDto());
      reply(`${PLAN_URL}/initiatives`, []);
      await mount(590, 988);

      expect(el().classList.contains('compact')).toBeTrue();
    });
  });
});
