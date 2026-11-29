/** Estilos de las tarjetas, controles y estados vacíos que comparten las secciones de LoGyCO₂ Intelligence. */
export const PANEL_STYLES = `
  svg { fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; flex: none; }
      .nodata { display: flex; flex-direction: column; gap: 3px; margin: 0; padding: 10px 12px; border: 1px dashed var(--c-bd); border-radius: 10px; background: var(--c-s2); font-size: max(var(--fs-floor, 0rem), 0.74rem); color: var(--c-mu); line-height: 1.35; }
      .nodata strong { color: var(--c-head); font-size: 0.8rem; }
      .split { display: grid; grid-template-columns: minmax(0, 1.9fr) minmax(0, 1fr); grid-template-rows: minmax(min-content, 1fr); gap: 12px; flex: 1 1 0; }
      @container intel (max-width: 760px) { .split { grid-template-columns: minmax(0, 1fr); grid-template-rows: none; flex: 0 0 auto; } }
      .panel { display: flex; flex-direction: column; gap: 10px; padding: 14px 18px; min-width: 0; }
      .panel-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 6px 10px; flex-wrap: wrap; }
      .panel-head > div:first-child { min-width: 0; }
      .panel-head.wrap { flex-wrap: wrap; row-gap: 10px; }
      .reading { display: flex; flex-direction: column; gap: 12px; }
      .panel-head h3 { margin: 0; font-size: 1rem; letter-spacing: -0.01em; }
      .panel-head p { margin: 2px 0 0; font-size: 0.76rem; color: var(--c-mu); }
      .controls { display: flex; align-items: center; gap: 8px; flex: none; }
      .seg { display: inline-flex; padding: 3px; border: 1px solid var(--c-bd); border-radius: 10px; background: var(--c-s2); }
      .seg button { border: 0; background: none; padding: 5px 11px; border-radius: 7px; font: inherit; font-size: 0.76rem; font-weight: 600; color: var(--c-mu); cursor: pointer; }
      .seg button[aria-pressed='true'] { background: var(--c-primary); color: #fff; box-shadow: 0 2px 6px color-mix(in srgb, var(--c-primary) 25%, transparent); }
      .sel { min-height: 32px; padding: 0 28px 0 10px; border: 1px solid var(--c-bd); border-radius: 9px; background: var(--c-sf); font: inherit; font-size: 0.78rem; color: var(--c-head); }
      /* El gráfico toma todo el alto sobrante de la tarjeta (mínimo legible 210 px): con más alto de ventana se ve más detalle, no un vacío debajo. */
      .chart-box { display: flex; flex-direction: column; flex: 1 1 0; min-height: 210px; contain: size paint; }
      .axis-note { margin: 6px 0 0; color: var(--c-mu); font-size: max(var(--fs-floor, 0rem), 0.72rem); }
      .link { align-self: flex-start; padding: 0; border: 0; background: none; font: inherit; font-size: 0.8rem; font-weight: 700; color: var(--c-accent); cursor: pointer; }
      .link:hover { text-decoration: underline; }
      .pill { display: inline-flex; flex-direction: column; align-items: flex-end; padding: 3px 10px; border-radius: 10px; background: var(--c-s3); color: var(--c-mute2); font-size: 0.7rem; font-weight: 800; line-height: 1.25; }
      .pill small { font-weight: 500; font-size: max(var(--fs-floor, 0rem), 0.64rem); }
      .pill.ok { background: var(--c-ok-soft); color: var(--c-accent); }
      .pill.err { background: var(--c-bad-soft); color: var(--c-bad); }
`;
