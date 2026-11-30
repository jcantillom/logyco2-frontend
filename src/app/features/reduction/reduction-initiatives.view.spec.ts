import { AppError } from '../../core/errors/app-error';
import { EvidenceKind, Initiative, InitiativeStatus, Lever, LeverInputField } from '../../domain/models/reduction';
import {
  FieldControl,
  controlsFor,
  draftFrom,
  emptyFields,
  emptyScope,
  estimateRequestFor,
  inputsFrom,
  initialValues,
  parseNumber,
  referenceHint,
  scopeBaselineKg,
  toggleCode,
  validateField,
  validateFields,
  validateInputs,
} from './reduction-initiative-form.model';
import {
  ALL_STATUSES,
  ARCHIVED_PLAN_TEXT,
  NEXT_STATUSES,
  VIEW_ONLY_TEXT,
  addMonthsIso,
  buildTimeline,
  clampPage,
  countsTowardPlan,
  datesText,
  declaredNote,
  efficiencyBlind,
  expectedKg,
  filterInitiatives,
  fitCount,
  forwardStatus,
  groupLevers,
  isDeclareOnly,
  isFinal,
  isVersionConflict,
  needsStartDate,
  pageCount,
  pageSlice,
  readOnlyReason,
  shareOfBaseline,
  shortDate,
  sortInitiatives,
  startDateProblem,
  summarize,
  todayBogota,
  tonnesText,
  transitionBlock,
} from './reduction-initiatives.view';

const NOW = new Date(2026, 5, 15);

function initiative(overrides: Partial<Initiative> = {}): Initiative {
  return {
    id: 'i1', leverCode: 'ECO_DRIVING', name: 'Capacitación', description: null, ownerUserId: null, ownerLabel: 'Ana', status: 'PLANNED', startDate: '2026-04-01', endDate: null, effectEndDate: null,
    rampMonths: 0, priority: 1, scopeFilter: emptyScope(), inputs: { saving_pct: 5 }, adoptedReferenceId: null,
    estimate: { formulaType: 'PCT_OF_SCOPE', deltaKg: 60_000, deltaVolume: null, deltaKm: null, newVolume: null, vehicles: 3, baselineVersion: 1, formulaText: 'ΔK = K_S × p', formulaSteps: [], inputsResolved: {}, scopeBaselineKg: 900_000, evidenceKind: 'ASSUMED', warnings: [] },
    estimateBaselineVersion: 1, estimateComputedAt: null, estimateStale: false, evidenceKind: 'ASSUMED', declaredAcceptedAt: null, capexCop: null, opexAnnualCop: null, usefulLifeYears: null, priceOverrideCop: null,
    rowVersion: 1, createdAt: '2026-03-01T00:00:00Z', updatedAt: '2026-03-01T00:00:00Z', ...overrides,
  };
}
const field = (overrides: Partial<LeverInputField>): LeverInputField => ({ key: 'k', label: 'Campo', type: 'number', unit: null, min: null, minExclusive: false, max: null, required: true, defaultValue: null, help: null, ...overrides });
const lever = (overrides: Partial<Lever> = {}): Lever => ({ code: 'L', category: 'EFFICIENCY', name: 'Palanca', description: null, formulaType: 'PCT_OF_SCOPE', computable: true, inputFields: [], references: [], ...overrides });
const control = (overrides: Partial<LeverInputField>): FieldControl => controlsFor(lever({ inputFields: [field(overrides)] }))[0];

