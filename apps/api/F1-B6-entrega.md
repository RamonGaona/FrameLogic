# F1-B · Entrega para revisión independiente de Miguel

**5 de diciembre de 2026.** Miguel, revisa si la base de autorización común es adecuada para iniciar Proyectos y Archivos. Busca defectos concretos y registra el SHA, el entorno, el escenario y el impacto de cada hallazgo. Las pruebas se ejecutaron en el worktree local de Andrés, en Windows. Tu revisión, la ejecución Linux y la colección Postman quedan pendientes.

## Código que vas a revisar

Base original de integración: `3d0e7c4807b49f2d74807ce8172a992f9a8518a6`. Versión del proyecto: `0.1.217`. F1-B1 fijó el diseño. Los cuatro commits siguientes forman una cadena lineal.

| Hito | Commit completo | Cambio |
|---|---|---|
| F1-B2 | `c9c197120054c1420bb19f1d95062ff69957d70b` | Fixture PostgreSQL con migraciones verificadas |
| F1-B3 | `5cea3e6c466fb416b946e8d5fb7014bfe4bbf956` | Contador persistido de sesiones |
| F1-B4 | `e564e79f56e65e2ab42276def72c85674a9c4516` | Emisión versionada y revocación |
| F1-B5 | `45d7a877f849a869127f4a07be7f88614bdef182` | Guard e identidad compartidos, predicados de propiedad |

Las **159 pruebas**, los tres typechecks y el build se ejecutaron en Windows sobre el cuarto commit. El quinto commit identifica la entrega documental. Para revisar la rama `feature/f1-b-autorizacion` después de su publicación, usa un clon del repositorio oficial con historial completo. Sustituye `<SHA-de-entrega>` por el SHA completo que envíe Andrés. Comprueba el padre y el alcance documental de la entrega antes de ejecutar las pruebas.

```bash
set -eu
ref='refs/heads/feature/f1-b-autorizacion'
sha='<SHA-de-entrega>'
git fetch --no-tags origin "$ref"
test "$(git rev-parse FETCH_HEAD)" = "$sha"
test "$(git rev-parse "$sha^")" = 45d7a877f849a869127f4a07be7f88614bdef182
git diff --exit-code "$sha^" "$sha" -- . ':(exclude)apps/api/README.md' ':(exclude)apps/api/F1-B6-entrega.md'
git worktree add --detach ../FrameLogic-revision-F1-B "$sha"
cd ../FrameLogic-revision-F1-B
git diff --stat 3d0e7c4807b49f2d74807ce8172a992f9a8518a6..HEAD
```

## Política que debe sostener el código

- El login firma HS256 con `sub`, `iat`, `exp` y `tokenVersion` durante 86.400 segundos. Una transición de aprobado a bloqueado incrementa la versión en la misma escritura. Rehabilitar la conserva. Repetir el mismo estado conserva incluso `updatedAt`. Bloquear desde 2.147.483.646 deja la cuenta bloqueada con 2.147.483.647 y rehabilitarla devuelve 409.
- El módulo consumidor importa `AuthModule`. Protege el controlador con `@UseGuards(ApprovedUserGuard)` y recibe `@CurrentUser() user: AuthenticatedUser`. En cada solicitud el guard borra la identidad anterior, verifica el Bearer con `AccessTokenVerifier.verify`, consulta por el sujeto firmado y selecciona `id`, `approved` y `tokenVersion`. Tras la lectura, `assertCurrent(token, state, 'user')` revalida vigencia y estado. La identidad es inmutable y carece de campos privados del usuario.
- En autorización ordinaria corresponden 401 a credencial inválida, expirada, histórica, usuario ausente o sesión revocada de una cuenta aprobada, y 403 a cuenta bloqueada con credencial válida. Una caída de conexión reconocida produce 503. Un estado incoherente o error desconocido cierra el acceso con 500 saneado. La administración requiere además un operador configurado y revalida al actor en cada intento Serializable. Sus rutas conservan sus precedencias y filtros.
- Usa `projectsOwnedBy(user)` y `filesOwnedBy(user)` en listados. Usa `ownedProject(user, id)` y, cuando se reciben ambos identificadores, `ownedFile(user, projectId, fileId)` en la lectura o escritura efectiva. En contratos que reciben solo el ID del archivo, combina el ID validado con `filesOwnedBy(user)`. El archivo hereda el dueño de su proyecto. Un operador sigue sujeto al mismo filtro. Responde 404 de forma equivalente para recurso ajeno, ausente o de otro proyecto y devuelve una colección vacía cuando corresponda. La creación de proyectos deriva el dueño del principal. En escrituras, conserva el filtro en `updateMany`, `deleteMany` o la operación transaccional y comprueba el resultado.
- El guard autoriza la entrada. La propiedad se exige antes de entregar contenido y en cada operación que deba conservarla. Una descarga iniciada puede continuar después de un bloqueo. Acuerda cuándo revalidar antes de una operación diferida o un efecto externo.
- En transición, aplicar primero la migración, después activar coordinadamente emisores y verificadores. Los JWT antiguos requieren nuevo login. Una reversión conserva los contadores y un verificador que los compruebe. Si solo se dispone del binario antiguo, retirar temporalmente el tráfico protegido. MCP remoto usa sus propias credenciales de sesión para navegador y agente y su propio cierre.

