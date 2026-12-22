# Hoja de ruta de FrameLogic

**Estado de referencia:** 1 de diciembre de 2026. **Base técnica revisada:** `main`, v0.1.218.  
**Naturaleza:** planificación orientativa de un producto en desarrollo; no constituye un compromiso de entrega ni certifica que las funcionalidades estén aceptadas.

FrameLogic se desarrolla como modelador CAD 3D web de piezas y ensamblajes, con orientación a estructuras metálicas y posibilidad de adaptar catálogos y flujos a distintos equipos. Los objetivos de largo plazo se mantienen separados de lo realmente implementado.

## Cómo interpretar las actividades

- **Prioridad:** P0 = corregir o validar antes de ampliar el uso; P1 = siguiente incremento; P2 = desarrollo posterior; P3 = visión a largo plazo. No implica fecha de ejecución.
- **Estado:** `Implementado parcialmente`, `En desarrollo`, `Pendiente`, `Por validar` o `Conceptual`. Un estado de implementación no equivale a aceptación visual.
- **Responsable:** se indica el *rol propuesto*. Las asignaciones personales están **sin confirmar**. No se presupone que una persona o empresa haya asumido el trabajo.
- **Versión objetivo:** `Por definir` cuando no existe compromiso de release; las versiones mencionadas como base describen trabajo ya publicado.
- **Dependencias:** IDs de actividades, artefactos o issues que condicionan el cierre.

## Actividades y responsables

