import { AppError } from '../../core/errors/app-error';
import { BaselinePreview, PathwayReference } from '../../domain/models/reduction';
import { toBaselinePreview, toPathwayReference } from '../../infrastructure/mappers/reduction.mappers';
import { baselineFiguresDto, baselinePreviewDto, pathwayReferenceDto } from '../../../testing/reduction';
import {
  FIELD_STEP,
  MAX_TARGET_YEAR,
  WizardContext,
  WizardForm,
  allErrors,
  ambition,
  baseOf,
  buildDraft,
  canAdvance,
  closedYears,
  defaultName,
  defaultTargetYear,
  effectivePct,
  firstInvalidStep,
  implication,
  impliedRate,
  initialForm,
  isDirty,
  mapCreateError,
  milestonePoints,
  parseNumber,
  patchForm,
  previewReady,
  previewSeries,
  stepErrors,
  templateOutcome,
  templatesFor,
  visibleErrors,
} from './reduction-wizard.model';
import { WIZARD_COMPACT_BELOW_PX, WIZARD_TALL_FROM_PX, WizardViewportService, wizardSize } from './reduction-wizard.viewport';

const preview = (overrides = {}): BaselinePreview => toBaselinePreview(baselinePreviewDto(overrides));
const SBTI: PathwayReference = toPathwayReference(pathwayReferenceDto());
const S3: PathwayReference = toPathwayReference(pathwayReferenceDto({ id: 'pw-2', code: 'SBTI_S3', label: 'SBTi alcance 3', value: '3.000', applies_to: 'BOTH', base_year: 2025 }));
const TOTAL: PathwayReference = toPathwayReference(pathwayReferenceDto({ id: 'pw-3', code: 'TOT', label: 'Total', kind: 'TOTAL_PCT_BY_YEAR', value: '30.000', unit: '%', base_year: 2025, target_year: 2030, applies_to: 'ABSOLUTE' }));
const NATIONAL: PathwayReference = toPathwayReference(pathwayReferenceDto({ id: 'pw-4', code: 'NDC', label: 'NDC', kind: 'CONTEXT_NATIONAL', value: '51.000', applies_to: 'BOTH' }));
const INTENSITY_ONLY: PathwayReference = toPathwayReference(pathwayReferenceDto({ id: 'pw-5', code: 'INT', label: 'Intensidad', applies_to: 'INTENSITY', value: '2.000' }));
const ctx = (overrides: Partial<WizardContext> = {}): WizardContext => ({ preview: preview(), references: [SBTI, S3, TOTAL, NATIONAL, INTENSITY_ONLY], ...overrides });
const form = (overrides: Partial<WizardForm> = {}): WizardForm => ({ ...initialForm(2025), reductionPct: '21', ...overrides });

describe('asistente del plan · números y años', () => {
  it('parseNumber lee coma o punto y trata vacío o basura como sin dato (nunca 0)', () => {
    expect(parseNumber('4,5')).toBe(4.5);
    expect(parseNumber(' 4.5 ')).toBe(4.5);
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('   ')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
    expect(parseNumber('1e3')).toBeNull();
    expect(parseNumber('0')).toBe(0);
  });

  it('solo los años cerrados con viajes pueden ser línea base', () => {
    expect(closedYears(preview()).map((y) => y.year)).toEqual([2025]);
    expect(closedYears(null)).toEqual([]);
  });

  it('el estado inicial se alimenta del año sugerido: año meta +5 (tope 2050), nombre sugerido y reglas por defecto; sin porcentaje ni plantilla preelegidos', () => {
    const f = initialForm(2025);

    expect(f).toEqual(jasmine.objectContaining({ baselineYear: 2025, targetYear: '2030', reductionPct: '', templateId: null, pathwayKind: 'LINEAR', targetKind: 'ABSOLUTE', name: 'Plan de reducción 2025–2030' }));
    expect([f.significance, f.tolOk, f.tolRisk, f.minCoverage, f.bauGrowth]).toEqual(['5', '2', '10', '50', '']);
    expect(defaultTargetYear(2048)).toBe(MAX_TARGET_YEAR);
    expect(initialForm(null).targetYear).toBe('');
    expect(defaultName(null, '')).toBe('Plan de reducción');
  });

  it('el nombre sugerido sigue a los años hasta que la persona lo toca', () => {
    const moved = patchForm(initialForm(2025), { targetYear: '2032' });

    expect(moved.name).toBe('Plan de reducción 2025–2032');
    expect(patchForm({ ...moved, nameTouched: true, name: 'Mi plan' }, { targetYear: '2035' }).name).toBe('Mi plan');
  });

  it('isDirty compara contra lo que se propuso', () => {
    const base = initialForm(2025);

    expect(isDirty(base, base)).toBeFalse();
    expect(isDirty({ ...base, reductionPct: '10' }, base)).toBeTrue();
    expect(isDirty({ ...base, milestones: [{ year: '2027', value: '1' }] }, base)).toBeTrue();
  });
});

