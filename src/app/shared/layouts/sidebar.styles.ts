/**
 * Estilos del menú vertical compartidos por el espacio de empresa (`ShellComponent`) y la consola de
 * plataforma (`PlatformShellComponent`). Solo presentación: la estructura y los hooks de prueba viven en
 * cada plantilla. Los colores salen de los tokens `--sb-*` (ver `styles.scss`), nunca literales.
 *
 * Escala del menú (una sola): categoría 1 rem/700 (también la opción única, que es su propia categoría, y «Ayuda y soporte») > opción de
 * una categoría 0,875 rem/500, sangrada bajo su categoría con una guía vertical > secundario 0,75 rem/500. Con ventanas bajas la categoría baja a 0,9375 y 0,875 rem y la
 * opción a 0,8125 rem, sin que la categoría quede nunca por debajo de la opción. Filas de 40/36/32/28 px según el alto (cuadrícula de 4 px),
 * icono de 20 px con trazo de 1,75; huecos entre categorías de 16/12/4/4 px.
 */
export const SIDEBAR_STYLES = `
  .shell { min-height: 100vh; display: grid; grid-template-columns: var(--sidebar-w) minmax(0, 1fr); }
  .shell.collapsed { grid-template-columns: var(--sidebar-w-collapsed) minmax(0, 1fr); }
  .sidebar { position: sticky; top: 0; height: 100dvh; display: flex; flex-direction: column; gap: 16px; padding: 20px 12px 16px; overflow: hidden; z-index: 50; background: var(--sb-bg); color: var(--sb-fg); border-right: 1px solid var(--sb-line); }
  .brand { display: flex; align-items: center; min-height: 56px; padding: 4px 8px 8px; }
  .collapsed .brand { justify-content: center; padding: 8px 0; }
  .sidebar nav { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--sb-line) transparent; }
  .group { display: flex; flex-direction: column; gap: 4px; }
  .group + .group { margin-top: 16px; }
  .group h2, .group-toggle { margin: 0 0 8px; padding: 0 12px; font-size: 1rem; font-weight: 700; line-height: 1.25; letter-spacing: 0; text-transform: none; text-wrap: balance; color: var(--sb-active-fg); }
  .group-toggle { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; min-height: 32px; margin: 0 0 4px; padding: 6px 12px; cursor: pointer; font-size: 1rem; font-weight: 700; line-height: 1.25; color: var(--sb-active-fg); border-radius: var(--radius-sm); transition: background-color 0.15s, color 0.15s; }
  .group-toggle:hover { background: var(--sb-hover); color: var(--sb-active-fg); }
  .group-toggle:active { background: var(--sb-line); }
  .group-toggle .chev { margin-left: auto; width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; transition: transform 0.15s; }
  .group-toggle[aria-expanded='false'] .chev { transform: rotate(180deg); }
  .group-toggle .leaf { width: 16px; height: 16px; fill: none; stroke: var(--sb-accent); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .sidebar ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
  .sidebar a.nav-link, .parent-toggle { position: relative; display: flex; align-items: center; gap: 12px; min-height: 40px; padding: 8px 12px; border-radius: var(--radius-sm); color: var(--sb-fg); text-decoration: none; font-size: 0.875rem; font-weight: 500; line-height: 1.25; transition: background-color 0.15s, color 0.15s; }
  .parent-toggle { all: unset; box-sizing: border-box; position: relative; display: flex; align-items: center; gap: 12px; width: 100%; min-height: 40px; padding: 8px 12px; border-radius: var(--radius-sm); color: var(--sb-fg); cursor: pointer; font-size: 1rem; font-weight: 700; line-height: 1.25; }
  .parent-toggle .chev { margin-left: auto; width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; transition: transform 0.15s; }
  .parent-toggle[aria-expanded='false'] .chev { transform: rotate(180deg); }
  .group.has-active .parent-toggle { color: var(--sb-active-fg); }
  ul.sub { margin: 4px 0 0 16px; padding-left: 8px; border-left: 1px solid var(--sb-line); }
  .sidebar svg.ico { width: 20px; height: 20px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
  /* Entradas de primer nivel (opción única de una categoría y «Ayuda y soporte»): tamaño de categoría. */
  .sidebar a.nav-link.top, .side-foot a.nav-link.help { font-size: 1rem; font-weight: 700; color: var(--sb-active-fg); }
  .sidebar a.nav-link.top.soon-item { color: var(--sb-fg-muted); }
  /* Las opciones cuelgan de su categoría: la lista se sangra 21 px y una guía de 1 px (--sb-line, extremos redondeados) a 16 px del borde,
     bajo la inicial de la categoría, la une con sus opciones; las filas empiezan después de la guía, así el activo/hover nunca la tapa.
     Icono de la opción a 29 px y texto a 61 px (la categoría: texto a 12 px). Sin guía plegada, en el rail ni en entradas de primer nivel. */
  .shell:not(.platform-console):not(.collapsed) .group:not(.single) ul { position: relative; padding-left: 21px; }
  .shell:not(.platform-console):not(.collapsed) .group:not(.single) ul::before { content: ''; position: absolute; left: 16px; top: 2px; bottom: 2px; width: 1px; border-radius: 1px; background: var(--sb-line); }
  .shell:not(.platform-console):not(.collapsed) .group:not(.single) ul a.nav-link { padding-left: 8px; }
  .sidebar a.nav-link:hover, .parent-toggle:hover { background: var(--sb-hover); color: var(--sb-active-fg); }
  .sidebar a.nav-link:active, .parent-toggle:active, .collapse-btn:active { background: var(--sb-line); }
  .sidebar a.nav-link.active { background: var(--sb-active); color: var(--sb-active-fg); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--sb-accent) 45%, transparent); }
  .sidebar a.nav-link.active svg.ico { color: var(--sb-accent); }
  .sidebar a.nav-link.soon-item { color: var(--sb-fg-muted); }
  .sidebar a:focus-visible, .sidebar button:focus-visible { outline: 2px solid var(--sb-accent); outline-offset: -2px; }
  .sidebar .label { min-width: 0; overflow-wrap: anywhere; }
  .pill { margin-left: auto; flex: none; white-space: nowrap; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--sb-line); color: var(--sb-fg-muted); font-size: 0.75rem; font-weight: 500; line-height: 1.2; letter-spacing: 0; text-transform: none; }
  /* «Próximamente» en el menú de la empresa: el aviso va bajo el nombre (texto secundario, sin borde) para que ninguna fila cambie de alto ni parta el nombre. */
  .shell:not(.platform-console) .sidebar a.nav-link.soon-item { display: grid; grid-template-columns: 20px minmax(0, 1fr); column-gap: 12px; row-gap: 0; align-items: center; }
  .shell:not(.platform-console) .sidebar a.nav-link.soon-item svg.ico { grid-row: 1 / span 2; }
  .shell:not(.platform-console) .sidebar a.nav-link.soon-item .pill { grid-column: 2; margin: 0; padding: 0; border: 0; border-radius: 0; justify-self: start; }
  .group + .group.pinned { margin-top: auto; padding-top: 16px; border-top: 1px solid var(--sb-line); }
  .side-foot { margin-top: auto; display: flex; flex-direction: column; gap: 12px; padding-top: 16px; border-top: 1px solid var(--sb-line); font-size: 0.75rem; color: var(--sb-fg-muted); }
  .side-version { padding: 0 4px; }
  .collapse-btn { display: flex; justify-content: center; align-items: center; gap: 8px; min-height: 36px; border: 1px solid var(--sb-line); border-radius: var(--radius-sm); background: transparent; color: var(--sb-fg); cursor: pointer; font: inherit; font-size: 0.8rem; transition: background-color 0.15s; }
  .collapse-btn:hover { background: var(--sb-hover); }
  .collapse-btn svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .collapsed .collapse-btn svg { transform: rotate(180deg); }
  .collapsed .label, .collapsed .group h2, .collapsed .group-toggle, .collapsed .pill, .collapsed .side-foot .txt, .collapsed .company .txt, .collapsed .company .chev { display: none; }
  .collapsed .group + .group { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--sb-line); }
  .collapsed .sidebar a.nav-link, .collapsed .parent-toggle { justify-content: center; padding: 8px 0; }
  .shell.collapsed:not(.platform-console) .sidebar a.nav-link.soon-item { display: flex; }
  .backdrop { display: none; }
  @media (prefers-reduced-motion: reduce) { .sidebar a.nav-link, .parent-toggle, .collapse-btn, .group-toggle, .group-toggle .chev, .parent-toggle .chev { transition: none; } }
  /* Ventanas de hasta 1200 px de alto: filas de 36 px y huecos más cortos para que las cinco categorías abiertas quepan sin scroll en pantallas de 1080 a 1200 px
     (más abajo, los escalones siguientes; si aun así no cabe, el menú pliega solo las categorías de abajo, ver ShellComponent.fitNavigation). */
  @media (max-height: 1200px) and (min-width: 901px) {
    .group + .group { margin-top: 12px; }
    .sidebar ul { gap: 2px; }
    .sidebar a.nav-link, .parent-toggle { min-height: 36px; padding-top: 6px; padding-bottom: 6px; }
  }
  /* Ventanas bajas (portátiles de 768 px de alto o menos): el menú de empresa debe caber sin scroll interno, así que se compactan los
     bloques fijos (marca, pie) y el ritmo vertical. El pie de la consola conserva su versión; el de la empresa oculta la leyenda. */
  @media (max-height: 800px) and (min-width: 901px) {
    .sidebar { gap: 8px; padding: 12px 12px 12px; }
    .brand { min-height: 44px; padding: 0 8px; }
    .group + .group { margin-top: 12px; }
    .sidebar a.nav-link, .parent-toggle { min-height: 36px; padding-top: 6px; padding-bottom: 6px; }
    .group-toggle { min-height: 32px; margin-bottom: 2px; }
    .side-foot { gap: 8px; padding-top: 8px; }
    .shell:not(.platform-console) .side-foot .txt { display: none; }
    .collapse-btn { min-height: 32px; }
    /* Menú reducido a iconos de la empresa: 15 iconos, así que filas y separadores se compactan (ancho útil de toda la columna). */
    .shell.collapsed:not(.platform-console) .group, .shell.collapsed:not(.platform-console) .sidebar ul { gap: 2px; }
    .shell.collapsed:not(.platform-console) .sidebar a.nav-link { min-height: 30px; padding-top: 4px; padding-bottom: 4px; }
    .shell.collapsed:not(.platform-console) .group + .group { margin-top: 6px; padding-top: 6px; }
    .shell.collapsed:not(.platform-console) .company { padding: 4px; }
  }
  @media (max-height: 700px) and (min-width: 901px) {
    .sidebar { gap: 6px; padding: 8px 12px; }
    .group + .group { margin-top: 4px; }
    .sidebar a.nav-link, .parent-toggle { min-height: 32px; padding-top: 4px; padding-bottom: 4px; }
    .group h2, .group-toggle, .parent-toggle, .sidebar a.nav-link.top, .side-foot a.nav-link.help { font-size: 0.9375rem; }
    .sidebar a.nav-link { font-size: 0.8125rem; }
    .shell.collapsed:not(.platform-console) .sidebar a.nav-link { min-height: 26px; padding-top: 3px; padding-bottom: 3px; }
    .shell.collapsed:not(.platform-console) .group, .shell.collapsed:not(.platform-console) .sidebar ul { gap: 0; }
    .shell.collapsed:not(.platform-console) .group + .group { margin-top: 3px; padding-top: 3px; }
    .shell.collapsed:not(.platform-console) .brand { min-height: 40px; padding: 0; }
    .shell.collapsed:not(.platform-console) .company { padding: 2px; }
  }
  /* Tercer escalón (portátiles de ~600 px útiles): filas de 28 px (WCAG 2.2 pide ≥ 24 px), marca, bloque de empresa y pie más bajos. Solo la empresa. */
  @media (max-height: 620px) and (min-width: 901px) {
    .shell:not(.platform-console) .group h2, .shell:not(.platform-console) .group-toggle, .shell:not(.platform-console) .sidebar a.nav-link.top, .shell:not(.platform-console) .side-foot a.nav-link.help { font-size: 0.875rem; }
    .shell:not(.platform-console) .sidebar { padding: 6px 12px; gap: 4px; }
    .shell:not(.platform-console) .brand { min-height: 36px; }
    .shell:not(.platform-console) .company { padding: 4px; }
    .shell:not(.platform-console) .company-ico { width: 30px; height: 30px; }
    .shell:not(.platform-console) .sidebar a.nav-link { min-height: 28px; padding-top: 3px; padding-bottom: 3px; }
    .shell:not(.platform-console) .group + .group { margin-top: 4px; }
    .shell:not(.platform-console) .sidebar a.nav-link.soon-item { row-gap: 0; }
    .shell:not(.platform-console) .group-toggle { min-height: 28px; padding-top: 4px; padding-bottom: 4px; }
    .shell:not(.platform-console) .side-foot { gap: 4px; padding-top: 6px; }
    .shell:not(.platform-console) .collapse-btn { min-height: 28px; }
    .shell.collapsed:not(.platform-console) .sidebar a.nav-link { min-height: 24px; padding-top: 2px; padding-bottom: 2px; }
  }
  @media (max-width: 900px) {
    .shell, .shell.collapsed { grid-template-columns: 1fr; }
    .sidebar { position: fixed; inset: 0 auto 0 0; width: min(300px, 88vw); transform: translateX(-102%); transition: transform 0.2s; }
    .mobile-open .sidebar { transform: none; }
    .mobile-open .backdrop { display: block; position: fixed; inset: 0; background: var(--sb-scrim); z-index: 45; }
    .collapse-btn { display: none; }
    .collapsed .label, .collapsed .group h2, .collapsed .group-toggle, .collapsed .pill, .collapsed .company .txt, .collapsed .company .chev { display: revert; }
    .collapsed .sidebar a.nav-link, .collapsed .parent-toggle { justify-content: flex-start; padding: 8px 12px; }
    .shell:not(.platform-console).collapsed .group:not(.single) ul { position: relative; padding-left: 21px; }
    .shell:not(.platform-console).collapsed .group:not(.single) ul::before { content: ''; position: absolute; left: 16px; top: 2px; bottom: 2px; width: 1px; border-radius: 1px; background: var(--sb-line); }
    .shell:not(.platform-console).collapsed .group:not(.single) ul a.nav-link { padding-left: 8px; }
    .collapsed .group + .group { margin-top: 20px; padding-top: 0; border-top: 0; }
    .sidebar a.nav-link, .parent-toggle { min-height: 44px; }
  }
  @media (max-width: 900px) and (prefers-reduced-motion: reduce) { .sidebar { transition: none; } }
`;
