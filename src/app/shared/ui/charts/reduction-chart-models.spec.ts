import { normalizeBand, pathwayAxis, pathwayRows, pathwaySummary, pathwayValues, PathwayData, toleranceRange } from './pathway-chart.model';
import { ringFraction, ringGeometry, markerSegment } from './progress-ring.model';
import { STATUS_META, statusMeta } from './reduction-status';
import { scenarioAxis, scenarioSummary, toneSpec, ScenarioSeries } from './scenario-bars.model';
import { barText, waterfallAxis, waterfallBars, waterfallSummary, wrapLabel } from './waterfall-chart.model';

const DATA: PathwayData = {
  labels: ['2025', '2026', '2027'],
  baseline: 1234,
  target: [1234, 1180, 1127],
  planned: [1234, 1150, null],
  actual: [1234, 1190, null],
  projection: [null, { low: 1170, mid: 1190, high: 1215 }, { low: 1100, mid: 1140, high: 1200 }],
  tolerancePct: 2,
};

describe('pathway-chart.model', () => {
  it('normalizeBand ordena extremos y completa el centro', () => {
    expect(normalizeBand({ low: 5, mid: null, high: 1 })).toEqual({ low: 1, mid: 3, high: 5 });
    expect(normalizeBand({ low: null, mid: 7, high: null })).toEqual({ low: 7, mid: 7, high: 7 });
    expect(normalizeBand({ low: NaN, mid: null, high: undefined })).toBeNull();
    expect(normalizeBand(null)).toBeNull();
  });

  it('toleranceRange es ±% de la meta y vacío sin meta o tolerancia', () => {
    expect(toleranceRange(1000, 2)).toEqual({ low: 980, high: 1020 });
    expect(toleranceRange(null, 2)).toBeNull();
    expect(toleranceRange(1000, 0)).toBeNull();
    expect(toleranceRange(1000, null)).toBeNull();
  });

  it('pathwayValues incluye banda y tolerancia y excluye huecos', () => {
    const values = pathwayValues(DATA);

    expect(values.every(Number.isFinite)).toBeTrue();
    expect(Math.max(...values)).toBeCloseTo(1258.68, 1);
    expect(Math.min(...values)).toBeCloseTo(1100, 5);
  });

  it('pathwayAxis ajusta al rango (o desde cero) y es null sin datos', () => {
    const fit = pathwayAxis(DATA, false)!;
    const zero = pathwayAxis(DATA, true)!;

    expect(fit.bottom).toBeGreaterThan(0);
    expect(fit.top).toBeGreaterThanOrEqual(1258);
    expect(zero.bottom).toBe(0);
    expect(pathwayAxis({ ...DATA, baseline: null, target: [], planned: [], actual: [], projection: [] }, false)).toBeNull();
  });

  it('pathwayRows da «Sin dato» donde falta y marca hitos', () => {
    const rows = pathwayRows(DATA, [2], 0);

    expect(rows[0].baseline).toBe('1.234');
    expect(rows[1].baseline).toBe('—');
    expect(rows[2].actual).toBe('Sin dato');
    expect(rows[2].milestone).toBeTrue();
    expect(rows[2].projection).toBe('1.140 (1.100 a 1.200)');
  });

  it('pathwaySummary resume meta, real y proyección; vacío declara que no hay datos', () => {
    const text = pathwaySummary('Trayectoria', DATA, 'kg CO₂', 0);

    expect(text).toContain('de 2025 a 2027');
    expect(text).toContain('Meta: de 1.234 en 2025 a 1.127 en 2027');
    expect(text).toContain('Real: 1.190 kg CO₂ en 2026');
    expect(text).toContain('Proyección en 2027');
    expect(pathwaySummary('T', { ...DATA, labels: [] }, 'kg', 0)).toBe('T. Sin datos para dibujar.');
    expect(pathwaySummary('T', { ...DATA, actual: [] }, 'kg', 0)).toContain('Sin datos reales todavía');
  });
});

