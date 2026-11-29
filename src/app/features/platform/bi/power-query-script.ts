import { BiColumn } from '../../../domain/models/analytics-bi';

/** Texto que la persona reemplaza por su token; nunca se incrusta un secreto real en el script. */
export const TOKEN_PLACEHOLDER = 'PEGA_AQUI_TU_TOKEN';

export interface PowerQueryInput {
  /** Origen y ruta del feed sin barra final, p. ej. `https://api.empresa.com/api/bi/v1/feed`. */
  readonly feedUrl: string;
  readonly datasetKey: string;
  readonly columns: readonly BiColumn[];
  readonly pageSize: number;
}

/** Literal de texto de M: las comillas dobles se duplican. */
const q = (text: string): string => `"${text.replace(/"/g, '""')}"`;

/** Tipo de M de una columna según el tipo declarado en el diccionario del servidor (lo desconocido se trata como texto). */
export function powerQueryType(type: string): string {
  const t = type.toLowerCase();

  if (/^(int|integer|bigint|entero)/.test(t)) return 'Int64.Type';
  if (/^(num|decimal|float|double|real)/.test(t)) return 'type number';
  if (/^(bool|logical)/.test(t)) return 'type logical';
  if (/^(datetime|timestamp)/.test(t)) return 'type datetimezone';
  if (/^date/.test(t)) return 'type date';

  return 'type text';
}

/**
 * Consulta de Power Query M que recorre el feed página por página (`List.Generate` sigue `next_cursor` hasta que llega `null`; `rows` son arreglos en el orden de las columnas), con la URL base fija en `Web.Contents`
 * (`RelativePath` y `Query`: requisito para la actualización programada del servicio) y el token en la cabecera `X-Api-Key`. Función pura: mismo
 * resultado para la misma entrada, sin tocar el DOM ni el servidor.
 */
export function buildPowerQueryScript(input: PowerQueryInput): string {
  const names = input.columns.map((column) => q(column.name)).join(', ');
  const types = input.columns.map((column) => `{${q(column.name)}, ${powerQueryType(column.type)}}`).join(', ');
  const typed = input.columns.length > 0 ? `    Tipado = Table.TransformColumnTypes(Tabla, {${types}}, "en-US")` : '    Tipado = Tabla';
  const empty = input.columns.length > 0 ? `#table({${names}}, {})` : '#table({}, {})';

  return [
    'let',
    `    UrlBase = ${q(input.feedUrl)},`,
    `    Conjunto = ${q(input.datasetKey)},`,
    `    Token = ${q(TOKEN_PLACEHOLDER)},`,
    `    TamanoPagina = ${Math.max(1, Math.trunc(input.pageSize))},`,
    '    PedirPagina = (cursor as nullable text) as record =>',
    '        let',
    '            Consulta = [format = "json", page_size = Text.From(TamanoPagina)] & (if cursor = null then [] else [cursor = cursor]),',
    '            Respuesta = Json.Document(Web.Contents(UrlBase, [RelativePath = Conjunto, Query = Consulta, Headers = [#"X-Api-Key" = Token]]))',
    '        in',
    '            Respuesta,',
    '    Paginas = List.Generate(',
    '        () => PedirPagina(null),',
    '        each _ <> null,',
    '        each if [next_cursor] = null then null else PedirPagina([next_cursor]),',
    '        each [rows]',
    '    ),',
    '    Filas = List.Combine(Paginas),',
    `    Tabla = if List.IsEmpty(Filas) then ${empty} else Table.FromRows(Filas, {${names}}),`,
    typed,
    'in',
    '    Tipado',
  ].join('\n');
}
