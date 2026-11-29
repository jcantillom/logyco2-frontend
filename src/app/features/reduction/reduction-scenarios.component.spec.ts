import { PLAN_URL, planDto, progressDto, scenariosDto } from '../../../testing/reduction';
import { ReductionScreen, usable } from '../../../testing/reduction-screen';
import { ScenariosDto } from '../../infrastructure/dto/reduction.dto';

const THREE_STEPS: ScenariosDto['waterfall'] = [
  { initiative_id: 'i1', name: 'Conducción eficiente', delta_kg: '30000', status: 'IN_PROGRESS', evidence_kind: 'ASSUMED' },
  { initiative_id: 'i2', name: 'Ruteo', delta_kg: '10000', status: 'PLANNED', evidence_kind: 'COMPUTED' },
  { initiative_id: 'i3', name: 'Medida declarada', delta_kg: '5000', status: 'PLANNED', evidence_kind: 'DECLARED' },
];
const FULL_COST: ScenariosDto['cost'] = {
  annual_saving_cop: '24000000', investment_cop: '80000000', payback_years: '3.3', cost_per_tco2_cop: '150000',
  price_reference: { valid_on: '2026-11-01', min_cop: '7089', max_cop: '11800', average_cop: '9300', indicator: 'FUEL_ACPM_PRICE', unit: 'COP/gal', source: 'MinEnergía', areas: 12 },
  price_references: [], complete: false, notes: ['Precio de referencia, no tu precio de compra.'],
  per_initiative: [
    { initiative_id: 'i1', name: 'Conducción eficiente', annual_saving_cop: '12000000', net_annual_saving_cop: '12000000', investment_cop: '30000000', payback_years: '2.5', cost_per_tco2_cop: '90000', price_source: 'USER', missing: [] },
    { initiative_id: 'i2', name: 'Ruteo', annual_saving_cop: null, net_annual_saving_cop: null, investment_cop: null, payback_years: null, cost_per_tco2_cop: null, price_source: 'NONE', missing: ['precio de referencia de diésel'] },
  ],
};
const BIG: Partial<ScenariosDto> = {
  waterfall: THREE_STEPS, ambition_gap_kg: '15000', ambition_met: false, cost: FULL_COST,
  waterfall_summary: { year: 2026, unit: 'kg CO₂', start: '1000000', end: '955000', target: '940000', steps_total_kg: '45000' },
  years: [
    { year: 2026, without_measures: '1000000', committed: '990000', plan: '955000', target: '958000', actual: null },
    { year: 2027, without_measures: '1000000', committed: '980000', plan: '930000', target: '916000', actual: null },
    { year: 2030, without_measures: '1000000', committed: '960000', plan: '800000', target: '790000', actual: null },
  ],
};

