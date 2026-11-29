const ALLOWED_PATHS: ReadonlySet<string> = new Set(['/view', '/reportEmbed']);
const POWER_BI_SUFFIX = '.powerbi.com';

/**
 * Valida (de nuevo, en el cliente) la URL de un informe de Power BI antes de ponerla en un `iframe`: `https`, sin credenciales ni puerto, host exactamente
 * `app.powerbi.com` o un subdominio de `powerbi.com`, y ruta `/view` o `/reportEmbed`. Devuelve la URL normalizada o `null` si no es válida.
 * No sustituye la validación del servidor: es la segunda barrera (defensa en profundidad) contra una respuesta alterada.
 */
export function validatePowerBiUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string' || raw.trim() === '') return null;

  let url: URL;

  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase();
  const hostAllowed = host === 'app.powerbi.com' || (host.endsWith(POWER_BI_SUFFIX) && host.length > POWER_BI_SUFFIX.length && !host.startsWith('.'));

  if (url.protocol !== 'https:' || !hostAllowed || url.username !== '' || url.password !== '' || url.port !== '' || !ALLOWED_PATHS.has(url.pathname)) return null;

  return url.href;
}
