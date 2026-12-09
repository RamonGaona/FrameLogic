# F1-E · Integración backend y reproducción

Andrés prepara el candidato local. Miguel realizará la auditoría independiente sobre el SHA que Andrés autorice publicar. La fecha de esta validación local es el 8 de diciembre de 2026, hora de Bogotá.

## Identidad y procedencia

| Rama consultada con `git ls-remote --heads origin` | SHA firmado |
| --- | --- |
| `feature/f1-b-autorizacion` | `28a41a392559b74df4b85301f1d29d351aac4c1c` |
| `feature/f1-c-proyectos` | `a46d6d220d16c9c19fcd8e0a7abbf6b953f44a4a` |
| `feature/f1-d-archivos` | `fa0f3ddac53f9d19c6c9639ae2fcc75a946737ba` |

`git merge-base` dio el SHA de F1-B. La rama local `feature/f1-e-integracion-backend` partió de F1-C en el worktree exclusivo `f1-e-integracion/FrameLogic`. El merge `9df64360e778bc215dd428331dce0c148bd9c06f` tiene por primer padre el candidato de Proyectos y por segundo padre el de Archivos. El candidato anterior de Archivos pertenece al historial de desarrollo de F1-D. La punta integrada es la corrección firmada del 8 de diciembre.

Las firmas son evidencia previa de los dos desarrolladores. Se consultaron la entrega de [Autorización](F1-B6-entrega.md), la de [Proyectos](F1-C4-entrega.md), la de [Archivos](F1-D-archivos.md), el intercambio de firma de F1-C y el informe de la segunda auditoría de F1-D. Los resultados locales que siguen proceden del árbol integrado.

## Conflictos y contratos

- `AppModule` registró una vez cada módulo de Autorización, Proyectos y Archivos. Ambos controladores obtienen el guard de `AuthModule`, que proporciona el filtro global. Las pruebas arrancaron Nest y ejercieron registro, login, bloqueo, revalidación de sesiones, administración por operadores y propiedad de filas y binarios.
- El otro conflicto textual afectó a `auth-exception.filter.ts`. Se conservaron el despacho firmado de F1-B y los dos clasificadores por método y `request.path` de Express. Las pruebas cubrieron URI relativas y absolutas, query, barra final, métodos ajenos y HEAD. Un 400 de Archivos devuelve únicamente `{"message":"La solicitud de archivos no es válida."}`. Proyectos conserva su propio mensaje. Las rutas fuera del conjunto integrado siguen en el filtro de Nest. Se adaptaron las expectativas de F1-C que trataban las cuatro rutas de Archivos como rutas aún sin registrar.
- El tercer archivo compartido, `persistable-text.ts`, se unió automáticamente. Su blob en C, D y el merge es `bdc87d585cfe9ced70dd1538caf6a0276389343c`. Se ejercitó la misma implementación a través de ambos contratos con NUL, suplentes aislados, pares válidos y texto Unicode. Una sonda ejecutó por separado las tres versiones desde sus objetos Git sobre los mismos nueve valores y verificó las nueve decisiones esperadas en cada versión. Los archivos de contratos específicos conservan el contenido de su rama firmada.
- Se preservaron las respuestas de recursos ajenos e inexistentes, la compensación de F1-D y el mapeo del conflicto de FK de F1-C. El 404 de la subida perdedora procede de F1-D al comprobar de nuevo la propiedad después de retirar la clave que se había guardado.

## PostgreSQL y almacenamiento

El árbol Git completo de `packages/database` coincide en B, C, D y el merge (`8c91322dbecfe95ae33a549e684c7592f7ef5b43`). Hay dos migraciones, `20261022034349_init` y `20261203000000_add_user_token_version`. User, Project y File conservan sus PK de texto, el índice único de correo y las FK de propietario y proyecto con `ON DELETE RESTRICT` y `ON UPDATE CASCADE`. `tokenVersion` es un entero obligatorio con cero por defecto.