describe('«Escenarios» (pestaña del Plan de reducción)', () => {
  const s = new ReductionScreen();
  const open = async (scenarios: ScenariosDto = scenariosDto(BIG), options: { roles?: string[] } = {}): Promise<void> => {
    await s.open({ roles: options.roles });
    await s.mount(usable(800), 1180);
    await s.goTo('scenarios');
    s.reply(`${PLAN_URL}/scenarios`, scenarios);
    s.reply(`${PLAN_URL}/progress`, progressDto());
    await s.settle();
  };

  afterEach(() => s.cleanup());

  it('se registra como pestaña «Escenarios» antes de «Seguimiento»', async () => {
    await s.open();

    const labels = s.all('[role="tab"]').map((t) => t.textContent!.trim());

    expect(labels.indexOf('Escenarios')).toBe(labels.indexOf('Iniciativas') + 1);
    expect(labels.indexOf('Seguimiento')).toBe(labels.indexOf('Escenarios') + 1);
  });

  it('muestra la cascada del año meta, el comparador por año y lo que falta para la meta', async () => {
    await open();

    expect(s.text('#sc-wf')).toBe('Cascada de reducción 2026');
    expect(s.q('app-waterfall-chart')).not.toBeNull();
    expect(s.q('app-scenario-bars')).not.toBeNull();
    expect(s.text('[data-testid="ambition"]')).toBe('Te faltan 15 t CO₂ al año para la meta 2030.');
  });

  it('el costo-beneficio dice «n/d» donde falta el dato, la fuente del precio y qué falta; nunca cero', async () => {
    await open();

    expect(s.text('[data-testid="cost-i1"]')).toContain('$ 12.000.000');
    expect(s.text('[data-testid="cost-i1"]')).toContain('Tu precio');
    expect(s.text('[data-testid="cost-i2"]')).toContain('n/d');
    expect(s.q('[data-testid="cost-i2"] td')!.getAttribute('title')).toBe('precio de referencia de diésel');
    expect(s.text('[data-testid="cost-total"]')).toContain('3,3 años');
    expect(s.text('[data-testid="price-reference"]')).toContain('Promedio $ 9.300');
    expect(s.text('[data-testid="price-reference"]')).toContain('vigente el');
    expect(s.text('[data-testid="cost-note"]')).toBe('Precio de referencia, no tu precio de compra.');
  });

  it('sin precio, inversión ni vida útil, los totales son «n/d» y no cero', async () => {
    await open(scenariosDto({ ...BIG, cost: { ...FULL_COST, annual_saving_cop: null, investment_cop: null, payback_years: null, cost_per_tco2_cop: null, price_reference: null, per_initiative: [] } }));

    expect(s.all('[data-testid="cost-total"] td').map((td) => td.textContent!.trim())).toEqual(['n/d', 'n/d', 'n/d', 'n/d', '']);
    expect(s.text('[data-testid="price-reference"]')).toContain('Sin precio de referencia');
  });

  it('separa lo esperado de lo observado, con la nota de honestidad y el crecimiento declarado', async () => {
    await open();

    expect(s.text('[data-testid="expected"]')).toBe('45 t CO₂/año');
    expect(s.text('[data-testid="observed"]')).toBe('40 t CO₂');
    expect(s.text('[data-testid="honesty"]')).toContain('no una reducción lograda');
    expect(s.text('[data-testid="honesty"]')).toContain('no se atribuye a una iniciativa');
    expect(s.text('[data-testid="growth"]')).toBe('0 % al año');
    expect(s.text('[data-testid="base-ref"]')).toBe('2025 · v1');
  });

  it('el aviso de punto ciego de eficiencia del seguimiento sale con su atajo a Vehículos', async () => {
    await open();

    expect(s.text('[data-testid="note-w-EFFICIENCY_BLIND_SPOT"]')).toContain('Tu rendimiento es de referencia.');
    expect(s.q('[data-testid="note-w-EFFICIENCY_BLIND_SPOT"] a')!.getAttribute('href')).toBe('/vehiculos');
  });

  it('las iniciativas que ya no se pueden estimar se listan aparte', async () => {
    await open(scenariosDto({ ...BIG, excluded_initiatives: [{ initiative_id: 'i9', name: 'Renovación', code: 'LEVER_NOT_COMPUTABLE', message: 'Su palanca no se puede cuantificar todavía.' }] }));

    expect(s.text('[data-testid="excluded"]')).toBe('No suman: Renovación');
    expect(s.q('[data-testid="excluded"]')!.getAttribute('title')).toContain('Su palanca no se puede cuantificar todavía.');
  });

  it('si el plan supera la meta lo dice en positivo', async () => {
    await open(scenariosDto({ ...BIG, ambition_gap_kg: '-4000', ambition_met: true }));

    expect(s.text('[data-testid="ambition"]')).toBe('Tu plan supera la meta 2030 por 4 t CO₂ al año.');
  });

  it('un borrador usa la línea base en vivo: avisa y no pide el seguimiento', async () => {
    await s.open({ plan: planDto({ status: 'DRAFT', activated_at: null, progress_status: null }) });
    await s.goTo('scenarios');
    s.reply(`${PLAN_URL}/scenarios`, scenariosDto({ ...BIG, plan_status: 'DRAFT', baseline_version: null, warnings: [{ code: 'PLAN_NOT_ACTIVE', message: 'El plan sigue en borrador: los escenarios usan la línea base EN VIVO del año.', cta: null }] }));
    await s.settle();

    expect(s.text('[data-testid="note-w-PLAN_NOT_ACTIVE"]')).toContain('línea base EN VIVO');
    expect(s.text('[data-testid="base-ref"]')).toBe('2025 · en vivo');
    s.http.expectNone((r) => r.url === `${PLAN_URL}/progress`);
  });

  it('si el servidor falla muestra el error en cada bloque y «Reintentar» lo vuelve a pedir', async () => {
    await s.open();
    await s.goTo('scenarios');
    s.fail(`${PLAN_URL}/scenarios`, 422, 'BASELINE_NOT_AVAILABLE');
    s.reply(`${PLAN_URL}/progress`, progressDto());
    await s.settle();

    expect(s.all('[data-testid="section-error"]').length).toBe(2);
    s.all('[data-testid="section-retry"]')[0].click();
    await s.settle();
    s.http.expectOne((r) => r.url === `${PLAN_URL}/scenarios`);
  });

  it('mientras llegan los datos hay esqueletos, no cifras vacías', async () => {
    await s.open();
    await s.goTo('scenarios');

    expect(s.all('[data-testid="section-loading"]').length).toBeGreaterThan(0);
    expect(s.q('[data-testid="cost-table"]')).toBeNull();
  });

  it('quien solo lee (ORG_VIEWER) ve todo: la pantalla no tiene acciones de escritura', async () => {
    await open(scenariosDto(BIG), { roles: ['ORG_VIEWER'] });

    expect(s.q('[data-testid="cost-table"]')).not.toBeNull();
    expect(s.all('.card button')).toEqual([]);
  });

  describe('accesibilidad', () => {
    it('cada bloque tiene nombre, la tabla tiene encabezados y el costo se lee sin el color', async () => {
      await open();

      for (const id of ['waterfall-card', 'comparator-card', 'cost-card', 'assumptions-card']) {
        const section = s.q(`[data-testid="${id}"]`)!;

        expect(section.getAttribute('aria-labelledby')).withContext(id).toBeTruthy();
        expect(s.q(`#${section.getAttribute('aria-labelledby')}`)).withContext(id).not.toBeNull();
      }
      expect(s.all('[data-testid="cost-table"] thead th[scope="col"]').length).toBe(6);
      expect(s.all('[data-testid="cost-table"] tbody th[scope="row"]').length).toBeGreaterThan(0);
      expect(s.all('[role="img"]').length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('cabe en la pantalla sin scroll', () => {
    for (const width of [988, 1180]) {
      for (const innerHeight of [700, 800, 1000, 1200]) {
        it(`${width} px de ancho y ${innerHeight} px de alto no desborda y los gráficos no quedan aplastados`, async () => {
          await s.open();
          await s.mount(usable(innerHeight), width);
          await s.goTo('scenarios');
          s.reply(`${PLAN_URL}/scenarios`, scenariosDto({ ...BIG, excluded_initiatives: [{ initiative_id: 'i9', name: 'Renovación', code: 'X', message: 'm' }] }));
          s.reply(`${PLAN_URL}/progress`, progressDto());
          await new Promise((resolve) => setTimeout(resolve, 60));
          await s.settle();

          const frame = s.frame!;
          const top = frame.getBoundingClientRect().top;
          const bottom = Math.max(...Array.from(frame.querySelectorAll('.card, app-tab-strip, .note')).map((n) => n.getBoundingClientRect().bottom - top));

          expect(frame.scrollHeight).withContext('scroll').toBeLessThanOrEqual(frame.clientHeight);
          expect(bottom).withContext('último elemento').toBeLessThanOrEqual(frame.clientHeight - 16);
          expect(s.q('app-waterfall-chart')!.getBoundingClientRect().height).withContext('alto de la cascada').toBeGreaterThanOrEqual(110);
          expect(s.q('app-scenario-bars')!.getBoundingClientRect().height).withContext('alto del comparador').toBeGreaterThanOrEqual(110);
          expect(s.q('[data-testid="cost-card"]')!.getBoundingClientRect().height).withContext('costo visible').toBeGreaterThan(60);
          if (innerHeight >= 1000) expect(s.all('[data-testid^="cost-i"]').length).withContext('ventana alta usa el espacio con más filas').toBeGreaterThanOrEqual(2);
        });
      }
    }
  });
});
