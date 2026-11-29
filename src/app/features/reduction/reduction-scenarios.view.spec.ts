import { toScenarios } from '../../infrastructure/mappers/reduction.mappers';
import { scenariosDto } from '../../../testing/reduction';
import { ScenariosDto } from '../../infrastructure/dto/reduction.dto';
import { ABSOLUTE_MEASURE, INTENSITY_MEASURE } from './reduction.view';
import { ambitionNote, copText, costRows, growthText, priceReferenceText, scenarioChart, scenarioNotes, waterfallModel, yearsText } from './reduction-scenarios.view';

const scenarios = (overrides: Partial<ScenariosDto> = {}) => toScenarios(scenariosDto(overrides));
const STEPS = Array.from({ length: 7 }, (_, i) => ({ initiative_id: `i${i}`, name: `Iniciativa ${i}`, delta_kg: '10000', status: 'PLANNED' as const, evidence_kind: 'ASSUMED' as const }));

describe('reduction-scenarios.view', () => {
  describe('comparador por año', () => {
    it('en toneladas, con los cuatro escenarios y sin «Real» mientras ningún año terminado lo trae', () => {
      const chart = scenarioChart(scenarios(), ABSOLUTE_MEASURE)!;

      expect(chart.categories).toEqual(['2026']);
      expect(chart.series.map((s) => s.label)).toEqual(['Sin medidas', 'Solo comprometidas', 'Plan completo', 'Meta']);
      expect(chart.series.map((s) => s.values[0])).toEqual([1000, 990, 955, 958]);
    });

    it('suma «Real» cuando un año terminado lo trae, y un año sin real queda en null', () => {
      const chart = scenarioChart(scenarios({ years: [{ year: 2025, without_measures: '1000000', committed: '1000000', plan: '1000000', target: '1000000', actual: '1000000' }, { year: 2026, without_measures: '1000000', committed: '990000', plan: '955000', target: '958000', actual: null }] }), ABSOLUTE_MEASURE)!;

      expect(chart.series.at(-1)).toEqual(jasmine.objectContaining({ id: 'actual', values: [1000, null] }));
    });

    it('un plan de intensidad no cambia de unidad', () => {
      const chart = scenarioChart(scenarios({ target_kind: 'INTENSITY_TKM', unit: 'kg CO₂/t·km', years: [{ year: 2026, without_measures: '0.1300', committed: '0.1250', plan: '0.1200', target: '0.1210', actual: null }] }), INTENSITY_MEASURE)!;

      expect(chart.series[2].values[0]).toBe(0.12);
    });

    it('sin años, no hay gráfico', () => {
      expect(scenarioChart(scenarios({ years: [] }), ABSOLUTE_MEASURE)).toBeNull();
    });
  });

  describe('cascada', () => {
    it('absoluto: del «sin medidas» al plan, cada iniciativa resta su kg en toneladas y la meta es la del servidor', () => {
      const model = waterfallModel(scenarios(), ABSOLUTE_MEASURE, 'normal')!;

      expect(model.steps.map((s) => [s.kind, s.value])).toEqual([['total', 1000], ['delta', -45], ['total', 955]]);
      expect(model.target).toBe(958);
      expect(model.steps[1].detail).toBe('Supuesto tuyo');
    });

    it('intensidad: delta_kg positivo en kg se pasa a la unidad del plan con la proporción del servidor, de modo que las barras cuadran con los extremos', () => {
      const model = waterfallModel(
        scenarios({
          target_kind: 'INTENSITY_TKM', unit: 'kg CO₂/t·km',
          waterfall: [{ initiative_id: 'a', name: 'A', delta_kg: '30000' }, { initiative_id: 'b', name: 'B', delta_kg: '10000' }],
          waterfall_summary: { year: 2026, unit: 'kg CO₂/t·km', start: '0.1300', end: '0.1200', target: '0.1210', steps_total_kg: '40000' },
        }),
        INTENSITY_MEASURE,
        'normal',
      )!;
      const deltas = model.steps.filter((s) => s.kind === 'delta').map((s) => s.value as number);

      expect(deltas[0]).toBeCloseTo(-0.0075, 6);
      expect(deltas[1]).toBeCloseTo(-0.0025, 6);
      expect(0.13 + deltas[0] + deltas[1]).toBeCloseTo(0.12, 6);
      expect(model.target).toBe(0.121);
    });

    it('las iniciativas que no caben se agrupan en «Otras» con la misma suma', () => {
      const model = waterfallModel(scenarios({ waterfall: STEPS, waterfall_summary: { year: 2026, unit: 'kg CO₂', start: '1000000', end: '930000', target: '958000', steps_total_kg: '70000' } }), ABSOLUTE_MEASURE, 'compact')!;
      const deltas = model.steps.filter((s) => s.kind === 'delta');

      expect(deltas.length).toBe(4);
      expect(deltas.at(-1)).toEqual(jasmine.objectContaining({ id: 'others', label: 'Otras (4)', value: -40 }));
      expect(deltas.reduce((sum, s) => sum + (s.value as number), 0)).toBe(-70);
    });

    it('sin resumen del servidor no hay cascada', () => {
      expect(waterfallModel({ ...scenarios(), waterfallSummary: null }, ABSOLUTE_MEASURE, 'normal')).toBeNull();
    });
  });

  describe('brecha de ambición', () => {
    it('positiva: te faltan t CO₂; negativa: la superas; cero: justo; sin dato: nada', () => {
      expect(ambitionNote(scenarios({ ambition_gap_kg: '15000' }))).toEqual({ tone: 'warn', text: 'Te faltan 15 t CO₂ al año para la meta 2030.' });
      expect(ambitionNote(scenarios({ ambition_gap_kg: '-3000' }))?.text).toBe('Tu plan supera la meta 2030 por 3 t CO₂ al año.');
      expect(ambitionNote(scenarios({ ambition_gap_kg: '0' }))?.tone).toBe('good');
      expect(ambitionNote(scenarios({ ambition_gap_kg: null }))).toBeNull();
    });
  });

  describe('costo-beneficio', () => {
    it('«n/d» cuando falta el dato, nunca cero', () => {
      expect([copText(null), copText(0), copText(1234567), yearsText(null), yearsText(2.34)]).toEqual(['n/d', '$ 0', '$ 1.234.567', 'n/d', '2,3 años']);
    });

    it('filas por iniciativa con la fuente del precio, lo que falta y el recorte por alto', () => {
      const cost = scenarios({
        cost: {
          annual_saving_cop: null, investment_cop: null, payback_years: null, cost_per_tco2_cop: null, price_reference: null,
          per_initiative: [
            { initiative_id: 'a', name: 'A', annual_saving_cop: '100', net_annual_saving_cop: '80', investment_cop: '500', payback_years: '6.25', cost_per_tco2_cop: '12', price_source: 'USER', missing: [] },
            { initiative_id: 'b', name: 'B', annual_saving_cop: null, net_annual_saving_cop: null, investment_cop: null, payback_years: null, cost_per_tco2_cop: null, price_source: 'NONE', missing: ['precio de referencia de diésel', 'inversión'] },
          ],
        },
      }).cost;
      const { rows, hidden } = costRows(cost, 1);

      expect(rows).toEqual([{ id: 'a', name: 'A', saving: '$ 80', investment: '$ 500', payback: '6,3 años', perTonne: '$ 12', source: 'Tu precio', missing: '' }]);
      expect(hidden).toBe(1);
      expect(costRows(cost, 3).rows[1]).toEqual(jasmine.objectContaining({ saving: 'n/d', source: 'n/d', missing: 'precio de referencia de diésel; inversión' }));
    });

    it('la referencia de precio trae promedio, rango, ciudades, vigencia y fuente; sin precio lo dice', () => {
      const text = priceReferenceText(scenarios().cost.priceReference);

      expect(text).toContain('Promedio $ 9.300');
      expect(text).toContain('7.089–11.800 COP/gal');
      expect(text).toContain('12 ciudades');
      expect(text).toContain('MinEnergía');
      expect(priceReferenceText(null)).toContain('Sin precio de referencia');
    });
  });

  describe('avisos y supuestos', () => {
    it('quita los de iniciativas excluidas (se listan aparte) y suma el punto ciego de eficiencia del seguimiento', () => {
      const s = scenarios({ warnings: [{ code: 'PLAN_NOT_ACTIVE', message: 'Borrador', cta: null }, { code: 'INITIATIVE_EXCLUDED', message: 'X', cta: 'initiatives' }] });
      const notes = scenarioNotes(s, [{ code: 'EFFICIENCY_BLIND_SPOT', message: 'Rendimiento de referencia', cta: 'vehicles' }, { code: 'PENDING_TRIPS', message: 'x', cta: 'operations' }]);

      expect(notes.map((n) => n.id)).toEqual(['w-PLAN_NOT_ACTIVE', 'w-EFFICIENCY_BLIND_SPOT']);
      expect(notes[1].link?.to).toBe('/vehiculos');
    });

    it('el crecimiento sin medidas viene del servidor: 0 % es un dato; sin dato, «Sin dato»', () => {
      expect([growthText(0), growthText(2), growthText(-1.5), growthText(null)]).toEqual(['0 % al año', '+2 % al año', '−1,5 % al año', 'Sin dato']);
    });
  });
});