Se desplegó en PostgreSQL 16 limpio, se ensayó el paso desde la primera migración con usuarios, proyecto y archivo históricos y se reaplicó la cadena sobre la base poblada en el estado F1-B. Se compararon filas, versiones e historial y se ejecutó `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` sobre la base real. Salida 0. B, C y D representan el mismo punto de actualización de base de datos, acreditado por la identidad del árbol. Una reaplicación cubre los tres orígenes.

Cada fixture usa un contenedor identificado, tmpfs, base privada, conexión y puerto de loopback asignados en la ejecución. En las pruebas con almacenamiento se crea un directorio temporal externo al checkout y se escribe el UUID v4 minúsculo de `FILES_VOLUME_ID` en `.framelogic-volume` antes del arranque. El helper de Postman también aprovisiona y retira su propio volumen.

| Configuración | Valor o uso |
| --- | --- |
| `DATABASE_URL` | La aporta el fixture y se verifica la identidad de la base antes de sembrar. Para unitarias se usa un destino de reserva en loopback sin servicio. |
| `JWT_SECRET`, `APPROVAL_OPERATOR_IDS` | Secreto efímero y operadores ficticios de cada fixture. JWT con vencimiento de 24 h. |
| `FILES_STORAGE_DIR` | Ruta absoluta al volumen privado del despliegue, externa al repo. El emparejamiento base-volumen y la restauración están descritos en la guía de F1-D. |
| `FILES_VOLUME_ID` | Debe coincidir con el marcador preaprovisionado en API y CLI. Mantener la identidad y los permisos privados del volumen al restaurar. |
| `FILES_MAX_BYTES` | 16.777.216 bytes por defecto. |
| `FILES_TRANSACTION_TIMEOUT_MS` | 30.000 ms por defecto. Entero de 1 a 2.147.483.647. Compartido por subida, recuperación y reconciliación por clave. |

Las E2E cubren pérdida o sustitución del volumen, marcador inválido, devolución de 503, conservación de metadatos, recuperación tras resultado de COMMIT incierto y limpieza de huérfanos en el volumen correcto. El despliegue debe proporcionar una base y su volumen privados. Compartirlos con los fixtures cambiaría la seguridad y el significado de estas pruebas.

## Observaciones acordadas

| Observación | Evidencia original | Corrección y comprobación local |
| --- | --- | --- |
| Dependencia del orden, media en pruebas | Miguel registró 88/89 E2E de F1-C y 4/5 aisladas con `20261207`. El archivo de aprobación era el mismo blob en B y C. En F1-E, antes de corregirlo, se reprodujo 4/5 en la aserción de la línea 141. | La comprobación de todas las versiones iniciales se hace inmediatamente después de sembrar, antes de revocarlas en otros casos. La comparación de todas las filas y versiones antes y después del deploy permanece. Resultado aislado 5/5 y suite completa 110/110 con la misma semilla. |
| Margen del runner, calidad de pruebas | La segunda auditoría de D registró 5.004 ms frente al límite de 5 s en la prueba del tamaño exacto, y 63/63 en una repetición. | Se asignaron 45 s solo a esa E2E, igual que en la prueba lenta existente. Incluye subida, lectura y borrado de los 16 MiB. En la suite completa tardó 241 ms. La prueba lenta, con demora inducida de 5,7 s y comparación de todos los bytes, tardó 5,87 s. El plazo de Prisma conserva su propio valor. |
| Plazo inválido aceptado por el CLI, baja | Con cero y un volumen vacío, D rechazaba el arranque de la API y el CLI terminaba con código 0. | El constructor común de FilesService valida antes de cualquier recorrido o transacción. Se cubrieron ausencia, límites, cero, negativo, fracción, vacío, texto, infinito y desbordamiento. Nest rechazó cero. El CLI compilado salió con 1 antes de crear el directorio de proyectos y conservó un huérfano al recibir un negativo. El valor por defecto y uno explícito terminaron con 0. |

## Dos carreras HTTP permanentes

