# Feature · Consolidado de empresas vinculadas (2026-11-30)

Pantalla del consolidado sin doble conteo entre dos empresas vinculadas. Contrato del backend: `logyco2-backend/docs/modules/reconciliation.md` (sección «Consolidado» y endpoints) y `docs/tasks/linked-third-party-fleet.md` (S2, nota 11). Marcas: [V] verificado en código y pruebas · [?] pendiente.

## 1. Dónde vive y por qué [V]
Pestaña **«Consolidado»** dentro de «Mi empresa › Empresas vinculadas» (`/mi-empresa?tab=links&sub=consolidado[&relationship=<id>]`, `CompanyLinksComponent`; visible con `indicators:read`, el permiso del endpoint).
- **Por qué ahí y no en «Huella de carbono»:** el consolidado depende de los permisos por vínculo (buscar y compartir resultados), de los candidatos y de las operaciones compartidas, que ya viven en esa página; la guía de un 403 y el atajo «Revisar operaciones compartidas» son un clic. «Huella de carbono» (Mis emisiones, Análisis, Reportes) es el inventario **propio**: meter ahí un total de dos empresas sugeriría que es comparable con él, justo el malentendido que la pantalla aclara.
- La ruta `mi-empresa` es `fit`: el área de contenido se desplaza como página (no hay contenedores con scroll interno; la lista de operaciones se pagina de 5 en 5).
- Atajo desde «Vinculadas»: cada vínculo que ya comparte resultados ofrece «Ver consolidado» (`ReconciliationConsentComponent.consolidate`).

## 2. Piezas [V]
| Archivo (`features/organizations/`) | Rol |
|---|---|
| `consolidation.component.ts` | `app-linked-consolidation`: selector de vínculo y de periodo, total + desglose, cobertura, por combustible y por mes, y estados. Output `navigate` (`'linked'` \| `'shared'`). |
| `consolidation-excluded.component.ts` | «Excluido o pendiente» (solo renglones con algo; atajo a «Operaciones compartidas» con `imports:create`). |
| `consolidation-operations.component.ts` | Tabla de operaciones (hasta 200) paginada en pantalla (5, 10, 25). |
| `consolidation.facade.ts` | `ConsolidationFacade` (root): `consolidation` (`ScopedResource`), vínculo elegido, periodo (abre en «Todo el historial», mismos atajos que Mis emisiones), `loadLinks`/`sync`/`load`. Se descarta al cambiar de empresa. |
| `consolidation.view.ts` | Lógica pura: textos, guía de consentimientos, líneas de excluido, texto de declaraciones (privacidad D6). |
Dominio/infra: `Consolidation` y afines en `domain/models/reconciliation.ts`, `ReconciliationRepository.consolidation`, `HttpReconciliationRepository` (`GET /organizations/{org}/reconciliation/consolidation?relationship_id&from&to`), DTO y `toConsolidation` (solo renombra; ningún cálculo). Fixtures en `src/testing/reconciliation.ts` (`consolidationDto`, `consolidatedOperationDto`, `partialExcludedDto`).

## 3. Qué muestra [V]
- **Total consolidado** con el método explícito: «Método: Una contribución por operación física. Nunca se suma un inventario con el otro.» y la ecuación **independientes de tu empresa + independientes de la otra + operaciones compartidas = total**, cada término tal como lo entrega el servidor. La marca «Resultado parcial» sale de `totals.partial`.
- **Por qué no es la suma de dos inventarios** (desplegable): el mismo viaje físico lo declara cada empresa y se contaría dos veces; en una puede ser Alcance 1 y en la otra Alcance 3 · cat. 4 (clasificaciones del mismo viaje, no emisiones adicionales); por ahora el consolidado no se reparte por alcance (el backend aún no lo hace).
- **Cobertura** por **número de operaciones** («3 operaciones conciliadas · 1 sin resolver», `pct` del servidor, «—» si es `null`) y la aclaración fija «La cobertura cuenta operaciones; no es el porcentaje de emisiones cubiertas.» Más el conteo por estado.
- **Por combustible** (tabla, nombres de `FUEL_LABELS`) y **por mes** (`app-bar-chart`, etiqueta `monthLabel`).
- **Operaciones** (hasta 200, las primeras por fecha; si `operations_counted` es mayor se avisa): fecha, estado (Confirmada / Conflicto resuelto / una declaración) y declaraciones. **Privacidad D6:** de la propia empresa se ve «Tu empresa · lado A · kg · fila N de tu archivo»; de la otra solo «Nombre · lado B · kg acordados». Aunque el servidor enviara identificadores de la otra empresa, la pantalla no los pinta (spec).
- **Excluido o pendiente:** pares pendientes y conflictos sin declaración elegida con los viajes y kg **de cada empresa por separado** (nunca sumados), operaciones confirmadas sin declaración en el inventario, pares con un lado faltante y operaciones con una sola declaración; sin nada: «No hay nada excluido ni pendiente: el resultado está completo.»
- Las cifras son «kg CO₂» calculados; el endpoint no distingue medido de estimado y la pantalla **no usa la palabra «medido»**.

