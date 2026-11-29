/**
 * Parámetros de la renovación de sesión. Un solo lugar: ningún otro archivo lleva estos números.
 */
export const SESSION_REFRESH_POLICY = {
  /** Se renueva al consumirse esta fracción de la vida restante del token (0,75 = a los 3/4). */
  refreshAtFraction: 0.75,
  /** Nunca más tarde que `caducidad − este margen`. */
  minLeadMs: 60_000,
  /** Nunca antes de esto: evita un bucle si el proveedor entrega tokens de vida muy corta. */
  minDelayMs: 5_000,
  /** Esperas entre reintentos ante un fallo transitorio del proveedor; la última se repite (la sesión NO se cierra por ello). */
  retryDelaysMs: [5_000, 15_000, 30_000, 60_000],
  /** Una renovación que otra pestaña acaba de hacer se adopta en lugar de repetirla durante esta ventana. */
  adoptWindowMs: 10_000,
  /** Eventos que cuentan como «la persona está usando la aplicación». */
  activityEvents: ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'],
  /** Se ignoran eventos de actividad más seguidos que esto (no se reevalúa nada por cada movimiento). */
  activityThrottleMs: 1_000,
  /** Nombre del cerrojo del navegador (Web Locks) que serializa la renovación entre pestañas. */
  lockName: 'logyco2.session.refresh',
} as const;
