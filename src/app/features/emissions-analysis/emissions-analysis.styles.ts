/**
 * Estilos que comparten los bloques de «Análisis de emisiones». Solo tokens del tema (nada de colores literales). Cada bloque es una tarjeta que se encoge con el alto
 * disponible (`min-height: 0`, sin scroll): lo que no cabe se resuelve por nivel de alto (menos filas, texto secundario fuera), nunca con una barra de desplazamiento.
 */
export const BLOCK_STYLES = `
  :host { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
  .blk { container-type: inline-size; display: flex; flex-direction: column; flex: 1 1 0; min-width: 0; min-height: 0; padding: 10px 14px; border: 1px solid var(--c-bd); border-radius: 16px; background: var(--c-sf); box-shadow: var(--shadow); overflow: hidden; }
  :host-context(.compact) .blk { padding: 6px 12px 7px; border-radius: 14px; }
  :host-context(.compact) .head { margin-bottom: 3px; }
  .head { display: flex; flex: none; align-items: center; justify-content: space-between; gap: 8px 12px; margin: 0 0 6px; min-width: 0; }
  h2 { margin: 0; font-size: 0.95rem; font-weight: 750; letter-spacing: -0.01em; color: var(--c-head); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .body { flex: 1 1 0; min-height: 0; min-width: 0; }
  .num { font-variant-numeric: tabular-nums; }
  .muted { color: var(--c-mu); }
  .sk { display: block; border-radius: 10px; }
  .busy { opacity: 0.55; transition: opacity 0.15s; }
  @media (prefers-reduced-motion: reduce) { .busy { transition: none; } }
  .focusable:focus-visible, button:focus-visible, select:focus-visible, a:focus-visible, input:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
  .ico-chip { display: grid; flex: none; place-items: center; width: 38px; height: 38px; border-radius: 12px; background: linear-gradient(160deg, var(--c-ok-soft), color-mix(in srgb, var(--c-ok-soft) 40%, var(--c-sf))); color: var(--c-accent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c-primary) 20%, transparent); }
  .ico-chip svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
`;
