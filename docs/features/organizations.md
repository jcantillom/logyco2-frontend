# Feature `organizations` («Datos de mi empresa»)

Leyenda: [V] verificado en código; [?] no comprobado.
Código: `src/app/features/organizations/` -> `company-profile.component.ts`, `company-links.component.ts`, `company-profile.facade.ts`, `links.facade.ts`, `logo.store.ts`, `organizations.facade.ts`; specs: `company-profile.component.spec.ts`, `company-links.component.spec.ts`. La **administración** global de organizaciones (crear/editar/tipos/activar/eliminar) vive en la feature `platform` (ver [platform.md](platform.md)).

## 1. Propósito y flujo [V]
Pantalla única de la empresa activa: información general y de contacto (el administrador edita nombre, contacto y logo), actividad y sector, empresas vinculadas (solicitudes de vínculo y contrapartes externas) y configuración (rol propio y quién puede cambiar qué). No hay lista ni detalle de organizaciones en el espacio de empresa.

## 2. Rutas [V]
`app.routes.ts`, bajo `ShellComponent` + `authGuard`:
- `mi-empresa` (`breadcrumb: 'Datos de mi empresa'`, `permissionGuard('organizations:read')`) -> `CompanyProfileComponent` (lazy).
- `organizaciones` y `organizaciones/:id` redirigen a `mi-empresa`.
- Query params: `?tab=links` abre la pestaña «Empresas vinculadas»; dentro de ella `?sub=solicitudes|externas` y `?view=sent|history` eligen sub-pestaña y vista (los usa la campana: `HomeFacade.actions`, `home.facade.ts:34`).
- Entrada de menú: «Datos de mi empresa» (`shared/layouts/nav-items.ts:42`, grupo `admin`, `requires: ['organizations:read']`).

## 3. Componentes [V]
### `CompanyProfileComponent` (`app-company-profile`, OnPush, standalone, template y estilos inline)
- Sin inputs/outputs. Inyecta `HomeFacade`, `CompanyProfileFacade`, `OrganizationContext`, `AccessPolicy`, `ToastService`, `ActionFeedbackService`, `OrganizationLogoStore`.
- Envuelve el contenido en `<app-org-required>` y `<app-resource-state>` sobre `home.organization` (reintento -> `home.reload()`).
- Pestañas (`role="tablist"`, navegación con flechas, Home y End): `general` «Información general», `links` «Empresas vinculadas», `config` «Configuración».
  - **general**: tarjetas «Información general» (razón social y NIT con candado: solo la plataforma los modifica), «Información de contacto», «Actividad y sector» (tipos de actividad con su descripción del catálogo y barra de «Perfil completo» sobre 9 datos: nombre, razón social, NIT, tipo de actividad, correo, teléfono, dirección, ciudad, sitio web; separa lo que completa la empresa de lo que completa la plataforma) y «Empresas vinculadas» (solo lectura: `relationships`, muestra «Cliente»/«Proveedor» según `role`).
  - **links**: `<app-company-links />`.
  - **config**: «Acceso a la empresa» (rol propio, estado, enlace a `/usuarios` si `users:read` o `memberships:manage`) y «Quién puede cambiar qué» (nombre y contacto, y las empresas vinculadas: el administrador de la empresa; razón social y NIT, estado y tipos de actividad: la plataforma).
- Diálogo nativo «Editar datos de mi empresa» (visible solo con `organizations:manage`): formulario `nonNullable` con `name` (obligatorio, máx. 200), `contactEmail`, `contactPhone`, `address`, `city`, `website` (debe empezar por `http://` o `https://`) y logo (PNG, JPG o WebP, hasta 512 KB, con vista previa y «Quitar logo»). Aviso «Cambios sin guardar».
- Constructor: `reloadOnContextChange` carga `home.load()`, `profile.load()` y `logo.load()`.

