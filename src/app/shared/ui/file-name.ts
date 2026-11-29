/** Largo máximo (con la elipsis y la extensión) de un nombre de archivo en una celda o una línea de texto. */
export const FILE_NAME_MAX = 28;

/** Cuántos caracteres del final del nombre (antes de la extensión) se conservan para reconocer el archivo. */
const TAIL = 4;

/**
 * Acorta el nombre de un archivo para una celda o una línea corta: conserva el principio, el final y la extensión
 * («carga_flota_abril_20…ra_2.xlsx»). Un nombre que ya cabe se devuelve igual. El nombre completo debe ir en un `title`.
 */
export function shortFileName(name: string, max = FILE_NAME_MAX): string {
  if (name.length <= max) return name;

  const dot = name.lastIndexOf('.');
  const ext = dot > 0 && name.length - dot <= 6 ? name.slice(dot) : '';
  const base = ext ? name.slice(0, dot) : name;
  const head = max - ext.length - TAIL - 1;

  if (head < 4) return `${name.slice(0, max - 1)}…`;

  return `${base.slice(0, head)}…${base.slice(-TAIL)}${ext}`;
}
