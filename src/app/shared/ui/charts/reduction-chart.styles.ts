/**
 * Estilos comunes de los gráficos del plan de reducción: lienzo, ejes, tooltip, leyenda y foco. Solo tokens de la
 * plataforma (cambian con el tema claro/oscuro); sin colores literales.
 */
export const REDUCTION_CHART_STYLES = `
  :host { display: block; position: relative; min-width: 0; }
  :host(.fill) { display: flex; flex-direction: column; min-height: 0; flex: 1 1 0; }
  .plot { position: relative; width: 100%; }
  :host(.fill) .plot { flex: 1 1 0; min-height: 0; }
  svg { display: block; width: 100%; height: 100%; overflow: visible; font-variant-numeric: tabular-nums; }
  .grid { stroke: var(--c-bd); stroke-width: 1; }
  .axis-line { stroke: var(--c-gray-400); stroke-width: 1; }
  .tick { fill: var(--c-mute2); font-size: 11px; }
  .tick-sub { fill: var(--c-mute2); font-size: 10px; }
  .cursor { stroke: var(--c-gray-400); stroke-dasharray: 3 3; pointer-events: none; }
  .hit { fill: transparent; cursor: default; }
  .hit:focus { outline: none; }
  .hit:focus-visible { outline: 3px solid var(--c-focus); outline-offset: -3px; border-radius: 4px; }
  .direct { fill: var(--c-text2); font-size: 11px; font-weight: 700; font-variant-numeric: tabular-nums; }
  .direct-soft { fill: var(--c-mute2); font-size: 10.5px; }
  .halo { stroke: var(--c-sf); stroke-width: 3; paint-order: stroke; }
  .empty { fill: var(--c-mute2); font-size: 12px; }
  .tooltip { position: absolute; top: 0; z-index: 2; pointer-events: none; min-width: 150px; max-width: 260px; padding: 8px 10px; border-radius: 8px; background: var(--c-head); color: var(--c-sf); font-size: 0.8rem; box-shadow: 0 6px 18px color-mix(in srgb, var(--c-head) 30%, transparent); transform: translateX(-50%); font-variant-numeric: tabular-nums; }
  .tooltip strong { display: block; margin-bottom: 4px; }
  .tooltip .row { display: flex; align-items: center; gap: 6px; }
  .tooltip .row b { margin-left: auto; padding-left: 10px; font-weight: 700; }
  .tooltip svg { width: 18px; height: 10px; flex: none; overflow: visible; }
  .legend { display: flex; flex-wrap: wrap; gap: 6px 14px; margin: 6px 0 0; padding: 0; list-style: none; font-size: 0.8rem; color: var(--c-mu); }
  .legend li { display: inline-flex; align-items: center; gap: 6px; }
  .legend svg { width: 22px; height: 12px; flex: none; overflow: visible; }
  @media (prefers-reduced-motion: no-preference) {
    .reveal { animation: reveal-in 0.7s ease-out both; }
    .reveal-line { stroke-dasharray: var(--len, 1400); stroke-dashoffset: var(--len, 1400); animation: reveal-draw 0.9s ease-out forwards; }
  }
  @keyframes reveal-in { from { opacity: 0; } to { opacity: 1; } }
  @keyframes reveal-draw { to { stroke-dashoffset: 0; } }
`;
