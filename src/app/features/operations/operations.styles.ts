/** Estilos de la pantalla «Viajes» (tabla, pestañas, filtros y paneles); viven aparte para que el componente se lea como lo que hace. */
export const OPERATIONS_STYLES = `
      :host { display: block; }
      .page { display: grid; gap: 10px; margin-block: -8px -12px; }
      .top { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
      .top app-page-hero { flex: 1 1 520px; min-width: 0; }
      .bar { flex: 0 0 250px; }
      .card { min-width: 0; border: 1px solid var(--c-bd); border-radius: 14px; background: var(--c-sf); box-shadow: 0 10px 30px color-mix(in srgb, var(--c-head) 14%, transparent); }
      .filters { position: relative; display: grid; gap: 8px; padding: 10px 12px; }
      .vtabs { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 4px; padding: 3px; border-radius: 12px; background: var(--c-s3); }
      .vtab { all: unset; box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 34px; padding: 0 12px; border-radius: 9px; font-size: 0.9rem; font-weight: 650; white-space: nowrap; color: var(--c-text2); cursor: pointer; transition: background-color 0.15s, color 0.15s, box-shadow 0.15s; }
      .vtab:hover { background: color-mix(in srgb, var(--c-sf) 80%, transparent); }
      .vtab[aria-selected='true'] { background: var(--c-sf); color: var(--c-accent); box-shadow: 0 1px 3px color-mix(in srgb, var(--c-head) 14%, transparent), inset 0 -2px 0 var(--c-primary); }
      .vtab:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .vtab .n { min-width: 28px; padding: 1px 8px; border-radius: 999px; background: color-mix(in srgb, var(--c-head) 14%, var(--c-sf)); font-size: 0.76rem; font-weight: 700; text-align: center; font-variant-numeric: tabular-nums; color: var(--c-text2); }
      .vtab[aria-selected='true'] .n { background: var(--c-ok-soft); color: var(--c-accent); }
      .vtab .n.pending { display: inline-block; width: 32px; height: 20px; padding: 0; background: var(--c-s3); }
      .row { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px; }
      .search { min-width: 190px; }
      .search { position: relative; flex: 1 1 170px; min-width: 0; }
      .search > svg { position: absolute; left: 12px; bottom: 11px; width: 18px; height: 18px; color: var(--c-mu); pointer-events: none; }
      .search .input { box-sizing: border-box; padding-left: 38px; padding-right: 38px; }
      .search .x { position: absolute; right: 6px; bottom: 7px; display: grid; place-items: center; width: 26px; height: 26px; border: 0; border-radius: 50%; background: var(--c-s3); color: var(--c-text2); cursor: pointer; }
      .search .x:focus-visible { outline: 3px solid var(--c-focus); }
      .search .x svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; }
      .cap { display: block; margin-bottom: 2px; font-size: 0.72rem; font-weight: 600; color: var(--c-text2); }
      .field { display: block; flex: 0 0 120px; min-width: 0; }
            .field select { width: 100%; }
      .actions { display: flex; flex: none; gap: 8px; }
      .actions .btn { min-height: 40px; padding: 0 12px; border-radius: var(--radius-sm); white-space: nowrap; }
      /* Acciones secundarias solo con ícono (el nombre va en el atributo title y para lector de pantalla): las cuatro caben en la fila de filtros a 1280 px sin crecer. */
      .actions .btn.ico-btn { width: 40px; padding: 0; justify-content: center; }
      .register { min-width: 142px; justify-content: center; }
      .export { display: inline-flex; }
      .spin { width: 16px; height: 16px; border: 2px solid color-mix(in srgb, currentColor 40%, transparent); border-top-color: currentColor; border-radius: 50%; animation: spin 0.8s linear infinite; }
      @keyframes spin { to { transform: rotate(360deg); } }
      .ico { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
      /* «Más filtros» flota bajo la barra (no empuja la lista: la pantalla no crece ni con el panel abierto). */
      .more { position: absolute; z-index: 30; top: calc(100% + 4px); right: 12px; box-sizing: border-box; display: grid; gap: 6px; width: min(340px, calc(100% - 24px)); padding: 10px 12px; border: 1px solid var(--c-bd); border-radius: 12px; background: var(--c-sf); box-shadow: 0 14px 38px color-mix(in srgb, var(--c-head) 20%, transparent); }
      .more .field { flex: none; }
      .more .btn { min-height: 40px; }
      .more .alert { margin: 0; }
      .actions .btn.ico-btn { position: relative; }
      .dot { position: absolute; top: 6px; right: 6px; width: 9px; height: 9px; border-radius: 50%; background: var(--c-primary); box-shadow: 0 0 0 2px var(--c-sf); }
      .hint { margin: 0; font-size: 0.78rem; color: var(--c-mu); }
      .fix { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; padding: 8px 10px; border-radius: 10px; background: var(--c-s3); }
      .fix .btn { min-height: 34px; padding: 0 12px; font-size: 0.82rem; white-space: nowrap; }
      .fix .txt { flex: 1 1 260px; display: grid; gap: 2px; min-width: 0; }
      .fix .txt strong { font-size: 0.8rem; color: var(--c-head); font-variant-numeric: tabular-nums; }
      .fix .ok { margin: 0; font-size: 0.8rem; font-weight: 600; color: var(--c-success); }
      .fix .ok a { color: var(--c-accent); }
      .fix .ok a:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; border-radius: 4px; }
      .fix .alert { flex: 1 1 100%; margin: 0; }
      @media (max-width: 1100px) { .search { flex-basis: 100%; } .field { flex: 1 1 140px; } .actions { flex: 1 1 100%; } .actions > *, .actions .btn { flex: 1; } .export { display: flex; } }
      .layout { display: grid; gap: 10px; align-items: start; }
      @media (min-width: 1180px) { .layout.with-panel { grid-template-columns: minmax(0, 1fr) 340px; } .layout.with-panel app-trip-detail-panel { position: sticky; top: 72px; } }
      .filters .alert { margin: 0; }
      .alert { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin: 16px; }
      app-cursor-pager { display: block; padding: 0 12px 6px; }
      @media (prefers-reduced-motion: reduce) { .spin { animation: none; } .vtab { transition: none; } }
`;