describe('asistente del plan · validaciones por paso', () => {
  it('paso 1: pide año; rechaza uno abierto o sin viajes y avisa si el año no tiene emisiones', () => {
    expect(stepErrors(0, form({ baselineYear: null }), ctx()).baselineYear).toContain('Elige');
    expect(stepErrors(0, form({ baselineYear: 2026 }), ctx()).baselineYear).toContain('aún no termina');
    expect(stepErrors(0, form(), ctx())).toEqual({});
    const empty = preview({ baseline: baselineFiguresDto({ kg_co2: 0, t_co2: 0 }) });

    expect(stepErrors(0, form(), ctx({ preview: empty })).baselineYear).toContain('no hay emisiones');
  });

  it('paso 1: no se avanza hasta que la vista previa del año elegido está a la vista', () => {
    expect(canAdvance(0, form(), ctx())).toBeTrue();
    expect(canAdvance(0, form(), ctx({ preview: null }))).toBeFalse();
    expect(previewReady(form({ baselineYear: 2024 }), ctx())).toBeFalse();
  });

  it('paso 2: año meta posterior al base, de 4 cifras y hasta 2050', () => {
    expect(stepErrors(1, form({ targetYear: '' }), ctx()).targetYear).toContain('Indica');
    expect(stepErrors(1, form({ targetYear: '30' }), ctx()).targetYear).toContain('4 cifras');
    expect(stepErrors(1, form({ targetYear: '2025' }), ctx()).targetYear).toBe('Debe ser posterior a 2025.');
    expect(stepErrors(1, form({ targetYear: '2051' }), ctx()).targetYear).toBe('No puede pasar de 2050.');
    expect(stepErrors(1, form({ targetYear: '2050' }), ctx())).toEqual({});
  });

  it('paso 2: la reducción es obligatoria y debe quedar entre 0 y 100 % (excluidos)', () => {
    expect(stepErrors(1, form({ reductionPct: '' }), ctx()).reductionPct).toContain('Indica cuánto');
    expect(stepErrors(1, form({ reductionPct: 'x' }), ctx()).reductionPct).toContain('válido');
    expect(stepErrors(1, form({ reductionPct: '0' }), ctx()).reductionPct).toContain('mayor que 0');
    expect(stepErrors(1, form({ reductionPct: '100' }), ctx()).reductionPct).toContain('menor que 100');
    expect(stepErrors(1, form({ reductionPct: '99,5' }), ctx())).toEqual({});
  });

  it('paso 2: una plantilla que se pasa de 100 % con tantos años lo dice en la plantilla, no en el porcentaje', () => {
    const errors = stepErrors(1, form({ templateId: 'pw-1', targetYear: '2050' }), ctx());

    expect(errors.template).toContain('entre 0 y 100');
    expect(errors.reductionPct).toBeUndefined();
  });

  it('paso 2: intensidad exige t·km del año base', () => {
    const noTkm = preview({ baseline: baselineFiguresDto({ kg_per_tkm: null }) });

    expect(stepErrors(1, form({ targetKind: 'INTENSITY_TKM' }), ctx({ preview: noTkm })).targetKind).toContain('no hay t·km');
    expect(stepErrors(1, form({ targetKind: 'INTENSITY_TKM' }), ctx())).toEqual({});
  });

  it('paso 2: hitos: valores > 0, años crecientes entre el base y la meta, y valor del año meta', () => {
    const custom = (o: Partial<WizardForm>): WizardForm => form({ pathwayKind: 'CUSTOM', reductionPct: '', finalValue: '800', ...o });

    expect(stepErrors(1, custom({ finalValue: '' }), ctx()).finalValue).toContain('Indica el valor');
    expect(stepErrors(1, custom({ finalValue: '0' }), ctx()).finalValue).toContain('mayor que cero');
    expect(stepErrors(1, custom({ milestones: [{ year: '', value: '900' }] }), ctx()).milestones).toContain('hito 1');
    expect(stepErrors(1, custom({ milestones: [{ year: '2026', value: '-1' }] }), ctx()).milestones).toContain('mayor que cero');
    expect(stepErrors(1, custom({ milestones: [{ year: '2025', value: '900' }] }), ctx()).milestones).toContain('posterior a 2025');
    expect(stepErrors(1, custom({ milestones: [{ year: '2028', value: '900' }, { year: '2027', value: '850' }] }), ctx()).milestones).toContain('posterior a 2028');
    expect(stepErrors(1, custom({ milestones: [{ year: '2030', value: '900' }] }), ctx()).milestones).toContain('anterior al año meta');
    expect(stepErrors(1, custom({ milestones: [{ year: '2027', value: '900' }] }), ctx())).toEqual({});
  });

  it('paso 3: reglas dentro de rango, «en riesgo» no menor que «vas al ritmo» y crecimiento opcional', () => {
    expect(stepErrors(2, form(), ctx())).toEqual({});
    expect(stepErrors(2, form({ significance: '101' }), ctx()).significance).toContain('entre 0 y 100');
    expect(stepErrors(2, form({ tolOk: '' }), ctx()).tolOk).toContain('desde 0');
    expect(stepErrors(2, form({ tolOk: '12', tolRisk: '10' }), ctx()).tolRisk).toContain('menor que la de «vas al ritmo»');
    expect(stepErrors(2, form({ minCoverage: '-1' }), ctx()).minCoverage).toContain('entre 0 y 100');
    expect(stepErrors(2, form({ bauGrowth: '2000' }), ctx()).bauGrowth).toContain('entre −100 y 1.000');
    expect(stepErrors(2, form({ bauGrowth: '-3,5' }), ctx())).toEqual({});
  });

  it('paso 4: el nombre es obligatorio y de hasta 120 caracteres', () => {
    expect(stepErrors(3, form({ name: '  ' }), ctx()).name).toContain('nombre');
    expect(stepErrors(3, form({ name: 'x'.repeat(121) }), ctx()).name).toContain('120');
    expect(stepErrors(3, form({ name: 'Mi plan' }), ctx())).toEqual({});
  });

  it('firstInvalidStep y allErrors recorren todos los pasos', () => {
    expect(firstInvalidStep(form(), ctx())).toBeNull();
    expect(firstInvalidStep(form({ reductionPct: '' }), ctx())).toBe(1);
    expect(firstInvalidStep(form({ baselineYear: null }), ctx())).toBe(0);
    expect(Object.keys(allErrors(form({ reductionPct: '', tolOk: 'x' }), ctx())).sort()).toEqual(['reductionPct', 'tolOk']);
  });

  it('los errores solo se marcan en campos escritos hasta que se intenta avanzar', () => {
    const empty = form({ targetYear: '', reductionPct: '' });
    const errors = stepErrors(1, empty, ctx());

    expect(Object.keys(visibleErrors(errors, empty, false))).toEqual([]);
    expect(Object.keys(visibleErrors(errors, empty, true)).sort()).toEqual(['reductionPct', 'targetYear']);
    expect(Object.keys(visibleErrors(stepErrors(1, form({ reductionPct: '150' }), ctx()), form({ reductionPct: '150' }), false))).toEqual(['reductionPct']);
  });

  it('cada campo sabe a qué paso pertenece', () => {
    expect(FIELD_STEP.baselineYear).toBe(0);
    expect(FIELD_STEP.template).toBe(1);
    expect(FIELD_STEP.tolRisk).toBe(2);
    expect(FIELD_STEP.name).toBe(3);
  });
});

