import { DEFAULT_ROWS, MAX_ROWS, MIN_ROWS, PAGER, PANEL_PADDING_BOTTOM, ROW_HEIGHT, TABLE_HEAD, rowsFor } from './vehicle-inventory.fit';

describe('rowsFor (filas que caben)', () => {
  const chrome = TABLE_HEAD + PAGER + PANEL_PADDING_BOTTOM;

  it('cuenta filas enteras de ROW_HEIGHT tras reservar cabecera, paginador y relleno', () => {
    expect(rowsFor(chrome + ROW_HEIGHT * 6)).toBe(6);
    expect(rowsFor(chrome + ROW_HEIGHT * 6 + ROW_HEIGHT - 1)).toBe(6);
    expect(rowsFor(chrome + ROW_HEIGHT * 7)).toBe(7);
  });

  it('nunca baja del mínimo ni sube del máximo', () => {
    expect(rowsFor(0)).toBe(MIN_ROWS);
    expect(rowsFor(-500)).toBe(MIN_ROWS);
    expect(rowsFor(100000)).toBe(MAX_ROWS);
  });

  it('el tamaño por defecto cae dentro del rango', () => {
    expect(DEFAULT_ROWS).toBeGreaterThanOrEqual(MIN_ROWS);
    expect(DEFAULT_ROWS).toBeLessThanOrEqual(MAX_ROWS);
  });
});
