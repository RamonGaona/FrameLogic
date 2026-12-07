<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ npm install
```

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Pruebas integrales de autenticación (F1-A5)

Ejecuta los comandos desde la raíz de un checkout de pruebas con Node.js 24, las dependencias del lockfile y el cliente Prisma ya generado. Usa una sesión nueva de PowerShell 7 sin configuración de producción ni archivos `.env` locales. La URL de reserva apunta a un puerto de loopback sin servicio. El fixture proporciona su propia conexión cuando se habilita PostgreSQL.

```powershell
$env:DATABASE_URL = 'postgresql://fixture:fixture@127.0.0.1:1/unused'
$env:APPROVAL_POSTGRES_TEST = '0'
npm.cmd run build -w @framelogic/contracts
if ($LASTEXITCODE) { throw 'Falló la compilación de contratos' }
npm.cmd run test -w api
if ($LASTEXITCODE) { throw 'Falló la suite unitaria' }
npm.cmd run test:e2e -w api
if ($LASTEXITCODE) { throw 'Falló la suite E2E simulada' }
```

La suite HTTP habitual usa Prisma simulado. Para incluir las pruebas con PostgreSQL 16 real, habilita la ejecución desechable en la misma sesión.

```powershell
$env:APPROVAL_POSTGRES_TEST = '1'
try {
  npm.cmd run test:e2e -w api
  if ($LASTEXITCODE) { throw 'Falló la suite E2E completa' }
} finally {
  Remove-Item Env:APPROVAL_POSTGRES_TEST
}
```

El fixture requiere la imagen local `postgres:16` y el contexto `desktop-linux` en Windows o `default` sobre el socket local en Linux. Crea un contenedor `framelogic-approval-test-…` con datos en memoria, base exclusiva y puerto efímero en loopback. Comprueba el motor, el contenedor, la publicación del puerto y la identidad de la base antes de ejecutar la CLI Prisma 7.10.1 del worktree. Desde `packages/database` aplica la cadena versionada con `migrate deploy --config prisma7.config.ts`. El proceso recibe la URL generada para esa ejecución. Al terminar, el fixture identifica su contenedor por etiqueta y nombre y lo retira por ID.

Si Docker pierde la respuesta de creación, el fixture busca el nombre exacto y la etiqueta aleatoria de esa ejecución durante 3 segundos. Entre consultas espera 200 ms para dar tiempo al motor a registrar el contenedor sin sondearlo continuamente. Cada consulta dispone de hasta 1 segundo o del plazo restante, el menor de los dos. Si aparece un único ID completo, el fixture solicita su eliminación con un límite independiente de 30 segundos. Si vence la búsqueda, el error conserva la causa inicial e indica qué contenedor podría seguir existiendo. Una terminación forzada del proceso o un motor inaccesible pueden impedir la limpieza.

La verificación presupone que el host, el motor Docker local y los procesos con acceso a loopback son de confianza. Entre la comprobación del puerto y la conexión posterior de Prisma, otro proceso con control del host podría reasignar ese puerto. Antes de usar el fixture en un runner compartido con procesos no confiables, hay que reevaluar el aislamiento.

La instalación limpia aplica la migración inicial y la de `User.tokenVersion` sobre PostgreSQL vacío. La prueba contrasta el orden con `_prisma_migrations`, consulta el tipo, la nulabilidad y el default en el catálogo, y comprueba que una reaplicación conserva las cuentas, sus proyectos y archivos y el historial. Las pruebas HTTP cubren registro, aprobación, login, bloqueo y rehabilitación, el JWT de 86.400 segundos y los bloqueos cruzados concurrentes.

El ensayo histórico arranca otro PostgreSQL con `startApprovalPostgresFromF1A()`. El fixture copia la migración inicial y el lock de proveedor byte por byte a un directorio exclusivo. La configuración temporal lee la URL del entorno verificado y se retira al terminar el primer despliegue. La prueba comprueba que aún falta la columna, prepara cuentas y relaciones F1-A y aplica la cadena canónica. Verifica que la segunda migración conserva las filas y el registro inicial, que las cuentas anteriores y las nuevas tienen versión cero y que repetir el despliegue conserva datos e historial.

`User.tokenVersion` es un entero obligatorio con valor predeterminado cero. Las versiones ordinarias van de 0 a 2.147.483.646. Bloquear desde el máximo deja la cuenta bloqueada con 2.147.483.647, reservado como estado terminal. El flujo ordinario rechaza su rehabilitación con 409. La API cierra el acceso ante una versión persistida inválida o una cuenta terminal aprobada. Queda pendiente evaluar una restricción equivalente en PostgreSQL para proteger también las escrituras externas.

### Repetir el recorrido en Postman

1. Compila los contratos y la API. En PowerShell 7 levanta el entorno temporal e introduce una contraseña **ficticia** de al menos 8 caracteres y como máximo 72 bytes. Usa esa misma contraseña en el entorno local de Postman.

   ```powershell
   npm run build -w @framelogic/contracts
   npm run build -w api
   $env:FRAMELOGIC_POSTMAN_OPERATOR_PASSWORD = Read-Host -MaskInput 'Contraseña ficticia del operador'
   try {
     node apps/api/test/run-auth-postman.mjs
   } finally {
     Remove-Item Env:FRAMELOGIC_POSTMAN_OPERATOR_PASSWORD
   }
   ```

2. Importa [la colección de autenticación](../../docs/postman/framelogic-auth.postman_collection.json). En un entorno local de Postman define `baseUrl` con la URL temporal que imprime el comando y `operatorPassword` con la contraseña ficticia. El operador predeterminado es `operator-a@example.test`. Para repetir con otro operador, cambia `operatorEmail` a `operator-b@example.test` o `operator-c@example.test`. El Runner utiliza un segundo operador del fixture para verificar bloqueo, rehabilitación, rechazo del token anterior y aceptación del nuevo.
3. Ejecuta la colección completa de 21 solicitudes en orden en el **Collection Runner**. Desactiva **Persist responses for a session** y activa **Turn off logs during run**. Desactiva el seguimiento de redirecciones. La primera solicitud comprueba el marcador de la API desechable antes de enviar credenciales o registrar la cuenta. El Runner genera un correo nuevo por ejecución y mantiene el ID y el JWT del operador en variables temporales. Después del login aprobado, el Runner verifica las cinco operaciones de Proyectos y el `404` del operador ajeno. Comparte únicamente estados y conteos de pruebas.
4. Termina el proceso de la API temporal con **Ctrl+C**. Comprueba que su contenedor desapareció con `docker ps -a --filter name=framelogic-approval-test-`. Si una interrupción forzada deja el contenedor, ejecuta `docker stop` con el nombre exacto que imprimió el proceso. Esto retira solo ese contenedor de pruebas. Elimina del entorno local de Postman la contraseña ficticia cuando termines.

### Repetir la colección con Newman

Con el helper de Postman activo, usa una segunda consola de PowerShell 7 desde la raíz del repositorio. Instala Newman `6.2.1` en un prefijo temporal fuera del repositorio. Proporciona la URL exacta que imprimió el helper y la misma contraseña ficticia. El entorno de Newman se construye en memoria y solo se imprimen conteos.

```powershell
$runnerDir = Join-Path ([IO.Path]::GetTempPath()) ('framelogic-newman-' + [guid]::NewGuid().ToString('N'))
npm install --prefix $runnerDir --cache (Join-Path $runnerDir 'cache') --no-save --no-package-lock --ignore-scripts --no-audit --no-fund newman@6.2.1
if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar Newman' }