## 4. Estados y errores [V]
| Estado | Qué ve la persona |
|---|---|
| Cargando vínculos / consolidado | Esqueleto de carga (`app-resource-state`). |
| Sin vínculos | «Aún no tienes empresas vinculadas» + qué hace falta. |
| Vínculo sin `share_results` de ambas (`results_shared` falso) | **No se pide** el consolidado: guía que dice quién debe activar «Compartir los resultados de mis viajes para conciliarlos» (tu empresa, la otra —«solo su administrador puede activarlo»— o ambas; si tu empresa ni permite buscar, primero buscar) y botón «Ir a los permisos» (pestaña «Vinculadas»). |
| 403 `CONSENT_REQUIRED` del servidor (datos de permisos desactualizados) | La misma guía; si no hay línea por empresa, el mensaje del catálogo y «Actualizar». |
| Vínculo `ENDED` con permisos vigentes (D2) | Consolidado con aviso «El vínculo finalizó… no se muestra nada vivo de la otra empresa»: `independent` solo propia, sin bloque de excluido (`excluded` null). Con permisos ya revocados, la guía explica que el vínculo finalizó. |
| Rango a mano incompleto | «Indica la fecha inicial y la final del periodo…», sin petición. |
| Error (p. ej. `INVALID_PERIOD`, 500) | Alerta con mensaje del catálogo y «Reintentar». |

## 5. Conciliación de punta a punta: qué ya existía [V]
Verificado contra los endpoints del backend; no se duplicó nada: consentimientos y «Buscar de nuevo» (`ReconciliationConsentComponent`), candidatos y confirmar/distintos/aclaración/pendiente (`SharedOperationsComponent`, `POST candidates/decide`) y elegir declaración en conflicto (`POST operations/select`). Lo único que faltaba era el consolidado y el enlace entre las piezas («Ver consolidado», «Revisar operaciones compartidas», «Ir a los permisos»). El texto de `CONSENT_REQUIRED` en el catálogo ahora cubre también el consolidado.

## 6. Pruebas [V]
`consolidation.component.spec.ts` (total, no recalcula, método, parcial, cobertura, mes/combustible, privacidad D6, excluido, ENDED, guía y 403, estados, selector, periodo, tokens, sin scroll interno y sin desborde), `consolidation.facade.spec.ts`, `consolidation.view.spec.ts`, casos nuevos en `reconciliation.mappers.spec.ts`, `http-reconciliation.repositories.spec.ts`, `company-links.component.spec.ts` y `reconciliation-consent.component.spec.ts`.

## 7. Límites y abiertos
- **No se verificó visualmente en navegador** (sin sesión disponible en el entorno): comprobar tema claro/oscuro y 1280×800, en especial la ecuación del total, la tabla de operaciones y el selector de periodo. Un spec mide que a 1000 px no hay scroll interno ni desborde horizontal, pero no sustituye la revisión visual.
- El consolidado no se reparte por alcance (backend) y el criterio GHG (Alcance 1 / Alcance 3 · cat. 4) sigue [?] (ver [fleet-ownership-scope.md](fleet-ownership-scope.md) §1).
- El listado se corta en 200 operaciones (contrato del servidor); no hay exportación del consolidado.
- Un vínculo finalizado cuyos permisos ya se revocaron no tiene consolidado: lo confirmado antes se ve en «Operaciones compartidas».