## Reproducción en Linux

Utiliza un checkout exclusivo, sin archivos de entorno ni credenciales reales, Node 24, dependencias Linux del lockfile y Docker local de confianza. El workflow `.github/workflows/typecheck.yml` concreta la preparación de un runner nuevo con `npm ci` y los bindings Linux. Esos pasos requieren un entorno autorizado para instalar. El bloque siguiente presupone que las dependencias y la imagen `postgres:16` ya están allí. Se ejecuta desde la raíz. No apuntes Prisma al PostgreSQL del equipo.

```bash
env -i PATH="$PATH" HOME="$HOME" DOCKER_CONTEXT=default \
  DATABASE_URL='postgresql://fixture:fixture@127.0.0.1:1/unused' \
  NPM_CONFIG_OFFLINE=true NPM_CONFIG_USERCONFIG=/dev/null \
  NPM_CONFIG_GLOBALCONFIG=/etc/framelogic-review-unused-npmrc \
  bash --noprofile --norc <<'F1B'
set -eu
for f in .npmrc apps/api/.npmrc .env apps/api/.env packages/database/.env packages/database/prisma/.env /etc/framelogic-review-unused-npmrc; do test ! -e "$f"; done
test "$(docker context inspect default --format '{{.Endpoints.docker.Host}}')" = unix:///var/run/docker.sock
docker image inspect postgres:16 --format '{{.Id}}'
docker ps -a --filter name=framelogic-approval-test- --format '{{.Names}}'
npm run build -w @framelogic/contracts
(cd packages/database && npm exec --offline -- prisma generate --config prisma7.config.ts)
npm run typecheck -w @framelogic/database
npm run typecheck -w @framelogic/contracts
npm exec --offline -- tsc -p apps/api/tsconfig.json --noEmit --incremental false
npm run build -w api
npm test -w api
APPROVAL_POSTGRES_TEST=0 npm run test:e2e -w api -- --exclude '**/*.postgres.e2e-spec.ts'
APPROVAL_POSTGRES_TEST=1 npm run test:e2e -w api
docker ps -a --filter name=framelogic-approval-test- --format '{{.Names}}'
find /tmp -maxdepth 1 -type d -name 'framelogic-approval-f1a-*' -print
git status --short --branch --untracked-files=all
F1B
```

La referencia es **113 unitarias + 46 E2E = 159 distintas**, incluidas 37 E2E simuladas y 9 con PostgreSQL. Registra fallos y omisiones. Si una ejecución se interrumpe, comprueba también entonces el inventario de contenedores y temporales. El fixture verifica el endpoint local, el ID del contenedor, el puerto de loopback y la base aleatoria antes de migrar. Usa tmpfs, credenciales ficticias y Prisma 7.10.1 del checkout. Conserva la evidencia de destrucción de los contenedores propios. Evita limpiar por prefijos genéricos.

Para CI, una vez autorizada la ejecución, selecciona **Validate** en la rama de revisión y comprueba que el `head_sha` del run coincide con el SHA aprobado. Un evento de PR puede ejecutar el commit de combinación de GitHub. Registra ese SHA por separado. El workflow incluye pruebas adicionales del monorepo y predescarga PostgreSQL. Un push a una rama F1-B independiente por sí solo no figura entre los triggers de push de Validate.

## Postman y casos de revisión

Con Postman Collection Runner disponible, compila contratos y API y ejecuta `node apps/api/test/run-auth-postman.mjs` en terminal interactiva con `FRAMELOGIC_POSTMAN_OPERATOR_PASSWORD` ficticia (8 caracteres como mínimo y hasta 72 bytes). Usa el mismo aislamiento y Docker local. Importa `docs/postman/framelogic-auth.postman_collection.json`. En un entorno local configura `baseUrl` con la URL temporal exacta y `operatorPassword` con el valor ficticio. Desactiva la persistencia de respuestas y los logs del Runner. Ejecuta las 15 solicitudes en orden. La primera debe validar el marcador `X-FrameLogic-Test-Instance: approval-postgres`. Al terminar, cierra el helper con Ctrl+C, verifica su limpieza y elimina la contraseña del entorno. Comparte únicamente estados y conteos.