### `CompanyLinksComponent` (`app-company-links`, OnPush, standalone, template y estilos inline)
- Sin inputs/outputs. Inyecta `LinksFacade`, `AccessPolicy`, `ToastService`, `ConfirmService`, `ActionFeedbackService`, `ActivatedRoute`. Solo se renderiza dentro de `CompanyProfileComponent`.
- Cuatro tarjetas de conteo (vinculadas activas, solicitudes recibidas pendientes, enviadas pendientes, contrapartes externas) y sub-pestañas «Vinculadas», «Solicitudes» (vistas Recibidas, Enviadas, Historial), «Contrapartes externas», «Consolidado» (con `indicators:read`; `?sub=consolidado&relationship=<id>`) y, cuando hay posibles viajes compartidos, «Operaciones compartidas».
- Búsqueda con retardo, `<app-pagination>` (página de 10), panel lateral de detalle (empresa, relación, historial) y diálogo «Vincular empresa» (empresa registrada o contraparte externa; edición de contrapartes externas).
- Aceptar, rechazar, cancelar y finalizar piden confirmación con `ConfirmService`; quitar una contraparte externa también. Un conflicto del backend (p. ej. `COUNTERPART_REGISTERED`) se muestra en el diálogo.
- Las acciones de gestión (vincular, responder, contrapartes) solo se ofrecen con el permiso `relationships:manage`.
- En «Vinculadas», debajo de la tabla, `<app-reconciliation-consent />` (ver «Conciliación de viajes» más abajo).
- Exporta `TYPE_LABELS`, `STATUS_LABELS` y `roleText` (textos de tipo de vínculo, estado y rol propio).

## 4. Facades y store [V]
- `CompanyProfileFacade` (root): `relationships` y `types` (`ScopedResource`, registrados en `ContextResetRegistry`), `load()` (catálogo `listTypes` una sola vez; relaciones de la empresa activa), `saveProfile(changes)` (actualiza `home.organization.data`), `saveLogo(file)`, `removeLogo()`. Los tipos se leen con `OrganizationAdminRepository.listTypes`.
- `LinksFacade` (root): `summary`, `list`, `detail`, `candidates`, `external` (`ScopedResource`, registrados) y signals `view`, `search`, `page`, `externalSearch`, `externalPage`; métodos `loadSummary`, `loadList`, `loadExternal`, `openDetail`, `searchCandidates`, `clearCandidates`, `request`, `respond`, `createExternal`, `updateExternal`, `removeExternal`. Cada acción refresca conteos, lista y detalle (`{ keepData: true }`). La usa también `HomeFacade` (conteo de solicitudes pendientes).
- `OrganizationLogoStore` (root, `Resettable`): `url` (signal con URL `blob:`), `load()` (una vez por empresa), `set(blob)`, `reset()`. El logo se pide con la sesión porque un `<img>` no envía el token. Lo usan `CompanyProfileComponent` y `ShellComponent`.

## 5. Endpoints [V]
Todos vía `ApiClient`, en `infrastructure/repositories/`:
- `HttpOrganizationsRepository` (`http-identity.repositories.ts`): `GET /organizations/{id}` (datos de la empresa, vía `HomeFacade`), `GET /organizations/{id}/relationships`, `PATCH /organizations/{id}/profile`, `GET|PUT|DELETE /organizations/{id}/logo` (el 404 de `logo` se traduce a `null`).
- `HttpOrganizationAdminRepository` (mismo archivo): `GET /organization-types` (catálogo de tipos).
- `HttpLinksRepository` (`http-links.repository.ts`), base `/organizations/{id}`: `GET links/summary`, `GET links` (paginado; `view`, búsqueda), `GET links/{linkId}`, `GET links/candidates?q=`, `POST links`, `POST links/{linkId}/{accept|reject|cancel|end}`, `GET|POST external-counterparts`, `PATCH|DELETE external-counterparts/{id}`.

## 6. Permisos [V]
`organizations:read` (ruta), `organizations:manage` (editar datos y logo), `relationships:manage` (gestionar vínculos), `users:read`/`memberships:manage` (enlace a usuarios). `AccessPolicy` es solo presentación; el backend decide.

## 7. Pruebas [V]
`company-profile.component.spec.ts` (18 `it`) y `company-links.component.spec.ts` (21 `it`).

## 8. Hallazgos de calidad
| Sev. | Hallazgo | Ubicación |
|---|---|---|
| Baja | Componentes grandes con template y CSS inline (`company-links.component.ts` 732 l., `company-profile.component.ts` 585 l.). | ver archivos |

## 9. Cómo extender
Datos editables nuevos: añadir el campo a `OrganizationProfileChanges` (`domain/models/organization.ts`), a `updateProfile` en `HttpOrganizationsRepository` y al formulario del diálogo. Acciones de vínculo nuevas: puerto `LinksRepository` -> `HttpLinksRepository` -> `LinksFacade`.

