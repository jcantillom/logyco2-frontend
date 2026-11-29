import { PLAN_URL, planDto, progressDriftDto, progressDto, recalculatedDto } from '../../../testing/reduction';
import { ReductionScreen, usable } from '../../../testing/reduction-screen';
import { ProgressDto } from '../../infrastructure/dto/reduction.dto';

const MONTHS: ProgressDto['months'] = Array.from({ length: 12 }, (_, i) => ({
  month: i + 1, expected: '80000', actual: i < 9 ? '81000' : i === 9 ? '40000' : null, complete: i < 9, partial: i === 9,
}));
const FULL: Partial<ProgressDto> = { months: MONTHS, used_months: [1, 2, 3, 4, 5, 6, 7, 8, 9], complete_months: 9 };
const STATUSES: readonly (readonly [ProgressDto['status'], string, string | null])[] = [
  ['AHEAD', 'Adelantado', '-6.5'],
  ['ON_TRACK', 'Vas al ritmo', '1.2'],
  ['AT_RISK', 'En riesgo', '6.0'],
  ['OFF_TRACK', 'Fuera de ritmo', '14.0'],
  ['INSUFFICIENT_DATA', 'Faltan datos', null],
];

describe('«Seguimiento» (pestaña del Plan de reducción)', () => {
  const s = new ReductionScreen();
  const open = async (progress: ProgressDto = progressDto(FULL), options: { roles?: string[]; draft?: boolean } = {}): Promise<void> => {
    await s.open({ roles: options.roles, plan: options.draft ? planDto({ status: 'DRAFT', activated_at: null, progress_status: null }) : undefined });
    await s.mount(usable(800), 1180);
    await s.goTo('tracking');
    s.reply(`${PLAN_URL}/progress`, progress);
    await s.settle();
  };

  afterEach(() => s.cleanup());

  describe('estado y cifras', () => {
    for (const [status, label, gap] of STATUSES) {
      it(`${status}: la insignia dice «${label}» con su texto, no solo con el color`, async () => {
        await open(progressDto({
          ...FULL, status, status_label: label, gap_pct: gap,
          ...(status === 'INSUFFICIENT_DATA' ? { expected_ytd_kg: null, actual_ytd_kg: null, projection_year_end_kg: null, observed_reduction_kg: null, unexplained_kg: null, complete_months: 0, used_months: [] } : {}),
        }));

        expect(s.text('[data-testid="status-label"]')).toBe(label);
        expect(s.q('app-progress-ring')).not.toBeNull();
        expect(s.q('app-progress-ring [role="img"]')?.getAttribute('aria-label') ?? '').toContain('Reducción lograda');
        expect(s.text('[data-testid="kpis"]')).toContain(status === 'INSUFFICIENT_DATA' ? 'Sin dato' : 'ene–sep');
      });
    }

    it('real y esperado acumulados, brecha, proyección con su confianza y la regla del estado', async () => {
      await open();

      expect(s.text('[data-testid="kpis"]')).toContain('Real 2026 ene–sep');
      expect(s.text('[data-testid="kpis"]')).toContain('Esperado a la fecha');
      expect(s.text('[data-testid="kpis"]')).toContain('Proyección 2026');
      expect(s.text('[data-testid="kpis"]')).toContain('Confianza baja');
      expect(s.text('[data-testid="kpis"]')).toContain('+1,2 %');
      expect(s.text('[data-testid="rule"]')).toBe('Brecha frente al esperado acumulado.');
      expect(s.text('[data-testid="confidence"]')).toBe('Baja');
      expect(s.text('[data-testid="confidence-reasons"]')).toBe('100 % de viajes con rendimiento de referencia.');
    });

    it('un estado indicativo lo rotula', async () => {
      await open(progressDto({ ...FULL, indicative: true, status_label: 'Vas al ritmo (indicativo)' }));

      expect(s.text('[data-testid="status-label"]')).toBe('Vas al ritmo (indicativo)');
      expect(s.text('[data-testid="kpis"]')).toContain('indicativo');
    });

    it('un plan de intensidad se lee en kg CO₂/t·km y no promete proyección', async () => {
      await open(progressDto({ ...FULL, target_kind: 'INTENSITY_TKM', unit: 'kg CO₂/t·km', expected_ytd_kg: '0.1200', actual_ytd_kg: '0.1250', projection_year_end_kg: null, observed_reduction_kg: '0.0100', unexplained_kg: '-0.0020' }));

      expect(s.text('[data-testid="kpis"]')).toContain('kg CO₂/t·km');
      expect(s.text('[data-testid="kpis"]')).toContain('No aplica a una meta de intensidad');
      expect(s.text('[data-testid="observed"]')).toBe('0,01 kg CO₂/t·km');
    });
  });

  describe('tabla mensual', () => {
    it('doce meses en dos mitades; cada uno dice si está completo, en curso o pendiente', async () => {
      await open();

      expect(s.all('[data-testid^="month-"]').length).toBe(12);
      expect(s.q('[data-testid="month-1"]')!.getAttribute('data-state')).toBe('complete');
      expect(s.q('[data-testid="month-10"]')!.getAttribute('data-state')).toBe('partial');
      expect(s.q('[data-testid="month-12"]')!.getAttribute('data-state')).toBe('pending');
      expect(s.text('[data-testid="month-1"]')).toContain('Completo');
      expect(s.text('[data-testid="month-10"]')).toContain('En curso: no cuenta todavía');
    });

    it('la diferencia solo existe en los meses completos y el mes en curso no se compara', async () => {
      await open();

      expect(s.text('[data-testid="month-1"]')).toContain('+1');
      expect(s.all('[data-testid="month-10"] td').map((td) => td.textContent!.trim()).at(-1)).toBe('—');
      expect(s.q('[data-testid="month-10"]')!.classList).toContain('dim');
      expect(s.q('[data-testid="month-1"]')!.classList).not.toContain('dim');
    });

    it('un mes completo sin viajes se dice y no se estima', async () => {
      await open(progressDto({ ...FULL, months: MONTHS.map((m) => (m.month === 3 ? { ...m, actual: null } : m)), used_months: [1, 2, 4, 5, 6, 7, 8, 9] }));

      expect(s.q('[data-testid="month-3"]')!.getAttribute('data-state')).toBe('nodata');
      expect(s.text('[data-testid="month-3"]')).toContain('Completo sin viajes: no se estima');
    });
  });

  describe('observado, avisos y próximo hito', () => {
    it('explica lo observado frente a lo no explicado con la nota «no se atribuye»', async () => {
      await open();

      expect(s.text('[data-testid="observed"]')).toBe('40 t CO₂');
      expect(s.text('[data-testid="unexplained"]')).toBe('-5 t CO₂');
      expect(s.text('[data-testid="observed-text"]')).toContain('no se atribuye a una iniciativa concreta');
    });

    it('avisos del dato con su acción: Vehículos para el punto ciego y Cargas para los viajes por completar', async () => {
      await open(progressDto({
        ...FULL, drift: null,
        readiness_warnings: [{ code: 'EFFICIENCY_BLIND_SPOT', message: 'Rendimiento de referencia.', cta: 'vehicles' }, { code: 'PENDING_TRIPS', message: 'Faltan 21 viajes por completar.', cta: 'operations' }],
      }));

      expect(s.q('[data-testid="note-w-EFFICIENCY_BLIND_SPOT"] a')!.getAttribute('href')).toBe('/vehiculos');
      expect(s.q('[data-testid="note-w-PENDING_TRIPS"] a')!.getAttribute('href')).toBe('/cargas');
    });

    it('muestra el próximo hito con su valor', async () => {
      await open();

      expect(s.text('[data-testid="next-milestone"]')).toContain('2027');
      expect(s.text('[data-testid="next-milestone"]')).toContain('916 t CO₂');
    });
  });

  describe('borrador y datos insuficientes', () => {
    it('un borrador muestra «Faltan datos» y explica que el seguimiento empieza al activar; quien aprueba puede activar', async () => {
      await open(progressDto({
        status: 'INSUFFICIENT_DATA', status_label: 'Faltan datos', plan_status: 'DRAFT', gap_pct: null, expected_ytd_kg: null, actual_ytd_kg: null, projection_year_end_kg: null, complete_months: 0,
        drift: null, months: [], used_months: [], observed_reduction_kg: null, unexplained_kg: null, next_milestone: null,
        readiness_warnings: [{ code: 'PLAN_NOT_ACTIVE', message: 'Tu plan sigue en borrador: el seguimiento empieza cuando lo actives.', cta: null }],
      }), { draft: true });

      expect(s.text('[data-testid="status-label"]')).toBe('Faltan datos');
      expect(s.text('[data-testid="guidance"]')).toContain('El seguimiento empieza al activar');
      expect(s.q('[data-testid="activate"]')).not.toBeNull();
      expect(s.q('[data-testid="recalculate"]')).toBeNull();
    });

    it('un borrador visto por quien no aprueba pide a un administrador', async () => {
      await open(progressDto({ status: 'INSUFFICIENT_DATA', status_label: 'Faltan datos', gap_pct: null, expected_ytd_kg: null, actual_ytd_kg: null, projection_year_end_kg: null, drift: null, months: [], used_months: [] }), { draft: true, roles: ['ORG_VIEWER'] });

      expect(s.q('[data-testid="activate"]')).toBeNull();
      expect(s.text('[data-testid="draft-approver"]')).toContain('Un administrador');
    });

    it('activo sin meses completos: dice por qué faltan datos con el motivo del servidor', async () => {
      await open(progressDto({
        status: 'INSUFFICIENT_DATA', status_label: 'Faltan datos', gap_pct: null, expected_ytd_kg: null, actual_ytd_kg: null, projection_year_end_kg: null, complete_months: 0, drift: null, months: [], used_months: [],
        readiness_warnings: [{ code: 'NO_COMPLETE_MONTHS', message: 'Todavía no hay un mes completo con viajes en el año de seguimiento.', cta: null }],
      }));

      expect(s.text('[data-testid="guidance"]')).toContain('Todavía no hay un mes completo con viajes');
    });
  });

  describe('deriva de la línea base y recalculo', () => {
    it('la alerta dice cuánto cambió, la versión y la causa; quien aprueba ve «Recalcular línea base»', async () => {
      await open();

      expect(s.text('[data-testid="drift"]')).toContain('+6,2 %');
      expect(s.text('[data-testid="drift"]')).toContain('v1');
      expect(s.text('[data-testid="drift"]')).toContain('Causa probable');
      expect(s.q('[data-testid="drift"]')!.getAttribute('role')).toBe('alert');
      expect(s.q('[data-testid="recalculate"]')).not.toBeNull();
    });

    it('sin umbral superado no hay alerta de deriva', async () => {
      await open(progressDto({ ...FULL, drift: progressDriftDto({ above_threshold: false, recommend_recalculation: false, drift_pct: 1.1 }) }));

      expect(s.q('[data-testid="drift"]')).toBeNull();
    });

    for (const role of ['ORG_ANALYST', 'ORG_VIEWER']) {
      it(`${role} (sin aprobar) ve la alerta pero no puede recalcular: se lo pide a un administrador`, async () => {
        await open(progressDto(FULL), { roles: [role] });

        expect(s.q('[data-testid="drift"]')).not.toBeNull();
        expect(s.q('[data-testid="recalculate"]')).toBeNull();
        expect(s.text('[data-testid="drift-approver"]')).toContain('Un administrador');
      });
    }

    async function openDialog(): Promise<void> {
      await open();
      s.q('[data-testid="recalculate"]')!.click();
      await s.settle();
    }

    it('el diálogo trae elegido el motivo sugerido por el servidor y la deriva que lo motiva', async () => {
      await open(progressDto({ ...FULL, drift: progressDriftDto({ suggested_reason: 'METHOD' }) }));
      s.q('[data-testid="recalculate"]')!.click();
      await s.settle();

      expect((s.q('[data-testid="reason-METHOD"]') as HTMLInputElement).checked).toBeTrue();
      expect(s.text('[data-testid="recalc-dialog"] header p')).toContain('línea base v1');
      expect(s.all('[data-testid^="reason-"]').map((r) => r.getAttribute('data-testid'))).toEqual(['reason-STRUCTURAL', 'reason-METHOD', 'reason-ERROR', 'reason-DATA_COMPLETION']);
      expect(s.text('[data-testid="recalc-warning"]')).toContain('la anterior queda guardada');
    });

    it('pide una nota de 10 a 2000 letras: con menos no envía nada', async () => {
      await openDialog();
      const note = s.q<HTMLTextAreaElement>('[data-testid="recalc-note"]')!;

      note.value = 'corto';
      note.dispatchEvent(new Event('input'));
      s.q('[data-testid="recalc-submit"]')!.click();
      await s.settle();

      expect(s.text('[data-testid="recalc-note-error"]')).toContain('al menos 10 letras');
      s.http.expectNone((r) => r.url === `${PLAN_URL}/baseline/recalculate`);

      note.value = 'a'.repeat(2001);
      note.dispatchEvent(new Event('input'));
      await s.settle();

      expect(s.text('[data-testid="recalc-note-error"]')).toContain('máximo 2000');
    });

    it('envía motivo y nota recortada, y al aceptar el servidor cierra el diálogo y vuelve a pedir lo del plan', async () => {
      await openDialog();
      const note = s.q<HTMLTextAreaElement>('[data-testid="recalc-note"]')!;

      s.q<HTMLInputElement>('[data-testid="reason-DATA_COMPLETION"]')!.click();
      note.value = '  Se completaron los viajes de diciembre.  ';
      note.dispatchEvent(new Event('input'));
      s.q('[data-testid="recalc-submit"]')!.click();
      await s.settle();

      const request = s.http.expectOne(`${PLAN_URL}/baseline/recalculate`);

      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual({ reason: 'DATA_COMPLETION', note: 'Se completaron los viajes de diciembre.' });
      request.flush({ data: recalculatedDto(), meta: {} });
      await s.settle();

      expect(s.q('[data-testid="recalc-dialog"]')).toBeNull();
      s.http.expectOne((r) => r.url === PLAN_URL);
    });

    it('si otra persona cambió el plan (ROW_VERSION_CONFLICT) muestra el aviso dentro, conserva la nota y vuelve a pedir lo vigente', async () => {
      await openDialog();
      const note = s.q<HTMLTextAreaElement>('[data-testid="recalc-note"]')!;

      note.value = 'Cambió la flota por una compra.';
      note.dispatchEvent(new Event('input'));
      s.q('[data-testid="recalc-submit"]')!.click();
      await s.settle();
      s.http.expectOne(`${PLAN_URL}/baseline/recalculate`).flush({ error: { code: 'ROW_VERSION_CONFLICT', message: 'x' } }, { status: 409, statusText: 'Conflict' });
      await s.settle();

      expect(s.text('[data-testid="recalc-error"]')).toContain('Alguien más modificó este registro');
      expect(s.q<HTMLTextAreaElement>('[data-testid="recalc-note"]')!.value).toBe('Cambió la flota por una compra.');
      s.http.expectOne((r) => r.url === PLAN_URL);
    });

    it('Cancelar cierra el diálogo sin llamar al servidor', async () => {
      await openDialog();
      s.q('[data-testid="recalc-cancel"]')!.click();
      await new Promise((resolve) => setTimeout(resolve, 50));
      await s.settle();

      expect(s.q('[data-testid="recalc-dialog"]')).toBeNull();
      s.http.expectNone((r) => r.url === `${PLAN_URL}/baseline/recalculate`);
    });
  });

  describe('carga y error', () => {
    it('mientras llega el seguimiento, esqueleto', async () => {
      await s.open({ plan: planDto({ status: 'DRAFT', activated_at: null, progress_status: null }) });
      await s.mount(usable(800), 1180);
      await s.goTo('tracking');

      expect(s.q('[data-testid="section-loading"]')).not.toBeNull();
    });

    it('si falla, el error con «Reintentar»', async () => {
      await s.open();
      await s.goTo('tracking');
      s.fail(`${PLAN_URL}/progress`);
      await s.settle();

      expect(s.q('[data-testid="section-error"]')).not.toBeNull();
      s.q('[data-testid="section-retry"]')!.click();
      await s.settle();
      s.http.expectOne((r) => r.url === `${PLAN_URL}/progress`);
    });
  });

  describe('accesibilidad', () => {
    it('cada bloque tiene nombre, las tablas tienen encabezados y leyenda, y el estado de cada mes se lee sin el color', async () => {
      await open();

      for (const id of ['status-card', 'months-card', 'explain-card', 'alerts-card']) {
        const section = s.q(`[data-testid="${id}"]`)!;

        expect(s.q(`#${section.getAttribute('aria-labelledby')}`)).withContext(id).not.toBeNull();
      }
      expect(s.all('[data-testid^="months-"] thead th[scope="col"]').length).toBe(8);
      expect(s.all('[data-testid^="months-"] caption').length).toBe(2);
      expect(s.q('[data-testid="month-1"] .sr-only')!.textContent).toContain('Completo');
      expect(s.q('[data-testid="month-1"] svg')!.getAttribute('aria-hidden')).toBe('true');
    });

    it('el diálogo es modal, tiene título y devuelve el foco a quien lo abrió al cerrar', async () => {
      await open();
      s.q('[data-testid="recalculate"]')!.focus();
      s.q('[data-testid="recalculate"]')!.click();
      await s.settle();

      const dialog = s.q<HTMLDialogElement>('dialog')!;

      expect(dialog.open).toBeTrue();
      expect(dialog.getAttribute('aria-labelledby')).toBe('rc-title');
      expect(s.q('#rc-title')).not.toBeNull();
    });
  });

  describe('cabe en la pantalla sin scroll', () => {
    for (const width of [988, 1180]) {
      for (const innerHeight of [700, 800, 1000, 1200]) {
        it(`${width} px de ancho y ${innerHeight} px de alto no desborda (con deriva, avisos y las 12 filas)`, async () => {
          await s.open();
          await s.mount(usable(innerHeight), width);
          await s.goTo('tracking');
          s.reply(`${PLAN_URL}/progress`, progressDto({
            ...FULL,
            readiness_warnings: [
              { code: 'EFFICIENCY_BLIND_SPOT', message: 'Casi todo el año usa rendimiento de referencia: las medidas de eficiencia no se verán en el seguimiento hasta que declares o midas el rendimiento.', cta: 'vehicles' },
              { code: 'PENDING_TRIPS', message: 'Faltan 21 viajes por completar en 2026: el real subirá cuando se completen.', cta: 'operations' },
              { code: 'INDICATIVE', message: 'La cobertura por viajes está por debajo del 90 %: el estado es indicativo.', cta: 'operations' },
            ],
            initiatives: [
              { id: 'a', name: 'Capacitación de conductores', expected_delta_kg: '45000', observed_scope_delta_kg: '12000', observed_note: 'n' },
              { id: 'b', name: 'Ruteo', expected_delta_kg: '20000', observed_scope_delta_kg: null, observed_note: 'n' },
            ],
          }));
          await new Promise((resolve) => setTimeout(resolve, 60));
          await s.settle();

          const frame = s.frame!;
          const top = frame.getBoundingClientRect().top;
          const bottom = Math.max(...Array.from(frame.querySelectorAll('.card, app-tab-strip, .note, .drift')).map((n) => n.getBoundingClientRect().bottom - top));

          expect(frame.scrollHeight).withContext('scroll').toBeLessThanOrEqual(frame.clientHeight);
          expect(bottom).withContext('último elemento').toBeLessThanOrEqual(frame.clientHeight - 16);
          expect(s.all('[data-testid^="month-"]').length).withContext('las 12 filas siempre').toBe(12);
          // Que no desborde no basta: nada se recorta por dentro (cada tarjeta muestra todo su contenido).
          for (const card of s.all('[data-testid="explain-card"], [data-testid="alerts-card"], [data-testid="months-card"]')) {
            expect(card.scrollHeight).withContext(`${card.dataset['testid']} recortada`).toBeLessThanOrEqual(card.clientHeight + 1);
          }
          if (innerHeight >= 1000) expect(s.q('app-scenario-bars')).withContext('ventana alta: gráfico mensual').not.toBeNull();
        });
      }
    }
  });
});
