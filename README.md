# FrameLogic

**FrameLogic es una plataforma web CAD/BIM especializada en el modelado 3D, diseño y automatización de ensamblajes de estructuras metálicas de acero prefabricadas mediante sistemas modulares.**

Trabaja con componentes estandarizados, catálogos configurables y reglas programables de ensamblaje, adaptables a los sistemas constructivos de cada empresa.

[**Abrir demostración web**](https://framelogic-dev.pages.dev/) · [**Descripción del producto**](docs/PRODUCT_OVERVIEW.md) · [**Presentación web**](https://framelogic-dev.pages.dev/about.html) · [**Hoja de ruta**](docs/ROADMAP.md) · [**Validación funcional**](docs/VALIDACION_FUNCIONAL.md) · [**Historial de versiones**](CHANGELOG.md) · [**Incidencias y trabajo pendiente**](https://github.com/RamonGaona/FrameLogic/issues)

[![Validate](https://github.com/RamonGaona/FrameLogic/actions/workflows/typecheck.yml/badge.svg?branch=main)](https://github.com/RamonGaona/FrameLogic/actions/workflows/typecheck.yml)
[![Web build](https://github.com/RamonGaona/FrameLogic/actions/workflows/web-build.yml/badge.svg?branch=main)](https://github.com/RamonGaona/FrameLogic/actions/workflows/web-build.yml)
[![Release version policy](https://github.com/RamonGaona/FrameLogic/actions/workflows/release-version.yml/badge.svg?branch=main)](https://github.com/RamonGaona/FrameLogic/actions/workflows/release-version.yml)

> **Estado: desarrollo activo.** El sitio es una versión de demostración y evaluación técnica. Las herramientas implementadas aún requieren validación interactiva completa con proyectos reales antes de considerarse preparadas para todos los usos profesionales. Los indicadores de CI prueban las comprobaciones automatizadas configuradas, no certifican el funcionamiento de cada control del navegador.

## Qué es y a quién puede servir

FrameLogic está orientado al diseño y la organización de **componentes de acero prefabricados y ensamblajes modulares**. Sus aplicaciones objetivo incluyen torres de apeo y apuntalamiento, cimbras, andamios, plataformas, sistemas de estabilización y estructuras auxiliares desmontables; la cobertura de cada sistema depende del catálogo, las reglas y la validación correspondiente. Reúne un espacio de modelado 3D, herramientas CAD, referencias de precisión y generación de documentación de dibujo. Su dirección de desarrollo está pensada para equipos que necesitan adaptar catálogos, posiciones, criterios de ensamblaje y flujos de revisión a su forma de trabajar.

La posibilidad de **adaptación por empresa** forma parte del diseño del producto: en lugar de exigir un proceso idéntico para todos los equipos, se busca permitir configuraciones y módulos específicos. Ya existe trabajo en catálogos JSON y posiciones; una adaptación integral a una empresa concreta necesita análisis, desarrollo y pruebas propios. **No se ofrece actualmente como ERP, plataforma de cálculo estructural certificada ni sistema colaborativo multiusuario terminado.**

### Funciones presentes en el código

| Área | Funcionalidad implementada o integrada | Límite actual de verificación |
| --- | --- | --- |
| **Model Space 3D** | Visualización Three.js, selección, navegación, MOVE/ROTATE, gizmos y comandos numéricos | Hay pruebas técnicas; falta aceptación completa de todos los flujos en navegador |
| **Piezas y ensamblajes** | Importación de piezas STEP, instancias, agrupaciones jerárquicas y operaciones de edición | Validar con proyectos reales grandes y distintas jerarquías |
| **CAD y referencias** | Línea, punto, círculo, rectángulo, SNAP geométrico y lectura DWG/DXF | La paridad completa y la fidelidad de ciertos archivos siguen en trabajo |
| **Proyectos** | Flujos para guardar y abrir `.flproject`, con pruebas de restauración | Hace falta una matriz de round-trip real y reproducible |
| **Paper Space** | Views, escalas individuales, cotas, detalles, BOM y generación/exportación PDF | Cotas, representación de aristas y composición requieren revisión con modelos reales |
| **Personalización** | Configuración de catálogos y posiciones, estructuras de datos para piezas | No supone que cualquier proceso empresarial esté soportado sin ajustes |

La **fuente verificable** del grado de avance es la [matriz de aceptación](docs/VALIDACION_FUNCIONAL.md), junto a los [issues](https://github.com/RamonGaona/FrameLogic/issues), las pruebas automatizadas y el [changelog](CHANGELOG.md). Una función visible o descrita no debe interpretarse automáticamente como validada.

## Cómo explorar FrameLogic

1. Abrir la [aplicación web](https://framelogic-dev.pages.dev/) y consultar la versión mostrada.
2. En **Dibujar**, probar una línea mediante **LINE**: la cota temporal indica longitud real, el extremo móvil muestra el ángulo y el cuadro inferior permite introducir la distancia exacta. Este flujo tiene pruebas automáticas; su aceptación visual continúa en la matriz.
3. Para importaciones, utilizar piezas de prueba propias o los [ejemplos STEP publicados](docs/examples/STEP_LINE_DEMO.md). La guía incluye el flujo **Insertar (demo)**, cuya visibilidad en la interfaz debe comprobarse antes de darlo por aceptado.
4. Si se dispone de un proyecto de prueba, verificar el paso de Model Space a Paper Space, las escalas de las Views y la exportación PDF.

Los casos detallados, resultados esperados y criterios para conservar evidencia están en [docs/VALIDACION_FUNCIONAL.md](docs/VALIDACION_FUNCIONAL.md). No se recomienda cargar datos confidenciales de terceros en pruebas públicas.

## Por qué la arquitectura busca ser adaptable

El repositorio utiliza **TypeScript, React, Vite, Three.js y componentes CAD/BIM**, con geometría STEP y precisión derivada del ecosistema OpenCascade donde corresponde. Se distinguen las responsabilidades de renderizado, operaciones CAD, ensamblajes, dibujo y modelo de datos, aunque siguen existiendo controladores grandes que se refactorizan por etapas.

El enfoque previsto para personalizaciones empresariales comprende catálogos y posiciones configurables, reglas de colocación y flujos de documentación ajustados a cada operación. La cobertura de cada necesidad debe definirse y validarse individualmente; no se presume compatibilidad universal.

[Arquitectura de Model Space](docs/architecture/FRAMELOGIC_THREE_VIEWPORT_MIGRATION.md) · [Detallado de ensamblajes](docs/drawing/AUTOMATIC_ASSEMBLY_DETAILING.md) · [Estándares y modelo de información](docs/standards/FRAMELOGIC_INFORMATION_STANDARD_V1.md)

## Hacia dónde se desarrolla

La [hoja de ruta](docs/ROADMAP.md) separa prioridades cercanas, dependencias y trabajo exploratorio. Las siguientes áreas son **objetivos futuros**, no módulos listos para utilizar:

- **Cálculo estructural:** conexión de los ejes, materiales y cargas del modelo con un motor de análisis, sujeta a validación técnica.
- **Integración ERP:** relación entre piezas, cantidades, materiales, compras y procesos administrativos.
- **BIM 4D:** vinculación entre componentes 3D, programación y secuencia constructiva.
- **Usuarios, permisos y colaboración:** proyectos compartidos, roles, comentarios y control de cambios.
- **Trabajo offline e interoperabilidad ampliada:** evaluar caché y almacenamiento local, además de ampliar la compatibilidad con formatos BIM y CAD.

No se publican fechas de entrega ni porcentajes de avance de estas áreas sin evidencia o un compromiso de planificación confirmado.

## Desarrollo y comprobaciones técnicas

Requiere **Node.js 24** (ver [`.node-version`](.node-version)) y npm. Desde la raíz:

~~~sh
npm ci
npm run dev
~~~

Verificaciones habituales:

~~~sh
npm run typecheck
npm run test:drawings
npm run test:gizmos
npm run build
~~~

Las suites completas y reglas de CI están en [GitHub Actions](https://github.com/RamonGaona/FrameLogic/actions). Los tests existentes cubren lógica y varias integraciones, pero no reemplazan una sesión de prueba real con evidencias.

## Documentación y seguimiento

- [**ROADMAP**](docs/ROADMAP.md): actividades, prioridades, rol responsable propuesto, estado, versión objetivo, dependencias e hitos.
- [**VALIDACION_FUNCIONAL**](docs/VALIDACION_FUNCIONAL.md): matriz por funcionalidad, pasos de prueba, nivel de evidencia y criterios de aceptación.
- [**CHANGELOG**](CHANGELOG.md): qué cambió en cada versión.
- [**Issues**](https://github.com/RamonGaona/FrameLogic/issues): incidencias y trabajo abierto.
- [**docs/**](docs/README.md): índice técnico y estándares, distinguiendo arquitectura objetivo de código ya operativo.

**Colaboración y posibles usos empresariales:** las consultas técnicas y propuestas de adaptación pueden plantearse mediante [GitHub Issues](https://github.com/RamonGaona/FrameLogic/issues). Cualquier implementación para un cliente debe definirse por alcance, datos, seguridad, pruebas y condiciones acordadas.

**Uso del código y terceros:** el repositorio es visible públicamente, pero no se ha declarado una licencia general de reutilización en su raíz. Que el código se pueda leer no concede por sí mismo permisos para copiarlo, distribuirlo o incorporarlo a otros productos. Existen dependencias con licencias de terceros que deben respetarse; ver [avisos de terceros](docs/third-party/COTA_ATTRIBUTION.md).

---

### English overview

**FrameLogic is a browser-based CAD/BIM platform for prefabricated modular steel structures, 3D modeling, rule-based assembly automation and engineering documentation.** It is under active development and designed to adapt to different companies' catalogs and engineering workflows. Its current code includes a Three.js model workspace, STEP pieces, CAD tools, assembly structures, drawing views and PDF-related workflows. Real-world interactive acceptance is still in progress.

**Planned, not released:** structural analysis integration, ERP connectivity, BIM 4D, user management and multiuser collaboration, and offline workflows. For evidence and status, see the [roadmap](docs/ROADMAP.md), [functional validation matrix](docs/VALIDACION_FUNCIONAL.md), [change history](CHANGELOG.md) and [live demo](https://framelogic-dev.pages.dev/).