## Conciliación de viajes: permisos por vínculo [V]
Origen: S5 y S12 de `logyco2-backend/docs/tasks/linked-reconciliation.md`; contratos en `logyco2-backend/docs/modules/reconciliation.md`. **Vincularse no comparte ningún dato**: la conciliación necesita un permiso aparte de cada empresa, revocable y auditado.
- Componente `ReconciliationConsentComponent` (`reconciliation-consent.component.ts`, `app-reconciliation-consent`, dentro de la sub-pestaña «Vinculadas») y `ReconciliationLinksFacade` (`reconciliation-links.facade.ts`, root: `links` `ScopedResource`, `busyId`, `load`, `changeConsent`, `rescan`). Puerto `ReconciliationRepository` (`GET reconciliation/links`, `PUT reconciliation/links/{id}/consent`, `POST reconciliation/rescan`), enlazado en `providers.ts`.
- Por cada vínculo vigente (y, de solo lectura, los finalizados con su historia): dos interruptores de la propia empresa, «Permitir buscar viajes compartidos con esta empresa» (`matching_enabled`) y «Compartir los resultados de mis viajes para conciliarlos» (`share_results`, desactivado con su motivo mientras no se permita buscar), cada uno con una línea de lo que concede y de lo que nunca concede; arriba, un aviso fijo: nada se comparte por estar vinculadas, la otra empresa nunca ve tu Excel, se puede revocar y el historial se conserva.
- De la otra empresa solo se muestran los dos booleanos que da la API («La otra empresa ya lo permitió» / «Aún no lo permite») y el estado efectivo («La conciliación está activa» solo si `matching_active`).
- Solo con `relationships:manage` se pueden cambiar; sin él se ven en solo lectura con el aviso. Revocar (apagar un interruptor) pide confirmación con la consecuencia; apagar la búsqueda también apaga compartir (el servidor lo exige: 422 `SHARE_REQUIRES_MATCHING`). Al **permitir buscar**, si la respuesta trae `rescan_recommended` se llama `POST …/rescan` y el aviso cuenta el resultado tal cual (cuántos posibles viajes se encontraron, o que no alcanzó a terminar); si la búsqueda falla, dice que el permiso quedó guardado pero la búsqueda no pudo iniciar (la búsqueda exige `imports:create`).
- Errores en `core/errors/error-catalog.ts`: `LINK_NOT_ACTIVE`, `SHARE_REQUIRES_MATCHING`, `MATCHING_NOT_ACTIVE`, `CANDIDATE_*`, `OPERATION_*`, `PAIR_NOT_CONFIRMABLE`, `CONSENT_REQUIRED`.
- Cuando ambas empresas comparten resultados y la persona tiene `indicators:read`, cada vínculo ofrece «Ver consolidado» (output `consolidate`, abre la pestaña «Consolidado» con ese vínculo). Lista paginada de 5 (vigentes primero); sin scroll interno. Pruebas: `reconciliation-consent.component.spec.ts`, `reconciliation-links.facade.spec.ts` y un caso en `company-links.component.spec.ts`.

## 12. Auditoría de diseño: sin claves internas, dirección legible y sin scroll (2026-11-28) [V]
- **Claves internas:** «Actividad y sector» muestra solo el nombre del tipo («Generador de carga», «Transportador») y su descripción; ya no aparece `SHIPPER`/`CARRIER`.
- **Dirección:** `company-address.ts` (`companyAddressText`, función pura con pruebas) une dirección y ciudad sin repetir la ciudad y cambia el código de país por su nombre en español («Carrera 64 No. 67B – 35, Medellín, Colombia»); un segmento de dos mayúsculas se resuelve con `Intl.DisplayNames`. No altera el dato guardado ni el formulario de edición.
- **Perfil completo:** con los 9 datos presentes se oculta la barra y el texto «n de 9 datos completos» y se muestra la marca compacta «Perfil completo» (`data-testid="profile-complete"`); incompleto, todo igual que antes.
- **Sin scroll:** la ruta `mi-empresa` pasa a `fit: true`; cabecera `dense` sin paisaje, tarjetas más compactas y columnas reordenadas (izquierda: Información general + Actividad y sector; derecha: Contacto + Empresas vinculadas). Las columnas colapsan por **consulta de contenedor** (`@container (max-width: 760px)`), no por ventana. Prueba de ajuste (`company-profile.component.spec.ts`): con perfil completo y 3 vinculadas, a 800 px el contenido llega a ≈ 670 de 706 px útiles (antes ≈ 50–90 px de más). **[?] Re-verificar en una ventana real de 800 px.**
- `company-links.component.ts`: la cita con barra lateral pasa a borde completo (detector Impeccable).

