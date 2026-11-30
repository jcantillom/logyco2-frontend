# Feature · Flota tercerizada, proveedor y alcance GHG (2026-11-30)

Transversal: propiedad del vehículo, proveedor (transportista) y reparto de la huella por alcance. Contrato del backend: `logyco2-backend/docs/tasks/linked-third-party-fleet.md` y `docs/modules/{vehicles,emissions,imports}.md`. Marcas: [V] verificado en código y pruebas · [?] pendiente.

## 1. Criterio GHG [?]
Propio → Alcance 1; contratado, de terceros o subcontratado → Alcance 3 · categoría 4; sin declarar o sin vehículo → **sin clasificar** (nunca se asume propio). El criterio lo dio el responsable desde conocimiento general y **no está verificado contra el GHG Protocol**. Lo deriva el servidor al leer; el front solo pinta `by_scope` y no calcula alcances. Hoy en DEV los 2 000 vehículos están «Sin declarar»: todo sale «sin clasificar» y la UI lo explica (es el dato real).

## 2. Piezas compartidas [V]
- `domain/models/ghg-scope.ts` (`GhgScope`, `ScopeBucket`, `ScopeBreakdown`), `infrastructure/dto/scope.dto.ts`, `mappers/scope.mappers.ts` (`toScopeBreakdown`: sin bloque o incompleto → `null`).
- `shared/ui/scope/`: `scope.view.ts` (etiquetas, colores solo tokens, `scopeRows`, `scopeSummary`, textos fijos), `ScopeBarComponent` (`app-scope-bar`: barra apilada con globo; `legend`, `interactive`).
- `byScope?` opcional en `FootprintTotals`, `IntensityReport`, `EmissionsAnalysis` y `ReportMeasures` (el campo falta → no se pinta).
- Fixtures: `src/testing/scope.ts`.

## 3. Dónde se ve
| Pantalla | Qué | Doc |
|---|---|---|
| Mis emisiones | pestaña «Alcance» (barra, tabla, nota de no doble conteo, CTA a Mis vehículos) | [my-emissions.md](my-emissions.md) §10 |
| Resumen | línea discreta en «Resultado del periodo» | [dashboard.md](dashboard.md) |
| Análisis de emisiones | vista «Por alcance» en la dona | [emissions-analysis.md](emissions-analysis.md) §6 |
| Reportes | totales, columna por fila y por grupo | [reports.md](reports.md) §8 |
| Mis vehículos / Proveedores | propiedad, alcance, proveedor y estado | [vehicles.md](vehicles.md) |
| Cargas | propiedad y proveedor propuestos, conflictos, avisos | [imports.md](imports.md) |

## 4. Límites y abiertos
- El PDF de Mis emisiones, las descargas Excel/CSV de Reportes y la gráfica de Reportes no llevan alcance (el backend no lo entrega ahí).
- La propiedad de hoy se aplica a todo el historial (sin vigencia por fechas).
- No se verificó visualmente en navegador (sin sesión disponible en el entorno): comprobar claro/oscuro y 1280×800, en especial la línea del Resumen y la columna de Reportes.
