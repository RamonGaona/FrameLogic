# FrameLogic Web

Aplicación web de FrameLogic, desarrollada con React, TypeScript, Vite y Three.js. Esta carpeta contiene la interfaz de Model Space, herramientas de piezas y catálogos y los flujos que conectan edición CAD y dibujo técnico con los paquetes de dominio y geometría del monorepositorio.

**Estado:** producto en desarrollo y validación. Para conocer qué funciones tienen pruebas automáticas y cuáles necesitan aceptación en navegador, consultar la [matriz de validación](../../../docs/VALIDACION_FUNCIONAL.md).

## Iniciar en desarrollo

La versión de Node definida por el repositorio está en [`.node-version`](../../../.node-version). Desde la raíz:

~~~sh
npm ci
npm run dev
~~~

El servidor de desarrollo utiliza el workspace `@framelogic/web`. Para compilar:

~~~sh
npm run typecheck
npm run build
~~~

Las verificaciones de CI se ejecutan mediante [GitHub Actions](https://github.com/RamonGaona/FrameLogic/actions); una compilación correcta no demuestra por sí sola el funcionamiento de los controles interactivos.

## Dónde encontrar información

- [Presentación y demostración](../../../README.md)
- [Hoja de ruta y próximas integraciones](../../../docs/ROADMAP.md)
- [Matriz de aceptación funcional y pasos reproducibles](../../../docs/VALIDACION_FUNCIONAL.md)
- [Migración de Model Space a Three.js](../../../docs/architecture/FRAMELOGIC_THREE_VIEWPORT_MIGRATION.md)
- [Ejemplo STEP / Insertar (demo)](../../../docs/examples/STEP_LINE_DEMO.md)
- [Historial de versiones](../../../CHANGELOG.md)

Este README documenta la aplicación del monorepositorio; no sustituye la documentación del proyecto ni declara completas las integraciones futuras de cálculo estructural, ERP, BIM 4D o colaboración multiusuario.
