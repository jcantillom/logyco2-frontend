import { planDto, planBaselineDto, progressDto, baselineFiguresDto, baselineVersionsDto, initiativeDto } from '../../../testing/reduction';
import { toBaselineVersions, toInitiative, toPathway, toPlan, toProgress } from '../../infrastructure/mappers/reduction.mappers';
import { Pathway } from '../../domain/models/reduction';
import {
  ABSOLUTE_MEASURE,
  INTENSITY_MEASURE,
  achievementPct,
  baselineToDate,
  baselineValue,
  equivalentRatePct,
  frameHeight,
  frameTier,
  measureText,
  milestoneIndexes,
  monthsRange,
  nextMilestone,
  observedChangePct,
  pathwayRows,
  pathwaySeries,
  periodLabel,
  planAlerts,
  planSubtitle,
  reductionText,
  projectionSeries,
  qualityNotes,
  quarterAvailable,
  readinessNote,
  signedPct,
  staleEstimates,
  targetValue,
  todayIndex,
  toQuarters,
  withoutOwner,
} from './reduction.view';

const plan = (overrides = {}) => toPlan(planDto(overrides), toBaselineVersions(baselineVersionsDto()));
const progress = (overrides = {}) => toProgress(progressDto(overrides));
const monthly = (): Pathway =>
  toPathway({
    granularity: 'month',
    unit: 'kg CO₂',
    points: Array.from({ length: 6 }, (_, i) => ({ period: `2026-0${i + 1}`, baseline: '100', target: '90', plan: '95', real: i < 4 ? '92' : null })),
  });

