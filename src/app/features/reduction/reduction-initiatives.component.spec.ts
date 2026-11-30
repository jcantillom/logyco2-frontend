import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { buildUser, membership, ORG_ENVIA } from '../../../testing/builders';
import { provideTestApp, signInAs } from '../../../testing/providers';
import {
  PLAN_URL,
  REDUCTION_CATALOG_URL,
  REDUCTION_URL,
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
} from '../../../testing/reduction';
import { SessionStore } from '../../core/auth/session.store';
import { ConfirmService } from '../../core/notifications/confirm.service';
import { InitiativeDto, LeverDto, PlanDto } from '../../infrastructure/dto/reduction.dto';
import { REDUCED_MOTION } from '../reports/reports-motion';
import { ESTIMATE_DEBOUNCE_MS } from './reduction-initiative-form.component';
import { ReductionComponent } from './reduction.component';
import { todayBogota } from './reduction-initiatives.view';
import { REDUCTION_TABS } from './reduction.tabs';

const ok = (data: unknown): { data: unknown; meta: object } => ({
  data,
  meta: Array.isArray(data) ? { pagination: { page: 1, page_size: 100, total: data.length, total_pages: 1, has_next: false, has_previous: false } } : {},
});
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const est = (kg: string, kind: InitiativeDto['evidence_kind'] = 'ASSUMED'): InitiativeDto['estimate'] => estimateDto({ delta_kg: kg, evidence_kind: kind });

const LEVERS: LeverDto[] = [
  leverDto({
    input_schema: {
      fields: [
        { key: 'saving_pct', name: 'saving_pct', label: 'Consumo evitado', type: 'percent', unit: '%', min: 0, min_exclusive: true, max: 100, required: true, help: 'Qué parte del combustible dejas de usar.' },
        { key: 'fuel', name: 'fuel', label: 'Combustible', type: 'fuel_code', unit: null, min: null, min_exclusive: false, max: null, required: false },
        { key: 'note', name: 'note', label: 'Cómo lo medirás', type: 'text', unit: null, min: null, min_exclusive: false, max: null, required: false },
      ],
    },
  }),
  leverDto({
    code: 'CUSTOM', category: 'OTHER', name: 'Medida propia', formula_type: 'MANUAL_KG', references: [],
    input_schema: { fields: [{ key: 'kg', name: 'kg', label: 'Reducción declarada', type: 'kg_co2_per_year', unit: 'kg CO₂/año', min: 0, min_exclusive: true, max: null, required: true }] },
  }),
  leverDto({ code: 'HYDROGEN', category: 'ENERGY', name: 'Hidrógeno', formula_type: 'NOT_COMPUTABLE_V1', computable: false, input_schema: { fields: [] }, references: [] }),
];

const LIST: InitiativeDto[] = [
  initiativeDto({ id: 'i1', name: 'Idea de ruteo', status: 'IDEA', estimate: est('20000'), start_date: null }),
  initiativeDto({ id: 'i2', name: 'Capacitación de conductores', status: 'PLANNED', estimate: est('60000') }),
  initiativeDto({ id: 'i3', name: 'Neumáticos', status: 'IN_PROGRESS', estimate: est('100000', 'COMPUTED'), evidence_kind: 'COMPUTED', estimate_stale: true, start_date: '2026-02-01', end_date: '2026-12-31', ramp_months: 2 }),
  initiativeDto({ id: 'i4', name: 'Aerodinámica', status: 'COMPLETED', estimate: est('40000'), start_date: '2026-01-01', end_date: '2026-03-31' }),
  initiativeDto({ id: 'i5', name: 'Meta propia', lever_code: 'CUSTOM', status: 'PLANNED', estimate: est('90000', 'DECLARED'), evidence_kind: 'DECLARED', declared_accepted_at: null, owner_label: null }),
  initiativeDto({ id: 'i6', name: 'Descartada', status: 'CANCELLED', estimate: est('5000') }),
];