Revisa especialmente estas garantías con el fixture y las pruebas incluidas:

1. Actualización histórica desde F1-A, datos conservados y migraciones idempotentes.
2. JWT histórico, expiración durante la consulta, bloqueo y rehabilitación en dos ciclos, ausencia de identidad residual y saneamiento de 500/503.
3. Bloqueos concurrentes y cruzados, reintento Serializable, incremento único e imposibilidad de rehabilitar una cuenta terminal.
4. Dos propietarios y un operador. Comprueba igualdad del 404 para ajeno, ausente y proyecto incorrecto, y que una modificación denegada conserva la fila. Verifica también que `AppModule` productivo responde 404 en la ruta del controlador de prueba.
5. Integridad operativa. PostgreSQL permite un contador negativo o terminal aprobado mediante escritura externa y la aplicación rechaza ambos. Un retroceso externo a una versión ordinaria antigua sí podría reactivar sesiones. Restringir escritores y preservar datos en rollback. Evaluar con Ramón un CHECK no negativo y terminal solo bloqueado. La monotonicidad entre escrituras requiere otro control.

## Dependencias y coordinación del MVP

La auditoría del lockfile contó 19 paquetes afectados (1 crítico, 10 altos, 4 moderados y 4 bajos). Con dependencias de producción contó 5 (1 crítico, 1 alto, 1 moderado y 2 bajos). El crítico es `cross-spawn@7.0.6` a través del SDK MCP. El cliente stdio aparece en una prueba con ejecutable y argumentos controlados. Los puntos de entrada productivos revisados usan transportes de servidor. El alto de producción es `ws@8.22.1` vía OpenCascade y la ruta XML pasa por `@thatopen/components`. Confirma con Ramón los consumidores, plataformas y datos no confiables, tanto en desarrollo como en el artefacto desplegable. No hay evidencia de explotación efectiva en esta revisión. Evaluar `cross-spawn@7.1.2` y `ws@8.23.1` en cambios independientes antes de integrar y validar el parser XML antes de procesar archivos no confiables. Priorizar también herramientas de CI que procesen entradas externas. Mantener Prisma 7.10.1 hasta acordar una remediación compatible.

El siguiente detalle distingue la versión fijada por el lockfile, el alcance del aviso y la prioridad propuesta. Los recuentos de npm incluyen paquetes que heredan avisos de sus dependencias. Las versiones sugeridas requieren probarse en su consumidor real.

| Ámbito | Paquetes y severidad de npm | Alcance y decisión |
|---|---|---|
| Producción, transitivo MCP | `cross-spawn 7.0.6`, crítico | El aviso crítico afecta 7.0.x en Windows. Los avisos altos relacionados llegan hasta versiones anteriores a 7.1.1. El SDK 1.32.2 admite 7.1.2. Con Ramón, renovar el lock y probar stdio en Windows antes de integrar o justificar formalmente cualquier aplazamiento. |
| Producción, transitivo geometría | `ws 8.22.1`, alto | Versiones 8.x anteriores a 8.23.0. Evaluar qué componentes aceptan conexiones WebSocket y validar 8.23.1 dentro del rango de OpenCascade. Antes de integrar, resolver la disposición del aviso. Antes de desplegar, cerrar la exposición efectiva. |
| Producción, BIM | `fast-xml-parser 5.7.2`, moderado transitivo. `@thatopen/components 3.4.8` y `components-front 3.4.4`, bajos directos | El aviso moderado incluye versiones hasta 5.12.0. El consumidor fija el parser exacto. Coordinar un cambio compatible del padre y probar 5.12.1 o superior con archivos representativos antes de desplegar procesamiento de archivos no confiables. |
| Desarrollo, base de datos | `prisma 7.10.1` directo, `@prisma/config 7.10.1` y `effect 3.20.0` transitivos, altos | El aviso afecta a `effect <=3.22.0` en el uso de patrones de esquema. Prisma fija su versión. Verificar si entradas no confiables alcanzan esa ruta en generación o migraciones. Acordar la corrección con Ramón antes de integrar. La bajada automática a Prisma 6 contradice la política del proyecto. |
| Desarrollo, CLI y compilación | `@nestjs/cli 12.0.12` directo, `minimatch 11.0.5` y `source-map-js 1.2.1` transitivos, altos | Patrones o mapas de fuentes no confiables durante build. En estas ramas, evaluar `minimatch >=11.0.8` mediante una CLI compatible y `source-map-js >=1.2.2`. Revisar exposición de CI antes de integrar. |
| Desarrollo, Vite/Vitest | `vite 8.3.0` alto directo. `vitest 5.0.1` moderado directo y `@vitest/mocker 5.0.1` moderado transitivo | Avisos de Vite 8.3.0–8.3.2 y de mocker anteriores a 5.0.3 en su rama 5. Revisar servidores de desarrollo accesibles y adoptar parches compatibles. El workspace API ejecutó Vitest 4.1.12. |
| Desarrollo, herramientas de despliegue | `@nestjs/mau 0.2.9` moderado directo, `undici 6.20.1` y `tmp 0.0.33` altos transitivos, `inquirer 8.2.6` y `external-editor 3.1.0` bajos transitivos | Avisos de `undici` hasta 6.29.0 y de `tmp` anteriores a 0.2.6. Revisar clientes HTTP/TLS, servicios remotos y temporales de estas herramientas. Actualizar el padre y probar en una tarea independiente antes de usarlas para desplegar. |

