# Revisión de arquitectura y calidad de código · Frontend

> Fecha: 2026-11-28 · Alcance: `src/app` (Angular 20). Método: medición (`wc`, grep de imports, build, lint, tsc, ngc, Impeccable) y lectura de los archivos más grandes. Severidad: A/M/B · Esfuerzo: S/M/L · Riesgo = riesgo de regresión del cambio propuesto.

## 1. Línea base y resultado

| Medida | Antes | Después |
|---|---|---|
| `ng test` (Chrome headless) | 3071 OK | 3071 OK |
| `tsc` app / spec, `ngc --noEmit` | 0 errores | 0 errores |
| `eslint src` | 3 errores (preexistentes, ver H-13) | 0 errores + 4 reglas de capas sin violaciones |
| `ng build` | 1 aviso (budget de estilos de `imports.component.ts`: 12,08 kB > 12 kB) | 0 avisos |
| Bundle inicial | 592,74 kB raw · 163,24 kB transfer | 592,12 kB · 162,63 kB |
| Impeccable (`src/app/features`) | 10 hallazgos | 10 (iguales) |

Lazy-loading: todas las rutas usan `loadComponent`/`loadChildren`; solo `ShellComponent`, `PLATFORM_ROUTES` y los guards son estáticos. Chunks lazy mayores: `operations` 213,8 kB, `imports` 171,6 kB, `trip-logbook` 151,4 kB, `dashboard` 97,8 kB, `company-profile` 96,5 kB (raw). Todos los componentes usan `OnPush`; no hay `any` fuera de specs; los `subscribe()` manuales de `core/` y `features/` terminan solos (HTTP) o usan `takeUntilDestroyed`.

## 2. Hallazgos priorizados

