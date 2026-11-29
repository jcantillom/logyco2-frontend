# Feature `analytics-bi` · «Analítica BI» (`/analitica` y consola `/plataforma/analitica-bi`)

Estado: **[V]** implementado y verificado con specs (suite completa 3455). Backend: `logyco2-backend/docs/modules/bi.md` y `docs/tasks/bi-analytics.md` (L3-L5). Código: `src/app/features/analytics-bi/` (empresa), `src/app/features/platform/bi/` (consola) y `src/app/core/org/bi-availability.store.ts`.

## Modelo (pedido del responsable)
- **Tableros BI** = lo que ven las personas de empresa. La persona super administradora los REGISTRA como dato (nombre, descripción, dirección de «Publicar en la web» validada) y los ASIGNA de forma explícita a empresas. No hay variable de entorno ni dirección en el código.
- **Conexión de datos** (claves del feed, catálogo y diccionario de columnas, script de Power Query M, estado y última extracción) = solo la ve y la usa el super administrador, por empresa, en la consola de la plataforma.
- La persona de empresa con `bi:read` ve en `/analitica` SOLO los tableros activos asignados a su empresa; el menú muestra «Analítica BI» únicamente si hay al menos uno (nadie ve un módulo muerto). Por el enlace directo sin tableros: «Aún no hay tableros disponibles para tu empresa».

## Empresa (`/analitica`, `bi:read`, `fit: true`)
`BiAvailabilityStore` (core) es la única fuente: pide `GET /organizations/{org}/bi/dashboards` al cambiar de empresa (solo con `bi:read`), alimenta el menú (`NavItem.when = 'bi-dashboards'`) y la pantalla (`AnalyticsBiFacade`). El `iframe` llena el alto disponible (`sandbox="allow-scripts allow-same-origin allow-popups allow-forms"`, `referrerpolicy="strict-origin-when-cross-origin"`, título con el nombre, «Abrir en Power BI» con `noopener noreferrer`, aviso a los 9 s, pantalla completa). La dirección se revalida en el cliente (`validatePowerBiUrl`: https, host `app.powerbi.com` o `*.powerbi.com`, sin credenciales ni puerto, ruta `/view` o `/reportEmbed`); si no pasa, no se enmarca. Con varios tableros: pestañas accesibles (`app-tab-strip`, flechas/Inicio/Fin) hasta 5; lista desplegable etiquetada si hay más. La frescura de datos solo aparece si el servidor la informa (la empresa tiene una clave vigente). Esta pantalla no lleva aviso de privacidad ni administración.
Ajuste de alto: `frameHeight(below, innerHeight, top)` (alto medido; sin medida, lo que queda de la ventana; si `innerHeight` no es número, mínimo de 420 px); specs a 700, 800, 1000 y 1200 px contra un marco inyectado.

## Consola (`/plataforma/analitica-bi`, super administrador, entrada en «Descarbonización»)
`PlatformBiFacade` + `PlatformBiComponent` con dos pestañas:
1. **Tableros** (`bi-dashboards-admin`): lista con estado y empresas que lo ven; registrar/editar (nombre 3-80, descripción, dirección validada en cliente y servidor, activo); activar/desactivar; subir/bajar (orden completo al servidor); eliminar con confirmación que dice cuántas empresas lo pierden; vista previa en un diálogo (mismo `sandbox`); **asignar a empresas**: búsqueda, casillas, y un segundo paso de confirmación que lista quién lo verá, cuántas se agregan/quitan y el **aviso de privacidad** (un informe de «Publicar en la web» es público y muestra lo mismo a todas las empresas asignadas salvo que filtre por empresa; asignar = esas personas verán TODO lo que contiene).
2. **Conexión de datos**: lista de empresas con estado (Sin conexión / Clave creada / Extrayendo datos, con texto), y al elegir una: estado y dirección del feed, tres pasos (clave, script, actualización programada), claves (crear, revocar con confirmación) y conjuntos con su diccionario. El secreto de una clave nueva viene UNA vez, vive solo en `PlatformBiFacade.revealed` (memoria), se descarta al cerrar el aviso, al elegir otra empresa, al salir de la pantalla y al cerrar sesión. El script de Power Query M (`buildPowerQueryScript`) lleva el marcador `PEGA_AQUI_TU_TOKEN`, jamás un secreto.

## Capas
Dominio `domain/models/analytics-bi.ts` y puertos `AnalyticsBiRepository` (empresa: `dashboards`) y `PlatformBiRepository` (consola); infraestructura `dto/`, `mappers/`, `http-analytics-bi.repositories.ts` (`HttpAnalyticsBiRepository`, `HttpPlatformBiRepository`) y `providers.ts`. Rutas de consola `/platform/bi/...` (el servidor exige `bi:manage` GLOBAL).

## Permisos
`bi:read` (ORG_ADMIN, ORG_ANALYST, ORG_VIEWER) ve los tableros asignados; `bi:manage` solo SUPER_ADMIN (espejo en `AccessPolicy`; la autorización real es del servidor). Ningún rol de empresa ni GUILD_VIEWER puede administrar tableros ni conexión.

## Seguridad de contenido (CSP)
El repositorio no sirve cabecera CSP. Si el despliegue añade una, debe permitir enmarcar Power BI: `frame-src https://app.powerbi.com https://*.powerbi.com`.

## Pruebas
`analytics-bi.component.spec` (empresa: iframe, selector, estados, sin conexión ni privacidad), `analytics-bi.facade.spec` y `BiAvailabilityStore`, `shell.component.spec` (entrada del menú solo con tableros), `platform-bi.component.spec` y `platform-bi.facade.spec` (consola: registro con validación, asignación con confirmación y privacidad, eliminar, orden, conexión y secreto de una vez), `embed-url.spec`, `power-query-script.spec`, `analytics-bi.view.spec` (ajuste 700/800/1000/1200), mapper, repositorios HTTP y `access-policy.spec` (matriz `bi:*`).
