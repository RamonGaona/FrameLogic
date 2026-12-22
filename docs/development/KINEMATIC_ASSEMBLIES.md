# Ensamblajes cinemáticos — desarrollo futuro (FL-15)

**Estado:** pendiente. **Fecha de registro:** 22 de diciembre de 2026. **Base técnica:** v0.1.230. **Versión objetivo y responsable personal:** por definir.

Esta especificación recoge requisitos de producto, no funcionalidades disponibles ni una fecha de entrega. El objetivo es modelar componentes que mantienen una relación mecánica y permiten movimientos controlados, como un gato hidráulico o una unión con pasador.

## Base existente

- [AssemblyDefinition.ts](../../packages/domain/src/assemblies/AssemblyDefinition.ts): componentes con transformación local y restricciones persistentes entre referencias. Incluye COINCIDENT, CONCENTRIC, COAXIAL, PARALLEL, PERPENDICULAR, DISTANCE y FACE_TO_FACE.
- [AssemblyConstraintSolver.ts](../../packages/bim/core/src/assemblies/AssemblyConstraintSolver.ts): solver incremental que toma el primer endpoint como referencia y corrige el segundo. No modela aún articulaciones de recorrido variable con grados de libertad y límites explícitos.
- [PieceDefinition.ts](../../packages/domain/src/pieces/PieceDefinition.ts) y [PieceEngineering.ts](../../packages/domain/src/engineering/PieceEngineering.ts): puntos persistentes, ejes de referencia y eje estructural con extremos locales. La geometría STEP de una pieza .flpiece puede coexistir con referencias personalizadas.

La propuesta debe aprovechar estas estructuras sin sustituir las restricciones geométricas existentes ni duplicar referencias. La identidad del paquete no debe inferirse por la geometría STEP que contiene.

## Alcance inicial

| Unión propuesta | Grados de libertad | Aplicación |
| --- | --- | --- |
| PRISMATIC / deslizante | Una traslación axial | Gatos hidráulicos, puntales regulables, husillos, perfiles telescópicos |
| REVOLUTE / giratoria | Una rotación alrededor de un eje | Bisagras, pasadores, brazos, bases orientables |
| FIXED / fija | Ninguno | Componentes que se mueven como un único cuerpo |

CYLINDRICAL (traslación y rotación axial), SPHERICAL (rotaciones alrededor de un centro) y mecanismos con dependencias o ciclos cerrados quedan para evaluación posterior. El MVP es cinemática geométrica, no simulación dinámica, cálculo de fuerzas hidráulicas ni verificación estructural.

### Unión deslizante

Seleccionar el componente de referencia y el componente móvil; definir puntos y un eje local coincidente o alineado; restringir traslaciones transversales y rotaciones relativas; permitir únicamente el desplazamiento firmado sobre el eje dentro de sus límites.

Ejemplo de prueba: cuerpo fijo, vástago móvil, rango de 0 a 700 mm y longitud retraída entre referencias de montaje de 1000 mm. A 350 mm de recorrido, la longitud entre esas referencias es 1350 mm; en el máximo, 1700 mm. Son valores de ejemplo, no datos de un producto real.

### Unión giratoria

Seleccionar ambos componentes, un punto de pivote común y dirección de eje local. Mantener la coincidencia de pivotes y bloquear traslaciones y giros no permitidos. Definir posición angular cero, sentido positivo, intervalo angular y estado actual.

Ejemplo de prueba: brazo y soporte unidos por pasador, intervalo de 0° a 120°. Cambiar la posición a 35° y verificar que el centro del pasador permanezca fijo respecto al soporte.

## Datos y comportamiento

