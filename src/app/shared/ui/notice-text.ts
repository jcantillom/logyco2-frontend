import { shortFileName } from './file-name';
import { formatCount } from './number-format';

/** Un trozo del texto de un aviso: texto plano o un nombre de archivo acortado (`full` es el nombre completo para el `title`). */
export interface NoticePart {
  readonly text: string;
  readonly full?: string;
}

/** Nombres de archivo de carga dentro de un texto: sin espacios y con una extensión de hoja de cálculo. */
const FILE_NAME = /[^\s«»"'()]+\.(?:xlsx|xlsm|xls|csv)\b/gi;

/** Enteros de cuatro cifras o más que están solos (sin otros dígitos, puntos, comas, letras ni guiones pegados). */
const BARE_INTEGER = /(?<![\d.,\w-])(\d{4,})(?![\d\w-]|[.,]\d)/g;

/** Una palabra que cuenta cosas: si sigue a un número de cuatro cifras entre 1900 y 2100, es una cantidad y no un año («1926 vehículos»). */
const COUNTED = /^\s+(?:viajes?|veh[ií]culos?|filas?|registros?|operaciones?|cargas?|avisos?|duplicados?|pendientes|kg|km|t)\b/i;

/** Años calendario habituales: sin una palabra que cuente cosas detrás, se dejan como están («abril de 2025»). */
const isYearLike = (n: number): boolean => n >= 1900 && n <= 2100;

/**
 * Da formato es-CO a los enteros de cuatro cifras o más de un texto del servidor («56127 viajes» pasa a «56.127 viajes», «1926 vehículos» a «1.926 vehículos»).
 * Solo toca enteros que están solos: no cambia decimales, códigos ni fechas, y un año suelto («2025») se deja igual salvo que cuente algo.
 */
export function formatNoticeNumbers(text: string): string {
  return text.replace(BARE_INTEGER, (match: string, digits: string, offset: number) => {
    const value = Number(digits);

    if (!Number.isSafeInteger(value)) return match;
    if (digits.length === 4 && isYearLike(value) && !COUNTED.test(text.slice(offset + match.length))) return match;

    return formatCount(value);
  });
}

/** Lo que precede a una palabra que abre una frase o un rótulo: el inicio del texto o un punto, dos puntos, un punto medio, comillas, paréntesis o un guion. */
const SENTENCE_START = /(?:^|[.:·«"(–-])\s*$/;

/** «ESTIMADO» en mayúsculas se muestra como «Estimado» al inicio de una frase o rótulo y como «estimado» en medio de una frase (igual en el resto de la plataforma). */
export function normalizeEstimado(text: string): string {
  return text.replace(/\b(ESTIMAD(?:O|A|OS|AS))\b/g, (word: string, _group: string, offset: number) => {
    const lower = word.toLocaleLowerCase('es-CO');

    return SENTENCE_START.test(text.slice(0, offset)) ? `${lower.charAt(0).toLocaleUpperCase('es-CO')}${lower.slice(1)}` : lower;
  });
}

/** El título de un aviso: «ESTIMADO» deja de gritar. */
export const noticeTitle = (title: string): string => normalizeEstimado(title);

/**
 * El texto de un aviso listo para mostrar, en trozos: números con separador de miles, «Estimado» consistente y los nombres de archivo acortados
 * (con el nombre completo en `full`, para el `title`). Solo cambia la presentación; el texto del servidor no se altera de otra forma.
 */
export function noticeParts(body: string): NoticePart[] {
  const text = normalizeEstimado(body);
  const parts: NoticePart[] = [];
  let last = 0;

  for (const match of text.matchAll(FILE_NAME)) {
    const start = match.index ?? 0;
    const short = shortFileName(match[0]);

    if (start > last) parts.push({ text: formatNoticeNumbers(text.slice(last, start)) });
    // Un nombre de archivo nunca pasa por el formato de números (un «12345.xlsx» sigue siendo ese archivo).
    parts.push(short === match[0] ? { text: short } : { text: short, full: match[0] });
    last = start + match[0].length;
  }

  if (last < text.length) parts.push({ text: formatNoticeNumbers(text.slice(last)) });

  return parts;
}
