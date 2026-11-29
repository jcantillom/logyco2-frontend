import { formatNoticeNumbers, noticeParts, noticeTitle, normalizeEstimado } from './notice-text';

describe('notice-text', () => {
  describe('formatNoticeNumbers', () => {
    it('da separador de miles a los enteros de cuatro cifras o más que están solos', () => {
      expect(formatNoticeNumbers('56127 viajes y 1926 vehículos')).toBe('56.127 viajes y 1.926 vehículos');
      expect(formatNoticeNumbers('Hay 12345678 filas.')).toBe('Hay 12.345.678 filas.');
      expect(formatNoticeNumbers('Quedan 56127.')).toBe('Quedan 56.127.');
    });

    it('no toca números pequeños, decimales, ya formateados, pegados a letras o a guiones ni códigos', () => {
      expect(formatNoticeNumbers('Quedan 12 y 999')).toBe('Quedan 12 y 999');
      expect(formatNoticeNumbers('Son 1234,5 kg y 1234.5 t')).toBe('Son 1234,5 kg y 1234.5 t');
      expect(formatNoticeNumbers('Ya son 56.127')).toBe('Ya son 56.127');
      expect(formatNoticeNumbers('Lote A12345 y 2025-11-28 y 12345-B')).toBe('Lote A12345 y 2025-11-28 y 12345-B');
    });

    it('un año suelto se deja como está, pero un número entre 1900 y 2100 que cuenta cosas sí se formatea', () => {
      expect(formatNoticeNumbers('Viajes de abril de 2025')).toBe('Viajes de abril de 2025');
      expect(formatNoticeNumbers('2025 viajes y 1926 vehículos')).toBe('2.025 viajes y 1.926 vehículos');
    });
  });

  describe('«Estimado» consistente', () => {
    it('al inicio de una frase o rótulo queda «Estimado» y en medio de una frase «estimado»', () => {
      expect(normalizeEstimado('ESTIMADO')).toBe('Estimado');
      expect(normalizeEstimado('Medido · ESTIMADO 3.089 kg')).toBe('Medido · Estimado 3.089 kg');
      expect(normalizeEstimado('Viajes con rendimiento ESTIMADO.')).toBe('Viajes con rendimiento estimado.');
      expect(normalizeEstimado('Consumos ESTIMADOS y valores ESTIMADAS')).toBe('Consumos estimados y valores estimadas');
    });

    it('no cambia el texto que ya está bien escrito ni palabras que solo lo contienen', () => {
      expect(normalizeEstimado('Estimado y estimado')).toBe('Estimado y estimado');
      expect(normalizeEstimado('SOBREESTIMADO')).toBe('SOBREESTIMADO');
    });

    it('el título también se normaliza', () => {
      expect(noticeTitle('Rendimiento ESTIMADO en tu carga')).toBe('Rendimiento estimado en tu carga');
    });
  });

  describe('noticeParts', () => {
    const FILE = 'carga_flota_abril_2025_version_final_corregida.xlsx';

    it('acorta el nombre largo con su nombre completo aparte y formatea el resto', () => {
      const parts = noticeParts(`Se procesaron 56127 filas de ${FILE} hoy.`);
      const long = parts.find((p) => p.full)!;

      expect(parts.map((p) => p.text).join('')).toBe(`Se procesaron 56.127 filas de ${long.text} hoy.`);
      expect(long.full).toBe(FILE);
      expect(long.text.length).toBeLessThanOrEqual(28);
    });

    it('un nombre corto queda igual y sus dígitos no se formatean', () => {
      const parts = noticeParts('Archivo 12345.xlsx listo con 56127 viajes');

      expect(parts.map((p) => p.text).join('')).toBe('Archivo 12345.xlsx listo con 56.127 viajes');
      expect(parts.every((p) => p.full === undefined)).toBeTrue();
    });

    it('un texto sin nada que ajustar es un solo trozo', () => {
      expect(noticeParts('Todo en orden.')).toEqual([{ text: 'Todo en orden.' }]);
    });
  });
});