- Definición reutilizable: ID de unión, tipo, referencias persistentes a los componentes y features, transformaciones de referencia, eje/pivote local, origen cero y límites mínimo y máximo. Validar datos finitos, eje no nulo, límites ordenados, unidades lineales en mm y convención angular explícita.
- Instancia: valor de recorrido o ángulo actual independiente de las demás instancias, y estado bloqueado cuando corresponda. Cambiar una instancia no debe modificar la definición o los valores de otras.
- Jerarquía: mover o girar el mecanismo completo conserva las relaciones y estados internos; los componentes vinculados al móvil lo acompañan sin ciclos ni pérdida de jerarquía. Distinguir transformación global del ensamblaje y transformación relativa de la unión.
- Interacción: seleccionar referencias usando SNAP, mostrar solo el eje o arco de gizmo permitido, introducir valores numéricos y aplicar límites de forma consistente tanto por arrastre como por entrada. Mostrar el valor actual y los límites; rechazar configuraciones inválidas con un mensaje.
- Persistencia: guardar y restaurar definiciones, instancias, referencias, límites y valores en .flproject; evaluar el formato reutilizable de mecanismos y su compatibilidad con .flpiece. Mantener compatibilidad con proyectos anteriores sin uniones.
- Undo/Redo y copia: una edición del recorrido o ángulo se revierte y rehace de forma atómica; las copias conservan la definición e inicializan su propio estado.
- Interferencias: distinguir el solapamiento intencional entre partes telescópicas o articuladas de choques no permitidos. No desactivar la detección frente a otras piezas ni asumir que toda la pareja carece de interferencias.
- Paper Space: recalcular proyección y cotas al cambiar el estado, conservar CHAIN/OVERALL y cotas manuales. Para referencias de montaje usar los puntos del eje confirmado cuando se implante esa acotación; para STEP estándar mantener extremos geométricos cuando corresponda. La elección de referencias para la cota general (extremos físicos o puntos de montaje) sigue pendiente de definición.

## Orden propuesto de implementación

1. Modelo de datos de uniones, referencias, validadores y transformaciones locales.
2. PRISMATIC con límites y estado por instancia.
3. REVOLUTE con pivote, eje y límites angulares; FIXED para componentes asociados.
4. Interacción con gizmos, entrada numérica, jerarquía y copia.
5. Persistencia, Undo/Redo, interferencias y actualización en Paper Space.
6. Evaluar mecanismos con uniones dependientes, restricciones de lazo cerrado y otros tipos de movimiento.

## Criterios futuros de aceptación

Todos los casos siguientes están pendientes de implementación y prueba. No constituyen evidencia de aceptación.

| ID | Escenario | Resultado esperado |
| --- | --- | --- |
| KIN-01 | Gato hidráulico de ejemplo: recorrido 0, 350 y 700 mm | Solo traslación en el eje; longitud 1000, 1350 y 1700 mm entre referencias |
| KIN-02 | Intentar recorrido inferior a 0 o superior a 700 mm | El estado se mantiene dentro de límites, por arrastre y por entrada numérica |
| KIN-03 | Pasador: 0°, 35° y 120°; intentar sobrepasar límites | Pivote fijo, un solo grado angular, límites respetados |
| KIN-04 | Dos instancias de idéntica definición con valores distintos; copiar y mover el conjunto | Estados independientes; la jerarquía conserva posiciones relativas; no se modifica la definición |
| KIN-05 | Guardar/abrir y ejecutar Undo/Redo | Recuperación de referencias, límites, configuraciones y estados sin pérdida de piezas |
| KIN-06 | Solapamiento permitido en telescopio y colisión con una tercera pieza | El solapamiento configurado no genera falso positivo; la colisión externa se detecta |
| KIN-07 | Generar y actualizar View/PDF a distintas extensiones o ángulos | Geometría y cotas automáticas corresponden al estado actual; se conservan las cotas manuales |
| KIN-08 | Abrir proyecto anterior sin mecanismos | Sin alteraciones involuntarias en geometría, movimientos, guardado ni planos |

Validar con pruebas unitarias de transformaciones y límites, integración de estado y persistencia, y pruebas reales en navegador sobre modelos identificados. Registrar versión, evidencia y resultado según [VALIDACION_FUNCIONAL.md](../VALIDACION_FUNCIONAL.md).
