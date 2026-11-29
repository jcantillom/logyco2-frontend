import { BiFeedInfo, BiToken, BiTokenStatus } from '../../domain/models/analytics-bi';

/** Cuánto vale el alto mínimo del tablero cuando no hay medida ni alto de ventana utilizable. */
export const FRAME_FLOOR_PX = 420;
/** Margen inferior que se respeta al calcular el alto de reserva. */
const FRAME_BOTTOM_GAP_PX = 16;

/**
 * Alto del tablero. Con medida (`below`: alto que queda bajo el ancla hasta el borde útil del contenido, ver `heightBelow`) se usa tal cual.
 * Sin medida (ventanas bajas donde la página se desplaza sola) se usa lo que queda de la ventana desde `top`; si `viewport` no es un número
 * (`innerHeight` ausente o corrupto) queda el mínimo. Nunca baja de `floor`.
 */
export function frameHeight(below: number | null, viewport: unknown, top: number, floor: number = FRAME_FLOOR_PX): number {
  if (typeof below === 'number' && Number.isFinite(below) && below > 0) return Math.max(floor, Math.floor(below));

  if (typeof viewport === 'number' && Number.isFinite(viewport) && Number.isFinite(top)) return Math.max(floor, Math.floor(viewport - top - FRAME_BOTTOM_GAP_PX));

  return floor;
}

/** Origen y ruta del feed sin barra final: el origen público del servidor si lo informa; si no, el de la API; si tampoco hay, el de esta página. */
export function feedBaseUrl(feed: BiFeedInfo, apiOrigin: string, pageOrigin: string): string {
  const origin = (feed.baseUrl ?? (apiOrigin || pageOrigin)).replace(/\/+$/, '');
  const path = feed.path.startsWith('/') ? feed.path : `/${feed.path}`;

  return `${origin}${path}`.replace(/\/+$/, '');
}

export const TOKEN_STATUS_TEXT: Readonly<Record<BiTokenStatus, string>> = { active: 'Activo', expired: 'Vencido', revoked: 'Revocado' };

export type FeedState = 'no-token' | 'waiting' | 'pulling';

/** Estado de la conexión: sin token activo; con token pero sin ninguna extracción todavía; o ya extrayendo. */
export function feedState(tokens: readonly BiToken[]): FeedState {
  const active = tokens.filter((token) => token.status === 'active');

  if (active.length === 0) return 'no-token';

  return active.some((token) => token.lastUsedAt !== null) ? 'pulling' : 'waiting';
}

/** Última extracción entre todos los tokens (ISO) o `null`. */
export function lastPulled(tokens: readonly BiToken[]): string | null {
  return tokens.reduce<string | null>((latest, token) => (token.lastUsedAt !== null && (latest === null || token.lastUsedAt > latest) ? token.lastUsedAt : latest), null);
}

const DATE_TIME = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'America/Bogota' });
const DATE_ONLY = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Bogota' });

export function dateTimeText(iso: string | null): string {
  const date = iso ? new Date(iso) : null;

  return date && !Number.isNaN(date.getTime()) ? DATE_TIME.format(date) : '—';
}

export function dateText(iso: string | null): string {
  const date = iso ? new Date(iso) : null;

  return date && !Number.isNaN(date.getTime()) ? DATE_ONLY.format(date) : '—';
}

export function freshnessText(iso: string | null): string {
  return iso ? `Datos de la plataforma actualizados al ${dateTimeText(iso)}` : 'Aún no hay datos calculados en la plataforma';
}

/** Texto de la pantalla de la empresa cuando todavía no tiene tableros (se llega por el enlace directo: el menú no muestra la entrada). */
export const UNAVAILABLE_TEXT = 'Aún no hay tableros disponibles para tu empresa. Cuando la administración de LoGyCO₂ asigne uno, aparecerá aquí.';

export const PRIVACY_TITLE = 'Privacidad';

/** Aviso que ve quien DECIDE qué se publica (consola de la plataforma): nunca la persona de empresa. */
export const PRIVACY_NOTE =
  'Un informe de «Publicar en la web» es público: todo lo que muestra lo ve cualquier persona con el enlace, y el mismo informe muestra el mismo contenido a todas las empresas a las que se asigne, salvo que filtre por empresa (seguridad a nivel de fila). Asignarlo significa que esas personas verán TODO lo que el informe contiene.';
