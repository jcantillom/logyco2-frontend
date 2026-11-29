import { buildIntensity, indicatorDto, intensityDto } from '../../../testing/my-emissions';
import { IntensityReport } from '../../domain/models/my-emissions';
import { ComparisonView, compactPeriodText, distanceBasisTag, isApproximateDistance, highestIntensityText, topShareText, INSUFFICIENT_COVERAGE_TEXT, BreakdownRow, comparisonView, configurationRows, factorLocation, factorValueText, fuelRows, indicatorView, intensityText, mixedFactorFuels, periodText, safeUrl, topWithOthers } from './my-emissions.view';
import { buildAppliedFactors } from '../../../testing/my-emissions';

const NBSP = /\u00a0/g;
const norm = (s: string | null): string => (s ?? '').replace(NBSP, ' ');

const row = (n: number, kg: number): BreakdownRow => ({ key: `k${n}`, label: `Fila ${n}`, detail: null, kgCo2: kg, pct: kg / 10, trips: n, kgPerKm: 1, other: false });

describe('topWithOthers', () => {
  it('con 6 o 7 filas las muestra todas (una «Otras» de un solo elemento no resume nada)', () => {
    expect(topWithOthers([1, 2, 3, 4, 5, 6].map((n) => row(n, 100 - n))).map((r) => r.label).length).toBe(6);
    expect(topWithOthers([1, 2, 3, 4, 5, 6, 7].map((n) => row(n, 100 - n))).some((r) => r.other)).toBeFalse();
  });

  it('con 8 o más deja las 6 mayores y suma el resto en «Otras» (kg, %, viajes y sin kg/km)', () => {
    const rows = topWithOthers([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => row(n, n * 10)));

    expect(rows.length).toBe(7);
    expect(rows.slice(0, 6).map((r) => r.kgCo2)).toEqual([90, 80, 70, 60, 50, 40]);
    expect(rows[6]).toEqual(jasmine.objectContaining({ label: 'Otras', detail: '3 más', kgCo2: 60, pct: 6, trips: 6, kgPerKm: null, other: true }));
  });

  it('ordena de mayor a menor aunque lleguen desordenadas y el total de las filas se conserva', () => {
    const input = [3, 9, 1, 7, 5, 2, 8, 4, 6].map((n) => row(n, n * 10));
    const rows = topWithOthers(input);

    expect(rows[0].kgCo2).toBe(90);
    expect(rows.reduce((s, r) => s + r.kgCo2, 0)).toBe(input.reduce((s, r) => s + r.kgCo2, 0));
  });

  it('si algún % falta, el de «Otras» queda sin dato en lugar de inventarlo', () => {
    const rows = topWithOthers([1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ ...row(n, n * 10), pct: n === 1 ? null : 1 })));

    expect(rows.at(-1)?.pct).toBeNull();
  });
});

describe('desgloses', () => {
  it('combustible: usa el nombre de pantalla del servidor, nunca la clave interna', () => {
    const rows = fuelRows(buildIntensity());

    expect(rows.map((r) => r.label)).toEqual(['Diésel', 'Gas natural']);
    expect(rows.some((r) => r.label.includes('DIESEL_B2'))).toBeFalse();
  });

  it('configuración: 8 presentes → 6 + «Otras»; nombre corto si hay, código aparte y «Sin configuración» para null', () => {
    const rows = configurationRows(buildIntensity());

    expect(rows.length).toBe(7);
    expect(rows[0]).toEqual(jasmine.objectContaining({ label: 'Tractocamión 3S3', detail: 'C3S3' }));
    expect(rows[2]).toEqual(jasmine.objectContaining({ label: 'Camión rígido de tres ejes', detail: 'C3' }));
    expect(rows[6]).toEqual(jasmine.objectContaining({ label: 'Otras', detail: '2 más', kgCo2: 350 }));
    // «Sin configuración» (150 kg) quedó entre las menores, dentro de «Otras».
    const only = configurationRows({ ...buildIntensity(), byConfiguration: buildIntensity().byConfiguration.filter((c) => c.configurationCode === null || c.configurationCode === 'C2') } as IntensityReport);

    expect(only.find((r) => r.detail === null)?.label).toBe('Sin configuración');
  });
});