describe('asistente del plan · plantillas y ambición', () => {
  it('ofrece solo plantillas que aplican al tipo de objetivo y nunca el contexto nacional', () => {
    const refs = [SBTI, S3, TOTAL, NATIONAL, INTENSITY_ONLY];

    expect(templatesFor('ABSOLUTE', refs).map((r) => r.code)).toEqual(['SBTI_15C', 'SBTI_S3', 'TOT']);
    expect(templatesFor('INTENSITY_TKM', refs).map((r) => r.code)).toEqual(['SBTI_S3', 'INT']);
  });

  it('la plantilla muestra el porcentaje que resulta: tasa × años, o el total fijo', () => {
    expect(templateOutcome(SBTI, 2025, 2030)).toEqual({ pct: 21, ratePct: 4.2 });
    expect(templateOutcome(TOTAL, 2025, 2030)).toEqual({ pct: 30, ratePct: 6 });
    expect(templateOutcome(SBTI, 2030, 2025)).toEqual({ pct: null, ratePct: null });
  });

  it('la reducción efectiva sale de la plantilla adoptada o de lo escrito', () => {
    expect(effectivePct(form({ templateId: 'pw-1' }), ctx())).toBeCloseTo(21, 6);
    expect(effectivePct(form({ templateId: 'pw-1', targetYear: '2027' }), ctx())).toBeCloseTo(8.4, 6);
    expect(effectivePct(form({ reductionPct: '12,5' }), ctx())).toBe(12.5);
    expect(effectivePct(form({ reductionPct: '' }), ctx())).toBeNull();
  });

  it('compara tu tasa con la más exigente de las referencias que publica el servidor, sin umbrales propios', () => {
    const refs = [SBTI, S3];

    expect(ambition(impliedRate(10, 2025, 2030), 'ABSOLUTE', refs)?.text).toContain('más suave que SBTi 1,5 °C (4,2 %/año)');
    expect(ambition(5, 'ABSOLUTE', refs)?.tone).toBe('ok');
    expect(ambition(4.2, 'ABSOLUTE', refs)?.tone).toBe('ok');
    expect(ambition(2, 'ABSOLUTE', [])).toBeNull();
    expect(ambition(null, 'ABSOLUTE', refs)).toBeNull();
    expect(impliedRate(21, 2025, 2030)).toBeCloseTo(4.2, 6);
    expect(impliedRate(21, 2025, 2025)).toBeNull();
  });
});

