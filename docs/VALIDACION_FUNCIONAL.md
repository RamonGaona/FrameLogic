# Validación funcional de FrameLogic

**Corte documental:** 1 de diciembre de 2026. **Referencia técnica:** rama `main`, versión v0.1.218.  
**Objetivo:** comprobar las funciones de FrameLogic con operaciones reales, modelos identificados y resultados reproducibles, sin confundir código integrado con aceptación en navegador.

## Niveles de evidencia

- **Código / documentación:** existe una implementación, guía o caso de prueba. Esto no demuestra que la interfaz funcione.
- **Automatizada (CI):** las suites de la versión indicada pasan en GitHub Actions. Puede haber tests de lógica, componentes e integración simulada, sin interacción con un navegador real.
- **Observación de navegador:** alguien ha abierto y visto controles en la aplicación. La presencia de un botón no demuestra que ejecute su acción.
- **Aceptada:** el caso de aceptación se ha ejecutado en una versión y entorno identificables, se ha registrado resultado y se conserva una captura, video o informe accesible con los datos de entrada. **No se marca ninguna función como aceptada sin esa evidencia.**

### Fuente automatizada comprobada

- `v0.1.218` / commit `7c8bac280cf845c866db0dfc11b919b70eb1e37d`: [Validate](https://github.com/RamonGaona/FrameLogic/actions/runs/46437657988), [Web build](https://github.com/RamonGaona/FrameLogic/actions/runs/46437658061), [política de versión](https://github.com/RamonGaona/FrameLogic/actions/runs/46437657978): **success**.
- [Workflow Validate](../.github/workflows/typecheck.yml) ejecuta TypeScript, pruebas de CAD, dibujo, piezas, navegación, importación DWG, proyectos y otras regresiones.
- **No se identifica en el repositorio una suite Playwright/Cypress ni un archivo de aceptación interactiva con capturas/versiones de todos los flujos.** Los tests Vitest no sustituyen esa prueba.

La aplicación [framelogic-dev.pages.dev](https://framelogic-dev.pages.dev/) se abrió durante una inspección no destructiva del 1 de diciembre de 2026 y mostró `v0.1.218`, Model Space y controles de dibujo. **No hay captura archivada de esta inspección** ni se ejecutaron herramientas CAD, por lo que esas funciones permanecen pendientes de aceptación.

## Matriz de aceptación (estado inicial)

Estados de navegador: `Pendiente` = no existe evidencia reproducible; `Observado` = visto sin operar; `No localizado` = el control no se encontró durante la inspección limitada; `Aceptado` = caso reproducido y evidencia enlazada. Ningún `Pendiente` implica necesariamente que la función falle.

| ID | Funcionalidad / escenario | Prueba automatizada identificada | Navegador | Evidencia actual / referencia |
| --- | --- | --- | --- | --- |
| AC-00 | La web abre y muestra versión | [Versión](../tests/buildVersionBadge.test.ts), Web build | **Observado**, sin captura | Web pública; inspección no destructiva v0.1.218 |
| AC-01 | LINE: longitud provisional, ángulo móvil y entrada manual fija | [Pruebas numéricas](../packages/bim/core/src/interaction/CadLineCameraNumericInput.test.ts), [cota temporal](../packages/bim/core/src/interaction/CadLineTemporaryDimensionController.test.ts) | Pendiente | [PR #146](https://github.com/RamonGaona/FrameLogic/pull/146), [PR #147](https://github.com/RamonGaona/FrameLogic/pull/147) |
| AC-02 | SNAP exacto y ejes en pieza STEP | [Exact snap](../packages/bim/core/src/precision/GeometryQueryEngineExactSnap.test.ts) | Pendiente | CI `test:geometric-snaps` |
| AC-03 | MOVER/ROTAR, pivote, Ctrl-copia, HASTA, Undo/Redo | [Regresiones de gizmo](../packages/bim/core/src/interaction/TransformGizmoReliability.test.ts) | Pendiente | CI `test:gizmos`, `test:copybase` |
| AC-04 | Ensambles jerárquicos, selección y conservación de piezas | [AssemblyHierarchy](../packages/domain/src/__test__/AssemblyHierarchy.test.ts) | Pendiente | CI `test:assembly-hierarchy` |
| AC-05 | Importación DWG/DXF: geometría, unidades, capas, bloques | [Parser DXF](../packages/bim/core/src/import/CadDxfGeometryParser.test.ts) | Pendiente | CI `test:dwg-import` y `test:dwg-recovery` |
| AC-06 | Guardar, cerrar y reabrir `.flproject` | [Restauración CAD](../packages/bim/core/src/project/FrameLogicProjectPackageLockedCad.test.ts) | Pendiente | Prueba parcial de proyecto, no aceptación de round-trip completo en navegador |
| AC-07 | Views de Paper Space con escalas independientes y cotas | [Escalas](../packages/bim/core/src/drawing/DrawingViewScale.test.ts), [editor](../packages/bim/core/src/drawing/DrawingViewScaleEditor.test.ts) | Pendiente | CI `test:drawings` |
| AC-08 | Exportar PDF, hojas y tabla BOM | [Exportación/hojas](../packages/bim/core/src/drawing/DrawingPdfBatch.test.ts), [BOM](../packages/bim/core/src/drawing/SheetAssemblyBom.test.ts) | Pendiente | CI `test:drawings`; requiere comprobar archivo descargado |
| AC-09 | Detalle circular y representación de aristas/ocultas | [Grips](../packages/bim/core/src/drawing/DrawingCircularDetailGrips.test.ts) | Pendiente | [Issue #84](https://github.com/RamonGaona/FrameLogic/issues/84) |
| AC-10 | Piezas → Insertar (demo), usando tres STEP publicados | [Demo STEP](../tests/repositoryStepDemo.test.ts), [demo de línea](../tests/linePositionDemoIntegration.test.ts) | **No localizado** en inspección limitada | [Guía de demo](examples/STEP_LINE_DEMO.md); verificar pestaña Piezas |
| AC-11 | Interfaz sin menús superpuestos, cambio de vistas y navegación | [Integración de visor](../tests/unifiedThreeModelSpaceIntegration.test.ts) | Pendiente | Pruebas visuales a distintas resoluciones todavía sin evidencia |
| AC-12 | Chat: crear CIRCLE de radio 10000 mm en (0,0,0), plano XY; probar Undo/Redo y guardar/abrir | [Parser del chat](../apps/web/src/features/bim/localChatCircleCommand.test.ts), [automatización](../packages/bim/core/src/automation/ModelOperations.test.ts) | Pendiente | Ejecutar caso en navegador; CI no sustituye evidencia visual y persistencia de `.flproject` |

**Sin estado de aceptación para funciones futuras:** ERP, cálculo estructural, BIM 4D y gestión multiusuario. Aparecen en el [roadmap](ROADMAP.md) como visión, no como módulos funcionales disponibles. Los ensamblajes cinemáticos (FL-15) tienen sus criterios futuros KIN-01 a KIN-08 en [la especificación de desarrollo](development/KINEMATIC_ASSEMBLIES.md); todavía no se incluyen como funcionalidad implementada ni aceptada.

## Procedimiento para una prueba interactiva

Usar una sesión y un proyecto de prueba (no datos de clientes). Antes de ejecutar un caso anotar: **fecha, versión visible, navegador/SO, tamaño de pantalla, archivo de entrada y resultado esperado**.

| Caso | Acciones en la aplicación | Criterio observable para aprobar |
| --- | --- | --- |
| AC-00 | Abrir la [web](https://framelogic-dev.pages.dev/), esperar la carga y consultar la versión | Model Space visible, sin errores bloqueantes y versión registrada |
| AC-01 | En Dibujar → LINE marcar inicio; mover el extremo, observar cota y ángulo; introducir distancia en el campo inferior y confirmar con Enter; repetir con Escape y Undo | La longitud azul representa geometría provisional, el ángulo se sitúa junto al extremo móvil, el campo negro no sigue el ratón y la longitud final coincide con la introducida |
| AC-02 | Importar STEP de prueba y activar SNAP; localizar extremo y centro reconocible; orbitar cámara | El punto de referencia mantiene coordenadas 3D tras navegar; no se confunde una intersección visual con intersección real |
| AC-03 | Seleccionar pieza STEP, mover y rotar, trasladar pivote, Ctrl-copiar hasta referencia, usar Undo/Redo | Se mantienen tamaño y posición esperados; una copia genera nueva instancia; Undo/Redo recupera estado |
| AC-04 | Crear un ensamble con subensamble y piezas; mover subensamble, ocultar una pieza y deshacer | No hay piezas perdidas ni cambios de jerarquía involuntarios |
| AC-05 | Abrir DWG/DXF de referencia con unidades y bloques conocidos; revisar capas, colores y medidas | La escala y el número de entidades esperados coinciden con el archivo base; no hay pérdida silenciosa |
| AC-06 | Guardar `.flproject`, cerrar/recargar, abrir archivo y repetir inspección | Se recuperan instancias, jerarquía, referencias y planos sin desplazar geometría |
| AC-07 | Abrir Paper Space con un modelo, generar Views y establecer escalas distintas | Cambiar una View no altera las otras; las cotas mantienen valores físicos correctos |
| AC-08 | Añadir BOM y exportar hoja PDF; abrir el archivo descargado | Texto, dimensiones, BOM, escala de impresión y tamaño de hoja verificables |
| AC-09 | Crear detalle circular, ajustar radio, guardar y reabrir | El recorte, referencias, vista y cotas se conservan; no aparecen aristas ajenas al recorte |
| AC-10 | Ir a Piezas, localizar Insertar (demo); crear línea suficientemente larga y aplicar secuencia REC1500/REC3000/REC6000 | El control existe y responde, solo inserta piezas completas y es reversible con Undo |
| AC-11 | Probar menús y cambio de vistas en 1366×768 y 1920×1080; revisar escalas de interfaz | Sin superposición que impida interactuar, ni controles inaccesibles por recorte |
| AC-12 | En Chat escribir `crea circulo de radio 10000 en 0,0,0`; comprobar vista previa XY; pulsar Crear círculo; examinar radio y SNAP; guardar/reabrir y ejecutar Undo/Redo | El círculo nativo tiene centro (0,0,0), radio 10000 mm, plano XY, entidad visible y seleccionable; se conserva en `.flproject`, se elimina y restaura con Undo/Redo |

### Datos de prueba compartidos

Los STEP originales para AC-02 y AC-10 están en `apps/web/public/examples/step/` ([REC1500.stp](../apps/web/public/examples/step/REC1500.stp), [REC3000.stp](../apps/web/public/examples/step/REC3000.stp), [REC6000.stp](../apps/web/public/examples/step/REC6000.stp)). Otros casos necesitan proyectos de referencia aún no publicados; **no usar información confidencial** ni asumir un dataset que no esté en el repositorio.

## Registro de ejecución — plantilla por caso

Al ejecutar un caso, guardar en el issue o PR correspondiente un registro de este tipo (y enlazarlo en la matriz):

~~~text
Caso: AC-__
Fecha y hora:
Versión visible / commit:
Navegador, sistema, resolución:
Modelo de prueba / hash o nombre de archivo:
Pasos ejecutados:
Esperado:
Observado:
Resultado: APROBADO | FALLIDO | BLOQUEADO
Captura/video/log o PDF: enlace permanente
Issue/PR de incidencia (si aplica):
Persona que realizó la prueba:
~~~

**Reglas:** no escribir `APROBADO` para un caso no ejecutado, no deducir aceptación interactiva del estado de CI, no publicar archivos de clientes. Cuando una corrección cambia la pantalla o el flujo, repetir los casos afectados; dejar constancia de regresiones y versión.

## Referencias

- [Hoja de ruta](ROADMAP.md)
- [Changelog](../CHANGELOG.md)
- [Issues](https://github.com/RamonGaona/FrameLogic/issues)
- [GitHub Actions](https://github.com/RamonGaona/FrameLogic/actions)
- [Arquitectura de visor Three.js](architecture/FRAMELOGIC_THREE_VIEWPORT_MIGRATION.md)