describe('waterfall-chart.model', () => {
  const steps = [
    { id: 'base', label: 'Línea base', kind: 'total' as const, value: 1234 },
    { id: 'a', label: 'Ruteo', kind: 'delta' as const, value: -42 },
    { id: 'b', label: 'Sin dato', kind: 'delta' as const, value: null },
    { id: 'c', label: 'Aumento', kind: 'delta' as const, value: 10 },
    { id: 'plan', label: 'Plan', kind: 'total' as const, value: 1202 },
  ];

  it('acumula: total fija, delta mueve, sin dato no altera', () => {
    const bars = waterfallBars(steps);

    expect(bars[0]).toEqual(jasmine.objectContaining({ from: 0, to: 1234, direction: 'total' }));
    expect(bars[1]).toEqual(jasmine.objectContaining({ from: 1234, to: 1192, direction: 'down' }));
    expect(bars[2]).toEqual(jasmine.objectContaining({ from: 1192, to: 1192, direction: 'none', value: null }));
    expect(bars[3]).toEqual(jasmine.objectContaining({ from: 1192, to: 1202, direction: 'up' }));
    expect(bars[4].to).toBe(1202);
  });

  it('un delta inicial parte de cero y NaN cuenta como sin dato', () => {
    const bars = waterfallBars([{ id: 'x', label: 'x', kind: 'delta', value: -5 }, { id: 'y', label: 'y', kind: 'delta', value: NaN }]);

    expect(bars[0]).toEqual(jasmine.objectContaining({ from: 0, to: -5 }));
    expect(bars[1].direction).toBe('none');
  });

  it('waterfallAxis incluye la meta y respeta desde-cero', () => {
    const bars = waterfallBars(steps);

    expect(waterfallAxis(bars, 975, true)!.bottom).toBe(0);
    expect(waterfallAxis(bars, 975, false)!.bottom).toBeGreaterThan(0);
    expect(waterfallAxis(bars, 975, false)!.bottom).toBeLessThanOrEqual(975);
    expect(waterfallAxis([], null, true)).toBeNull();
    expect(waterfallAxis(waterfallBars([{ id: 'n', label: 'n', kind: 'total', value: null }]), null, true)).toBeNull();
  });

  it('wrapLabel parte en líneas y recorta con «…»', () => {
    expect(wrapLabel('Conducción eficiente', 12, 2)).toEqual(['Conducción', 'eficiente']);
    expect(wrapLabel('Renovación completa de flota pesada', 10, 2).length).toBe(2);
    expect(wrapLabel('Renovación completa de flota pesada', 10, 2)[1].endsWith('…')).toBeTrue();
    expect(wrapLabel('Supercalifragilístico', 8, 1)).toEqual(['Superca…']);
    expect(wrapLabel('', 8, 2)).toEqual([]);
  });

  it('barText y waterfallSummary describen pasos y brecha a la meta', () => {
    const bars = waterfallBars(steps);

    expect(barText(bars[1], 'kg', 0)).toBe('Ruteo: −42 kg (acumulado 1.192)');
    expect(barText(bars[2], 'kg', 0)).toBe('Sin dato: sin dato');
    expect(waterfallSummary('Cascada', bars, 1000, 'kg', 0)).toContain('faltan 202 kg');
    expect(waterfallSummary('Cascada', bars, 1300, 'kg', 0)).toContain('se cumple con 98 kg');
    expect(waterfallSummary('Cascada', [], null, 'kg', 0)).toBe('Cascada. Sin datos para dibujar.');
  });
});

describe('scenario-bars.model', () => {
  const series: ScenarioSeries[] = [
    { id: 'bau', label: 'Sin medidas', tone: 'reference', values: [1234, 1250, null] },
    { id: 'real', label: 'Real', tone: 'actual', values: [1234, null, null] },
  ];

  it('eje desde cero, null sin datos', () => {
    expect(scenarioAxis(series)!.top).toBeGreaterThanOrEqual(1250);
    expect(scenarioAxis([{ id: 'x', label: 'x', tone: 'plan', values: [null, NaN] }])).toBeNull();
  });

  it('toneSpec da textura distinta por rol y cae a «reference» con un rol desconocido', () => {
    const textures = (['reference', 'committed', 'plan', 'target', 'actual'] as const).map((t) => toneSpec(t).texture);

    expect(new Set(textures).size).toBe(4);
    expect(toneSpec('zzz' as never)).toBe(toneSpec('reference'));
  });

  it('scenarioSummary cita el último valor de cada serie', () => {
    const text = scenarioSummary('Escenarios', ['2025', '2026', '2027'], series, 'kg', 0);

    expect(text).toContain('Sin medidas 1.250 en 2026');
    expect(text).toContain('Real 1.234 en 2025');
    expect(scenarioSummary('E', [], series, 'kg', 0)).toBe('E. Sin datos para dibujar.');
  });
});

describe('progress-ring.model y reduction-status', () => {
  it('ringFraction recorta a 0–1 y tolera datos inválidos', () => {
    expect(ringFraction(50, 100)).toBe(0.5);
    expect(ringFraction(150, 100)).toBe(1);
    expect(ringFraction(-5, 100)).toBe(0);
    expect(ringFraction(null, 100)).toBe(0);
    expect(ringFraction(5, 0)).toBe(0);
    expect(ringFraction(NaN, 100)).toBe(0);
  });

  it('ringGeometry y markerSegment son finitos incluso con tamaños inválidos', () => {
    const g = ringGeometry(NaN);
    const m = markerSegment(NaN, 0.25);

    expect(Object.values(g).every(Number.isFinite)).toBeTrue();
    expect(Object.values(m).every(Number.isFinite)).toBeTrue();
    expect(markerSegment(100, 0).y1).toBeLessThan(50);
  });

  it('statusMeta cubre los 5 estados con forma distinta y cae a «Faltan datos»', () => {
    expect(Object.keys(STATUS_META).length).toBe(5);
    expect(new Set(Object.values(STATUS_META).map((m) => m.glyph)).size).toBe(5);
    expect(statusMeta('AT_RISK').label).toBe('En riesgo');
    expect(statusMeta('OFF_TRACK').label).toBe('Fuera de ritmo');
    expect(statusMeta('???').status).toBe('INSUFFICIENT_DATA');
    expect(statusMeta(null).label).toBe('Faltan datos');
    expect(statusMeta('constructor').status).toBe('INSUFFICIENT_DATA');
  });
});
