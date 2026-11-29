import { baselineDriftDto, baselineVersionsDto, planDto, progressDto, progressDriftDto } from '../../../testing/reduction';
import { ProgressDto } from '../../infrastructure/dto/reduction.dto';
import { toBaselineVersions, toDrift, toPlan, toProgress } from '../../infrastructure/mappers/reduction.mappers';
import { ABSOLUTE_MEASURE, INTENSITY_MEASURE } from './reduction.view';
import { NOTE_MAX, NOTE_MIN, driftNote, guidance, initiativeRows, monthRows, monthState, noteProblem, ringAchievement, splitMonths, trackingNotes } from './reduction-tracking.view';

const progress = (overrides: Partial<ProgressDto> = {}) => toProgress(progressDto(overrides));
const MONTHS: ProgressDto['months'] = [
  { month: 1, expected: '80000', actual: '84000', complete: true, partial: false },
  { month: 2, expected: '80000', actual: '78000', complete: true, partial: false },
  { month: 3, expected: '80000', actual: null, complete: true, partial: false },
  { month: 4, expected: '80000', actual: '40000', complete: false, partial: true },
  { month: 5, expected: '80000', actual: null, complete: false, partial: false },
];

describe('reduction-tracking.view', () => {
  describe('tabla mensual', () => {
    it('cada mes dice si está completo, en curso, sin viajes o pendiente', () => {
      const states = progress({ months: MONTHS }).months.map(monthState);

      expect(states).toEqual(['complete', 'complete', 'nodata', 'partial', 'pending']);
    });

    it('esperado, real y diferencia en toneladas; sin real no hay diferencia ni se imputa', () => {
      const rows = monthRows(progress({ months: MONTHS, used_months: [1, 2] }), ABSOLUTE_MEASURE);

      expect(rows[0]).toEqual(jasmine.objectContaining({ label: 'ene', expected: '80', actual: '84', difference: '+4', counts: true }));
      expect(rows[1].difference).toBe('−2');
      expect(rows[2]).toEqual(jasmine.objectContaining({ actual: '—', difference: '—', counts: false, state: 'nodata' }));
      expect(rows[3]).toEqual(jasmine.objectContaining({ difference: '—', state: 'partial', counts: false }));
    });

    it('un plan de intensidad se muestra en kg CO₂/t·km con tres decimales', () => {
      const rows = monthRows(progress({ target_kind: 'INTENSITY_TKM', months: [{ month: 1, expected: '0.1200', actual: '0.1250', complete: true, partial: false }], used_months: [1] }), INTENSITY_MEASURE);

      expect(rows[0]).toEqual(jasmine.objectContaining({ expected: '0,12', actual: '0,125', difference: '+0,005' }));
    });

    it('se parte en dos mitades de seis', () => {
      const [a, b] = splitMonths(Array.from({ length: 12 }, (_, i) => i + 1));

      expect([a.length, b.length, b[0]]).toEqual([6, 6, 7]);
    });
  });

  describe('anillo', () => {
    it('cumplimiento = (base − real) ÷ (base − esperado) sobre los meses completos de la línea base', () => {
      const plan = toPlan(planDto(), toBaselineVersions(baselineVersionsDto()));
      const pr = progress({ complete_months: 1, expected_ytd_kg: '80000', actual_ytd_kg: '81000.5' });
      const value = ringAchievement(plan, pr);

      // Base de enero 83.333 kg (perfil mensual de la línea base), esperado 80.000, real 81.000,5: lo observado sobre lo que la trayectoria pedía.
      expect(value).not.toBeNull();
      expect(value!).toBeGreaterThan(0);
    });

    it('sin línea base congelada no hay cumplimiento', () => {
      expect(ringAchievement(toPlan(planDto({ baseline: null })), progress())).toBeNull();
    });
  });

  describe('nota del motivo', () => {
    it('entre 10 y 2000 letras sin contar los bordes', () => {
      expect([noteProblem(''), noteProblem('   corto   '), noteProblem('a'.repeat(NOTE_MIN)), noteProblem('a'.repeat(NOTE_MAX)), noteProblem('a'.repeat(NOTE_MAX + 1))]).toEqual(['short', 'short', null, null, 'long']);
    });
  });

  describe('deriva y avisos', () => {
    it('el aviso lleva el cambio, la versión, el umbral y la causa (cadena de B6)', () => {
      const note = driftNote(toDrift(progressDriftDto({ drift_pct: 6.2 })))!;

      expect(note.text).toContain('+6,2 %');
      expect(note.text).toContain('v1');
      expect(note.text).toContain('Causa probable: viajes completados después de congelar la línea base.');
    });

    it('bajo el umbral no hay aviso', () => {
      expect(driftNote(toDrift(baselineDriftDto({ above_threshold: false })))).toBeNull();
      expect(driftNote(null)).toBeNull();
    });

    it('los avisos del dato salen con su acción y sin el de deriva', () => {
      const notes = trackingNotes(progress({
        readiness_warnings: [
          { code: 'EFFICIENCY_BLIND_SPOT', message: 'Rendimiento de referencia', cta: 'vehicles' },
          { code: 'PENDING_TRIPS', message: 'Faltan 21 viajes', cta: 'operations' },
          { code: 'BASELINE_DRIFT', message: 'Cambió', cta: 'baseline' },
          { code: 'DRIFT_UNAVAILABLE', message: 'No se pudo medir', cta: null },
        ],
      }));

      expect(notes.map((n) => [n.id, n.link?.to ?? null])).toEqual([['w-EFFICIENCY_BLIND_SPOT', '/vehiculos'], ['w-PENDING_TRIPS', '/cargas'], ['w-DRIFT_UNAVAILABLE', null]]);
    });
  });

  describe('guía cuando no hay estado', () => {
    it('un borrador: el seguimiento empieza al activar', () => {
      expect(guidance(toPlan(planDto({ status: 'DRAFT' })), progress({ status: 'INSUFFICIENT_DATA' }))?.title).toBe('El seguimiento empieza al activar');
    });

    it('activo con datos insuficientes: usa el motivo del servidor, o uno general', () => {
      const plan = toPlan(planDto());

      expect(guidance(plan, progress({ status: 'INSUFFICIENT_DATA', readiness_warnings: [{ code: 'NO_COMPLETE_MONTHS', message: 'Todavía no hay un mes completo.', cta: null }] }))?.text).toBe('Todavía no hay un mes completo.');
      expect(guidance(plan, progress({ status: 'INSUFFICIENT_DATA', readiness_warnings: [] }))?.text).toContain('al menos un mes completo');
      expect(guidance(plan, progress())).toBeNull();
    });
  });

  describe('iniciativas', () => {
    it('esperada en t y observada «No se afirma» cuando el servidor no la afirma; recorte por alto', () => {
      const { rows, hidden } = initiativeRows(progress({ initiatives: [
        { id: 'a', name: 'A', expected_delta_kg: '45000', observed_scope_delta_kg: '12000', observed_note: 'n' },
        { id: 'b', name: 'B', expected_delta_kg: '1000', observed_scope_delta_kg: null, observed_note: 'n' },
      ] }).initiatives, 1);

      expect(rows).toEqual([{ id: 'a', name: 'A', expected: '45 t CO₂', observed: '12 t CO₂' }]);
      expect(hidden).toBe(1);
      expect(initiativeRows(progress().initiatives, 0).rows).toEqual([]);
    });
  });
});