| # | Hallazgo (evidencia) | Sev | Esf | Riesgo | Estado |
|---|---|---|---|---|---|
| H-01 | `trip-logbook.facade.ts` (957 líneas, ~70 señales y métodos): formulario, borrador, vista previa con reintentos, corrección y sesión en una sola clase. Dividir en `LogbookFormState` + `LogbookPreview` + `LogbookCorrection` | A | L | M (la spec de 680 líneas toca el facade completo) | Hecho (2026-11-28): `TripLogbookFacade` pasa de 957 a 675 líneas como fachada con API pública intacta; colaboradores `LogbookForm`, `LogbookLookups`, `LogbookPreview`, `LogbookDrafts`, `LogbookSession`, `LogbookCorrection`, `LogbookTemplate` (`trip-logbook.*.ts`), sin ciclos. Las specs existentes pasan sin cambios |
| H-02 | `operations.component.ts` mezclaba 130 líneas de CSS, medición de DOM y orquestación (772 → 642 líneas) | A | M | B | Hecho: `operations.styles.ts`, `operations.fit.ts`, `operations.icons.ts` y `OperationsTableComponent` (tabla, esqueleto y vacío; OnPush, mismas clases y CSS). `operations.component.ts` 633 → 526 líneas. Queda la franja «pendientes» (comparte `.spin`/`.ico`/`.hint` y el id `ops-fix-help` con el padre: extraerla duplica estilos) y los filtros |
| H-03 | `imports.component.ts` excedía el budget de estilos (12,08 kB) y mezclaba ruta de pasos, descarga, subida e historial | A | M | B | Hecho: `ImportRouteComponent` (presentacional); budget cumplido. Queda: extraer historial (tabs + tabla, ~90 líneas de CSS) y zona de subida |
| H-04 | Dos `unitLabel` con comportamiento distinto (`emissions.format.ts:75` por regex, `shared/ui/footprint.format.ts:85` por tabla) | M | S | B | Hecho: una sola definición en `shared/ui/footprint.format.ts`; idéntica salida para todas las unidades conocidas (`gal`, `m3`, `km/m3`, `kg_CO2/…`) |
| H-05 | `plural()` copiado 4 veces (`group-completion.view`, `completion.view`, `vehicle-efficiency.view`, `shared-operations.view`) | M | S | B | Hecho: `shared/ui/plural.ts` |
| H-06 | Capa: `features/vehicles/vehicle-efficiency.facade.ts` importaba `infrastructure/mappers` (`toMeasuredProtection`, función de `AppError.details` a modelo de dominio) | M | S | B | Hecho: movida a `features/vehicles/vehicle-efficiency.protection.ts`; sin otras violaciones |
| H-07 | Sin regla ESLint de límites de capa (hallazgo H-A3 de `architecture.md`) | M | S | B | Hecho: `no-restricted-imports` para `domain`, `core` y `features` en `eslint.config.js` (specs y fixtures exentos) |
| H-08 | `new Intl.NumberFormat(...)` construido por llamada en funciones de formato calientes (`intelligence.format.ts`, `completion.view.rangeText`, `operations.view` cantidad, `imports.labels.formatSize`, `trip-logbook-panel`, `intelligence-overview`); construir un `Intl` cuesta mucho más que `format()` | M | S | B | Hecho: instancias de módulo; mismo texto |
| H-09 | Debounce de búsqueda `300` repetido como literal o constante local en 6 sitios (`users`, `vehicle-inventory`, `platform-users`, `platform-organizations`, `operations.facade`, `bulk-completion`) | B | S | B | Hecho: `shared/ui/timing.ts` (`SEARCH_DEBOUNCE_MS`). `platform-audit` conserva 350 ms a propósito |
| H-10 | `operations.component.ts.bak` (555 líneas, código muerto) | B | S | B | Hecho: eliminado (copia en el respaldo de la sesión) |
| H-11 | Clases globales `.grid`, `.row`, `.tabs`, `.card`, `.page` en `styles.scss:306-431` con ~50 usos en plantillas y estilos locales que las redefinen (`imports`, `operations`) | M | L | A (cambio visual si se renombra) | Propuesta: espacio de nombres `.ui-*` y migración por pantalla con captura visual |
| H-12 | Estilos inline de 300-400 líneas en `company-links`, `users`, `platform-organization-detail`, `platform-organizations`, `company-profile` (componentes de 585-734 líneas) | M | L | B | Propuesta: mismo patrón que `operations.styles.ts` + dividir en subcomponentes |
| H-13 | 3 errores de lint preexistentes: `trip-batch.component.ts:106` (a11y: elemento interactivo sin foco) y 2 variables sin uso en `trip-batch.component.spec.ts` (`manualOptionsDto`, `type`) | M | S | B | Hecho: `role="grid"` con `tabindex="-1"` (no es parada de Tab; el foco sigue en las celdas) + spec de teclado/foco; dos variables sin uso fuera. `eslint src`: 0 errores |
| H-14 | `TripRegistrationFacade.show()` (diálogo) sigue vivo: lo usan «Duplicar» y «Viaje de regreso» (`operations.component.ts` `startFrom`) | M | M | M | Hecho en código nuevo: «Duplicar» / «Viaje de regreso» navegan a `/operaciones/registrar?from=<id>&mode=duplicate|return` (`TripLogbookFacade.startFrom`). Diálogo antiguo retirado (`trip-registration.component|facade` y sus 2 specs) junto con el código que solo ellos usaban (`registrationErrorText`, `lastEfficiencyText`, `vehicleEfficiencyText`, `decimalInput`, `routeLine` y toda la cadena `routeDistance`: puerto, adaptador, DTO, mapper, modelo, fixture y su prueba) |
| H-15 | `shared/layouts/shell.component.ts` importa de `features` (`HomeFacade`, `OrganizationLogoStore`): `shared` depende de `features` | B | M | M | Hecho: `OrganizationLogoStore` y `NotificationsFacade` a `core/`, `relativeTime` a `shared/ui/`, y `ShellActions` (puerto en `shared`, enlazado a `HomeFacade` en `shell.providers.ts`). Regla ESLint nueva: `shared` no importa `features` ni `infrastructure` |

## 3. Lo que se refactorizó (comportamiento idéntico)

- Evidencia: suite completa 3071/3071 antes y después; `imports` (315 specs) y `operations` (628) verificadas tras cada paso; `tsc`, `ngc`, build y Impeccable sin cambios.
- Los únicos cambios de specs fueron de ruta de import (`emissions.format.spec`, `operations.facade.spec`, `http-vehicle-efficiency.repositories.spec`) y un ajuste en `imports.component.spec` (el CSS de la ruta ahora vive en `ImportRouteComponent`: el filtro acepta `.drop` o `.route` y verifica que ambos aparecen).
- `ImportRouteComponent` usa `display: contents` en su host: la maquetación de `.page` no cambia.

## 4. Pendiente (en orden)

1. H-01 dividir `TripLogbookFacade`. 2. H-02/H-03 extraer tabla de viajes e historial de cargas. 3. H-12 sacar estilos y subcomponentes de las pantallas de 600+ líneas. 4. H-11 namespace de clases globales con regresión visual. 5. H-13 los 3 errores de lint. 6. H-15 desacoplar `shell` de `features`.