La prueba parametrizada de `files.postgres.e2e-spec.ts` crea el proyecto por API y un archivo testigo en otro proyecto. Una transacción independiente toma `FOR UPDATE` sobre la fila de proyecto. El test inicia las dos solicitudes, en el orden especificado. Consulta `pg_stat_activity` y `pg_blocking_pids` hasta identificar el primer backend bloqueado por el coordinador y el segundo backend bloqueado por el primero. Solo entonces libera el coordinador. Un límite de espera hace fallar el ensayo si no se observa la cadena.

| Primera confirmación | Respuestas observadas | Estado comprobado |
| --- | --- | --- |
| Subida | POST 201, DELETE 409 con el mensaje firmado de Proyectos | Proyecto consultable, fila con nombre, tamaño e ID correctos, binario en disco y descarga posterior idénticos byte a byte. Archivo testigo íntegro. |
| Eliminación | DELETE 200 con `{"success":true}`, POST 404 con `{"message":"Recurso no encontrado."}` | Cero proyectos con el ID eliminado y cero filas de archivo asociadas. El inventario recursivo de archivos del volumen coincide con el anterior a la carrera, incluido el testigo descargable. |

En la suite completa los casos tardaron 358 y 355 ms, respectivamente. Son tiempos de reproducción de las pruebas.

## Reproducir en un checkout exclusivo

Usar Node 24, el lockfile del candidato y un motor Docker local con imagen `postgres:16`. Empezar en la raíz de un checkout dedicado sin archivos `.env` ni configuración heredada que apunte a otros servicios. Usar una sesión de PowerShell nueva. Verificar la salida de cada comando antes de seguir.

```powershell
git rev-parse HEAD
git merge-base --is-ancestor a46d6d220d16c9c19fcd8e0a7abbf6b953f44a4a HEAD
git merge-base --is-ancestor fa0f3ddac53f9d19c6c9639ae2fcc75a946737ba HEAD
git diff --name-status 28a41a3 HEAD
git diff --exit-code 28a41a3 HEAD -- apps/web packages/database package-lock.json
npm ci --workspace api --workspace @framelogic/contracts --workspace @framelogic/database --no-audit --no-fund
npm run build -w @framelogic/contracts
Push-Location packages/database
npm exec --offline -- prisma generate --config prisma7.config.ts
npm exec --offline -- prisma validate --config prisma7.config.ts
Pop-Location
npm run typecheck -w @framelogic/contracts -w @framelogic/database
npm exec --offline -- tsc -p apps/api/tsconfig.json --noEmit --incremental false
npm run build -w api
npm run lint -w api
$env:DATABASE_URL = 'postgresql://127.0.0.1:1/unused'
npm test -w api
$env:APPROVAL_POSTGRES_TEST = '1'
npm run test:e2e -w api -- test/user-approval.postgres.e2e-spec.ts --sequence.shuffle.tests --sequence.seed 20261207
npm run test:e2e -w api -- test/files.postgres.e2e-spec.ts -t 'si confirma primero|el CLI valida'
npm run test:e2e -w api -- --sequence.shuffle.tests --sequence.seed 20261207
$newmanDir = Join-Path ([System.IO.Path]::GetTempPath()) ('f1e-newman-' + [guid]::NewGuid())
npm install --prefix $newmanDir --no-audit --no-fund newman@6.2.3
node apps/api/test/run-auth-postman.mjs --newman (Join-Path $newmanDir 'node_modules/newman')
git status --short --branch
```

La ruta de Newman puede apuntar a una instalación existente de esa versión fuera del checkout. Aquí se reutilizó el paquete en caché. El helper ejecuta la colección versionada contra loopback, comprueba el resultado y cierra API, conexión, volumen y contenedor. Los informes previos y sus instrumentos se conservan por separado.

## Resultado local y alcance de Validate

Windows, Node 24.21.0, npm 11.19.0, Prisma 7.10.1, PostgreSQL 16.15, Vitest 4.1.12 y Newman 6.2.3.