## Operaciones compartidas con empresas vinculadas [V] (antes «Calidad de datos → Operaciones compartidas»)
**Dónde vive:** pestaña «Operaciones compartidas» dentro de «Mi empresa › Empresas vinculadas» (`/mi-empresa?tab=links&sub=compartidas`; `CompanyLinksComponent`). Solo existe si el usuario tiene `imports:create` y hay posibles viajes compartidos por revisar (no hay pestaña vacía; se mantiene mientras se está en ella para no desaparecer al filtrar). Tras permitir buscar viajes compartidos en «Vinculadas» y encontrar candidatos, la lista se vuelve a pedir y la pestaña aparece. La campana (aviso `SHARED_OPERATIONS`) y el detalle de un viaje enlazan aquí; `/calidad?tab=compartidas` redirige aquí. La introducción ya no lleva enlace a permisos (están en la pestaña «Vinculadas» de la misma página).

Origen: S5 y S12 de `logyco2-backend/docs/tasks/linked-reconciliation.md`; contratos en `logyco2-backend/docs/modules/reconciliation.md`. Bandeja de **posibles viajes que tu empresa y una empresa vinculada podrían haber declarado**. Se decide solo por el lado propio; ambas empresas conservan siempre sus declaraciones y un viaje solo se cuenta una vez en un consolidado cuando las dos confirman. El consolidado sin doble conteo tiene su propia pestaña «Consolidado» (ver [linked-consolidated.md](linked-consolidated.md)); el Resumen no cambia.

| Archivo (`features/organizations/`) | Rol |
|---|---|
| `shared-operations.component.ts` | Panel de la pestaña: introducción, filtro por estado, barra de lote, lista, `app-pager` (5 o 10) y confirmación. |
| `shared-candidate.component.ts` | Una tarjeta «Posible viaje compartido» (ver abajo). |
| `shared-decision-dialog.component.ts` | Confirmación nativa `<dialog>`: «mismo viaje», «viajes distintos» y las dos formas de elegir la declaración vigente. |
| `shared-operations.facade.ts` | `SharedOperationsFacade` (root): `list` (`ScopedResource<Page<SharedCandidate>>`), página, tamaño, estado, selección (hasta 500, entre páginas), `decide(ids, decision)`, `select(operationId, side)`. Se descarta al cambiar de empresa. |
| `shared-operations.view.ts` | Lógica pura: filas comparables, etiquetas de evidencia/conflicto, frases de regla, estado bilateral, mapeo `mySide` → `A`/`B`, mensajes de éxito. |

Dominio/infra: `domain/models/reconciliation.ts`, `domain/repositories/reconciliation.repositories.ts` (`ReconciliationRepository`), `infrastructure/dto/reconciliation.dto.ts`, `mappers/reconciliation.mappers.ts`, `repositories/http-reconciliation.repositories.ts` (enlazado solo en `providers.ts`). Builders de pruebas: `src/testing/reconciliation.ts`.

**Endpoints** (`/organizations/{org}/reconciliation/…`, permiso `imports:create`): `GET candidates?status&page&page_size`, `POST candidates/decide` `{candidate_ids (1..500), decision: SAME|DISTINCT|NEEDS_INFO|KEEP_PENDING}` → `{updated, unchanged, confirmed, conflicting, items}`, `POST operations/select` `{operation_ids, selection: 'A'|'B'}` → `{updated, unchanged, effective, operations}`. Los decimales llegan como texto y se convierten en el mapper (vacío = `null`). Atómico: un id ajeno es 404 `CANDIDATE_NOT_FOUND` y no cambia nada. El filtro por vínculo (`relationship_id`) existe en el contrato y en el repositorio pero la pantalla solo filtra por estado.

Pruebas: `shared-operations.{component,facade,view}.spec.ts`, `company-links.component.spec.ts`, `reconciliation-consent.component.spec.ts`.

