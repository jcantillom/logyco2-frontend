import { FILE_NAME_MAX, shortFileName } from './file-name';

describe('shortFileName', () => {
  it('deja igual un nombre que ya cabe', () => {
    expect(shortFileName('operaciones.xlsx')).toBe('operaciones.xlsx');
  });

  it('acorta con puntos suspensivos conservando el principio, el final y la extensión, sin pasar del máximo', () => {
    const name = 'carga_flota_abril_2025_version_final_corregida.xlsx';
    const short = shortFileName(name);

    expect(short.length).toBeLessThanOrEqual(FILE_NAME_MAX);
    expect(short.startsWith('carga_flota_')).toBeTrue();
    expect(short.endsWith('ida.xlsx')).toBeTrue();
    expect(short).toContain('…');
  });

  it('un nombre sin extensión también se acorta y uno con extensión larga no la trata como tal', () => {
    expect(shortFileName('a'.repeat(60)).length).toBeLessThanOrEqual(FILE_NAME_MAX);
    expect(shortFileName(`${'b'.repeat(40)}.verylongext`).length).toBeLessThanOrEqual(FILE_NAME_MAX);
  });
});