$env:FRAMELOGIC_POSTMAN_BASE_URL = Read-Host 'URL temporal de loopback'
$env:FRAMELOGIC_POSTMAN_OPERATOR_PASSWORD = Read-Host -MaskInput 'Contraseña ficticia del operador'
try {
  @'
const newman = require(process.argv[2]);
newman.run({
  collection: require('./docs/postman/framelogic-auth.postman_collection.json'),
  environment: {
    name: 'Fixture temporal',
    values: [
      { key: 'baseUrl', value: process.env.FRAMELOGIC_POSTMAN_BASE_URL },
      { key: 'operatorPassword', value: process.env.FRAMELOGIC_POSTMAN_OPERATOR_PASSWORD },
    ],
  },
  ignoreRedirects: true,
  reporters: [],
  silent: true,
}, (error, report) => {
  if (error) {
    console.error('Newman no completó la ejecución.');
    process.exitCode = 1;
    return;
  }
  const { requests, assertions } = report.run.stats;
  console.log({ requests, assertions, errors: report.run.failures.length });
  if (requests.total !== 21 || assertions.total !== 21 || report.run.failures.length) {
    process.exitCode = 1;
  }
});
'@ | node - (Join-Path $runnerDir 'node_modules/newman')
  if ($LASTEXITCODE -ne 0) { throw 'Falló la colección' }
} finally {
  Remove-Item Env:FRAMELOGIC_POSTMAN_BASE_URL
  Remove-Item Env:FRAMELOGIC_POSTMAN_OPERATOR_PASSWORD
}
```

Al terminar, retira el directorio temporal de Newman y detén el helper desde su consola con **Ctrl+C**. Comprueba que el contenedor del fixture desapareció. Registra las 15 solicitudes de autenticación y las seis de Proyectos, junto a los conteos de aserciones.

### Comportamiento actual del bloqueo

El login firma `sub`, `tokenVersion`, `iat` y `exp` con HS256 durante 86.400 segundos. Los objetos públicos de usuario conservan sus campos habituales. La transición de aprobado a bloqueado incrementa el contador en la misma escritura que cambia la aprobación. Rehabilitar conserva la versión. Repetir el estado actual conserva también `updatedAt`.

`AccessTokenVerifier.verify` valida el Bearer, la firma, el algoritmo, la expiración y los claims. `assertCurrent` comprueba la vigencia y el estado de la cuenta leído por el llamador. En administración, cada intento Serializable comprueba la lista de operadores de la instancia y vuelve a leer aprobación y versión del actor dentro de la transacción. La configuración administrativa inválida mantiene prioridad (503). Un JWT ausente, inválido, vencido o sin versión recibe 401. Un operador inexistente, ajeno a la lista o bloqueado recibe 403 con un token válido. Tras la rehabilitación, una sesión revocada recibe 401 y se requiere un nuevo login. El cuerpo de aprobación se valida después de autorizar al actor. Los fallos internos reciben un error saneado.

Para integrar esta política hay que aplicar primero la migración F1-B3 y coordinar la activación de todos los emisores y verificadores. Los JWT anteriores carecen de versión y requieren volver a iniciar sesión. Una instancia antigua todavía podría aceptar sesiones revocadas. Cualquier reversión posterior a la activación debe conservar la verificación y los contadores persistidos, sin reiniciarlos ni restaurar versiones anteriores que vuelvan a admitir JWT revocados.

La migración debe estar aplicada antes de arrancar una API con el nuevo cliente Prisma. Si hay que revertir la aplicación y la versión disponible acepta JWT sin comprobar `tokenVersion`, mantén las rutas protegidas fuera de servicio hasta disponer de una versión que conserve la revocación.

El bloqueo y la rehabilitación de una cuenta afectan a sus JWT de la API HTTP. El servidor MCP remoto usa una clave de creación de sesiones y credenciales propias de navegador y agente. Para cerrar una sesión MCP se utiliza su propio mecanismo de cierre. Mantén esos secretos y sus procedimientos de rotación separados de `JWT_SECRET`.

## Autorización ordinaria y propiedad de recursos (F1-B5)

El módulo consumidor importa `AuthModule` desde `../auth/auth.module.js`. En un controlador protegido, aplica `@UseGuards(ApprovedUserGuard)` a la clase o al método y recibe `@CurrentUser() user: AuthenticatedUser`. El guard, el decorador y el tipo se importan desde `../auth/approved-user.guard.js`. Estos elementos están pensados para los controladores de Andrés y Miguel; el guard se activa solo en las rutas decoradas.

En cada solicitud, el guard verifica el Bearer, busca el `sub` firmado en PostgreSQL seleccionando `id`, `approved` y `tokenVersion`, y vuelve a comprobar vigencia, aprobación y versión después de la lectura. Solo entonces adjunta una identidad inmutable a la solicitud. El decorador exige esa identidad. En creación de proyectos se deriva el dueño del principal; los IDs de ruta identifican recursos y el DTO debe rechazar asignaciones de dueño provenientes del cliente.

| Respuesta del guard | Causa |
|---|---|
| 401 | Credencial inválida, vencida o sin versión válida; usuario inexistente o sesión revocada de un usuario aprobado. |
| 403 | Usuario bloqueado, incluido el estado terminal válido, con JWT válido. |
| 503 | Error de conexión reconocido en la consulta de autorización. Se clasifican los códigos Prisma P1001, P1002, P1017 y P2024 y las causas del adaptador `DatabaseNotReachable`, `ConnectionClosed` y `SocketTimeout`. |
| 500 | Excepción desconocida, estado persistido incoherente o uso del decorador sin guard. El cliente recibe un diagnóstico saneado. |

Los filtros existentes conservan su ámbito. La administración mantiene su lista de operadores y la comprobación transaccional propia. Un operador que entra a una ruta ordinaria tiene exactamente el alcance de sus recursos.

Importa los predicados desde `../auth/resource-ownership.js`. Ejemplos para usar **dentro de la operación efectiva**:

```ts
// Lista propia (puede ser vacía) y lectura de un proyecto por ID.
await prisma.project.findMany({ where: projectsOwnedBy(user) });
await prisma.project.findFirst({ where: ownedProject(user, projectId) });