describe('indicatorView: reglas de n/a y umbral', () => {
  const defs = buildIntensity().intensity.definitions;
  const view = (key: 'perKm' | 'perTrip' | 'perTonneKm', dto: Parameters<typeof indicatorDto>[0]) => indicatorView(key, buildIntensity({ intensity: { ...intensityDto().intensity, [key === 'perKm' ? 'per_km' : key === 'perTrip' ? 'per_trip' : 'per_tonne_km']: indicatorDto(dto) } }).intensity[key], defs);

  it('con valor y cobertura ≥ 50 % muestra la cifra, su unidad y cuántos viajes califican', () => {
    const v = view('perKm', { value: 1.2345, qualifying_trips_pct: 50 });

    expect([v.state, v.valueText, v.unit, v.note]).toEqual(['value', '1,23', 'kg CO₂/km', null]);
    expect(norm(v.qualifying)).toBe('9 viajes · 50,0 % de los viajes · 91,5 % de los kg');
    expect(v.definition).toContain('Σ kg CO₂');
  });

  it('con cobertura < 50 % NO muestra la cifra: «n/a» con el texto de cobertura insuficiente y la cobertura real', () => {
    const v = view('perKm', { value: 1.2345, qualifying_trips_pct: 49.9, qualifying_trips: 5 });

    expect([v.state, v.valueText, v.note]).toEqual(['insufficient', null, 'Cobertura de distancia insuficiente (<50 %)']);
    expect(v.note).toBe(INSUFFICIENT_COVERAGE_TEXT);
    expect(norm(v.qualifying)).toContain('49,9 % de los viajes');
  });

  it('el umbral también aplica a kg CO₂/t·km', () => {
    expect(view('perTonneKm', { value: 0.0321, qualifying_trips_pct: 30 }).state).toBe('insufficient');
    expect(view('perTonneKm', { value: 0.0321, qualifying_trips_pct: 60 }).valueText).toBe('0,0321');
  });

  it('kg CO₂/viaje aplica a todo viaje contabilizado: no se limita por cobertura', () => {
    const v = view('perTrip', { value: 525, qualifying_trips_pct: 100 });

    expect([v.state, v.valueText]).toEqual(['value', '525']);
  });

  it('valor null del servidor: «n/a» con el `reason` del servidor, sin sustituirlo', () => {
    const v = view('perKm', { value: null, qualifying_trips: 0, qualifying_trips_pct: 0, reason: 'Ningún viaje del periodo tiene distancia válida.' });

    expect([v.state, v.valueText, v.note]).toEqual(['none', null, 'Ningún viaje del periodo tiene distancia válida.']);
  });

  it('valor null sin motivo del servidor: frase genérica, nunca vacío', () => {
    expect(view('perKm', { value: null, reason: null }).note).toBe('No hay datos suficientes para calcularlo.');
  });
});

describe('intensityText', () => {
  it('usa los decimales que la magnitud necesita (es-CO, coma decimal)', () => {
    expect([525, 12.3456, 1.2345, 0.0321, 1234.56].map(intensityText).map(norm)).toEqual(['525', '12,35', '1,23', '0,0321', '1.234,6']);
  });
});

describe('comparisonView', () => {
  const report = (comparison: Partial<IntensityReport['comparison']>, perKm = {}): { c: IntensityReport['comparison']; k: IntensityReport['intensity']['perKm'] } => {
    const base = buildIntensity();

    return { c: { ...base.comparison, ...comparison }, k: { ...base.intensity.perKm, ...perKm } };
  };
  const shown = (v: ComparisonView): Extract<ComparisonView, { shown: true }> => v as Extract<ComparisonView, { shown: true }>;
  const hidden = (v: ComparisonView): string => (v as Extract<ComparisonView, { shown: false }>).note;

  it('comparable y con cobertura suficiente: muestra el anterior y la variación con su sentido', () => {
    const { c, k } = report({});
    const v = shown(comparisonView(c, k));

    expect(v.shown).toBeTrue();
    expect([v.direction, norm(v.deltaText), v.previousText]).toEqual(['down', '−5,0 %', '1,30 kg CO₂/km']);
    expect(v.previousPeriod).toContain('2025');
  });

  it('una subida se marca «up» con signo +', () => {
    const { c, k } = report({ deltaAbs: 0.2, deltaPct: 8.3 });
    const v = shown(comparisonView(c, k));

    expect([v.direction, norm(v.deltaText)]).toEqual(['up', '+8,3 %']);
  });

  it('no disponible: oculta y dice el motivo del servidor', () => {
    const { c, k } = report({ available: false, reason: 'No es comparable.' });

    expect(hidden(comparisonView(c, k))).toBe('No es comparable.');
  });

  it('con cobertura actual < 50 % se oculta aunque el servidor la dé como comparable', () => {
    const { c, k } = report({}, { qualifyingTripsPct: 40 });

    expect(hidden(comparisonView(c, k))).toContain('cobertura de distancia insuficiente');
  });

  it('si el servidor da la cobertura del periodo anterior y difiere más de 10 puntos, se oculta con la explicación', () => {
    const { c, k } = report({ previousCoveragePct: 70 });

    expect(norm(hidden(comparisonView(c, k)))).toBe('No se compara con el periodo anterior: la cobertura de distancia cambió más de 10 puntos (70,0 % antes, 90,0 % ahora).');
  });

  it('con diferencia de cobertura de exactamente 10 puntos todavía se compara', () => {
    const { c, k } = report({ previousCoveragePct: 80 });

    expect(comparisonView(c, k).shown).toBeTrue();
  });
});

