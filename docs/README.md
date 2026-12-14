# Documentación de FrameLogic

FrameLogic es una plataforma web CAD/BIM especializada en el modelado 3D, diseño y automatización de ensamblajes de estructuras metálicas de acero prefabricadas mediante sistemas modulares. El producto está en desarrollo. Su arquitectura busca admitir personalización de catálogos, posiciones y flujos de ingeniería según las necesidades de distintos equipos. Esta carpeta separa **funciones presentes en código**, **criterios de aceptación** y **propuestas de largo plazo**.

## Para evaluar el proyecto

| Documento | Para qué sirve |
| --- | --- |
| [README principal](../README.md) | Presentación, acceso a demostración y límites actuales |
| [Descripción del producto](PRODUCT_OVERVIEW.md) | Especialización, aplicaciones y alcance actual |
| [Hoja de ruta](ROADMAP.md) | Actividades, prioridades, responsable propuesto, estado, versión objetivo, dependencias e hitos |
| [Validación funcional](VALIDACION_FUNCIONAL.md) | Matriz de aceptación, pruebas manuales reproducibles y evidencias |
| [Historial de versiones](../CHANGELOG.md) | Cambios entregados en cada versión |
| [Ejemplo STEP y LINE](examples/STEP_LINE_DEMO.md) | Prueba guiada con modelos STEP publicados |

## Arquitectura e integración

- [Migración de Model Space a Three.js](architecture/FRAMELOGIC_THREE_VIEWPORT_MIGRATION.md): etapas, criterios de paridad, riesgos y retorno al motor anterior.
- [Detallado automático de ensamblajes](drawing/AUTOMATIC_ASSEMBLY_DETAILING.md): vistas, escalas, BOM y limitaciones de planos.
- [Precisión y SNAP en Model Space](standards/FRAMELOGIC_PRECISION_MODEL_SPACE.md): niveles de precisión y origen de referencias geométricas.
- [Modelo STEP-first](standards/FRAMELOGIC_STEP_FIRST_ARCHITECTURE.md): autoridad geométrica e interoperabilidad.
- [Catálogo JSON](catalogo-json.md): esquema y tratamiento de información configurable.
- [Interoperabilidad DWG](CAD_DWG_RECOVERY_STAGE1.md): recuperación y límites de importación.
- [Automatización MCP](AUTOMATION_MCP_REMOTE.md): alcance, seguridad y dependencia de despliegue.

## Estándares propuestos

- [FrameLogic Information Standard v1](standards/FRAMELOGIC_INFORMATION_STANDARD_V1.md)
- [Unidades del modelo](standards/FRAMELOGIC_MODEL_UNITS.md)
- [Representaciones de piezas](standards/FRAMELOGIC_PIECE_REPRESENTATIONS.md)

Los estándares anteriores pueden contener **arquitectura objetivo y capacidades previstas**; no deben interpretarse como certificación de que cada módulo está completamente implementado. Para comprobar disponibilidad y aceptación utilice [VALIDACION_FUNCIONAL.md](VALIDACION_FUNCIONAL.md) y el historial de versiones.

## Cómo se mantiene

Toda nueva función o corrección debería enlazarse a un issue o PR, actualizar el changelog conforme a [AGENTS.md](../AGENTS.md) y asociarse al caso de aceptación que corresponda. La aprobación de CI no sustituye pruebas de interacción real en navegador ni evidencia de resultados sobre modelos representativos.

[Repositorio](https://github.com/RamonGaona/FrameLogic) · [Aplicación web](https://framelogic-dev.pages.dev/) · [Issues](https://github.com/RamonGaona/FrameLogic/issues)