describe('reduction.view', () => {
  describe('cifras y textos', () => {
    it('muestra toneladas con separador es-CO, un decimal en las pequeñas y «Sin dato» (nunca cero) cuando falta', () => {
      expect(measureText(1234567, ABSOLUTE_MEASURE)).toBe('1.235 t CO₂');
      expect(measureText(12400, ABSOLUTE_MEASURE)).toBe('12,4 t CO₂');
      expect(measureText(0.3333, INTENSITY_MEASURE)).toBe('0,333 kg CO₂/t·km');
      expect(measureText(null, ABSOLUTE_MEASURE)).toBe('Sin dato');
      expect(measureText(Number.NaN, ABSOLUTE_MEASURE)).toBe('Sin dato');
    });

    it('signedPct usa el signo menos tipográfico y no inventa un cero', () => {
      expect(signedPct(1.2)).toBe('+1,2 %');
      expect(signedPct(-17.34)).toBe('−17,3 %');
      expect(signedPct(0)).toBe('0 %');
      expect(signedPct(null)).toBe('Sin dato');
    });

    it('una trayectoria por hitos no tiene porcentaje: el subtítulo dice «por hitos» y no hay tasa equivalente', () => {
      const custom = plan({ pathway_kind: 'CUSTOM', target_reduction_pct: null, implied_annual_rate_pct: null, milestones: [{ year: 2030, target_value: '800000' }] });

      expect(planSubtitle(custom)).toBe('Plan 2025-2030 · Absoluto por hitos · 2025 → 2030');
      expect(reductionText(custom)).toBe('por hitos');
      expect(equivalentRatePct(custom)).toBeNull();
    });

    it('el subtítulo del plan, la tasa anual equivalente y los meses del real a la fecha salen de los datos del plan', () => {
      const p = plan();

      expect(planSubtitle(p)).toBe('Plan 2025-2030 · Absoluto −21 % · 2025 → 2030');
      expect(equivalentRatePct(p)).toBeCloseTo(4.2, 5);
      expect(equivalentRatePct({ ...p, targetYear: 2025 })).toBeNull();
      expect(monthsRange(10)).toBe('ene–oct');
      expect(monthsRange(1)).toBe('ene');
      expect(monthsRange(0)).toBe('');
    });

    it('la línea base y la meta: absoluto en kg, intensidad en kg/t·km (null si no hay t·km); la meta sale de la reducción pedida', () => {
      const figures = toPlan(planDto(), toBaselineVersions(baselineVersionsDto())).baseline!;

      expect(baselineValue(figures, 'ABSOLUTE')).toBe(1000000.5);
      expect(baselineValue(figures, 'INTENSITY_TKM')).toBeCloseTo(0.3333, 4);
      expect(baselineValue({ kgCo2: 1, kgPerTkm: null }, 'INTENSITY_TKM')).toBeNull();
      expect(baselineValue(null, 'ABSOLUTE')).toBeNull();
      expect(targetValue(1000, { targetReductionPct: 21, milestones: [] })).toBeCloseTo(790, 5);
      expect(targetValue(null, { targetReductionPct: 21, milestones: [] })).toBeNull();
      expect(targetValue(1000, { targetReductionPct: null, milestones: [{ year: 2028, targetValue: 900 }, { year: 2030, targetValue: 800 }] })).toBe(800);
      expect(targetValue(1000, { targetReductionPct: null, milestones: [] })).toBeNull();
    });
  });

  describe('avance', () => {
    it('la base del mismo periodo suma solo los meses completos y es null si falta alguno o no hay meses', () => {
      const figures = toBaselineVersions(baselineVersionsDto({ versions: [planBaselineDto({ figures: baselineFiguresDto({ monthly: [{ month: 1, kg_co2: 10, share: 0.5 }, { month: 2, kg_co2: 20, share: 0.5 }] }) })] })).versions[0];

      expect(baselineToDate(figures, 2)).toBe(30);
      expect(baselineToDate(figures, 1)).toBe(10);
      expect(baselineToDate(figures, 3)).toBeNull();
      expect(baselineToDate(figures, 0)).toBeNull();
      expect(baselineToDate(null, 2)).toBeNull();
    });

    it('cumplimiento = reducción lograda ÷ reducción esperada a la fecha; null si aún no se pide reducción o falta un dato', () => {
      expect(achievementPct(100, 90, 92)).toBeCloseTo(80, 5);
      expect(achievementPct(100, 90, 85)).toBeCloseTo(150, 5);
      expect(achievementPct(100, 100, 95)).toBeNull();
      expect(achievementPct(null, 90, 92)).toBeNull();
      expect(achievementPct(100, 90, null)).toBeNull();
    });

    it('lo observado es el cambio del real frente a la base del mismo periodo y no se calcula con base cero', () => {
      expect(observedChangePct(1000, 827)).toBeCloseTo(-17.3, 5);
      expect(observedChangePct(0, 10)).toBeNull();
      expect(observedChangePct(1000, null)).toBeNull();
    });
  });

  describe('calidad del dato (S5)', () => {
    const figures = baselineFiguresDto();

    it('con casi todo el consumo de referencia avisa del punto ciego de eficiencia con el atajo a Vehículos y el porcentaje real', () => {
      const notes = qualityNotes(toBaselineVersions(baselineVersionsDto({ versions: [planBaselineDto({ figures })] })).versions[0], null, 50);
      const blind = notes.find((n) => n.id === 'reference-only')!;

      expect(blind.tone).toBe('warn');
      expect(blind.text).toContain('100 % de tus viajes usa rendimiento de referencia');
      expect(blind.text).toContain('no se verán en el seguimiento');
      expect(blind.link).toEqual({ label: 'Ir a Vehículos', to: '/vehiculos' });
    });

    it('sin punto ciego (rendimiento real) no avisa; con viajes por completar avisa de cobertura, y si está bajo el mínimo del plan lo marca como atención', () => {
      const measured = baselineFiguresDto({
        by_origin: { real_consumption: { kg_co2: 1, trips: 1, pct: 100 }, declared_efficiency: { kg_co2: 0, trips: 0, pct: 0 }, reference_estimated: { kg_co2: 0, trips: 0, pct: 0 } },
      });
      const base = toBaselineVersions(baselineVersionsDto({ versions: [planBaselineDto({ figures: measured })] })).versions[0];

      expect(qualityNotes(base, 0, 50)).toEqual([]);
      expect(qualityNotes(base, 21, 99).map((n) => [n.id, n.tone])).toEqual([['coverage', 'warn']]);
      expect(qualityNotes(base, 21, 50).map((n) => [n.id, n.tone])).toEqual([['coverage', 'info']]);
      expect(qualityNotes(base, 21, 50)[0].text).toContain('faltan 21 por completar');
    });

    it('un aviso del servidor con código conocido trae su atajo; uno desconocido se muestra sin enlace', () => {
      expect(readinessNote({ code: 'REFERENCE_ONLY', message: 'm', cta: 'Ir a Vehículos' }).link?.to).toBe('/vehiculos');
      expect(readinessNote({ code: 'EFFICIENCY_BLIND_SPOT', message: 'm', cta: 'vehicles' }).link?.to).toBe('/vehiculos');
      expect(readinessNote({ code: 'OTRO', message: 'm', cta: 'vehicles' }).link?.to).toBe('/vehiculos');
      expect(readinessNote({ code: 'OTRO', message: 'm', cta: 'x' }).link).toBeNull();
      expect(readinessNote({ code: 'OTRO', message: 'm', cta: null }).link).toBeNull();
    });
  });

  describe('alertas del plan', () => {
    it('ordena: deriva de la línea base, avisos del servidor, iniciativas sin responsable y por reestimar', () => {
      const initiatives = [
        toInitiative(initiativeDto({ id: 'a', owner_label: null, owner_user_id: null, estimate_stale: true })),
        toInitiative(initiativeDto({ id: 'b', owner_label: 'Ana' })),
        toInitiative(initiativeDto({ id: 'c', owner_label: null, owner_user_id: null, status: 'CANCELLED' })),
      ];
      const ids = planAlerts(plan(), progress(), initiatives).map((n) => n.id);

      expect(ids).toEqual(['drift', 'w-EFFICIENCY_BLIND_SPOT', 'owner', 'stale']);
      expect(withoutOwner(initiatives)).toBe(1);
      expect(staleEstimates(initiatives)).toBe(1);
    });

    it('la deriva dice el porcentaje y la causa probable; bajo el umbral no avisa', () => {
      const drift = planAlerts(plan(), progress(), null).find((n) => n.id === 'drift')!;

      expect(drift.text).toContain('cambió 6,2 %');
      expect(drift.text).toContain('Causa probable: viajes completados');

      const quiet = progress({ drift: { live_kg: '1010000', frozen_kg: '1000000', drift_pct: '1', above_threshold: false, probable_causes: [] } });

      expect(planAlerts(plan(), quiet, null).some((n) => n.id === 'drift')).toBeFalse();
    });

    it('sin avisos del servidor deriva el punto ciego de la línea base; sin iniciativas lo dice', () => {
      const ids = planAlerts(plan(), progress({ drift: null, readiness_warnings: [] }), []).map((n) => n.id);

      expect(ids).toEqual(['reference-only', 'no-initiatives']);
    });

    it('sin lista de iniciativas todavía no inventa avisos de iniciativas', () => {
      expect(planAlerts(plan(), progress({ drift: null, readiness_warnings: [] }), null).some((n) => n.id === 'no-initiatives')).toBeFalse();
    });
  });

  describe('series de la trayectoria', () => {
    it('trimestres: suma sus tres meses y queda sin dato si falta alguno; los sin dato nunca se completan', () => {
      const points = Array.from({ length: 6 }, (_, i) => ({ period: `2026-0${i + 1}`, baseline: 100, target: 90, planned: 95, actual: i === 2 ? null : 92, partial: false }));
      const quarters = toQuarters(points);

      expect(quarters.map((q) => q.period)).toEqual(['2026-T1', '2026-T2']);
      expect(quarters[0].target).toBe(270);
      expect(quarters[0].actual).toBeNull();
      expect(quarters[1].actual).toBe(276);
    });

    it('trimestres: un mes en curso (parcial) no se suma al real del trimestre y el trimestre queda marcado como parcial', () => {
      const points = Array.from({ length: 3 }, (_, i) => ({ period: `2026-0${i + 1}`, baseline: 100, target: 90, planned: 95, actual: 92, partial: i === 2 }));
      const [q1] = toQuarters(points);

      expect(q1.actual).toBeNull();
      expect(q1.partial).toBeTrue();
      expect(q1.target).toBe(270);
    });

    it('un trimestre incompleto (menos de tres meses) no tiene valores', () => {
      const [q] = toQuarters(monthly().points.slice(0, 2));

      expect([q.target, q.planned, q.actual]).toEqual([null, null, null]);
    });

    it('el trimestre solo existe para emisiones absolutas (una intensidad no se suma)', () => {
      expect(quarterAvailable('ABSOLUTE')).toBeTrue();
      expect(quarterAvailable('INTENSITY_TKM')).toBeFalse();
    });

    it('las series salen en la medida del plan y la línea base plana solo en la vista anual', () => {
      const annual = toPathway({ granularity: 'year', unit: 'kg CO₂', points: [{ period: '2025', baseline: '1000000', target: '1000000', plan: '1000000', real: '1000000' }, { period: '2026', baseline: '1000000', target: '958000', plan: null, real: null }] });
      const s = pathwaySeries(annual, 'year', ABSOLUTE_MEASURE);

      expect(s.labels).toEqual(['2025', '2026']);
      expect([s.baseline, s.target, s.planned, s.actual]).toEqual([1000, [1000, 958], [1000, null], [1000, null]]);
      expect(pathwaySeries(monthly(), 'month', ABSOLUTE_MEASURE).baseline).toBeNull();
    });

    it('etiquetas legibles: mes, trimestre y año', () => {
      expect(periodLabel('2026-03')).toBe('mar 26');
      expect(periodLabel('2026-T2')).toBe('T2 26');
      expect(periodLabel('2030')).toBe('2030');
    });

    it('«hoy» es el período que contiene la fecha de corte del servidor y no se inventa sin ella', () => {
      expect(todayIndex(['2025', '2026', '2027'], '2026-10-31')).toBe(1);
      expect(todayIndex(['2026-09', '2026-10'], '2026-10-31')).toBe(1);
      expect(todayIndex(['2026-T3', '2026-T4'], '2026-10-31')).toBe(1);
      expect(todayIndex(['2025'], '2026-10-31')).toBeNull();
      expect(todayIndex(['2026'], null)).toBeNull();
    });

    it('la proyección es un solo punto del año de seguimiento, anclado en el último real; sin datos suficientes no se dibuja', () => {
      const periods = ['2025', '2026', '2027'];
      const actual = [1000, null, null];

      expect(projectionSeries(periods, actual, progress(), ABSOLUTE_MEASURE)).toEqual([{ low: 1000, mid: 1000, high: 1000 }, { low: 971.52, mid: 971.52, high: 971.52 }, null]);
      expect(projectionSeries(periods, actual, progress({ status: 'INSUFFICIENT_DATA' }), ABSOLUTE_MEASURE).every((b) => b === null)).toBeTrue();
      expect(projectionSeries(periods, actual, progress({ projection_year_end_kg: null }), ABSOLUTE_MEASURE).every((b) => b === null)).toBeTrue();
      expect(projectionSeries(periods, actual, null, ABSOLUTE_MEASURE).every((b) => b === null)).toBeTrue();
    });

    it('los hitos solo existen en una trayectoria personalizada, por año', () => {
      const custom = plan({ pathway_kind: 'CUSTOM', milestones: [{ year: 2027, target_value: '900000' }, { year: 2031, target_value: '800000' }] });

      expect(milestoneIndexes(['2025', '2026', '2027'], custom)).toEqual([2]);
      expect(milestoneIndexes(['2025', '2026', '2027'], plan())).toEqual([]);
    });

    it('próximo hito: el primer año con meta después del año de seguimiento; solo con datos anuales', () => {
      const annual = toPathway({ granularity: 'year', unit: 'kg CO₂', points: [{ period: '2026', baseline: null, target: '958000', plan: null, real: null }, { period: '2027', baseline: null, target: '916000', plan: null, real: null }] });

      expect(nextMilestone(annual, 2026)).toEqual({ year: 2027, value: 916000 });
      expect(nextMilestone(annual, null)).toEqual({ year: 2026, value: 958000 });
      expect(nextMilestone(annual, 2027)).toBeNull();
      expect(nextMilestone(monthly(), 2026)).toBeNull();
      expect(nextMilestone(null, 2026)).toBeNull();
    });

    it('filas de la tabla: la brecha es real frente a meta y queda sin dato si falta alguno', () => {
      const rows = pathwayRows(pathwaySeries(monthly(), 'month', ABSOLUTE_MEASURE));

      expect(rows[0].gapPct).toBeCloseTo(((0.092 - 0.09) / 0.09) * 100, 5);
      expect(rows[5].gapPct).toBeNull();
    });
  });

  describe('alto del marco', () => {
    it('usa la medida del marco; si no es un número usa el alto de la ventana menos la cromática; sin ninguno, el de 1280×800', () => {
      expect(frameHeight(590, 700)).toBe(590);
      expect(frameHeight(null, 800)).toBe(706);
      expect(frameHeight(Number.NaN, 1000)).toBe(906);
      expect(frameHeight(undefined, 'x')).toBe(706);
      expect(frameHeight(0, null)).toBe(706);
    });

    it('niveles: compacto para ~700 px de ventana, normal a 800 y alto desde ~1000', () => {
      expect([frameHeight(null, 700), frameHeight(null, 800), frameHeight(null, 1000), frameHeight(null, 1200)].map(frameTier)).toEqual(['compact', 'normal', 'tall', 'tall']);
    });
  });
});