describe('transiciones', () => {
  it('la matriz permite solo los pasos del avance y cancelar; los estados finales no tienen salida', () => {
    expect(NEXT_STATUSES).toEqual({ IDEA: ['PLANNED', 'CANCELLED'], PLANNED: ['IN_PROGRESS', 'CANCELLED'], IN_PROGRESS: ['COMPLETED', 'CANCELLED'], COMPLETED: [], CANCELLED: [] });
    expect(ALL_STATUSES.filter(isFinal)).toEqual(['COMPLETED', 'CANCELLED']);
    expect(forwardStatus('IDEA')).toBe('PLANNED');
    expect(forwardStatus('IN_PROGRESS')).toBe('COMPLETED');
    expect(forwardStatus('COMPLETED')).toBeNull();
  });

  it('transitionBlock: salto no permitido, sin permiso de gestión y medida declarada sin aceptar; la falta de fecha de inicio ya NO bloquea (se pide en el momento)', () => {
    const manage = { canManage: true, canApprove: false };

    expect(transitionBlock(initiative({ status: 'IDEA' }), 'IN_PROGRESS', manage)).toBe('Ese paso no está permitido.');
    expect(transitionBlock(initiative(), 'IN_PROGRESS', { canManage: false, canApprove: false })).toContain('solo permite ver');
    expect(transitionBlock(initiative({ startDate: null }), 'IN_PROGRESS', manage)).toBeNull();
    // lo que no se resuelve en el momento (permiso de aprobar) sigue primero, aunque también falte la fecha
    expect(transitionBlock(initiative({ startDate: null, evidenceKind: 'DECLARED' }), 'IN_PROGRESS', manage)).toContain('administrador');
    expect(transitionBlock(initiative({ evidenceKind: 'DECLARED' }), 'IN_PROGRESS', manage)).toContain('administrador');
    expect(transitionBlock(initiative({ evidenceKind: 'DECLARED' }), 'IN_PROGRESS', { canManage: true, canApprove: true })).toBeNull();
    expect(transitionBlock(initiative({ evidenceKind: 'DECLARED', declaredAcceptedAt: '2026-05-01T00:00:00Z' }), 'IN_PROGRESS', manage)).toBeNull();
    // cancelar nunca exige aprobación
    expect(transitionBlock(initiative({ evidenceKind: 'DECLARED' }), 'CANCELLED', manage)).toBeNull();
    expect(transitionBlock(initiative(), 'IN_PROGRESS', manage)).toBeNull();
  });

  it('needsStartDate: solo al pasar a «En marcha» sin fecha guardada', () => {
    expect(needsStartDate(initiative({ startDate: null }), 'IN_PROGRESS')).toBeTrue();
    expect(needsStartDate(initiative({ startDate: '2026-04-01' }), 'IN_PROGRESS')).toBeFalse();
    expect(needsStartDate(initiative({ startDate: null }), 'COMPLETED')).toBeFalse();
    expect(needsStartDate(initiative({ startDate: null }), 'CANCELLED')).toBeFalse();
  });

  it('readOnlyReason: un plan archivado lo dice aunque el rol gestione; un borrador o activo con rol de gestión no tiene motivo', () => {
    expect(readOnlyReason('ARCHIVED', true)).toBe(ARCHIVED_PLAN_TEXT);
    expect(readOnlyReason('ARCHIVED', false)).toBe(ARCHIVED_PLAN_TEXT);
    expect(readOnlyReason('DRAFT', true)).toBeNull();
    expect(readOnlyReason('ACTIVE', true)).toBeNull();
    expect(readOnlyReason('ACTIVE', false)).toBe(VIEW_ONLY_TEXT);
    expect(readOnlyReason(undefined, false)).toBe(VIEW_ONLY_TEXT);
  });

  it('todayBogota: el día de Colombia (UTC−5), no el UTC', () => {
    expect(todayBogota(new Date('2026-06-15T03:30:00Z'))).toBe('2026-06-14');
    expect(todayBogota(new Date('2026-06-15T05:00:00Z'))).toBe('2026-06-15');
  });

  it('addMonthsIso: meses calendario y último día cuando el día no existe, como el servidor', () => {
    expect(addMonthsIso('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsIso('2026-11-15', 3)).toBe('2027-02-15');
    expect(addMonthsIso('2026-04-01', 0)).toBe('2026-04-01');
  });

  it('startDateProblem: las mismas reglas del calendario que el servidor (fecha real, fin, fin del efecto y rampa dentro del efecto)', () => {
    const none = { endDate: null, effectEndDate: null, rampMonths: 0 };

    expect(startDateProblem(none, '')).toBe('Elige la fecha en que arranca.');
    expect(startDateProblem(none, '2026-02-31')).toBe('Escribe una fecha válida.');
    expect(startDateProblem(none, '2026-06-15')).toBeNull();
    expect(startDateProblem({ ...none, endDate: '2026-06-01' }, '2026-06-15', NOW)).toContain('posterior al fin de la iniciativa');
    expect(startDateProblem({ ...none, endDate: '2026-06-15' }, '2026-06-15')).toBeNull();
    expect(startDateProblem({ ...none, effectEndDate: '2026-06-01' }, '2026-06-15', NOW)).toContain('posterior al fin del efecto');
    expect(startDateProblem({ endDate: null, effectEndDate: '2026-12-31', rampMonths: 6 }, '2026-07-01', NOW)).toContain('La rampa de 6 meses');
    expect(startDateProblem({ endDate: null, effectEndDate: '2026-12-31', rampMonths: 6 }, '2026-06-30')).toBeNull();
  });

  it('la nota de una medida declarada cambia según el rol y si ya fue aceptada', () => {
    const declared = initiative({ evidenceKind: 'DECLARED' });

    expect(declaredNote(initiative(), { canManage: true, canApprove: true })).toBeNull();
    expect(declaredNote(declared, { canManage: true, canApprove: false })).toContain('hasta que un administrador la acepte');
    expect(declaredNote(declared, { canManage: true, canApprove: true })).toContain('hasta que la aceptes');
    expect(declaredNote({ ...declared, declaredAcceptedAt: '2026-05-01T00:00:00Z' }, { canManage: true, canApprove: false })).toContain('ya suma');
  });
});

describe('resumen del conjunto', () => {
  const kg = (n: number | null, ev: EvidenceKind = 'ASSUMED', status: InitiativeStatus = 'PLANNED', extra: Partial<Initiative> = {}): Initiative =>
    initiative({ status, evidenceKind: ev, estimate: n === null ? null : { ...initiative().estimate!, deltaKg: n, evidenceKind: ev }, ...extra });

  it('cuenta por estado y separa lo comprometido (en marcha y completadas) de lo planificado', () => {
    const s = summarize([kg(100, 'ASSUMED', 'IN_PROGRESS'), kg(50, 'COMPUTED', 'COMPLETED'), kg(30), kg(20, 'ASSUMED', 'IDEA'), kg(999, 'ASSUMED', 'CANCELLED')]);

    expect(s.counts).toEqual({ IDEA: 1, PLANNED: 1, IN_PROGRESS: 1, COMPLETED: 1, CANCELLED: 1 });
    expect(s.total).toBe(4);
    expect(s.committedKg).toBe(150);
    expect(s.plannedKg).toBe(30);
  });

  it('una medida declarada sin aceptar no suma; aceptada, sí. Sin estimación no cuenta (n/d, nunca cero)', () => {
    const s = summarize([kg(100, 'DECLARED', 'IN_PROGRESS'), kg(40, 'DECLARED', 'IN_PROGRESS', { declaredAcceptedAt: '2026-05-01T00:00:00Z' }), kg(null, 'ASSUMED', 'PLANNED')]);

    expect(s.committedKg).toBe(40);
    expect(s.declaredPending).toBe(1);
    expect(s.withoutEstimate).toBe(1);
    expect(countsTowardPlan(kg(null))).toBeFalse();
    expect(expectedKg(kg(null))).toBeNull();
  });

  it('cuenta las estimaciones por reestimar sin las canceladas', () => {
    expect(summarize([kg(1, 'ASSUMED', 'PLANNED', { estimateStale: true }), kg(1, 'ASSUMED', 'CANCELLED', { estimateStale: true })]).stale).toBe(1);
  });

  it('shareOfBaseline y tonnesText: sin dato no es cero', () => {
    expect(shareOfBaseline(50_000, 1_000_000)).toBe(5);
    expect(shareOfBaseline(null, 1)).toBeNull();
    expect(shareOfBaseline(1, 0)).toBeNull();
    expect(tonnesText(45_000)).toBe('45 t CO₂');
    expect(tonnesText(1_234_000)).toBe('1.234 t CO₂');
    expect(tonnesText(null)).toBe('n/d');
  });
});

describe('palancas', () => {
  it('agrupa por categoría en orden fijo y omite los grupos vacíos', () => {
    const groups = groupLevers([lever({ code: 'A', category: 'ENERGY' }), lever({ code: 'B', category: 'EFFICIENCY' }), lever({ code: 'C', category: 'EFFICIENCY' })]);

    expect(groups.map((g) => [g.category, g.levers.map((l) => l.code)])).toEqual([['EFFICIENCY', ['B', 'C']], ['ENERGY', ['A']]]);
  });

  it('una palanca sin cálculo aún se registra sin cifra; una de eficiencia con rendimiento de referencia no se vería en el seguimiento', () => {
    expect(isDeclareOnly(lever({ computable: false, formulaType: 'NOT_COMPUTABLE_V1' }))).toBeTrue();
    expect(isDeclareOnly(lever())).toBeFalse();
    expect(efficiencyBlind(lever(), 100)).toBeTrue();
    expect(efficiencyBlind(lever(), 50)).toBeFalse();
    expect(efficiencyBlind(lever({ category: 'FLEET' }), 100)).toBeFalse();
    expect(efficiencyBlind(lever(), null)).toBeFalse();
  });
});

describe('filtro, orden y paginación', () => {
  const list = [initiative({ id: 'a', name: 'Beta', status: 'IDEA', estimateStale: true }), initiative({ id: 'b', name: 'Alfa', status: 'COMPLETED' }), initiative({ id: 'c', name: 'Gama', status: 'CANCELLED', estimateStale: true })];

  it('oculta las canceladas por defecto y filtra las que están por reestimar', () => {
    expect(filterInitiatives(list, 'all', false).map((i) => i.id)).toEqual(['a', 'b']);
    expect(filterInitiatives(list, 'all', true).map((i) => i.id)).toEqual(['a', 'b', 'c']);
    expect(filterInitiatives(list, 'stale', true).map((i) => i.id)).toEqual(['a']);
  });

  it('ordena por nombre, estado y cifra; lo que no tiene dato va siempre al final', () => {
    const rows = [initiative({ id: 'x', name: 'X', estimate: null }), initiative({ id: 'y', name: 'Y' }), initiative({ id: 'z', name: 'Z', estimate: { ...initiative().estimate!, deltaKg: 10 } })];

    expect(sortInitiatives(list, 'name', 'asc').map((i) => i.name)).toEqual(['Alfa', 'Beta', 'Gama']);
    expect(sortInitiatives(list, 'status', 'desc').map((i) => i.status)).toEqual(['CANCELLED', 'COMPLETED', 'IDEA']);
    expect(sortInitiatives(rows, 'kg', 'desc').map((i) => i.id)).toEqual(['y', 'z', 'x']);
    expect(sortInitiatives(rows, 'kg', 'asc').map((i) => i.id)).toEqual(['z', 'y', 'x']);
  });

  it('fitCount y la paginación respetan el espacio y nunca bajan de una página ni de un elemento', () => {
    expect(fitCount(400, 100)).toBe(4);
    expect(fitCount(0, 100)).toBe(1);
    expect(fitCount(50, 100)).toBe(1);
    expect(pageCount(0, 5)).toBe(1);
    expect(pageCount(11, 5)).toBe(3);
    expect(clampPage(9, 11, 5)).toBe(2);
    expect(clampPage(-1, 11, 5)).toBe(0);
    expect(pageSlice([1, 2, 3, 4, 5, 6, 7], 1, 3)).toEqual([4, 5, 6]);
    expect(pageSlice([1, 2, 3, 4, 5, 6, 7], 9, 3)).toEqual([7]);
  });
});

describe('línea de tiempo', () => {
  it('sin fechas de inicio no hay eje; las iniciativas sin fecha se cuentan aparte', () => {
    expect(buildTimeline([initiative({ startDate: null })], NOW)).toBeNull();
    expect(buildTimeline([initiative({ id: 'a' }), initiative({ id: 'b', startDate: null })], NOW)!.undated).toEqual(['b']);
  });

  it('las barras van de su inicio a su fin dentro del eje, con la rampa como tramo inicial', () => {
    const t = buildTimeline([initiative({ id: 'a', startDate: '2026-01-01', endDate: '2026-06-30', rampMonths: 2 }), initiative({ id: 'b', startDate: '2026-04-01', endDate: null })], NOW)!;
    const [a, b] = t.bars;

    expect(t.start).toBe('2026-01-01');
    expect(a.left).toBe(0);
    expect(a.width).toBeGreaterThan(50);
    expect(a.rampWidth).toBeGreaterThan(0);
    expect(a.rampWidth).toBeLessThan(100);
    expect(a.open).toBeFalse();
    expect(b.open).toBeTrue();
    expect(b.left + b.width).toBeCloseTo(100, 5);
    expect(t.ticks[0].label).toBe('2026');
    expect(t.today).not.toBeNull();
  });

  it('un eje largo marca por trimestre o por año', () => {
    const quarters = buildTimeline([initiative({ startDate: '2026-01-01', endDate: '2028-06-30' })], NOW)!;
    const years = buildTimeline([initiative({ startDate: '2026-01-01', endDate: '2031-06-30' })], NOW)!;

    expect(quarters.ticks.length).toBeLessThan(14);
    expect(years.ticks.map((k) => k.label)).toEqual(['2026', '2027', '2028', '2029', '2030', '2031']);
  });
});

describe('fechas y errores', () => {
  it('muestra el año solo si no es el año en curso y arma el rango', () => {
    expect(shortDate('2026-03-14', NOW)).toBe('14 mar');
    expect(shortDate('2027-03-14', NOW)).toContain('2027');
    expect(shortDate(null, NOW)).toBeNull();
    expect(datesText({ startDate: '2026-03-14', endDate: '2026-09-30' }, NOW)).toBe('14 mar → 30 sep');
    expect(datesText({ startDate: '2026-03-14', endDate: null }, NOW)).toBe('desde 14 mar');
    expect(datesText({ startDate: null, endDate: null }, NOW)).toBe('sin fechas');
  });

  it('reconoce un conflicto de versión', () => {
    expect(isVersionConflict(new AppError('conflict', 'ROW_VERSION_CONFLICT', 409, 'x'))).toBeTrue();
    expect(isVersionConflict(new AppError('conflict', 'OTHER', 409, 'x'))).toBeFalse();
    expect(isVersionConflict(null)).toBeFalse();
  });
});

describe('formulario generado desde input_schema', () => {
  it('cada tipo de campo del esquema da su control: número, texto o combustible', () => {
    const controls = controlsFor(
      lever({
        inputFields: [
          field({ key: 'p', type: 'percent' }),
          field({ key: 'r', type: 'ratio' }),
          field({ key: 'k', type: 'kg_co2_per_year', unit: 'kg CO₂/año' }),
          field({ key: 'n', type: 'number', unit: 'km' }),
          field({ key: 't', type: 'text', required: false }),
          field({ key: 'f', type: 'fuel_code' }),
        ],
      }),
    );

    expect(controls.map((c) => [c.key, c.kind])).toEqual([['p', 'number'], ['r', 'number'], ['k', 'number'], ['n', 'number'], ['t', 'text'], ['f', 'fuel']]);
    expect(controls[0].unit).toBe('%');
    expect(controls[2].unit).toBe('kg CO₂/año');
    expect(controls[4].required).toBeFalse();
  });

  it('valida obligatorio, número, mínimo (incluido o excluido) y máximo con mensajes cortos', () => {
    const c = control({ min: 0, minExclusive: true, max: 100 });

    expect(validateField(c, '')).toBe('Este dato es obligatorio.');
    expect(validateField(c, 'abc')).toBe('Escribe un número.');
    expect(validateField(c, '0')).toBe('Debe ser mayor que 0.');
    expect(validateField(c, '100,5')).toBe('Debe ser 100 o menos.');
    expect(validateField(c, '5,5')).toBeNull();
    expect(validateField(control({ min: 1 }), '0,5')).toBe('Debe ser 1 o más.');
    expect(validateField(control({ min: 1 }), '1')).toBeNull();
    expect(validateField(control({ required: false }), '  ')).toBeNull();
    expect(validateField(control({ type: 'text' }), 'lo que sea')).toBeNull();
    expect(validateInputs([c, control({ key: 'z' })], { k: '5' })).toEqual({ z: 'Este dato es obligatorio.' });
  });

  it('acepta coma o punto decimal y espacios; rechaza lo que no es número', () => {
    expect(parseNumber('5,5')).toBe(5.5);
    expect(parseNumber(' 1 200 ')).toBe(1200);
    expect(parseNumber('-0.25')).toBe(-0.25);
    expect(parseNumber('1,2,3')).toBeNull();
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('5%')).toBeNull();
  });

  it('los valores iniciales salen de los default al crear y de lo guardado al editar; las entradas se envían como números', () => {
    const controls = controlsFor(lever({ inputFields: [field({ key: 'a', defaultValue: 100 }), field({ key: 'b' }), field({ key: 't', type: 'text', required: false })] }));

    expect(initialValues(controls)).toEqual({ a: '100', b: '', t: '' });
    expect(initialValues(controls, { a: 7 })).toEqual({ a: '7', b: '', t: '' });
    expect(inputsFrom(controls, { a: '7,5', b: '', t: ' nota ' })).toEqual({ a: 7.5, t: 'nota' });
  });

  it('la referencia del catálogo se ofrece como botón con su fuente y rango, nunca se aplica sola', () => {
    const l = lever({
      inputFields: [field({ key: 'p', type: 'percent' })],
      references: [{ id: 'ref-1', metric: 'M', low: 3.5, typical: 5, high: 30, unit: '%', scopeText: null, caveats: null, sourceShortName: 'ICCT', referenceYear: 2021 }],
    });
    const hint = referenceHint(l)!;

    expect(hint).toEqual(jasmine.objectContaining({ field: 'p', value: 5 }));
    expect(hint.text).toBe('ICCT 2021: 5 % de referencia (3,5–30 %)');
    expect(referenceHint(lever({ inputFields: [field({ key: 'p', type: 'percent' })] }))).toBeNull();
  });

  it('no pide estimación con el formulario inválido; válido, arma la solicitud con el alcance', () => {
    const l = lever({ code: 'ECO', inputFields: [field({ key: 'p', type: 'percent', min: 0, minExclusive: true })] });
    const scope = { ...emptyScope(), fuelCodes: ['DIESEL_B2'] };

    expect(estimateRequestFor(l, { leverCode: 'ECO', scope, values: { p: '' }, priceOverrideCop: null })).toBeNull();
    expect(estimateRequestFor(null, { leverCode: '', scope, values: {}, priceOverrideCop: null })).toBeNull();
    expect(estimateRequestFor(l, { leverCode: 'ECO', scope, values: { p: '5' }, priceOverrideCop: 9000 })).toEqual({ leverCode: 'ECO', scopeFilter: scope, inputs: { p: 5 }, priceOverrideCop: 9000 });
  });

  it('valida los datos generales y arma el cuerpo de crear solo con lo escrito', () => {
    expect(validateFields(emptyFields())['name']).toContain('al menos 3');
    expect(validateFields({ ...emptyFields(), name: 'Ruteo', startDate: '2026-05-01', endDate: '2026-04-01' })['endDate']).toContain('antes del inicio');
    expect(validateFields({ ...emptyFields(), name: 'Ruteo', rampMonths: '1,5' })['rampMonths']).toBeDefined();
    expect(validateFields({ ...emptyFields(), name: 'Ruteo', capexCop: '-1' })['capexCop']).toBeDefined();
    expect(validateFields({ ...emptyFields(), name: 'Ruteo' })).toEqual({});

    const l = lever({ code: 'ECO', inputFields: [field({ key: 'p', type: 'percent' })] });
    const draft = draftFrom(l, { ...emptyFields(), name: ' Ruteo ', capexCop: '1 500 000', rampMonths: '3' }, { leverCode: 'ECO', scope: emptyScope(), values: { p: '5' }, priceOverrideCop: null });

    expect(draft).toEqual(jasmine.objectContaining({ leverCode: 'ECO', name: 'Ruteo', rampMonths: 3, capexCop: 1_500_000, opexAnnualCop: null, inputs: { p: 5 }, ownerLabel: null }));
  });

  it('el alcance suma los kg de la línea base solo cuando se puede decir sin inventar', () => {
    const base = { byFuel: [{ fuelCode: 'D', name: 'Diésel', kgCo2: 900 }, { fuelCode: 'G', name: 'Gasolina', kgCo2: 100 }], byConfiguration: [{ configurationCode: '3S3', name: '3S3', kgCo2: 600 }, { configurationCode: null, name: 'Sin', kgCo2: 400 }] };

    expect(scopeBaselineKg(null, emptyScope())).toBeNull();
    expect(scopeBaselineKg(base, emptyScope())).toBe(1000);
    expect(scopeBaselineKg(base, { ...emptyScope(), fuelCodes: ['G'] })).toBe(100);
    expect(scopeBaselineKg(base, { ...emptyScope(), configurationCodes: ['3S3'] })).toBe(600);
    expect(scopeBaselineKg(base, { ...emptyScope(), fuelCodes: ['G'], configurationCodes: ['3S3'] })).toBeNull();
    expect(toggleCode(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggleCode(['a', 'b'], 'a')).toEqual(['b']);
  });
});