**La tarjeta.**
- Cabecera: «Posible viaje compartido», chip de estado con marca que no depende del color (`?` Posible coincidencia, `✓` Coincidencia confirmada, `!` Datos en conflicto, `≠` Viajes distintos), fuerza de la evidencia, el motivo «Se identificó una operación potencialmente coincidente» y una frase de la regla («Coinciden el ID de servicio, la fecha y la placa» para M1; «Coinciden fecha, placa y ruta; falta un identificador compartido» para M2).
- Izquierda «Tu empresa»: la declaración propia completa (fecha, placa, ID de servicio y peso si existen, origen y destino, combustible, consumo, distancia, kg CO₂ y fila de tu archivo). Derecha, la otra empresa: **solo lo que la API devuelve**. Con `counterpart` (ambas empresas comparten resultados): sus valores con la placa enmascarada, y «No se comparte» en lo que no viene. Con `counterpart: null`: solo el nombre, el aviso de que hace falta que ambas permitan compartir y los nombres de campo que coinciden o difieren (evidencia); **ningún valor ajeno se rellena ni se infiere**.
- Lo que difiere (evidencia `differs` o `conflict_fields`) se destaca con fondo naranja al 14 %, marca «≠», negrita y texto `sr-only`.
- Estado bilateral con `my_decision`/`counterpart_decision`/`disagreement`: «Tu empresa: pendiente · La otra empresa: ya confirmó que es el mismo viaje»; aviso de desacuerdo o de aclaración pedida.
- Acciones (solo si el estado es `POSSIBLE_MATCH`; después la tarjeta es de solo lectura): «Confirmar que es el mismo viaje» y «Confirmar que son viajes distintos» piden confirmación con la consecuencia («Ambas empresas conservan sus declaraciones; en un consolidado se contará una sola contribución cuando ambas confirmen»); «Solicitar aclaración» y «Dejar pendiente» son reversibles y se aplican directo. El botón de la decisión ya registrada queda desactivado. «Revisar coincidencia» es la propia tarjeta (no hay botón aparte).
- **Cifras de un par confirmado (`data_comparison`).** `not_shared` (las dos empresas no comparten resultados; el servidor muestra el par como `CONFIRMED_MATCH` y sin operación): línea neutra «Las cifras no se comparan porque no se comparten resultados entre las dos empresas», sin ningún valor ajeno ni control de elección (nunca se insinúa que coinciden o difieren). `identical`: «Las cifras coinciden». `conflict` (solo con ambas compartiendo): el cuadro de conflicto y la elección. `null`: pendiente, sin línea. Un valor desconocido se trata como `null`.
- **Pares sustituidos (`superseded: true`)**: hermanos de un par ya confirmado; se ven de solo lectura con la nota «Se resolvió otro par con este viaje», sin casilla ni acciones, y «Seleccionar los de esta página» los ignora. El contador de las pestañas es el total que da el servidor para el filtro vigente (no resta sustituidos).
- **Viajes repetidos ese día (`ambiguous_group` en la evidencia)**: etiqueta «Viajes repetidos ese día» y la explicación «Hay varios viajes iguales ese día; el emparejamiento es por orden y hay que revisarlo».
- Sin `share_results` de ambas (o vínculo no ACTIVE) la evidencia trae solo campos de regla (`service_id`, `origin`, `destination`, `ambiguous_group`) y `conflict_fields` vacío. Filtro por estado: «Coincidencias confirmadas» incluye también las que no comparan cifras; «Cifras en conflicto» solo devuelve resultados si el vínculo comparte (texto en el `title` del selector).
- `CONFLICTING_DATA` («Cifras en conflicto»): nombres de los campos en conflicto, elección de cada empresa y «Usar mi declaración» / «Usar la de la otra empresa». `A`/`B` son del par canónico: la pantalla traduce con `mySide` (`sideFor`) y lee `my_selection`/`counterpart_selection`/`effective_selection` desde la propia empresa. Solo se ofrece si hay operación y los valores de ambas empresas son visibles (el servidor exige `share_results` de ambas: 403 `CONSENT_REQUIRED`); dice que solo se aplica cuando ambas eligen la misma y que nada se promedia ni se borra.
- Mensajes de éxito veraces: dicen cuántas coincidencias quedaron confirmadas, cuántas quedaron en conflicto de cifras (solo si el servidor cuenta `conflicting` > 0, que solo incluye vínculos que comparten), y «queda pendiente hasta que la otra empresa confirme» (nunca «vigente» si `effective` es 0).
- Errores `CANDIDATE_ALREADY_RESOLVED`, `PAIR_NOT_CONFIRMABLE` (409 genérico: «Este par ya no se puede confirmar. Actualiza la lista.», sin explicar por qué), `MATCHING_NOT_ACTIVE`, `CANDIDATE_NOT_FOUND`, `OPERATION_NOT_FOUND`, `OPERATION_NOT_IN_CONFLICT` (catálogo en `core/errors/error-catalog.ts`) salen en la confirmación y renuevan la lista.
- Lote: casillas solo en los decidibles, «Seleccionar los de esta página», hasta 500 por vez, las mismas acciones y confirmaciones. Estados: esqueleto, error con «Reintentar», vacío «No hay operaciones compartidas por revisar». Sin scroll interno (5 por página).

**Pruebas.** `reconciliation.mappers.spec.ts`, `http-reconciliation.repositories.spec.ts`, `shared-operations.facade.spec.ts`, `shared-operations.view.spec.ts`, `shared-operations.component.spec.ts` (sin consentimiento no se renderiza ningún valor ajeno, contraparte visible, estados, acciones y confirmaciones, bilateral, lote, selección con `mySide` A y B, sin scroll interno, tokens y tintes) y las pestañas en `quality.component.spec.ts`.
