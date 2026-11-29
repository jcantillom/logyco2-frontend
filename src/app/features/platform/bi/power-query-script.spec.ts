import { TOKEN_PLACEHOLDER, buildPowerQueryScript, powerQueryType } from './power-query-script';

const COLUMNS = [
  { name: 'fecha', type: 'date', description: '' },
  { name: 'kg_co2', type: 'decimal', description: '' },
  { name: 'viajes', type: 'integer', description: '' },
  { name: 'cuenta_en_inventario', type: 'boolean', description: '' },
  { name: 'calculado_en', type: 'datetime', description: '' },
  { name: 'placa', type: 'text', description: '' },
];
const INPUT = { feedUrl: 'https://api.empresa.test/api/bi/v1/feed', datasetKey: 'viajes', columns: COLUMNS, pageSize: 10000 };

describe('buildPowerQueryScript', () => {
  it('apunta a la URL base fija con RelativePath y Query, envía el token por X-Api-Key y sigue `next_cursor` con List.Generate', () => {
    const script = buildPowerQueryScript(INPUT);

    expect(script).toContain('UrlBase = "https://api.empresa.test/api/bi/v1/feed"');
    expect(script).toContain('Conjunto = "viajes"');
    expect(script).toContain('TamanoPagina = 10000');
    expect(script).toContain('Web.Contents(UrlBase, [RelativePath = Conjunto, Query = Consulta, Headers = [#"X-Api-Key" = Token]])');
    expect(script).toContain('List.Generate(');
    expect(script).toContain('each if [next_cursor] = null then null else PedirPagina([next_cursor])');
    expect(script).toContain('format = "json"');
    expect(script.startsWith('let\n') && script.endsWith('    Tipado')).toBeTrue();
  });

  it('el token es siempre el marcador: nunca lleva un secreto', () => {
    const script = buildPowerQueryScript(INPUT);

    expect(script).toContain(`Token = "${TOKEN_PLACEHOLDER}"`);
    expect(script).not.toMatch(/lgc_bi_[A-Za-z0-9_-]{8,}/);
  });

  it('tipa cada columna según el diccionario y es una función pura (misma entrada, mismo texto)', () => {
    const script = buildPowerQueryScript(INPUT);

    expect(script).toContain('{"fecha", type date}, {"kg_co2", type number}, {"viajes", Int64.Type}, {"cuenta_en_inventario", type logical}, {"calculado_en", type datetimezone}, {"placa", type text}');
    expect(buildPowerQueryScript(INPUT)).toBe(script);
  });

  it('duplica las comillas de los textos y trata una página como mínimo de 1 fila', () => {
    const script = buildPowerQueryScript({ ...INPUT, datasetKey: 'a"b', pageSize: 0.4, columns: [{ name: 'c"1', type: 'text', description: '' }] });

    expect(script).toContain('Conjunto = "a""b"');
    expect(script).toContain('{"c""1", type text}');
    expect(script).toContain('TamanoPagina = 1');
  });

  it('sin columnas no tipa y no falla con un conjunto vacío', () => {
    const script = buildPowerQueryScript({ ...INPUT, columns: [] });

    expect(script).toContain('#table({}, {})');
    expect(script).toContain('Tipado = Tabla');
  });

  it('tipos desconocidos son texto', () => {
    expect(powerQueryType('uuid')).toBe('type text');
    expect(powerQueryType('numeric(20,4)')).toBe('type number');
    expect(powerQueryType('DATE')).toBe('type date');
  });
});