describe('asistente del plan · vista previa de la trayectoria', () => {
  it('lineal: de la línea base (en t CO₂) a la meta, año a año', () => {
    const s = previewSeries(form(), ctx())!;

    expect(s.labels).toEqual(['2025', '2026', '2027', '2028', '2029', '2030']);
    expect(s.baseline).toBeCloseTo(1000, 1);
    expect(s.target[0]).toBeCloseTo(s.baseline, 6);
    expect(s.target[5]).toBeCloseTo(s.baseline * 0.79, 6);
    expect(s.measure.unit).toBe('t CO₂');
    const i = implication(s);

    expect(i.total).toBeCloseTo(s.baseline * 0.21, 6);
    expect(i.perYear).toBeCloseTo((s.baseline * 0.21) / 5, 6);
  });

  it('por hitos: interpola entre el año base, los hitos y el año meta', () => {
    const s = previewSeries(form({ pathwayKind: 'CUSTOM', reductionPct: '', milestones: [{ year: '2027', value: '900' }], finalValue: '800' }), ctx())!;

    expect(s.target[2]).toBeCloseTo(900, 6);
    expect(s.target[5]).toBeCloseTo(800, 6);
    expect(s.target[1]).toBeCloseTo((1000.0005 + 900) / 2, 3);
  });

  it('intensidad: usa kg CO₂/t·km sin dividir', () => {
    const s = previewSeries(form({ targetKind: 'INTENSITY_TKM' }), ctx())!;

    expect(s.baseline).toBeCloseTo(0.3333, 4);
    expect(s.measure.unit).toBe('kg CO₂/t·km');
  });

  it('sin datos suficientes no dibuja: sin línea base del año, sin porcentaje válido o con hitos incompletos', () => {
    expect(previewSeries(form(), ctx({ preview: null }))).toBeNull();
    expect(previewSeries(form({ reductionPct: '' }), ctx())).toBeNull();
    expect(previewSeries(form({ reductionPct: '120' }), ctx())).toBeNull();
    expect(previewSeries(form({ targetYear: '2051' }), ctx())).toBeNull();
    expect(previewSeries(form({ pathwayKind: 'CUSTOM', reductionPct: '', finalValue: '' }), ctx())).toBeNull();
    expect(baseOf(form({ baselineYear: 2024 }), ctx())).toBeNull();
  });

  it('los hitos se convierten a kg para enviarlos', () => {
    const { points, error } = milestonePoints(form({ pathwayKind: 'CUSTOM', milestones: [{ year: '2027', value: '900' }], finalValue: '800' }), { unit: 't CO₂', divisor: 1000, decimals: 0 });

    expect(error).toBeNull();
    expect(points).toEqual([{ year: 2027, targetValue: 900000 }, { year: 2030, targetValue: 800000 }]);
  });
});

