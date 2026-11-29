import { DEFAULT_ORDER, normalizePlate, parseDate, parseDecimal, parsePaste } from './trip-batch.paste';

describe('trip-batch.paste', () => {
  describe('normalizePlate', () => {
    it('pasa a mayúsculas y quita espacios, guiones y puntos', () => {
      expect(normalizePlate(' abc-123 ')).toBe('ABC123');
      expect(normalizePlate('s.t u 987')).toBe('STU987');
      expect(normalizePlate('')).toBe('');
    });
  });

  describe('parseDate', () => {
    it('entiende dd/mm/aaaa, d/m/aaaa, con guiones y con puntos', () => {
      expect(parseDate('05/03/2026')).toBe('2026-03-05');
      expect(parseDate('5/3/2026')).toBe('2026-03-05');
      expect(parseDate('05-03-2026')).toBe('2026-03-05');
      expect(parseDate('05.03.2026')).toBe('2026-03-05');
    });

    it('entiende ISO, con barras y con hora', () => {
      expect(parseDate('2026-03-05')).toBe('2026-03-05');
      expect(parseDate('2026/3/5')).toBe('2026-03-05');
      expect(parseDate('2026-03-05 00:00:00')).toBe('2026-03-05');
      expect(parseDate('2026-03-05T10:00:00Z')).toBe('2026-03-05');
      expect(parseDate('  2026-03-05  ')).toBe('2026-03-05');
    });

    it('lee dd/mm, nunca mm/dd: 03/05 es 3 de mayo, y 13/01 es válido pero 01/13 no', () => {
      expect(parseDate('03/05/2026')).toBe('2026-05-03');
      expect(parseDate('13/01/2026')).toBe('2026-01-13');
      expect(parseDate('01/13/2026')).toBeNull();
    });

    it('rechaza fechas que no existen o que no se entienden', () => {
      expect(parseDate('31/02/2026')).toBeNull();
      expect(parseDate('29/02/2025')).toBeNull();
      expect(parseDate('29/02/2028')).toBe('2028-02-29');
      expect(parseDate('2026-13-01')).toBeNull();
      expect(parseDate('05/03/26')).toBeNull();
      expect(parseDate('ayer')).toBeNull();
      expect(parseDate('')).toBeNull();
    });
  });

  describe('parseDecimal', () => {
    it('coma o punto decimal', () => {
      expect(parseDecimal('12,5')).toBe('12.5');
      expect(parseDecimal('12.5')).toBe('12.5');
      expect(parseDecimal('0,75')).toBe('0.75');
      expect(parseDecimal('34')).toBe('34');
    });

    it('con ambos separadores, el último es el decimal', () => {
      expect(parseDecimal('1.234,5')).toBe('1234.5');
      expect(parseDecimal('1,234.5')).toBe('1234.5');
      expect(parseDecimal('1.234.567,89')).toBe('1234567.89');
    });

    it('vacío es vacío; lo que no es número es null', () => {
      expect(parseDecimal('')).toBe('');
      expect(parseDecimal('   ')).toBe('');
      expect(parseDecimal('abc')).toBeNull();
      expect(parseDecimal('12 t')).toBeNull();
      expect(parseDecimal('1.2.3')).toBeNull();
      expect(parseDecimal(',')).toBeNull();
    });

    it('quita espacios internos', () => {
      expect(parseDecimal(' 1 234,5 ')).toBe('1234.5');
    });
  });

  describe('parsePaste', () => {
    const tabs = (...cells: string[]): string => cells.join('\t');

    it('sin encabezado asume el orden Placa, Fecha, Origen, Destino, Carga, Km', () => {
      const parsed = parsePaste(tabs('abc 123', '05/03/2026', 'Bogotá', 'Medellín', '28,5', '412') + '\n' + tabs('XYZ987', '2026-03-06', 'Cali', 'Cartago', '', ''), 25);

      expect(parsed.hadHeader).toBeFalse();
      expect(parsed.rows.length).toBe(2);
      expect(parsed.rows[0]).toEqual({ plate: 'ABC123', dateText: '2026-03-05', origin: 'Bogotá', destination: 'Medellín', cargo: '28.5', km: '412', consumption: '', efficiency: '' });
      expect(parsed.rows[1].dateText).toBe('2026-03-06');
      expect(parsed.usesExtraColumns).toBeFalse();
      expect(DEFAULT_ORDER.slice(0, 6)).toEqual(['plate', 'date', 'origin', 'destination', 'cargo', 'km']);
    });

    it('detecta el encabezado, con o sin tildes y mayúsculas, y respeta su orden', () => {
      const parsed = parsePaste([tabs('Destino', 'ORIGEN', 'Fecha', 'Placa', 'Carga (t)', 'Distancia'), tabs('Medellín', 'Bogotá', '05/03/2026', 'abc123', '10', '400')].join('\r\n'), 25);

      expect(parsed.hadHeader).toBeTrue();
      expect(parsed.rows.length).toBe(1);
      expect(parsed.rows[0]).toEqual(jasmine.objectContaining({ plate: 'ABC123', origin: 'Bogotá', destination: 'Medellín', cargo: '10', km: '400' }));
    });

    it('con encabezado reconoce consumo y rendimiento y avisa que hay columnas extra', () => {
      const parsed = parsePaste([tabs('Placa', 'Fecha', 'Origen', 'Destino', 'Consumo', 'Rendimiento'), tabs('ABC123', '05/03/2026', 'Cali', 'Cartago', '30,5', '7,2')].join('\n'), 25);

      expect(parsed.rows[0].consumption).toBe('30.5');
      expect(parsed.rows[0].efficiency).toBe('7.2');
      expect(parsed.usesExtraColumns).toBeTrue();
    });

    it('un encabezado con una sola columna conocida no cuenta: es una fila de datos', () => {
      const parsed = parsePaste(tabs('Placa', 'xx', 'yy'), 25);

      expect(parsed.hadHeader).toBeFalse();
      expect(parsed.rows.length).toBe(1);
    });

    it('recorta espacios, ignora líneas vacías y columnas de sobra', () => {
      const parsed = parsePaste(`\n  ${tabs(' abc123 ', ' 5/3/2026 ', ' Cali ', ' Yumbo ', ' ', '', '', '', 'sobra', 'otra')}  \n\n`, 25);

      expect(parsed.rows.length).toBe(1);
      expect(parsed.rows[0]).toEqual(jasmine.objectContaining({ plate: 'ABC123', dateText: '2026-03-05', origin: 'Cali', destination: 'Yumbo', cargo: '', km: '' }));
    });

    it('una fecha o un número que no se entienden quedan tal cual para que la persona los corrija', () => {
      const parsed = parsePaste(tabs('ABC123', 'mañana', 'Cali', 'Yumbo', 'mucha', '4x'), 25);

      expect(parsed.rows[0].dateText).toBe('mañana');
      expect(parsed.rows[0].cargo).toBe('mucha');
      expect(parsed.rows[0].km).toBe('4x');
    });

    it('respeta el máximo y dice cuántas filas sobraron', () => {
      const text = Array.from({ length: 30 }, (_, index) => tabs(`ABC${100 + index}`, '05/03/2026', 'Cali', 'Yumbo')).join('\n');
      const parsed = parsePaste(text, 25);

      expect(parsed.rows.length).toBe(25);
      expect(parsed.dropped).toBe(5);
      expect(parsePaste(text, 0).rows.length).toBe(0);
      expect(parsePaste(text, 0).dropped).toBe(30);
    });

    it('un texto sin filas da cero filas', () => {
      expect(parsePaste('', 25)).toEqual({ rows: [], hadHeader: false, dropped: 0, usesExtraColumns: false });
      expect(parsePaste('\n\n \t \n', 25).rows.length).toBe(0);
    });

    it('con encabezado y sin filas, no hay filas', () => {
      const parsed = parsePaste(tabs('Placa', 'Fecha', 'Origen', 'Destino'), 25);

      expect(parsed.hadHeader).toBeTrue();
      expect(parsed.rows.length).toBe(0);
    });
  });
});