describe('ReductionInitiativesComponent (pestaña Iniciativas)', () => {
  let fixture: ComponentFixture<ReductionComponent>;
  let http: HttpTestingController;
  let frame: HTMLElement | undefined;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(s: string): T | null => el().querySelector<T>(s);
  const all = (s: string): HTMLElement[] => Array.from(el().querySelectorAll<HTMLElement>(s));
  const text = (s: string): string => (q(s)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const flushSync = (): void => fixture.detectChanges();

  async function settle(): Promise<void> {
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
  }
  const reply = (url: string, body: unknown): void => http.expectOne((r) => r.url === url).flush(ok(body));

  /** Responde la recarga del plan que sigue a cada acción (plan, iniciativas, versiones, trayectoria y seguimiento). */
  async function answerRefresh(list: InitiativeDto[] = LIST, plan: PlanDto = planDto()): Promise<void> {
    await settle();
    for (const r of http.match((x) => x.method === 'GET' && x.url.startsWith(PLAN_URL))) {
      if (r.cancelled) continue; // la recarga repetida de las versiones de la línea base cancela la anterior
      const path = r.request.url.slice(PLAN_URL.length);

      r.flush(ok(path === '' ? plan : path === '/initiatives' ? list : path.startsWith('/baseline') ? baselineVersionsDto() : path.startsWith('/pathway') ? pathwayDto() : path.startsWith('/progress') ? progressDto() : initiativeDetailDto()));
    }
    await settle();
  }

  async function open(options: { list?: InitiativeDto[]; roles?: string[]; plan?: PlanDto; levers?: LeverDto[]; view?: 'board' | 'timeline' | 'list' } = {}): Promise<void> {
    const plan = options.plan ?? planDto();

    TestBed.configureTestingModule({ imports: [ReductionComponent], providers: [...provideTestApp(), { provide: REDUCED_MOTION, useValue: () => true }] });
    signInAs(buildUser({ memberships: [membership(ORG_ENVIA, options.roles ?? ['ORG_ADMIN'])] }), TestBed.inject(SessionStore));
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ReductionComponent);
    fixture.detectChanges();
    await settle();
    reply(`${REDUCTION_URL}/plans`, [planSummaryDto({ status: plan.status })]);
    reply(PLAN_URL, plan);
    if (plan.baseline) reply(`${PLAN_URL}/baseline/versions`, baselineVersionsDto());
    reply(`${PLAN_URL}/initiatives`, options.list ?? LIST);
    await settle();
    if (plan.status === 'ACTIVE') {
      reply(`${PLAN_URL}/pathway`, pathwayDto());
      reply(`${PLAN_URL}/progress`, progressDto());
      await settle();
    }
    q('[data-testid="tab-initiatives"]')!.click();
    await settle();
    reply(`${REDUCTION_CATALOG_URL}/levers`, options.levers ?? LEVERS);
    reply(`${REDUCTION_CATALOG_URL}/pathway-references`, [pathwayReferenceDto()]);
    await settle();
    await mount(900, 1180);
    if (options.view && options.view !== 'board') {
      q(`[data-testid="view-${options.view}"]`)!.click();
      await settle();
    }
  }

  async function mount(height: number, width: number): Promise<void> {
    frame?.remove();
    frame = document.createElement('main');
    frame.style.cssText = `position: fixed; left: 0; top: 0; box-sizing: border-box; width: ${width}px; height: ${height}px; padding-bottom: 16px; overflow-y: auto; display: flex; flex-direction: column;`;
    document.body.appendChild(frame);
    frame.appendChild(el());
    await sleep(60);
    await settle();
    await sleep(60);
    await settle();
  }

  afterEach(() => {
    http?.match(() => true);
    frame?.remove();
    frame = undefined;
  });

  it('se registra como la pestaña «Iniciativas», después de Trayectoria', () => {
    expect(REDUCTION_TABS.map((t) => t.label).slice(0, 3)).toEqual(['Resumen', 'Trayectoria', 'Iniciativas']);
  });

  describe('resumen', () => {
    it('cuenta por estado y suma lo comprometido y lo planificado sobre la línea base, sin contar la declarada sin aceptar', async () => {
      await open();

      expect(all('[data-testid="strip-counts"] li').map((li) => `${li.querySelector('b')!.textContent} ${li.querySelector('span')!.textContent}`)).toEqual(['1 Idea', '2 Planificada', '1 En marcha', '1 Completada']);
      expect(text('[data-testid="strip-committed"]')).toBe('−140 t CO₂');
      expect(text('[data-testid="strip-share"]')).toBe('14 % de tu línea base');
      expect(text('[data-testid="strip-planned"]')).toContain('Con lo planificado: −200 t CO₂ (20 %)');
      expect(text('[data-testid="strip-planned"]')).toContain('el efecto combinado está en Escenarios');
      expect(q('[data-testid="strip-meter"]')!.getAttribute('role')).toBe('img');
    });

    it('avisa de las estimaciones por reestimar con un atajo «Revisar» y de la medida declarada que espera aceptación', async () => {
      await open();

      expect(text('[data-testid="stale-alert"]')).toContain('1 estimación quedó por reestimar');
      expect(text('[data-testid="declared-alert"]')).toContain('espera la aceptación de un administrador');
      q('[data-testid="review-stale"]')!.click();
      await settle();

      expect(q('[data-testid="list"]')).not.toBeNull();
      expect(all('tbody tr').map((r) => r.getAttribute('data-testid'))).toEqual(['row-i3']);
      expect(q('[data-testid="filter-stale"]')!.getAttribute('aria-pressed')).toBe('true');
      expect(text('[data-testid="announce"]')).toContain('por reestimar');
    });
  });

  describe('tablero', () => {
    it('una columna por estado con su conteo y fichas con palanca, cifra, evidencia, responsable y fechas', async () => {
      await open();

      expect(all('[data-testid^="col-"] h3').map((h) => h.textContent!.replace(/\s+/g, ' ').trim())).toEqual(['Idea 1', 'Planificada 2', 'En marcha 1', 'Completada 1']);
      expect(q('[data-testid="col-CANCELLED"]')).toBeNull();

      const card = q('[data-testid="card-i3"]')!;

      expect(card.textContent).toContain('Neumáticos');
      expect(card.textContent).toContain('Conducción eficiente');
      expect(text('[data-testid="card-i3"] [data-testid="card-kg"]')).toBe('−100 t CO₂');
      expect(text('[data-testid="card-i3"] [data-testid="card-share"]')).toBe('10 %');
      expect(text('[data-testid="card-i3"] [data-testid="card-evidence"]')).toBe('De tus datos');
      expect(text('[data-testid="card-i3"] [data-testid="card-stale"]')).toBe('Por reestimar');
      expect(text('[data-testid="card-i2"] [data-testid="card-evidence"]')).toBe('Supuesto tuyo');
      expect(text('[data-testid="card-i5"] [data-testid="card-evidence"]')).toBe('Declarado');
      expect(text('[data-testid="card-i5"] [data-testid="card-meta"]')).toContain('Sin responsable');
      expect(text('[data-testid="card-i2"] [data-testid="card-meta"]')).toBe('Ana · desde 1 abr');
    });

    it('las canceladas salen solo si se piden', async () => {
      await open();

      q('[data-testid="toggle-cancelled"]')!.click();
      await settle();

      expect(text('[data-testid="col-CANCELLED"] h3')).toContain('Cancelada');
      expect(q('[data-testid="card-i6"]')).not.toBeNull();
      expect(q('[data-testid="card-i6"] [data-testid="card-move"]')).toBeNull();
    });

    it('«Mover a» avanza al siguiente estado con un botón (no solo arrastrando), avisa a lectores de pantalla y deja el foco en la ficha', async () => {
      await open();

      const button = q('[data-testid="card-i2"] [data-testid="card-move"]')!;

      expect(button.getAttribute('aria-label')).toBe('Mover «Capacitación de conductores» a En marcha');
      button.click();
      await settle();

      const req = http.expectOne(`${PLAN_URL}/initiatives/i2/transition`);

      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ status: 'IN_PROGRESS' });
      req.flush({ data: initiativeDto({ id: 'i2', status: 'IN_PROGRESS' }), meta: {} });
      await answerRefresh(LIST.map((i) => (i.id === 'i2' ? { ...i, status: 'IN_PROGRESS' as const } : i)));
      await settle();

      expect(text('[data-testid="announce"]')).toBe('«Capacitación de conductores» pasó a En marcha.');
      expect(q('[data-testid="col-IN_PROGRESS"] [data-testid="card-i2"]')).not.toBeNull();
      expect(document.activeElement).toBe(q('[data-testid="card-i2"] .open'));
    });

    it('una iniciativa sin fecha de inicio ya no tiene un botón muerto: «Mover» abre «Poner en marcha» sin enviar nada todavía', async () => {
      await open({ list: [initiativeDto({ id: 'p1', name: 'Sin fecha', status: 'PLANNED', start_date: null })] });

      const button = q<HTMLButtonElement>('[data-testid="card-p1"] [data-testid="card-move"]')!;

      expect(button.disabled).toBeFalse();
      expect(q('[data-testid="card-p1"] [data-testid="card-why"]')).toBeNull();
      button.click();
      await settle();

      const dialog = q<HTMLDialogElement>('[data-testid="start-dialog"]')!;

      expect(dialog.open).toBeTrue();
      expect(text('[data-testid="start-name"]')).toBe('Sin fecha');
      expect(text('[data-testid="start-help"]')).toBe('La reducción empieza a contar desde esta fecha.');
      expect(q<HTMLInputElement>('[data-testid="start-date"]')!.value).toBe(todayBogota());
      expect(q('[data-testid="start-accepts"]')).toBeNull();
      expect(document.activeElement).toBe(q('#sd-title'));
      expect(http.match((r) => r.method !== 'GET').length).toBe(0);
    });

    describe('poner en marcha: fecha de inicio', () => {
      const NO_DATE = (extra: Partial<InitiativeDto> = {}): InitiativeDto[] => [initiativeDto({ id: 'p1', name: 'Sin fecha', status: 'PLANNED', start_date: null, ...extra })];
      const startFrom = async (list: InitiativeDto[], roles?: string[]): Promise<void> => {
        await open({ list, roles });
        q('[data-testid="card-p1"] [data-testid="card-move"]')!.click();
        await settle();
      };
      const setDate = (value: string): void => {
        const input = q<HTMLInputElement>('[data-testid="start-date"]')!;

        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        fixture.detectChanges();
      };
      const confirm = async (): Promise<void> => {
        q('[data-testid="start-confirm"]')!.click();
        await settle();
      };

      it('valida la fecha antes de enviar: vacía, después del fin o con una rampa que no cabe en el efecto, y muestra el error en el campo', async () => {
        await startFrom(NO_DATE({ end_date: '2026-06-01', effect_end_date: '2026-12-31', ramp_months: 6 }));
        setDate('');
        await confirm();
        expect(text('[data-testid="start-date-error"]')).toBe('Elige la fecha en que arranca.');
        expect(q('[data-testid="start-date"]')!.getAttribute('aria-invalid')).toBe('true');

        setDate('2026-07-01');
        await settle();
        expect(text('[data-testid="start-date-error"]')).toContain('posterior al fin de la iniciativa');

        await confirm();
        expect(http.match((r) => r.method !== 'GET').length).toBe(0);
        expect(q<HTMLDialogElement>('[data-testid="start-dialog"]')!.open).toBeTrue();
      });

      it('al confirmar guarda la fecha (PATCH con la versión vista) y luego pasa el estado (POST con la versión NUEVA); cierra, avisa y deja el foco en la ficha', async () => {
        await startFrom(NO_DATE());
        setDate('2026-07-01');
        await confirm();

        const patch = http.expectOne(`${PLAN_URL}/initiatives/p1`);

        expect(patch.request.method).toBe('PATCH');
        expect(patch.request.body).toEqual({ row_version: 1, start_date: '2026-07-01' });
        expect(http.match((r) => r.method === 'POST').length).toBe(0);
        patch.flush(ok(initiativeDto({ id: 'p1', status: 'PLANNED', start_date: '2026-07-01', row_version: 2 })));
        await settle();

        const post = http.expectOne(`${PLAN_URL}/initiatives/p1/transition`);

        expect(post.request.method).toBe('POST');
        expect(post.request.body).toEqual({ status: 'IN_PROGRESS', row_version: 2 });
        post.flush(ok(initiativeDto({ id: 'p1', status: 'IN_PROGRESS', start_date: '2026-07-01', row_version: 3 })));
        await answerRefresh(NO_DATE({ status: 'IN_PROGRESS', start_date: '2026-07-01', row_version: 3 }));
        await settle();

        expect(q('[data-testid="start-dialog"]')).toBeNull();
        expect(text('[data-testid="announce"]')).toBe('«Sin fecha» pasó a En marcha.');
        expect(q('[data-testid="col-IN_PROGRESS"] [data-testid="card-p1"]')).not.toBeNull();
        expect(document.activeElement).toBe(q('[data-testid="card-p1"] .open'));
      });

      it('si la fecha se guardó pero el cambio de estado falla, muestra el error dentro, deja la fecha guardada y al reintentar solo envía el POST con la versión vigente', async () => {
        await startFrom(NO_DATE());
        setDate('2026-07-01');
        await confirm();
        http.expectOne(`${PLAN_URL}/initiatives/p1`).flush(ok(initiativeDto({ id: 'p1', start_date: '2026-07-01', row_version: 2 })));
        await settle();
        http.expectOne(`${PLAN_URL}/initiatives/p1/transition`).flush({ error: { code: 'INITIATIVE_INPUT_INVALID', message: 'Una iniciativa en marcha necesita su fecha de inicio.' } }, { status: 422, statusText: 'Unprocessable Entity' });
        await answerRefresh(NO_DATE({ start_date: '2026-07-01', row_version: 2 }));
        await settle();

        expect(q<HTMLDialogElement>('[data-testid="start-dialog"]')!.open).toBeTrue();
        expect(text('[data-testid="start-error"]')).toContain('Los datos de la iniciativa no son válidos');
        expect(q<HTMLInputElement>('[data-testid="start-date"]')!.value).toBe('2026-07-01');
        expect((q('[data-testid="start-confirm"]') as HTMLButtonElement).disabled).toBeFalse();

        await confirm();
        expect(http.match((r) => r.method === 'PATCH').length).toBe(0);

        const retry = http.expectOne(`${PLAN_URL}/initiatives/p1/transition`);

        expect(retry.request.body).toEqual({ status: 'IN_PROGRESS', row_version: 2 });
        retry.flush(ok(initiativeDto({ id: 'p1', status: 'IN_PROGRESS', start_date: '2026-07-01', row_version: 3 })));
        await answerRefresh(NO_DATE({ status: 'IN_PROGRESS', start_date: '2026-07-01', row_version: 3 }));
        expect(q('[data-testid="start-dialog"]')).toBeNull();
      });

      it('un conflicto de versión al guardar la fecha dice que otra persona cambió la iniciativa, recarga lo vigente y no envía el cambio de estado', async () => {
        await startFrom(NO_DATE());
        setDate('2026-07-01');
        await confirm();
        http.expectOne(`${PLAN_URL}/initiatives/p1`).flush({ error: { code: 'ROW_VERSION_CONFLICT', message: 'x' } }, { status: 409, statusText: 'Conflict' });
        await settle();

        expect(text('[data-testid="start-error"]')).toContain('Otra persona cambió esta iniciativa');
        expect(q('[data-testid="conflict-banner"]')).toBeNull();
        expect(http.match((r) => r.method === 'POST').length).toBe(0);
        http.expectOne((r) => r.url === `${PLAN_URL}/initiatives`);
      });

      it('mientras guarda hay una sola acción en vuelo (confirmar queda deshabilitado) y cancelar cierra sin enviar nada', async () => {
        await startFrom(NO_DATE());
        await confirm();

        const patch = http.expectOne(`${PLAN_URL}/initiatives/p1`);

        expect((q('[data-testid="start-confirm"]') as HTMLButtonElement).disabled).toBeTrue();
        await confirm();
        http.expectNone(`${PLAN_URL}/initiatives/p1`);
        patch.flush({ error: { code: 'INITIATIVE_INPUT_INVALID', message: 'La fecha de fin no puede ser anterior a la de inicio.' } }, { status: 422, statusText: 'Unprocessable Entity' });
        await answerRefresh(NO_DATE());
        expect(text('[data-testid="start-error"]')).toContain('Los datos de la iniciativa no son válidos');

        q('[data-testid="start-cancel"]')!.click();
        await sleep(20);
        await settle();
        expect(q('[data-testid="start-dialog"]')).toBeNull();
        expect(q('[data-testid="detail-error"]')).toBeNull();
      });

      it('una medida declarada sin aceptar: el administrador ve que al ponerla en marcha la acepta; el analista ve el motivo escrito en la ficha y no se le abre el diálogo', async () => {
        const declared = NO_DATE({ lever_code: 'CUSTOM', evidence_kind: 'DECLARED', declared_accepted_at: null, estimate: est('90000', 'DECLARED') });

        await startFrom(declared);
        expect(text('[data-testid="start-accepts"]')).toContain('la aceptas');
        http.match(() => true);
        fixture.destroy();
        TestBed.resetTestingModule();

        await open({ list: declared, roles: ['ORG_ANALYST'] });

        const button = q<HTMLButtonElement>('[data-testid="card-p1"] [data-testid="card-move"]')!;

        expect(button.disabled).toBeTrue();
        expect(text('[data-testid="card-p1"] [data-testid="card-why"]')).toBe('Un administrador debe aceptarla');
        expect(button.getAttribute('aria-describedby')).toBe(q('[data-testid="card-why"]')!.id);
        expect(button.title).toContain('necesita que un administrador la acepte');
        expect(q('[data-testid="start-dialog"]')).toBeNull();
      });

      it('un plan en borrador sí admite mover sus iniciativas (el servidor solo rechaza los archivados)', async () => {
        await open({ plan: planDto({ status: 'DRAFT' }), list: NO_DATE() });

        expect(q<HTMLButtonElement>('[data-testid="card-p1"] [data-testid="card-move"]')!.disabled).toBeFalse();
        expect(q('[data-testid="readonly-note"]')).toBeNull();
      });

      it('desde el detalle: «Pasar a En marcha» sigue habilitado, avisa que pedirá la fecha y abre el mismo diálogo', async () => {
        await open({ list: NO_DATE() });
        q('[data-testid="card-p1"] .open')!.click();
        await settle();
        http.expectOne(`${PLAN_URL}/initiatives/p1`).flush(ok(initiativeDetailDto({ id: 'p1', status: 'PLANNED', start_date: null })));
        await settle();

        expect((q('[data-testid="to-IN_PROGRESS"]') as HTMLButtonElement).disabled).toBeFalse();
        expect(text('[data-testid="why-date"]')).toBe('Al confirmar te pedimos la fecha de inicio.');
        q('[data-testid="to-IN_PROGRESS"]')!.click();
        await settle();
        expect(q<HTMLDialogElement>('[data-testid="start-dialog"]')!.open).toBeTrue();
        http.match(() => true);
      });

      it('el detalle dice por qué no se puede cambiar: el motivo del rol queda escrito', async () => {
        await open({ roles: ['ORG_VIEWER'] });
        q('[data-testid="card-i2"] .open')!.click();
        await settle();
        http.expectOne(`${PLAN_URL}/initiatives/i2`).flush(ok(initiativeDetailDto({ id: 'i2' })));
        await settle();

        expect(text('[data-testid="detail-readonly"]')).toContain('Tu rol solo permite ver las iniciativas.');
        http.match(() => true);
      });
    });

    it('una medida declarada sin aceptar la mueve un administrador; un analista ve el motivo', async () => {
      await open({ roles: ['ORG_ANALYST'] });

      const analyst = q<HTMLButtonElement>('[data-testid="card-i5"] [data-testid="card-move"]')!;

      expect(analyst.disabled).toBeTrue();
      expect(analyst.title).toContain('administrador');
      expect(text('[data-testid="card-i5"] [data-testid="card-why"]')).toBe('Un administrador debe aceptarla');
      http.match(() => true);
      fixture.destroy();
      TestBed.resetTestingModule();

      await open({ roles: ['ORG_ADMIN'] });
      expect(q<HTMLButtonElement>('[data-testid="card-i5"] [data-testid="card-move"]')!.disabled).toBeFalse();
    });

    it('un conflicto de versión muestra el aviso, ya recargó lo vigente y se puede cerrar', async () => {
      await open();

      q('[data-testid="card-i2"] [data-testid="card-move"]')!.click();
      await settle();
      http.expectOne(`${PLAN_URL}/initiatives/i2/transition`).flush({ error: { code: 'ROW_VERSION_CONFLICT', message: 'x' } }, { status: 409, statusText: 'Conflict' });
      await settle();

      expect(text('[data-testid="conflict-banner"]')).toContain('Otra persona cambió esta iniciativa');
      http.expectOne((r) => r.url === `${PLAN_URL}/initiatives`);
      http.match(() => true);
      q('[data-testid="conflict-dismiss"]')!.click();
      await settle();
      expect(q('[data-testid="conflict-banner"]')).toBeNull();
    });
  });

  describe('permisos', () => {
    it('un visor ve todo pero no crea, no mueve ni edita', async () => {
      await open({ roles: ['ORG_VIEWER'] });

      expect(q('[data-testid="new-initiative"]')).toBeNull();
      expect(q('[data-testid="card-move"]')).toBeNull();
      expect(text('[data-testid="readonly-note"]')).toContain('Solo lectura');
      q('[data-testid="card-i2"] .open')!.click();
      await settle();
      http.match(() => true);

      expect(q('[data-testid="detail-readonly"]')).not.toBeNull();
      expect(q('[data-testid="detail-edit"]')).toBeNull();
      expect(q('[data-testid="detail-transitions"]')).toBeNull();
    });
  });

  describe('detalle', () => {
    async function openDetail(id = 'i3'): Promise<void> {
      q(`[data-testid="card-${id}"] .open`)!.click();
      await settle();
      http.expectOne(`${PLAN_URL}/initiatives/${id}`).flush({ data: initiativeDetailDto({ id }), meta: {} });
      await settle();
    }

    it('muestra la cifra con su fórmula, el tipo de evidencia y lo observado «no atribuido»', async () => {
      await open();
      await openDetail('i3');

      expect(text('[data-testid="detail-title"]')).toBe('Neumáticos');
      expect(text('[data-testid="detail-kg"]')).toContain('−100 t CO₂');
      expect(text('[data-testid="detail-evidence"]')).toBe('De tus datos');
      expect(text('[data-testid="detail-formula"]')).toContain('ΔK = K_S × p');
      expect(text('[data-testid="detail-observed"]')).toContain('no atribuido');
      expect(text('[data-testid="detail-stale"]')).toContain('por reestimar');
    });

    it('«Reestimar» reenvía las mismas entradas con la versión vigente', async () => {
      await open();
      await openDetail('i3');

      q('[data-testid="reestimate"]')!.click();
      await settle();

      const req = http.expectOne(`${PLAN_URL}/initiatives/i3`);

      expect(req.request.method).toBe('PATCH');
      expect(req.request.body['row_version']).toBe(1);
      expect(req.request.body['inputs']).toBeDefined();
    });

    it('solo ofrece los pasos permitidos; cancelar pide un motivo y lo envía', async () => {
      await open();
      await openDetail('i3');

      expect(all('[data-testid="detail-transitions"] button').map((b) => b.getAttribute('data-testid'))).toEqual(['to-COMPLETED', 'to-CANCELLED']);
      q('[data-testid="to-CANCELLED"]')!.click();
      await settle();
      q('[data-testid="confirm-cancel"]')!.click();
      await settle();
      expect(text('[data-testid="cancel-box"]')).toContain('Cuéntanos el motivo');
      http.expectNone(`${PLAN_URL}/initiatives/i3/transition`);

      const reason = q<HTMLTextAreaElement>('[data-testid="cancel-reason"]')!;

      reason.value = 'Ya no aplica a la flota';
      reason.dispatchEvent(new Event('input'));
      await settle();
      q('[data-testid="confirm-cancel"]')!.click();
      await settle();

      const req = http.expectOne(`${PLAN_URL}/initiatives/i3/transition`);

      expect(req.request.body).toEqual({ status: 'CANCELLED', note: 'Ya no aplica a la flota' });
    });

    it('una completada no tiene salida ni se edita', async () => {
      await open();
      await openDetail('i4');

      expect(q('[data-testid="detail-transitions"]')).toBeNull();
      expect(q('[data-testid="detail-edit"]')).toBeNull();
    });

    it('la medida declarada dice que no es un cálculo y que no suma hasta que se acepte', async () => {
      await open({ roles: ['ORG_ANALYST'] });
      await openDetail('i5');

      expect(text('[data-testid="detail-declared"]')).toContain('No suma al plan hasta que un administrador la acepte');
      expect(text('[data-testid="detail-evidence"]')).toBe('Declarado');
      expect(q<HTMLButtonElement>('[data-testid="to-IN_PROGRESS"]')!.disabled).toBeTrue();
      expect(text('[data-testid="detail-transitions"]')).toContain('Una medida declarada necesita que un administrador la acepte');
    });

    it('un conflicto al mover desde el detalle se explica dentro del detalle', async () => {
      await open();
      await openDetail('i3');
      q('[data-testid="to-COMPLETED"]')!.click();
      await settle();
      http.expectOne(`${PLAN_URL}/initiatives/i3/transition`).flush({ error: { code: 'ROW_VERSION_CONFLICT', message: 'x' } }, { status: 409, statusText: 'Conflict' });
      await settle();

      expect(text('[data-testid="detail-error"]')).toContain('Otra persona cambió esta iniciativa');
    });
  });

  describe('línea de tiempo y lista', () => {
    it('la línea de tiempo dibuja una barra por iniciativa con fecha de inicio y avisa de las que no tienen', async () => {
      await open({ view: 'timeline' });

      expect(all('.tl-row').length).toBe(4);
      expect(all('.tb .ramp').length).toBe(4);
      expect(text('[data-testid="tl-undated"]')).toContain('1 iniciativa no tiene fecha de inicio');
      expect(q('[data-testid="tl-i3"]')!.textContent).toContain('Neumáticos');
    });

    it('la lista se ordena por columna, marca el sentido con aria-sort y los sin dato quedan al final', async () => {
      await open({ view: 'list' });

      expect(q('[data-testid="sort-status"]')!.closest('th')!.getAttribute('aria-sort')).toBe('ascending');
      q('[data-testid="sort-kg"]')!.click();
      await settle();

      expect(q('[data-testid="sort-kg"]')!.closest('th')!.getAttribute('aria-sort')).toBe('descending');
      expect(all('tbody tr').map((r) => r.getAttribute('data-testid'))).toEqual(['row-i3', 'row-i5', 'row-i2', 'row-i4', 'row-i1']);
      q('[data-testid="sort-name"]')!.click();
      await settle();
      expect(text('tbody tr:first-child .open')).toBe('Aerodinámica');
    });

    it('las vistas cambian con botones que dicen cuál está activa', async () => {
      await open();

      expect(all('.seg button').map((b) => [b.textContent!.trim(), b.getAttribute('aria-pressed')])).toEqual([['Tablero', 'true'], ['Línea de tiempo', 'false'], ['Lista', 'false']]);
    });
  });

  describe('estado vacío', () => {
    it('guía la primera iniciativa y ofrece las palancas del catálogo agrupadas por lo que se calcula y lo que no', async () => {
      await open({ list: [] });

      expect(text('#ini-empty-title')).toBe('Aún no tienes iniciativas');
      expect(all('[data-testid="levers-computable"] button').map((b) => b.textContent!.trim())).toEqual(['Conducción eficiente']);
      expect(all('[data-testid="levers-manual"] button').map((b) => b.textContent!.trim())).toEqual(['Medida propia']);
      expect(all('[data-testid="levers-declare"] button').map((b) => b.textContent!.trim())).toEqual(['Hidrógeno']);
      expect(text('[data-testid="initiatives-empty"]')).not.toContain('sugerid');
    });

    it('un visor lo lee y se le dice a quién pedirlo', async () => {
      await open({ list: [], roles: ['ORG_VIEWER'] });

      expect(q('[data-testid="new-initiative"]')).toBeNull();
      expect(text('[data-testid="empty-readonly"]')).toContain('Pide a un analista');
      expect(all('[data-testid="levers-computable"] button').every((b) => (b as HTMLButtonElement).disabled)).toBeTrue();
    });
  });

  describe('formulario de iniciativa', () => {
    async function openForm(roles?: string[]): Promise<void> {
      await open({ roles });
      q('[data-testid="new-initiative"]')!.click();
      await settle();
      // El borrador pide la huella en vivo; con el plan activo no se pide nada más.
    }
    /** Escribe sin esperar a que el navegador esté «estable»: la espera de la estimación (un temporizador) no debe consumirse. */
    const type = async (selector: string, value: string): Promise<void> => {
      const input = q<HTMLInputElement>(selector)!;

      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
    };
    const pickLever = async (code: string): Promise<void> => {
      const select = q<HTMLSelectElement>('[data-testid="lever-select"]')!;

      select.value = code;
      select.dispatchEvent(new Event('change'));
      await settle();
    };

    it('abre un diálogo modal con el foco dentro y las palancas agrupadas por categoría; la sin cálculo avisa', async () => {
      await openForm();

      expect(q<HTMLDialogElement>('dialog[data-testid="initiative-form"]')!.open).toBeTrue();
      expect(document.activeElement!.id).toBe('if-title');
      expect(all('[data-testid="lever-select"] optgroup').map((g) => g.getAttribute('label'))).toEqual(['Eficiencia', 'Energía y combustibles', 'Otras']);
      expect(all('[data-testid="lever-select"] option').map((o) => o.textContent!.trim())).toContain('Hidrógeno · sin cálculo aún');

      await pickLever('HYDROGEN');
      expect(text('[data-testid="declare-only"]')).toContain('no suma al plan');
      expect(text('[data-testid="estimate-undeclared"]')).toContain('Sin cifra');
      expect(q('[data-testid="inputs"]')).toBeNull();
    });

    it('genera los campos desde el esquema de la palanca: número con unidad y ayuda, combustible y texto', async () => {
      await openForm();
      await pickLever('ECO_DRIVING');

      expect(all('[data-testid="inputs"] .field label').map((l) => l.textContent!.trim())).toEqual(['Consumo evitado', 'Combustible (opcional)', 'Cómo lo medirás (opcional)']);
      expect(q('[data-testid="in-saving_pct"]')!.getAttribute('inputmode')).toBe('decimal');
      expect(text('[data-testid="inputs"] .suffix')).toBe('%');
      expect(text('[data-testid="inputs"]')).toContain('Qué parte del combustible dejas de usar.');
      expect(q('select[data-testid="in-fuel"]')).not.toBeNull();
      expect(q('textarea[data-testid="in-note"]')).not.toBeNull();
      expect(text('[data-testid="reference-hint"]')).toContain('ICCT 2021: 5 % de referencia');
      expect(q<HTMLInputElement>('[data-testid="in-saving_pct"]')!.value).toBe('');
    });

    it('la referencia no se aplica sola: «Usar 5 %» la adopta de forma explícita', async () => {
      await openForm();
      await pickLever('ECO_DRIVING');

      expect(q<HTMLInputElement>('[data-testid="in-saving_pct"]')!.value).toBe('');
      q('[data-testid="adopt-reference"]')!.click();
      await settle();
      expect(q<HTMLInputElement>('[data-testid="in-saving_pct"]')!.value).toBe('5');
    });

    it('estimación viva: espera, un solo pedido con la última entrada (la última gana) y muestra fórmula, cifra, evidencia y avisos', async () => {
      await openForm();
      await pickLever('ECO_DRIVING');
      http.expectNone(`${PLAN_URL}/initiatives/estimate`);

      await type('[data-testid="in-saving_pct"]', '4');
      await type('[data-testid="in-saving_pct"]', '5,5');
      expect(text('[data-testid="estimate-loading"]')).toContain('Calculando');
      http.expectNone(`${PLAN_URL}/initiatives/estimate`);
      await sleep(ESTIMATE_DEBOUNCE_MS + 150);
      await settle();

      const req: TestRequest = http.expectOne(`${PLAN_URL}/initiatives/estimate`);

      expect(req.request.body['lever_code']).toBe('ECO_DRIVING');
      expect(req.request.body['inputs']).toEqual({ saving_pct: 5.5 });
      req.flush({ data: estimateDto(), meta: {} });
      await settle();

      expect(text('[data-testid="estimate-kg"]')).toContain('−45 t CO₂');
      expect(text('[data-testid="estimate-share"]')).toContain('4,5 % de tu línea base');
      expect(text('[data-testid="estimate-formula"]')).toContain('ΔK = K_S × p');
      expect(text('[data-testid="estimate-formula"]')).toContain('p = 5 %');
      expect(text('[data-testid="estimate-evidence"]')).toBe('Supuesto tuyo');
      expect(text('[data-testid="estimate-confidence"]')).toContain('Confianza media');
      expect(text('[data-testid="estimate-warning"]')).toContain('Tu rendimiento es de referencia');
      expect(text('[data-testid="estimate-panel"]')).toContain('Es una reducción esperada, no lograda');
    });

    it('con un valor inválido no pregunta al servidor y dice qué falta; el error de la estimación se muestra', async () => {
      await openForm();
      await pickLever('ECO_DRIVING');
      await type('[data-testid="in-saving_pct"]', '150');
      await sleep(ESTIMATE_DEBOUNCE_MS + 100);
      await settle();
      http.expectNone(`${PLAN_URL}/initiatives/estimate`);
      expect(text('[data-testid="estimate-idle"]')).toContain('Completa los datos');

      await type('[data-testid="in-saving_pct"]', '10');
      await sleep(ESTIMATE_DEBOUNCE_MS + 150);
      await settle();
      http.expectOne(`${PLAN_URL}/initiatives/estimate`).flush({ error: { code: 'LEVER_NOT_COMPUTABLE', message: 'x' } }, { status: 422, statusText: 'Unprocessable' });
      await settle();
      expect(q('[data-testid="estimate-error"]')).not.toBeNull();
    });

    it('avisa que una medida de eficiencia no se vería en el seguimiento cuando todo el rendimiento es de referencia', async () => {
      await openForm();
      await pickLever('ECO_DRIVING');

      expect(text('[data-testid="blind-note"]')).toContain('no se vería en el seguimiento');
    });

    it('valida al guardar (nombre, obligatorios) sin enviar nada y crea con las entradas como números', async () => {
      await openForm();
      q('[data-testid="form-submit"]')!.click();
      await settle();
      http.expectNone(`${PLAN_URL}/initiatives`);
      expect(q('[data-testid="lever-select"]')!.getAttribute('aria-invalid')).toBe('true');

      await pickLever('ECO_DRIVING');
      await type('[data-testid="field-name"]', 'Eco-conducción en rutas largas');
      await type('[data-testid="in-saving_pct"]', '5');
      await type('[data-testid="field-owner"]', 'Ana');
      await type('[data-testid="field-start"]', '2026-08-01');
      q('[data-testid="scope-fuel-DIESEL_B2"]')!.click();
      await settle();
      expect(text('[data-testid="scope-kg"]')).toContain('Aquí hay 900 t CO₂ de tu línea base');
      await sleep(ESTIMATE_DEBOUNCE_MS + 150);
      http.match(() => true);
      q('[data-testid="adopt-reference"]')!.click();
      await settle();
      q('[data-testid="form-submit"]')!.click();
      await settle();

      const req = http.expectOne(`${PLAN_URL}/initiatives`);

      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(jasmine.objectContaining({ lever_code: 'ECO_DRIVING', name: 'Eco-conducción en rutas largas', owner_label: 'Ana', start_date: '2026-08-01', adopted_reference_id: 'ref-1' }));
      expect(req.request.body['inputs']).toEqual({ saving_pct: 5 });
      expect(req.request.body['scope_filter']['fuel_codes']).toEqual(['DIESEL_B2']);
      req.flush({ data: initiativeDto({ id: 'new' }), meta: {} });
      await answerRefresh();

      await sleep(30);
      await settle();
      expect(q('dialog[data-testid="initiative-form"]')).toBeNull();
    });

    it('editar una iniciativa conserva su palanca (no se cambia) y envía la versión vigente; Esc con cambios pide confirmar', async () => {
      await open();
      q('[data-testid="card-i2"] .open')!.click();
      await settle();
      http.expectOne(`${PLAN_URL}/initiatives/i2`).flush({ data: initiativeDetailDto({ id: 'i2' }), meta: {} });
      await settle();
      q('[data-testid="detail-edit"]')!.click();
      await settle();

      expect(text('#if-title')).toBe('Editar iniciativa');
      expect(q<HTMLSelectElement>('[data-testid="lever-select"]')!.disabled).toBeTrue();
      expect(q<HTMLInputElement>('[data-testid="field-name"]')!.value).toBe('Capacitación de conductores');
      expect(q<HTMLInputElement>('[data-testid="in-saving_pct"]')!.value).toBe('5');

      await type('[data-testid="field-name"]', 'Capacitación 2026');
      const confirm = TestBed.inject(ConfirmService);

      q('[data-testid="form-close"]')!.click();
      await settle();
      expect(confirm.pending()!.title).toBe('¿Descartar los cambios?');
      confirm.pending()!.resolve(false);
      await settle();
      expect(q('dialog[data-testid="initiative-form"]')).not.toBeNull();

      http.match(() => true);
      q('[data-testid="form-submit"]')!.click();
      await settle();

      const req = http.expectOne(`${PLAN_URL}/initiatives/i2`);

      expect(req.request.method).toBe('PATCH');
      expect(req.request.body['row_version']).toBe(1);
      expect(req.request.body['name']).toBe('Capacitación 2026');
      expect(req.request.body['lever_code']).toBeUndefined();
    });

    it('un conflicto de versión al guardar deja el formulario abierto con lo escrito y el mensaje', async () => {
      await open();
      q('[data-testid="card-i2"] .open')!.click();
      await settle();
      http.expectOne(`${PLAN_URL}/initiatives/i2`).flush({ data: initiativeDetailDto({ id: 'i2' }), meta: {} });
      await settle();
      q('[data-testid="detail-edit"]')!.click();
      await settle();
      await type('[data-testid="field-name"]', 'Cambio mío');
      http.match(() => true);
      q('[data-testid="form-submit"]')!.click();
      await settle();
      http.expectOne(`${PLAN_URL}/initiatives/i2`).flush({ error: { code: 'ROW_VERSION_CONFLICT', message: 'x' } }, { status: 409, statusText: 'Conflict' });
      await settle();

      expect(text('[data-testid="form-error"]')).toContain('Otra persona cambió esta iniciativa');
      expect(q<HTMLInputElement>('[data-testid="field-name"]')!.value).toBe('Cambio mío');
      http.match(() => true);
    });
  });

  describe('cabe en la pantalla sin scroll', () => {
    const many = (n: number): InitiativeDto[] =>
      Array.from({ length: n }, (_, i) =>
        initiativeDto({ id: `m${i}`, name: `Iniciativa ${i + 1}`, status: (['IDEA', 'PLANNED', 'IN_PROGRESS', 'COMPLETED'] as const)[i % 4], estimate: est(String(10000 + i * 1000)), start_date: `2026-0${(i % 9) + 1}-01`, end_date: i % 2 ? `2027-0${(i % 9) + 1}-28` : null }),
      );

    const fits = (label: string): void => {
      const top = frame!.getBoundingClientRect().top;
      const bottom = Math.max(...Array.from(frame!.querySelectorAll('.card, app-tab-strip, .note, .col, .pager')).map((n) => n.getBoundingClientRect().bottom - top));

      expect(frame!.scrollHeight).withContext(`${label} (scroll)`).toBeLessThanOrEqual(frame!.clientHeight);
      expect(bottom).withContext(`${label} (último elemento)`).toBeLessThanOrEqual(frame!.clientHeight - 16);

      // Nada se corta por dentro: cada ficha, fila y barra que se dibuja entra completa en su región.
      const region = frame!.querySelector('[data-fit]')?.getBoundingClientRect();
      const items = Array.from(frame!.querySelectorAll('app-initiative-card, .tl-row, tbody tr'));

      if (region) for (const item of items) expect(item.getBoundingClientRect().bottom).withContext(`${label} (${item.tagName} cortado)`).toBeLessThanOrEqual(region.bottom + 1);
    };

    for (const width of [988, 1180]) {
      for (const innerHeight of [700, 800, 1000, 1200]) {
        it(`${width} px de ancho y ${innerHeight - 94} px de alto útil: tablero, línea de tiempo, lista y estado vacío no desbordan y paginan lo que no cabe`, async () => {
          await open({ list: many(24) });
          await mount(innerHeight - 94, width);
          fits(`Tablero ${innerHeight}`);
          expect(all('app-initiative-card').length).toBeGreaterThan(0);

          const pager = all('.col .pager button');

          if (innerHeight <= 800) expect(pager.length).toBeGreaterThan(0);

          q('[data-testid="view-timeline"]')!.click();
          await settle();
          await sleep(60);
          await settle();
          fits(`Línea de tiempo ${innerHeight}`);
          expect(all('.tl-row').length).toBeGreaterThan(0);

          q('[data-testid="view-list"]')!.click();
          await settle();
          await sleep(60);
          await settle();
          fits(`Lista ${innerHeight}`);
          expect(all('tbody tr').length).toBeGreaterThan(0);
          expect(all('tbody tr').length).toBeLessThanOrEqual(innerHeight - 94 > 706 ? 24 : 12);
          expect(q('[data-testid="list-next"]')).not.toBeNull();
        });
      }

      it(`${width} px de ancho: el estado vacío entra a 700 y a 1200 px`, async () => {
        for (const innerHeight of [700, 1200]) {
          await open({ list: [] });
          await mount(innerHeight - 94, width);
          fits(`Vacío ${innerHeight}`);
          http.match(() => true);
          frame!.remove();
          fixture.destroy();
          TestBed.resetTestingModule();
        }
      });
    }

    const LONG_NAME = 'Renovación gradual de la flota de tractocamiones hacia motores de gas natural vehicular en rutas troncales de larga distancia';

    for (const innerHeight of [700, 800, 1000, 1200]) {
      it(`nombres largos a ${innerHeight - 94} px de alto útil: el título se parte en 2 líneas (1 en el nivel compacto), conserva el nombre completo en title, nada se corta y todo cabe sin scroll`, async () => {
        const long = many(24).map((d, i) => ({ ...d, name: `${LONG_NAME} ${i + 1}`, ...(i === 1 ? { lever_code: 'CUSTOM', evidence_kind: 'DECLARED' as const, declared_accepted_at: null } : {}) }));

        await open({ list: long, roles: ['ORG_ANALYST'] });
        await mount(innerHeight - 94, 988);
        fits(`Tablero largo ${innerHeight}`);

        const lines = innerHeight - 94 < 640 ? '1' : '2';
        const titles = all('app-initiative-card .open');

        expect(titles.length).toBeGreaterThan(0);
        for (const t of titles) {
          expect(getComputedStyle(t).getPropertyValue('-webkit-line-clamp')).toBe(lines);
          expect(t.getAttribute('title')).toContain(LONG_NAME);
          expect(t.getBoundingClientRect().height).toBeLessThanOrEqual(Number(lines) * 18 + 1);
          expect(t.getBoundingClientRect().height).withContext('el título no se aplasta').toBeGreaterThanOrEqual(Number(lines) * 17 - 1);
        }
        // Ninguna ficha corta su contenido por dentro (el motivo escrito de las bloqueadas incluido).
        for (const card of all('app-initiative-card article')) expect(card.scrollHeight).withContext(`${innerHeight} ficha ${card.dataset['cardId']}`).toBeLessThanOrEqual(card.clientHeight + 1);
        for (const why of all('[data-testid="card-why"]')) expect(why.scrollWidth).withContext('motivo cortado').toBeLessThanOrEqual(why.clientWidth + 1);

        q('[data-testid="view-timeline"]')!.click();
        await settle();
        await sleep(60);
        await settle();
        fits(`Línea de tiempo larga ${innerHeight}`);
        expect(all('.tl-row button.open').map((b) => b.getAttribute('title')).filter((t) => !(t ?? '').includes(LONG_NAME))).withContext('títulos de la línea de tiempo').toEqual([]);

        q('[data-testid="view-list"]')!.click();
        await settle();
        await sleep(60);
        await settle();
        fits(`Lista larga ${innerHeight}`);
        expect(all('tbody tr .open').map((b) => b.getAttribute('title')).filter((t) => !(t ?? '').includes(LONG_NAME))).withContext('títulos de la lista').toEqual([]);
      });
    }

    it('un alto mayor muestra más fichas por columna y más contenido en cada una', async () => {
      await open({ list: many(40) });
      await mount(706, 1180);
      const low = all('app-initiative-card').length;

      frame!.style.height = '1106px';
      await sleep(120);
      await settle();
      const tall = all('app-initiative-card').length;

      expect(tall).toBeGreaterThan(low);
      expect(q('[data-testid="card-scope"]')).not.toBeNull();
      flushSync();
    });

    it('el tablero pasa de página en la columna con «Siguientes» y el contador avisa con aria-live', async () => {
      await open({ list: many(40) });
      await mount(706, 1180);

      const first = all('[data-testid="col-IDEA"] app-initiative-card').map((c) => c.querySelector('article')!.getAttribute('data-card-id'));
      const next = q('[data-testid="col-IDEA"] button[aria-label="Siguientes en Idea"]')!;

      expect(q('[data-testid="col-IDEA"] .pager span')!.getAttribute('aria-live')).toBe('polite');
      next.click();
      await settle();

      const second = all('[data-testid="col-IDEA"] app-initiative-card').map((c) => c.querySelector('article')!.getAttribute('data-card-id'));

      expect(second.length).toBeGreaterThan(0);
      expect(second.some((id) => first.includes(id))).toBeFalse();
    });
  });

  describe('accesibilidad', () => {
    it('cada columna es una región con nombre, las fichas son botones con nombre y los conmutadores dicen su estado', async () => {
      await open();

      expect(q('[data-testid="board"]')!.getAttribute('role')).toBe('group');
      expect(all('section.col').every((s) => !!s.getAttribute('aria-labelledby'))).toBeTrue();
      expect(all('[data-testid="card-open"]').every((b) => b.tagName === 'BUTTON' && !!b.textContent!.trim())).toBeTrue();
      expect(q('[data-testid="filter-stale"]')!.getAttribute('aria-pressed')).toBe('false');
      expect(q('[data-testid="announce"]')!.getAttribute('aria-live')).toBe('polite');
    });
  });
});