| ID | Actividad y entregable verificable | Prioridad | Responsable propuesto (sin asignar) | Versión objetivo | Estado | Dependencias |
| --- | --- | --- | --- | --- | --- | --- |
| FL-01 | Ejecutar una batería reproducible de pruebas **reales en navegador** (LINE, STEP, gizmos, ensamblajes, planos y guardado) con capturas/resultados por versión | P0 | QA / mantenimiento | Por definir | Pendiente | Casos y evidencias en [VALIDACION_FUNCIONAL.md](VALIDACION_FUNCIONAL.md) |
| FL-02 | Completar paridad funcional del Model Space Three.js con STEP, DWG/DXF, referencias, Ctrl-copia, ensambles multinivel y SNAP | P0 | CAD / viewport | Por definir | En desarrollo | [Issue #132](https://github.com/RamonGaona/FrameLogic/issues/132), FL-01 |
| FL-03 | Validar guardar → cerrar → abrir proyectos `.flproject`, conservando geometría, jerarquía, referencias, vistas y dimensiones | P0 | CAD / proyectos | Por definir | Por validar | FL-01, datos STEP/DWG representativos |
| FL-04 | Revisar precisión de cotas, HLR, detalles, menús y PDF final de Paper Space con piezas reales | P0 | Dibujo técnico / QA | Por definir | En desarrollo | [Issue #84](https://github.com/RamonGaona/FrameLogic/issues/84), FL-01, FL-03 |
| FL-05 | Verificar que **Piezas → Insertar (demo)** sea localizable y completar su flujo con los STEP publicados | P1 | Web / experiencia de usuario | Por definir | Por validar | [Guía STEP](examples/STEP_LINE_DEMO.md), FL-01 |
| FL-06 | Continuar la refactorización de `GeneralPdfController.ts` por módulos, sin cambiar PDF ni persistencia | P1 | Arquitectura / dibujo | Por definir | En desarrollo (primera extracción en v0.1.218) | Pruebas `test:drawings`, FL-04 |
| FL-07 | Medir tiempos, memoria y estabilidad con ensambles grandes STEP y referencias DWG, usando archivos y criterios comparables | P1 | Rendimiento / CAD | Por definir | Pendiente | FL-02, FL-01 |
| FL-08 | Consolidar catálogos JSON, posiciones y reglas configurables para distintos flujos empresariales | P1 | Producto / catálogos | Por definir | Implementado parcialmente; ampliación pendiente | Pruebas de catálogos y configuración, FL-03 |
| FL-09 | Evaluar autenticación, permisos por rol, acceso a proyectos y futura colaboración multiusuario | P2 | Plataforma / seguridad | Por definir | Conceptual / trabajo preliminar en [PR #148 (borrador)](https://github.com/RamonGaona/FrameLogic/pull/148) | Diseño de identidades, almacenamiento y autorización |
| FL-10 | Diseñar un modo de trabajo sin conexión con carga local de recursos, proyectos y sincronización opcional | P2 | Web / plataforma | Por definir | Conceptual | FL-03, estrategia de almacenamiento local |
| FL-11 | Ampliar interoperabilidad IFC/Fragments en el backend nativo después de estabilizar STEP, DWG/DXF y Paper Space | P2 | BIM / interoperabilidad | Por definir | Pendiente de paridad | FL-02, FL-04, [Issue #132](https://github.com/RamonGaona/FrameLogic/issues/132) |
| FL-12 | Evaluar un módulo de **cálculo estructural** conectado a ejes, materiales y cargas verificables | P3 | Ingeniería estructural | Por definir | Visión; no disponible como módulo productivo | Modelo estructural, validación normativa, diseño de adaptador |
| FL-13 | Evaluar integración **ERP** para materiales, cantidades, compras y trazabilidad | P3 | Integraciones empresariales | Por definir | Visión; integración no anunciada como implementada | Datos de piezas, BOM, permisos e interfaces externas |
| FL-14 | Evaluar **BIM 4D**: relación entre componentes, actividades, secuencias y calendario de obra | P3 | Planificación / BIM | Por definir | Visión; no implementado | IDs persistentes, información de proyecto y FL-09 |
| FL-15 | Diseñar e implementar **ensamblajes cinemáticos** con uniones deslizantes y giratorias, límites e instancias regulables; persistencia, gizmos, Undo/Redo, interferencias y Paper Space | P2 | CAD / dominio / QA | Por definir | Pendiente (diseño preliminar documentado) | [Especificación futura](development/KINEMATIC_ASSEMBLIES.md), FL-02, FL-03, FL-04 |

## Hitos orientativos (sin fechas comprometidas)

| Hito | Alcance de salida | Criterio para declararlo completado |
| --- | --- | --- |
| H1 — Verificación reproducible | FL-01, FL-03, FL-05 | Casos de navegador ejecutados, fallos registrados y evidencia enlazada a la misma versión |
| H2 — Paridad CAD | FL-02, FL-07 | Proyectos STEP y DWG comparables funcionan con interacción, snaps, Undo/Redo y métricas medibles |
| H3 — Planos de fabricación | FL-04, FL-06 | PDF y cotas revisados contra modelos de referencia; guardar/reabrir sin pérdida de ediciones |
| H4 — Personalización empresarial | FL-08 | Configuración reproducible de catálogos y reglas sin bifurcar el núcleo de la aplicación |
| H5 — Plataforma conectada | FL-09, FL-10, FL-11 | Diseño revisado y aceptación por módulo; cada integración se libera por separado |
| H6 — Integraciones futuras | FL-12, FL-13, FL-14 | Viabilidad documentada, prototipos comprobables y requisitos de seguridad y precisión definidos |
| H7 — Ensamblajes cinemáticos | FL-15 | Deslizamiento y giro restringidos, pruebas de límites, movimiento de subensambles y conservación del estado por instancia, con aceptación en navegador |

## Actividad reciente verificable

- **v0.1.218, [PR #150](https://github.com/RamonGaona/FrameLogic/pull/150):** primera extracción del editor de escala PDF; `Validate` y `Web build` aprobados. No implica que todas las interacciones de Paper Space se hayan probado en un navegador.
- **v0.1.215–v0.1.216, [PR #146](https://github.com/RamonGaona/FrameLogic/pull/146) y [PR #147](https://github.com/RamonGaona/FrameLogic/pull/147):** ajustes de etiquetas de longitud y ángulo en LINE.
- **v0.1.207–v0.1.208, [PR #138](https://github.com/RamonGaona/FrameLogic/pull/138) y [PR #139](https://github.com/RamonGaona/FrameLogic/pull/139):** integración del Model Space Three.js principal; la paridad total se sigue gestionando en el issue #132.

Para el histórico completo, consultar [CHANGELOG.md](../CHANGELOG.md). La validación funcional se registra por separado: [VALIDACION_FUNCIONAL.md](VALIDACION_FUNCIONAL.md).

## Regla de actualización

Al abrir un PR que afecte al producto: actualizar la fila correspondiente, asociar el issue y el caso de aceptación. Al fusionarlo: registrar versión exacta y resultado CI. Marcar una actividad como **validada** únicamente después de ejecutar los pasos reales con una versión identificada y conservar evidencia verificable. No asignar fechas, porcentajes de avance, clientes ni responsables personales sin confirmación.