describe('asistente del plan · borrador que se envía', () => {
  it('con tu propio porcentaje: solo lo esencial y las reglas por defecto no viajan', () => {
    expect(buildDraft(form(), ctx())).toEqual({
      name: 'Plan de reducción 2025–2030', baselineYear: 2025, targetKind: 'ABSOLUTE', pathwayKind: 'LINEAR', targetYear: 2030, targetReductionPct: 21,
      significanceThresholdPct: undefined, tolOkPct: undefined, tolRiskPct: undefined, minCoveragePct: undefined, bauGrowthPct: undefined,
    });
  });

  it('con plantilla: envía la plantilla y no el porcentaje (el servidor no acepta los dos)', () => {
    const draft = buildDraft(form({ templateId: 'pw-1', reductionPct: '' }), ctx())!;

    expect(draft.pathwayReferenceId).toBe('pw-1');
    expect(draft.targetReductionPct).toBeUndefined();
  });

  it('envía solo las reglas que cambiaste y el crecimiento si lo escribiste', () => {
    const draft = buildDraft(form({ tolOk: '3', tolRisk: '12', significance: '5', bauGrowth: '2,5', name: ' Mi plan ' }), ctx())!;

    expect(draft).toEqual(jasmine.objectContaining({ name: 'Mi plan', tolOkPct: 3, tolRiskPct: 12, significanceThresholdPct: undefined, bauGrowthPct: 2.5 }));
  });

  it('por hitos: envía los hitos en kg, sin porcentaje ni plantilla', () => {
    const draft = buildDraft(form({ pathwayKind: 'CUSTOM', reductionPct: '', milestones: [{ year: '2027', value: '900' }], finalValue: '800' }), ctx())!;

    expect(draft.milestones).toEqual([{ year: 2027, targetValue: 900000 }, { year: 2030, targetValue: 800000 }]);
    expect(draft.targetReductionPct).toBeUndefined();
    expect(draft.pathwayReferenceId).toBeUndefined();
  });

  it('un formulario inválido no genera borrador', () => {
    expect(buildDraft(form({ reductionPct: '' }), ctx())).toBeNull();
    expect(buildDraft(form({ baselineYear: null }), ctx())).toBeNull();
  });
});