describe('formato de factores y periodo', () => {
  it('el valor del factor se muestra exacto: solo cambia el separador decimal', () => {
    expect(factorValueText('10.1800')).toBe('10,1800');
  });

  it('la ubicación del factor omite lo que el servidor no confirmó y da «—» si no hay nada', () => {
    const [matched, , unmatched] = buildAppliedFactors().factors;

    expect(factorLocation(matched)).toBe('Tabla 6 · p. 41 · versión FECOC-2016-v1');
    expect(factorLocation(unmatched)).toBe('—');
  });

  it('avisa los combustibles con más de un valor de factor en el periodo', () => {
    const f = buildAppliedFactors().factors;

    expect(mixedFactorFuels(f)).toEqual(['Diésel']);
    expect(mixedFactorFuels([f[0], f[1]])).toEqual([]);
  });

  it('solo enlaza http(s)', () => {
    expect([safeUrl('https://x.org/a'), safeUrl('javascript:alert(1)'), safeUrl(null)]).toEqual(['https://x.org/a', null, null]);
  });

  it('periodText: rango en palabras y «Todo el historial» sin fechas', () => {
    expect(norm(periodText({ from: '2026-01-01', to: '2026-12-31' }))).toBe('1 ene 2026 – 31 dic 2026');
    expect(periodText({ from: null, to: null })).toBe('Todo el historial');
  });

});


describe('frases de lectura de los desgloses', () => {
  const mk = (label: string, pct: number | null, kgPerKm: number | null, over: Partial<BreakdownRow> = {}): BreakdownRow => ({ key: label, label, detail: null, kgCo2: 1, pct, trips: 1, kgPerKm, other: false, ...over });

  it('topShareText: concentra (≥ 50 %) o es lo que más aporta; null sin filas o sin %', () => {
    expect(topShareText([mk('Diésel', 99.3, 0.82)])).toBe('Diésel concentra el 99,3 % de tus emisiones.');
    expect(topShareText([mk('Camión', 42, 1), mk('Tractocamión', 30, 1)])).toBe('Camión es lo que más aporta: 42,0 %.');
    expect(topShareText([mk('Camión', 60, 1, { detail: 'C2' })])).toBe('Camión C2 concentra el 60,0 % de tus emisiones.');
    expect(topShareText([])).toBeNull();
    expect(topShareText([mk('Otras', 20, null, { other: true })])).toBeNull();
  });

  it('highestIntensityText: la mayor intensidad entre las filas con ≥ 1 % de peso; null con menos de dos filas comparables', () => {
    const rows = [mk('A', 60, 0.66), mk('B', 24, 1.46), mk('C', 0.1, 9.9), mk('Otras', 5, null, { other: true })];

    expect(highestIntensityText(rows)).toBe('Mayor intensidad: B · 1,46 kg CO₂/km.');
    expect(highestIntensityText([mk('A', 99, 0.8)])).toBeNull();
  });
});

describe('distancia: quién la fija y si es aproximada', () => {
  it('declarada y calculada se nombran; sin clasificar (UNKNOWN) no se inventa ninguna', () => {
    expect(distanceBasisTag('DECLARED')?.text).toBe('declarada');
    expect(distanceBasisTag('COMPUTED')?.text).toBe('calculada');
    expect(distanceBasisTag('UNKNOWN')).toBeNull();
  });

  it('solo la ruta y el promedio por municipio son aproximaciones', () => {
    expect(['ROUTE', 'USER_AVERAGE'].every(isApproximateDistance)).toBeTrue();
    expect(['FILE', 'USER', 'ODOMETER', 'GPS'].some(isApproximateDistance)).toBeFalse();
  });
});

describe('compactPeriodText', () => {
  it('con el mismo año en los dos extremos lo escribe una sola vez; con años distintos o sin fechas, el texto completo', () => {
    expect(compactPeriodText({ from: '2025-01-02', to: '2025-12-31' })).toBe('2 ene – 31 dic 2025');
    expect(compactPeriodText({ from: '2025-11-01', to: '2026-02-28' })).toBe('1 nov 2025 – 28 feb 2026');
    expect(compactPeriodText({ from: null, to: null })).toBe('Todo el historial');
  });
});
