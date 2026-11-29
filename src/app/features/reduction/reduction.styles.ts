/** Estilos comunes de las pantallas del módulo (tarjetas, avisos, controles segmentados); solo tokens de la marca. */
export const REDUCTION_STYLES = `
  .card { position: relative; min-width: 0; padding: 12px 16px; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); box-shadow: 0 6px 20px color-mix(in srgb, var(--c-head) 10%, transparent); }
  .card h2 { margin: 0 0 6px; font-size: 0.95rem; font-weight: 750; letter-spacing: -0.01em; color: var(--c-head); }
  .muted { color: var(--c-mu); }
  .small { font-size: 0.8rem; }
  .seg { display: inline-flex; gap: 2px; padding: 2px; border-radius: 10px; background: var(--c-s3); }
  .seg button { all: unset; box-sizing: border-box; display: inline-flex; align-items: center; min-height: 28px; padding: 0 12px; border-radius: 8px; font-size: 0.82rem; font-weight: 650; white-space: nowrap; color: var(--c-text2); cursor: pointer; transition: background-color 0.15s, color 0.15s; }
  .seg button:hover { background: color-mix(in srgb, var(--c-sf) 80%, transparent); }
  .seg button[aria-pressed='true'] { background: var(--c-sf); color: var(--c-accent); box-shadow: 0 1px 3px color-mix(in srgb, var(--c-head) 14%, transparent), inset 0 -2px 0 var(--c-primary); }
  .seg button:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
  .seg button:disabled { opacity: 0.5; cursor: not-allowed; }
  .notes { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
  .note { display: flex; align-items: flex-start; gap: 8px; margin: 0; padding: 6px 10px; border-radius: 10px; font-size: 0.84rem; line-height: 1.35; background: var(--c-info-bg); color: var(--c-text2); }
  .note.warn { background: var(--c-warning-bg); color: var(--c-warning); }
  .note svg { flex: none; width: 16px; height: 16px; margin-top: 1px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .note a { display: inline-flex; align-items: center; min-height: 24px; margin: -4px 0 -4px auto; flex: none; font-weight: 700; color: inherit; white-space: nowrap; text-decoration: underline; text-underline-offset: 2px; }
  .link { display: inline-flex; align-items: center; min-height: 24px; }
  .note a:focus-visible, .link:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; border-radius: 4px; }
  .fail { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin: 0; padding: 12px 16px; }
  .fail strong { flex: 1 1 240px; color: var(--c-danger); }
  @media (prefers-reduced-motion: reduce) { .seg button { transition: none; } }
`;

/** Iconos de trazo (viewBox 24) del módulo. */
export const ICONS = {
  warn: 'M12 3 22 20H2zM12 10v4.5M12 17.5v.01',
  info: 'M12 3a9 9 0 1 0 .01 0M12 11v5M12 8v.01',
} as const;
