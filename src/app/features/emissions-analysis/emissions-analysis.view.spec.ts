import { buildAnalysis } from '../../../testing/emissions-analysis';
import { AnalysisFinding } from '../../domain/models/emissions-analysis';
import {
  AnalysisTier,
  analysisTier,
  breakdownRows,
  comparisonView,
  ctaTarget,
  deltaView,
  donutArcs,
  kgText,
  methodologyLine,
  originGroups,
  pctText,
  qualityMessage,
  rowLabel,
  shareSentence,
  tonnesText,
  topFindings,
} from './emissions-analysis.view';

const finding = (over: Partial<AnalysisFinding>): AnalysisFinding => ({ code: 'X', severity: 'info', priority: 1, titleKey: 'x', title: 'T', message: 'M', params: {}, ctaKind: 'loads', ctaParams: {}, ...over });
const ctx = { period: { from: '2025-01-01', to: '2025-03-31' }, canImport: true };

describe('emissions-analysis view', () => {
  describe('formatos es-CO', () => {
    it('toneladas con un decimal y separador de miles, kg enteros, porcentaje con coma', () => {
      expect(tonnesText(2847300)).toBe('2.847,3');
      expect(tonnesText(1203900)).toBe('1.203,9');
      expect(kgText(1234567.4)).toBe('1.234.567');
      expect(pctText(82.6)).toBe('82,6 %');
      expect(pctText(null)).toBe('—');
    });
  });

  describe('deltaView', () => {
    it('subir: flecha ▲, signo y tono de atención; bajar: ▼ y signo menos; con texto accesible', () => {
      expect(deltaView(4.8)).toEqual({ direction: 'up', text: '+4,8 %', arrow: '▲', label: 'Subió 4,8 % frente a la comparación' });
      expect(deltaView(-2.14)).toEqual({ direction: 'down', text: '−2,1 %', arrow: '▼', label: 'Bajó 2,1 % frente a la comparación' });
    });

    it('cero es «sin cambio» y null/NaN no producen nada (no se inventa un 0)', () => {
      expect(deltaView(0)?.direction).toBe('flat');
      expect(deltaView(0.04)?.direction).toBe('flat');
      expect(deltaView(null)).toBeNull();
      expect(deltaView(undefined)).toBeNull();
      expect(deltaView(Number.NaN)).toBeNull();
    });
  });

  describe('comparisonView', () => {
    it('con comparación disponible dice el periodo resuelto en palabras', () => {
      expect(comparisonView(buildAnalysis())).toEqual({ available: true, text: 'vs. 3 oct – 31 dic 2024' });
    });

    it('sin comparar (modo none) lo dice; sin periodo comparable, el motivo del servidor', () => {
      expect(comparisonView(buildAnalysis({ comparison: { mode: 'none', period: null, available: false, reason_code: 'COMPARISON_DISABLED', reason: 'x' } }))).toEqual({ available: false, text: 'Sin comparación' });
      expect(comparisonView(buildAnalysis({ comparison: { mode: 'previous', period: null, available: false, reason_code: 'NO_PERIOD', reason: 'Elige un periodo para comparar.' } }))).toEqual({ available: false, text: 'Elige un periodo para comparar.' });
      expect(comparisonView(null)).toBeNull();
    });
  });

  describe('breakdownRows', () => {
    it('por configuración: nombre corto, «Otras» al final y rampa de una tonalidad', () => {
      const rows = breakdownRows(buildAnalysis(), 'configuration', 8);

      expect(rows.map((r) => r.name)).toEqual(['Tractocamión C3S3', 'Camión rígido C2', 'Camión rígido de tres ejes', 'Tractocamión de dos ejes con semirremolque de dos ejes', 'Otras']);
      expect(rows[0].title).toBe('Tractocamión de tres ejes con semirremolque de tres ejes');
      expect(rows.map((r) => r.shareText)).toEqual(['35,0 %', '23,0 %', '18,0 %', '14,0 %', '10,0 %']);
      expect(rows[0].color).toBe('var(--c-primary-700)');
      expect(rows.at(-1)).toEqual(jasmine.objectContaining({ isOther: true, tonnes: '345,8' }));
      expect(rows.some((r) => /#[0-9a-f]{3,6}/i.test(r.color))).toBeFalse();
    });

    it('un límite menor agrupa lo que sobra en «Otras» sumando kg reales', () => {
      const rows = breakdownRows(buildAnalysis(), 'configuration', 3);

      expect(rows.length).toBe(3);
      expect(rows[2]).toEqual(jasmine.objectContaining({ name: 'Otras', isOther: true }));
      expect(rows[2].kg).toBe(621800 + 482900 + 345800);
      expect(rows[2].share).toBe(42);
    });

    it('por ruta: las rutas del servidor, más «Otras rutas» y «Sin ruta identificada»', () => {
      const rows = breakdownRows(buildAnalysis(), 'route', 8);

      expect(rows.map((r) => r.name)).toEqual(['Bogotá, D.C. – Medellín', 'Medellín – Santiago de Cali', 'Bogotá, D.C. – Bucaramanga', 'Santiago de Cali – Cartagena de Indias', 'Bogotá, D.C. – Bogotá, D.C.', 'Otras rutas (30)', 'Sin ruta identificada']);
      expect(rows.at(-1)?.isOther).toBeTrue();
      expect(rows.reduce((sum, r) => sum + r.share, 0)).toBeCloseTo(100, 5);
    });

    it('sin filas devuelve vacío', () => {
      expect(breakdownRows(buildAnalysis({ by_configuration: [] }), 'configuration', 5)).toEqual([]);
    });
  });

  describe('donutArcs', () => {
    it('los arcos son proporcionales a los kg y cubren la circunferencia', () => {
      const rows = breakdownRows(buildAnalysis(), 'configuration', 8);
      const arcs = donutArcs(rows);

      expect(arcs.length).toBe(rows.length);
      expect(arcs[0].offset).toBe(-0);
      expect(parseFloat(arcs[0].dash)).toBeGreaterThan(parseFloat(arcs[1].dash));
      expect(donutArcs([])).toEqual([]);
    });
  });

  describe('hallazgos', () => {
    it('toma los primeros por severidad y prioridad, hasta el límite', () => {
      const fs = [finding({ code: 'A', severity: 'info', priority: 1 }), finding({ code: 'B', severity: 'warning', priority: 9 }), finding({ code: 'C', severity: 'critical', priority: 5 }), finding({ code: 'D', severity: 'warning', priority: 2 })];

      expect(topFindings(fs, 3).map((f) => f.code)).toEqual(['C', 'D', 'B']);
      expect(topFindings(fs).length).toBe(4);
      expect(topFindings(buildAnalysis().findings).length).toBe(4);
    });

    it('CTA por tipo: ruta → Viajes con el periodo; configuración y vehículos → Vehículos; cargas → Cargar información', () => {
      expect(ctaTarget(finding({ ctaKind: 'route' }), ctx)).toEqual({ label: 'Ver viajes de la ruta', path: '/operaciones', queryParams: { from: '2025-01-01', to: '2025-03-31' } });
      expect(ctaTarget(finding({ ctaKind: 'configuration' }), ctx)?.path).toBe('/vehiculos');
      expect(ctaTarget(finding({ ctaKind: 'vehicles' }), ctx)?.path).toBe('/vehiculos');
      expect(ctaTarget(finding({ ctaKind: 'efficiency' }), ctx)?.path).toBe('/vehiculos');
      expect(ctaTarget(finding({ ctaKind: 'loads' }), ctx)).toEqual({ label: 'Completar datos', path: '/cargas', queryParams: {} });
    });

    it('sin permiso para cargar, «cargas» lleva a los viajes pendientes; un tipo desconocido no lleva botón', () => {
      expect(ctaTarget(finding({ ctaKind: 'loads' }), { ...ctx, canImport: false })).toEqual({ label: 'Ver pendientes', path: '/operaciones', queryParams: { view: 'pending', from: '2025-01-01', to: '2025-03-31' } });
      expect(ctaTarget(finding({ ctaKind: 'mystery' }), ctx)).toBeNull();
      expect(ctaTarget(finding({ ctaKind: '' }), ctx)).toBeNull();
    });

    it('sin periodo no envía fechas', () => {
      expect(ctaTarget(finding({ ctaKind: 'route' }), { period: { from: null, to: null }, canImport: true })?.queryParams).toEqual({});
    });
  });

  describe('calidad y metodología', () => {
    it('los tres grupos de origen con su % real; sin dato, «—»', () => {
      expect(originGroups(buildAnalysis()).map((g) => [g.id, g.text])).toEqual([['measured', '0,0 %'], ['declared', '2,9 %'], ['estimated', '97,1 %']]);
      const none = buildAnalysis({ data_quality: { origin_shares: { buckets: [], groups: {} } } });

      expect(originGroups(none).map((g) => g.text)).toEqual(['—', '—', '—']);
    });

    it('el mensaje no califica: dice la estimación por referencia y los viajes sin calcular', () => {
      const msg = qualityMessage(buildAnalysis());

      expect(msg).toContain('97,1 %');
      expect(msg).toContain('50 viajes sin calcular');
      expect(msg).not.toMatch(/alta|verificad/i);
    });

    it('con dato medido lo dice y sin avisos lo reconoce', () => {
      const measured = buildAnalysis({ data_quality: { coverage: { pending_trips: 0, blocked_trips: 0 }, origin_shares: { groups: { measured_pct: 60, declared_pct: 0, estimated_pct: 40 } } } });

      expect(qualityMessage(measured)).toBe('El 60,0 % de las emisiones sale de datos medidos.');
      expect(qualityMessage(buildAnalysis({ data_quality: { coverage: {}, origin_shares: { groups: { measured_pct: 0, estimated_pct: 10 } } } }))).toBe('Sin avisos de calidad para estos filtros.');
    });

    it('la línea de metodología sale del servidor: alcance, unidad, origen y fuentes', () => {
      const line = methodologyLine(buildAnalysis());

      expect(line).toContain('TTW: CO₂ en kg (no CO₂e)');
      expect(line).toContain('kg CO₂');
      expect(line).toContain('97,1 % estimados por referencias técnicas');
      expect(line).toContain('UPME 2024');
    });
  });

  describe('texto y niveles', () => {
    it('participación y nombre corto', () => {
      expect(shareSentence(82.6, 'total')).toBe('Representa el 82,6 % del total');
      expect(shareSentence(35, 'period')).toBe('Concentra el 35,0 % de las emisiones del periodo');
      expect(shareSentence(null, 'total')).toBeNull();
      expect(rowLabel(buildAnalysis().byConfiguration[0])).toBe('Tractocamión C3S3');
    });

    it('niveles de alto: 706 y 700 son compactos; 800 normal; 1000 y 1200 altos', () => {
      const tiers = [700, 706, 760, 800, 899, 900, 1000, 1200].map((h) => analysisTier(h));

      expect(tiers).toEqual(['compact', 'compact', 'normal', 'normal', 'normal', 'tall', 'tall', 'tall'] as AnalysisTier[]);
    });
  });
});
