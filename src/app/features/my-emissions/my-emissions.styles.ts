/**
 * Estilos que comparten las secciones de «Mis emisiones»: tablas de datos con columnas que se ocultan por consulta de contenedor (sin scroll interno), cifras con
 * numerales tabulares, notas y subtítulos. Solo tokens del tema.
 */
export const SECTION_BODY_STYLES = `
  :host { display: block; min-width: 0; }
  h3 { margin: 0 0 6px; font-size: 0.95rem; font-weight: 700; color: var(--c-head); }
  p { margin: 0; }
  .num { font-variant-numeric: tabular-nums; }
  .muted { color: var(--c-mu); }
  .small { font-size: 0.8rem; }
  .note { margin: 0; font-size: 0.875rem; line-height: 1.4; color: var(--c-text2); }
  .note b { color: var(--c-head); }
  .note.warn { padding: 8px 12px; border-radius: var(--radius-sm); background: var(--c-warn-soft); box-shadow: inset 0 0 0 1px var(--c-dot-warning); color: var(--c-warning); }
  .tw { container-type: inline-size; min-width: 0; }
  table.dt { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
  .dt caption { padding: 0 0 6px; text-align: left; font-size: 0.95rem; font-weight: 700; color: var(--c-head); }
  .dt th, .dt td { padding: 6px 10px; border-bottom: 1px solid var(--c-bd); text-align: left; vertical-align: top; color: var(--c-text2); }
  .dt thead th { font-size: 0.8rem; font-weight: 700; color: var(--c-text2); white-space: nowrap; }
  .dt tbody th { font-weight: 600; color: var(--c-head); }
  .dt tbody tr:last-child > * { border-bottom: 0; }
  .dt .n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .dt .sub { display: block; font-size: 0.8rem; font-weight: 500; color: var(--c-text2); }
  .dt tr.other > * { font-style: italic; }
  .dt tr.off > * { background: var(--c-warn-soft); }
  .tag { display: inline-block; padding: 1px 8px; border-radius: 999px; background: var(--c-s3); color: var(--c-text2); font-size: 0.8rem; font-weight: 700; white-space: nowrap; }
  .tag.warn { background: var(--c-warn-soft); box-shadow: inset 0 0 0 1px var(--c-dot-warning); color: var(--c-warning); }
  .tag.ok { background: color-mix(in srgb, var(--c-primary) 14%, var(--c-sf)); color: var(--c-head); }
  .inline-err { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0; font-size: 0.875rem; color: var(--c-danger); }
  .inline-sk { display: block; height: 72px; border-radius: var(--radius-sm); }
  .pc { display: grid; grid-template-columns: minmax(36px, 1fr) auto; align-items: center; gap: 8px; }
  .trk { display: block; height: 6px; border-radius: 3px; background: var(--c-s3); overflow: hidden; }
  .trk i { display: block; height: 100%; min-width: 2px; border-radius: 3px; background: var(--c-chart-2); }
  a.lnk, button.lnk { padding: 0; border: 0; background: none; color: var(--c-accent); font: inherit; font-weight: 650; text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
  a.lnk:focus-visible, button.lnk:focus-visible, .btn:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; border-radius: 4px; }
`;

/** Alto compacto en ventanas bajas: la vista no tiene scroll, así que filas y cifras se aprietan. */
export const COMPACT_STYLES = `
  @media (max-height: 859px) {
    .dt th, .dt td { padding-top: 3px; padding-bottom: 3px; }
    .dt .sub { display: none; }
  }
  @media (min-height: 960px) {
    .dt th, .dt td { padding-top: 9px; padding-bottom: 9px; }
  }
`;