| Suite | Casos distintos aprobados | Fallidos | Omitidos |
| --- | ---: | ---: | ---: |
| Unitarias de API y contratos | 200 | 0 | 0 |
| E2E HTTP con dobles | 73 | 0 | 0 |
| E2E con PostgreSQL 16 | 37 | 0 | 0 |
| **Vitest total** | **310** | **0** | **0** |

Los 159 casos comunes de F1-B se cuentan una vez. F1-C aportó 115 y F1-D 20 adicionales. F1-E añadió 12 casos del plazo y cuatro E2E. Las 37 E2E reales se distribuyen en 21 de Archivos e integración, 7 de Proyectos y 9 heredadas de autorización y migraciones. La colección de Newman pasó 21 solicitudes y 21 aserciones, cero pendientes y fallidas. Se contabiliza aparte.

Pasaron los typechecks de contratos, base y API con pruebas, ambos builds de backend, la generación y validación del esquema, el diff contra la base real y el lint de API. Lint mantiene cinco advertencias heredadas, tres por métodos sin enlazar y dos por control de flujo en finally. npm avisó sobre el script de instalación de esbuild y Newman emitió DEP0176. La solicitud inicial de lectura remota necesitó acceso de red y el inventario Docker necesitó acceso al motor local.

Por inspección, Validate conserva los pasos existentes del monorepo y la ejecución de todas las E2E sobre Docker Linux. El fixture aprovisiona el almacenamiento en cada ejecución que lo necesita. El workflow fija la semilla histórica, valida el esquema, ejecuta lint y añade Newman con instalación temporal. Las comprobaciones locales cubren el backend. La ejecución remota del workflow completo y la revisión independiente corresponden al SHA publicado.

## Entrega para Miguel

Tras la autorización de publicación, Andrés comunicará el SHA exacto. Miguel puede verificar la referencia remota y los dos ancestros antes de repetir los comandos. Comparar el inventario desde F1-B y desde el merge permite distinguir módulos firmados de correcciones F1-E. Revisar en particular el contrato 400 por pathname, los dos bloqueos observables, la compensación, el emparejamiento del volumen y el rechazo temprano del plazo. Registrar en la auditoría el SHA, el resultado de Validate para ese mismo SHA, la primera ejecución de cada suite y las diferencias de entorno.

Quedan para el piloto las mediciones representativas del disco, el pool bajo carga, la distribución temporal del 404 y la reevaluación de 16 MiB y 30 s. La equivalencia de estado y cuerpo del 404 sí se comprobó en esta integración.

## Inventario del candidato frente a F1-B

El delta acumulado incluye los módulos firmados y la integración. Para revisar solo la resolución de conflictos, usar `git show --cc 9df6436`. Para las correcciones posteriores, usar `git diff 9df6436 HEAD`.

```text
.github/workflows/typecheck.yml
apps/api/F1-C4-entrega.md
apps/api/F1-D-archivos.md
apps/api/F1-E-integracion.md
apps/api/README.md
apps/api/src/app.module.ts
apps/api/src/auth/auth-exception.filter.spec.ts
apps/api/src/auth/auth-exception.filter.ts
apps/api/src/files/file-http-errors.ts
apps/api/src/files/files.controller.ts
apps/api/src/files/files.module.ts
apps/api/src/files/files.service.ts
apps/api/src/files/private-file-store.spec.ts
apps/api/src/files/private-file-store.ts
apps/api/src/files/reconcile.ts
apps/api/src/files/transaction-timeout.spec.ts
apps/api/src/files/transaction-timeout.ts
apps/api/src/projects/projects-contracts.spec.ts
apps/api/src/projects/projects.controller.ts
apps/api/src/projects/projects.module.ts
apps/api/src/projects/projects.service.spec.ts
apps/api/src/projects/projects.service.ts
apps/api/test/files.postgres.e2e-spec.ts
apps/api/test/projects.e2e-spec.ts
apps/api/test/projects.postgres.e2e-spec.ts
apps/api/test/run-auth-postman.mjs
apps/api/test/support/approval-postgres.fixture.ts
apps/api/test/user-approval.postgres.e2e-spec.ts
apps/api/test/user-token-version-upgrade.postgres.e2e-spec.ts
docs/postman/framelogic-auth.postman_collection.json
packages/contracts/src/files.ts
packages/contracts/src/persistable-text.ts
packages/contracts/src/projects.ts
```

