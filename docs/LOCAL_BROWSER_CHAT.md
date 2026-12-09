# Chat local integrado — FrameLogic (ampliado en v0.1.220)

## Alcance
El botón **Chat** se muestra dentro de FrameLogic Web al cargar el espacio modelo. No necesita conectar el Worker MCP, iniciar VS Code ni contratar una API de inteligencia artificial.

Funciona con el motor de operaciones y su despachador compartido. Nunca ejecuta código del usuario.

## Crear líneas CAD desde el chat (v0.1.220)

La orden **«dibuja una línea»** activa la misma herramienta LINE interactiva de Model Space. El chat se oculta para poder marcar el punto inicial y el final con el ratón y SNAP. Si se indica longitud y eje pero **no** punto de partida —por ejemplo, «dibuja una línea de 2000 mm en X»— tampoco se inventa el origen: se abre LINE para seleccionar el primer punto y completar la longitud en el control inferior.

Para crear geometría **directamente por coordenadas globales XYZ**, el chat también reconoce:

- «Dibuja una línea de 2000 mm en X desde el origen».
- «Dibuja una línea desde (0,0,0) hasta (2000,0,0)».
- «Traza una línea desde (100,200,0) de 300 mm en -Y».

En el segundo caso se prepara una propuesta con los dos puntos en **milímetros** y la capa activa. En el chat local se crea únicamente al pulsar **Crear línea** sobre la propuesta revisada: ese clic constituye la aprobación explícita, sin un segundo diálogo nativo. El MCP mantiene su aprobación independiente en el navegador. La línea se registra en el mismo historial CAD y se puede deshacer. No se usa un segundo visor ni se crean objetos Three.js sin persistencia. El MCP expone `prepare_line` y `confirm_line` con las mismas garantías de confirmación.

Los comandos no interpretan ejes locales de una pieza ni permiten geometría arbitraria sin puntos explícitos. Las pruebas automáticas comprueban parser, dominio e historial; la prueba interactiva posterior al despliegue sigue siendo obligatoria.

## Crear círculos CAD desde el chat (v0.1.223)

El comando **«crea circulo de radio 10000 en 0,0,0»** prepara un círculo CAD con **centro (0,0,0) mm**, **radio 10000 mm** y **plano global XY**. El plano es explícito en la vista previa; no se presupone la orientación de la cámara ni el sistema de ejes locales de una pieza. También se admiten:

- «Crea un círculo de radio 10000 mm en (0,0,0)».
- «Dibuja círculo de diámetro 2000 en (2.5,-3,7) plano XZ».
- «Traza un círculo de radio 30 en 2,3,4 plano YZ».
- «Crea círculo»: abre la herramienta CIRCLE interactiva del Model Space para escoger centro y radio mediante SNAP.

Con centro y radio definidos, el chat muestra la capa y el plano antes de cualquier cambio. El círculo se crea al pulsar **Crear círculo**; esa acción aprueba la propuesta local. El objeto resultante pertenece al controlador nativo `CadCircleSceneController`, que almacena centro, radio y ejes de plano sin convertirlo en líneas independientes. Usa el historial CAD y se incluye en el guardado `.flproject`. Las herramientas MCP `prepare_circle` y `confirm_circle` utilizan el mismo motor, pero la confirmación MCP continúa requiriendo aprobación independiente desde el navegador.

Los valores se expresan en milímetros; el centro y el radio tienen límites de seguridad de 1.000.000 mm. Una propuesta vence a los dos minutos o se invalida si cambia el modelo o la capa. La aceptación visual en navegador debe registrarse de forma independiente de las pruebas automáticas.

## Comandos básicos en español
- Lista las piezas
- Resumen del modelo
- Seleccionar una pieza en el visor y escribir: Muestra los ejes de esta pieza
- Copia esta pieza 4 veces cada 1500 mm en X
- Mueve esta pieza 200 mm en -Y
- Deshacer / Rehacer

La instrucción debe contener un **eje local explícito** X, Y, Z, -X, -Y o -Z y una distancia en milímetros; no se adivina qué eje es longitudinal. Se admiten de 1 a 100 copias. Si hay nombres repetidos, selecciona una instancia antes de enviar el comando.

Las órdenes que cambian el modelo primero **preparan una propuesta**: se muestran las coordenadas y se exige aprobación explícita. Para LINE el botón local es «Crear línea»; para mover/copiar se conserva «Revisar y aplicar» con confirmación adicional. Las propuestas caducan en dos minutos y no se pueden confirmar después de cambiar el modelo. El historial CAD existente conserva Undo/Redo.

## IA opcional en el navegador
El botón Activar IA local es voluntario. WebLLM se importa desde su CDN oficial https://esm.run/@mlc-ai/web-llm@0.2.87 después de solicitar consentimiento. Carga el modelo Llama-3.2-1B-Instruct-q4f16_1-MLC, que puede ocupar alrededor de 1 GB y requiere WebGPU y suficiente memoria gráfica.

La IA responde preguntas sobre una vista reducida de las piezas, **sin permisos para ejecutar acciones**. Solo el analizador determinista puede preparar cambios CAD.

No se necesitan claves de API ni pagos por token. La descarga inicial exige conexión, puede consumir datos y depende de la disponibilidad y licencias de terceros. Sin WebGPU los comandos siguen disponibles.

## Privacidad y límites
- No se envían instrucciones a un servidor de IA de pago.
- No se guardan mensajes ni credenciales en almacenamiento del navegador.
- El MCP remoto y sus controles de sesión siguen independientes del chat local.
- El panel se oculta dentro del editor aislado de piezas.
- Todavía no es un agente autónomo ni identifica ejes longitudinales de la geometría.

## Comprobaciones
Ejecutar npm run test:browser-chat, npm run typecheck y npm run build. Las pruebas unitarias no sustituyen una comprobación manual de WebGPU y de copias con modelo real.
