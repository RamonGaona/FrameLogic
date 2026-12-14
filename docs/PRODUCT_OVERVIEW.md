# FrameLogic — descripción del producto

FrameLogic es una plataforma web CAD/BIM especializada en el modelado 3D, diseño y automatización de ensamblajes de estructuras metálicas de acero prefabricadas mediante sistemas modulares.

**Estado:** desarrollo activo; demostración técnica, pendiente de aceptación completa en proyectos reales.

## Enfoque

El modelo se organiza alrededor de componentes prefabricados reutilizables, instancias, catálogos, posiciones y ensamblajes jerárquicos. Las reglas programables permiten automatizar operaciones de colocación y ensamblaje según la configuración disponible. Cada empresa puede requerir sus propios catálogos, reglas, conexiones y validaciones.

## Aplicaciones objetivo

- Torres de apeo, apuntalamiento y cimbras.
- Andamios, plataformas y estructuras auxiliares desmontables.
- Sistemas modulares de estabilización, soporte y pórticos prefabricados.

Estos ejemplos describen mercados y usos objetivo, no bibliotecas certificadas ni sistemas de fabricante disponibles por defecto.

## Alcance actual

El código incluye Model Space 3D con Three.js, herramientas CAD, importación STEP y lectura DWG/DXF, ensamblajes, catálogos JSON, automatización mediante operaciones y reglas, proyectos y Paper Space con vistas, cotas, cantidades y PDF. La disponibilidad y aceptación de cada flujo se documentan en la [matriz funcional](VALIDACION_FUNCIONAL.md). No se garantiza compatibilidad universal ni verificación estructural reglamentaria.

## Desarrollo previsto

Integración de cálculo estructural, ERP, BIM 4D, gestión de usuarios y colaboración multiusuario, y trabajo offline. Son objetivos de desarrollo, no módulos terminados. Consultar la [hoja de ruta](ROADMAP.md).

## Acceso y fuentes

- [Aplicación web](https://framelogic-dev.pages.dev/)
- [Presentación pública](https://framelogic-dev.pages.dev/about.html)
- [Repositorio](https://github.com/RamonGaona/FrameLogic)
- [README](../README.md)
- [Historial de versiones](../CHANGELOG.md)

## English summary

FrameLogic is a browser-based CAD/BIM platform for prefabricated modular steel structures, 3D modeling, rule-based assembly automation and engineering documentation. Target applications include temporary works, shoring, scaffolding, formwork support, modular platforms and reusable steel support assemblies. The project is under active development; target applications do not imply certified design or complete validated workflows.