Los seis worktrees presentes al inicio coincidieron al cotejar rama, HEAD, índice, cambios de archivos rastreados y contenido de archivos sin seguimiento no ignorados. El worktree de frontend apareció durante la integración. Se observó en solo lectura con cambios locales propios. El contenedor de desarrollo en 5432 permaneció en ejecución, y el inventario posterior a las suites mostró únicamente ese contenedor.

## Corrección local de Auth tras la auditoría del 9 de diciembre de 2026

Miguel verificó las 310 pruebas del candidato publicado `2d3e1b02cdcbae420fe59f1a1bf238e35f20235c` e informó que un 400 de Auth podía conservar el diagnóstico del parser con destino absoluto. Validate #1065 corresponde a ese candidato anterior.

**Evidencia anterior.** En ese código pasaron las dos pruebas HTTP existentes de JSON malformado para login y registro relativos, con estado 400 y cuerpo `{"message":"El cuerpo de la solicitud no es válido."}`. La nueva prueba unitaria de clasificación del login absoluto falló en el filtro original: con una excepción simulada, Nest recibió exactamente una delegación al filtro base. La observación HTTP del 400 absoluto anterior procede de Miguel. Esta validación local no capturó su cuerpo literal ni confirmó una cadena concreta reflejada.

**Causa y cambio.** Auth buscaba método y URL completa en su tabla de rutas después de quitar query y barra final. La autoridad de una URI absoluta seguía presente en esa clave. El filtro ahora toma el pathname que Express usa para el enrutamiento y comparte la normalización existente de Proyectos. Conserva el método, el tratamiento de mayúsculas, los segmentos codificados, los mensajes públicos y los detalles de validación de Auth cuando el contrato los admite.

**Regresiones.** La suite unitaria comprueba el despacho de login absoluto y diferencia métodos y rutas vecinos. La expectativa histórica que delegaba el login absoluto se sustituyó por su contrato corregido. Cuatro casos de integración usan el servidor de loopback del fixture para comparar destinos relativos y absolutos en login, registro y aprobación, incluidos mayúsculas, barra final y query. Las ocho respuestas al mismo cuerpo sintético incompleto dieron 400 con un único campo `message` y el texto público exacto, sin el marcador ni el diagnóstico de análisis. Se comprobó también que el caso termina antes de consultar al usuario.

| Validación local del árbol corregido | Resultado |
| --- | --- |
| Unitaria dirigida del filtro | 36/36 |
| E2E dirigidas del contrato 400 de Auth | 4/4 |
| Unitarias completas | 202/202 |
| E2E HTTP con dobles | 77/77 |
| E2E con PostgreSQL 16 | 37/37 |
| Total distinto de Vitest | **316/316**, cero fallidas u omitidas |
| Newman | 21 solicitudes y 21 aserciones, cero pendientes o fallidas |

La ejecución completa de E2E usó la semilla `20261207` y aprobó ambas carreras de subida y borrado, las migraciones y las pruebas de volumen. Las selecciones dirigidas están incluidas en el total. Pasaron los builds de contratos y API, los typechecks de contratos, base y API con pruebas, la validación de Prisma y la revisión del diff con Git. El lint de API conserva cinco advertencias heredadas. Newman emitió el aviso DEP0176.

**Próxima revisión.** Andrés debe autorizar la publicación del nuevo SHA antes de que Miguel revise la corrección y se ejecute Validate sobre ese commit. Para el futuro PR, Miguel anticipó conflictos en `CHANGELOG.md`, `README.md`, `package.json` y `package-lock.json`. Coordinar con Ramón los cambios de dependencias y scripts y ejecutar Validate sobre el resultado exacto de la incorporación a main. Los ensayos de disco, pool y tiempos del 404, y la reevaluación de 16 MiB y 30 s corresponden al piloto.