El PR #148 seguía abierto y en borrador al verificar GitHub. Su rama apuntaba a la base original y `main` remoto a `d108da307b9619646f8da03859dee9ba41553eb1`. Desde su ancestro común había 3 commits exclusivos de main y 15 de integración. Volved a consultar ambos extremos al preparar la integración. Una rama provisional permite trabajar sobre un SHA común, pero puede exigir resolver conflictos y repetir pruebas tras integrar F1-A.

**Propuesta para decisión conjunta.** Andrés implementaría contratos 4–8 en `feature/f1-c-proyectos` y Miguel contratos 9–12 en `feature/f1-d-archivos`, ambos desde el mismo SHA aprobado y publicado. Acordad rutas, responsables de archivos compartidos y revisión cruzada antes de desarrollar. Andrés se ocupa de crear, listar, consultar, editar y borrar proyectos. Miguel se ocupa de subir, listar, descargar y borrar archivos. Los tests de Miguel pueden sembrar proyectos propios en el fixture sin esperar los endpoints de Andrés.

Para el MVP proponemos conservar la FK restrictiva y devolver 409 al dueño que intenta borrar un proyecto con archivos. Si la subida gana la carrera, la FK protege al proyecto. Si gana el borrado, falla la inserción del archivo y debe retirarse cualquier contenido temporal propio. Acordad la clave física, el orden de las operaciones, la compensación y el reintento de borrado si falla el almacenamiento. Comprobad ambas carreras y fallos parciales con datos ficticios antes de habilitar la entrega de binarios. Disco o MinIO, límites de carga y el contrato final de conflicto requieren decisión conjunta.

| Rutas propuestas | Contrato y responsabilidad |
|---|---|
| `POST /projects`, `GET /projects`, `GET/PATCH/DELETE /projects/:id` | Andrés mantiene las rutas y pruebas de Proyectos. El dueño procede de `@CurrentUser()`. |
| `POST /projects/:projectId/files`, `GET /projects/:projectId/files` | Miguel mantiene las rutas y pruebas de Archivos. La subida combina el binario multipart y los metadatos permitidos. El parámetro de ruta aporta el único `projectId` al contrato Zod. |
| `GET /files/:id`, `DELETE /files/:id` | Descargar o eliminar por ID exige filtrar por el dueño del proyecto en la operación efectiva. |

Para cambios de contratos Zod compartidos, guard, predicados, esquema o fixture, acordad un único autor y revisión del otro responsable. Las ramas de desarrollo partirían del mismo SHA tras la revisión independiente, el acuerdo de rutas y la autorización de inicio. Linux y Postman pueden reproducirse en paralelo a estos acuerdos. Antes de integrar, documentad sus resultados, el tratamiento de los avisos y la regresión sobre el main actualizado. Antes de desplegar, verificad la transición coordinada, el rollback y la exposición efectiva de dependencias. La restricción SQL adicional queda para decisión independiente.

Para devolver la revisión, indica el SHA exacto, sistema, resultados por suite y Postman, evidencia de limpieza, hallazgos por severidad y recomendación de inicio. F1-A se integra primero, F1-B se contrasta después contra el main resultante y F1-C/F1-D se alinean con la base F1-B aprobada.