// El archivo debe pertenecer simultáneamente al proyecto indicado y al dueño.
const where = ownedFile(user, projectId, fileId);
await prisma.file.findFirst({ where });
// Una modificación independiente vuelve a incluir las mismas condiciones.
const result = await prisma.file.updateMany({ where, data: { name } });
```

Para listas de archivos en un proyecto, combina un `projectId` previamente validado con `filesOwnedBy(user)`. Una lectura individual sin fila y una escritura o eliminación con `count === 0` reciben el mismo 404 público para objeto ajeno, inexistente o de otro proyecto. No hacer una segunda consulta para distinguir causas. Las eliminaciones deben llevar el predicado en `deleteMany`; si varias operaciones deben realizarse juntas, conservar la condición y las garantías necesarias dentro de la transacción.

El guard autoriza la **entrada** a la solicitud. La consulta restringe el recurso en el momento de leer o escribir. La validación de propiedad debe completarse antes de abrir o entregar contenido y antes de efectos externos. Un bloqueo posterior no cancela por sí mismo una respuesta iniciada. Para descargas largas, jobs o tareas diferidas, el módulo debe acordar cuándo revalidar la sesión y la propiedad, especialmente antes de comenzar una entrega o un efecto irreversible. Una transacción PostgreSQL por sí sola no revierte efectos en el almacenamiento físico.

Para probar un consumidor, crea `startApprovalPostgres()`, asigna su URL antes de importar el cliente compartido, importa `AuthModule` desde el módulo de pruebas y ejerce las rutas por loopback. Desconecta el cliente y retira el fixture en `finally`. El controlador `OwnershipProbe` vive exclusivamente bajo `test/support`; sus rutas no forman parte de la API. Los E2E prueban dueño, operador ajeno, proyecto incorrecto y escritura sin coincidencias contra PostgreSQL 16.

Andrés y Miguel acordaron conservar la FK restrictiva y el `409` al borrar un proyecto propio con archivos. F1-D se encarga de la coordinación con el almacenamiento privado, de los temporales y de las compensaciones cuando una operación física queda incompleta. La validación conjunta se hará al integrar ambos módulos.

## Proyectos · F1-C

Las cinco operaciones requieren un Bearer válido de una cuenta aprobada. La identidad procede del guard y la propiedad forma parte de cada consulta o mutación. Un operador administrativo accede a sus propios proyectos con las mismas reglas que cualquier cuenta aprobada.

| Operación | Entrada | Salida |
|---|---|---|
| `POST /projects` | `name` obligatorio y `description` opcional | `201` con proyecto público |
| `GET /projects` | Sin cuerpo | `200` con la lista de proyectos propios. Si está vacía, `[]`. |
| `GET /projects/:id` | `id` en la ruta | `200` con proyecto público |
| `PATCH /projects/:id` | `id` en la ruta y al menos `name` o `description` en un cuerpo estricto | `200` con proyecto público y `updatedAt` |
| `DELETE /projects/:id` | `id` en la ruta | `200` con `{"success":true}` |

El proyecto público contiene `id`, `name`, `description` y `createdAt`. Las fechas se serializan en ISO con `toISOString()`. `name` admite 1–120 puntos de código y `description` hasta 500 después de `trim`. Omitir descripción en POST deja `null`. En PATCH, omitirla preserva el valor, `null` la quita y `""` la deja vacía. Los cuerpos rechazan propiedades adicionales, incluido `ownerId`, y PATCH rechaza un `id` en el cuerpo.

`persistableText` rechaza `U+0000` y suplentes UTF-16 aislados. Conserva pares válidos y texto Unicode sin sustituir ni recomponer caracteres. Para el nombre efectivo de F1-D, reutiliza [persistableText](../../packages/contracts/src/persistable-text.ts) desde los contratos, después de aplicar las reglas de longitud y `trim` y antes de `.optional()`. La misma comprobación deberá aplicarse al nombre efectivo procedente del multipart.

Los errores de Proyectos usan un objeto con solo `message`.

| Estado | Motivo |
|---|---|
| `400` | Solicitud inválida, incluido JSON malformado |
| `401` | Credencial ausente, inválida, vencida o sesión revocada |
| `403` | Cuenta bloqueada con credencial válida |
| `404` | Proyecto ajeno o inexistente, con la misma respuesta |
| `409` | Proyecto propio que contiene archivos |
| `413` | Cuerpo demasiado grande |
| `500` | Error interno saneado |
| `503` | Error reconocido de disponibilidad de PostgreSQL durante la autorización |

El filtro usa el pathname de Express para las cinco operaciones de Proyectos, incluido el `HEAD` implícito sin cuerpo. Conserva la exclusión de las rutas de Archivos y el tratamiento de los errores de autenticación. En DELETE, PostgreSQL impone `ON DELETE RESTRICT`. El servicio traduce a `409` únicamente la violación de `File_projectId_fkey` reconocida en el `P2003` de ese borrado. Si la inserción de un archivo confirma primero, se conservan proyecto y archivo. Si el borrado confirma primero, falla la inserción y PostgreSQL impide la fila huérfana.

Consulta el [informe de entrega de F1-C](F1-C4-entrega.md) para reproducir las pruebas y revisar los pendientes de integración.

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

To add it to this project:

```bash
$ npm install @nestjs/observe
```

Then follow the [setup guide](https://docs.nestjs.com/observability/overview) - it takes a single import and an app key.

The free plan needs no payment details and covers 300,000 events a month. You can also browse the [live demo](https://www.observe-demo.nestjs.com/dashboard) first - the whole dashboard over a busy service's data, with nothing to install.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Auto-instrument your application with [NestJS Observe](https://observe.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