describe('asistente del plan · errores del servidor a campos', () => {
  const err = (code: string, details: AppError['details'] = [], message = 'Mensaje del catálogo.'): AppError => new AppError('validation', code, 422, message, null, details);

  it('INVALID_TARGET se explica con lo que el formulario ya sabe validar y devuelve al paso del campo', () => {
    const f = form({ targetYear: '2025' });
    const mapped = mapCreateError(err('INVALID_TARGET'), f, ctx());

    expect(mapped.fields.targetYear).toBe('Debe ser posterior a 2025.');
    expect(mapped.banner).toBeNull();
    expect(mapped.step).toBe(1);
  });

  it('INVALID_TARGET sin nada que señalar queda como mensaje general en el último paso', () => {
    const mapped = mapCreateError(err('INVALID_TARGET', [], 'Tu meta no es válida.'), form(), ctx());

    expect(mapped.fields).toEqual({});
    expect(mapped.banner).toBe('Tu meta no es válida.');
    expect(mapped.step).toBe(3);
  });

  it('usa la ruta del campo que informa el servidor', () => {
    const mapped = mapCreateError(err('VALIDATION_ERROR', [{ field: 'body.tol_risk_pct', type: 'greater_than_equal', message: null }]), form(), ctx());

    expect(mapped.fields.tolRisk).toBe('Mensaje del catálogo.');
    expect(mapped.step).toBe(2);
  });

  it('cada código del dominio apunta a su campo', () => {
    expect(mapCreateError(err('BASELINE_YEAR_NOT_CLOSED'), form(), ctx())).toEqual(jasmine.objectContaining({ step: 0, fields: { baselineYear: jasmine.stringContaining('aún no termina') } }));
    expect(mapCreateError(err('BASELINE_NOT_AVAILABLE'), form(), ctx()).fields.baselineYear).toContain('línea base utilizable');
    expect(mapCreateError(err('REFERENCE_NOT_VERIFIED'), form(), ctx())).toEqual(jasmine.objectContaining({ step: 1, fields: { template: jasmine.stringContaining('ya no está disponible') } }));
  });

  it('PLAN_ALREADY_ACTIVE no es de un campo: avisa y deja de ofrecer activar', () => {
    const mapped = mapCreateError(err('PLAN_ALREADY_ACTIVE', [], 'Ya tienes un plan activo.'), form(), ctx());

    expect(mapped.blocksActivation).toBeTrue();
    expect(mapped.banner).toBe('Ya tienes un plan activo.');
  });
});

describe('asistente del plan · medidas del diálogo', () => {
  it('nunca es más alto que la ventana y crece solo en ventanas altas', () => {
    for (const height of [650, 700, 800, 1000, 1200]) {
      const size = wizardSize({ width: 1280, height });

      expect(size.height).toBeLessThanOrEqual(height - 24);
    }

    expect(wizardSize({ width: 1280, height: 700 }).height).toBe(676);
    expect(wizardSize({ width: 1280, height: 800 }).height).toBe(700);
    expect(wizardSize({ width: 1280, height: 1000 }).height).toBe(800);
    expect(wizardSize({ width: 1280, height: 650 }).tier).toBe('compact');
    expect(wizardSize({ width: 1280, height: 800 }).tier).toBe('normal');
    expect(wizardSize({ width: 1280, height: 1000 }).tier).toBe('tall');
    expect(WIZARD_COMPACT_BELOW_PX).toBeLessThan(WIZARD_TALL_FROM_PX);
  });

  it('el ancho se acota a la ventana', () => {
    expect(wizardSize({ width: 600, height: 800 }).width).toBe(568);
    expect(wizardSize({ width: 1600, height: 1000 }).width).toBe(1040);
  });

  it('una medida inválida no pisa la anterior; sin ninguna, 1280×800', () => {
    const service = new WizardViewportService();

    expect(service.viewport()).toEqual({ width: 1280, height: 800 });
    service.set(1000, 700);
    service.set('x', 0);
    service.set(NaN, 500);
    service.set(-1, 500);
    expect(service.viewport()).toEqual({ width: 1000, height: 700 });
  });
});
