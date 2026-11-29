/** Estilos comunes de los pasos del asistente (campos, cifras, columnas); solo tokens de la marca. */
export const WIZARD_STYLES = `
  :host { display: block; min-width: 0; min-height: 0; height: 100%; container-type: inline-size; }
  .step { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 16px 28px; height: 100%; min-height: 0; padding: 14px 24px 12px; box-sizing: border-box; }
  .col { display: flex; flex-direction: column; gap: 12px; min-width: 0; min-height: 0; }
  .col.grow { gap: 10px; }
  h3 { margin: 0; font-size: 0.95rem; font-weight: 750; letter-spacing: -0.01em; color: var(--c-head); }
  .lead { margin: 0; font-size: 0.86rem; color: var(--c-text2); line-height: 1.4; }
  .group { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; border: 0; min-width: 0; }
  .group > legend, .lbl { padding: 0; font-size: 0.84rem; font-weight: 650; color: var(--c-head); }
  .row { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .input { min-height: 38px; font-variant-numeric: tabular-nums; }
  .input:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 1px; }
  .input.short { width: 96px; flex: none; }
  .err { margin: 0; font-size: 0.8rem; color: var(--c-danger); font-weight: 600; }
  .err::before { content: 'Revisa: '; font-weight: 750; }
  .hint { margin: 0; font-size: 0.78rem; color: var(--c-mu); line-height: 1.35; }
  .stat { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
  .stat b { font-size: 1.05rem; font-weight: 750; font-variant-numeric: tabular-nums; color: var(--c-head); }
  .stat span { font-size: 0.76rem; color: var(--c-mu); }
  .big { font-size: 1.7rem; font-weight: 800; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; color: var(--c-head); line-height: 1.1; }
  .stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px 14px; margin: 0; padding: 0; }
  .link-btn { all: unset; display: inline-flex; align-items: center; min-height: 24px; cursor: pointer; font-size: 0.8rem; font-weight: 700; color: var(--c-accent); text-decoration: underline; text-underline-offset: 2px; }
  .link-btn:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; border-radius: 4px; }
  @container (max-width: 640px) { .step { grid-template-columns: minmax(0, 1fr); overflow-y: auto; } .stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
`;
