# F1-C · Entrega para revisión independiente

**7 de diciembre de 2026.** Candidato local en `feature/f1-c-proyectos`, sobre `28a41a392559b74df4b85301f1d29d351aac4c1c`, versión `0.1.217`. El candidato está compuesto por cambios del worktree. El SHA de entrega se registrará cuando Andrés autorice el commit.

## Alcance y garantías

| Método y ruta | Entrada | Resultado |
|---|---|---|
| `POST /projects` | `name` requerido y `description` opcional | `201` y proyecto público |
| `GET /projects` | Sin cuerpo | `200` y lista de proyectos propios |
| `GET /projects/:id` | `id` en la ruta | `200` y proyecto público |
| `PATCH /projects/:id` | `id` en la ruta y al menos `name` o `description` | `200` y proyecto público con `updatedAt` |
| `DELETE /projects/:id` | `id` en la ruta | `200` y `{"success":true}` |

Los contratos 4–8 definen las formas de entrada y salida. El proyecto público contiene `id`, `name`, `description` y `createdAt`. La consulta y las escrituras incluyen simultáneamente el ID y la propiedad. El listado filtra por el dueño. `ApprovedUserGuard` revalida aprobación y versión de sesión y `CurrentUser` entrega el principal. La creación deriva `ownerId` de ese principal. Un operador administrativo que accede a Proyectos está sujeto al mismo predicado. Un proyecto ajeno y uno inexistente producen el mismo `404`.

Los nombres admiten 1–120 puntos de código y las descripciones hasta 500 después de `trim`. El cuerpo estricto rechaza `ownerId`, y PATCH rechaza cualquier `id` en el cuerpo. En PATCH, omitir descripción conserva el valor, `null` la quita y `""` la deja vacía. Las fechas de las respuestas se serializan en ISO y fueron contrastadas con PostgreSQL.

El validador [persistableText](../../packages/contracts/src/persistable-text.ts) añade una refinación a un `z.ZodString`. Rechaza `U+0000` y suplentes UTF-16 aislados. Conserva pares válidos, tildes y caracteres combinados. Para F1-D, componer `persistableText(z.string().trim().min(1).max(255)).optional()` en el metadato y aplicar la misma regla al nombre efectivo cuando provenga del multipart. Coordinar la incorporación del helper con Miguel al alinear las ramas.

| HTTP | Cuerpo de Proyectos |
|---|---|
| `400` | `{"message":"La solicitud de proyectos no es válida."}` |
| `401` | Objeto con `message` y el mensaje reconocido de F1-B para el estado de la credencial |
| `403` | `{"message":"Acceso denegado."}` |
| `404` | `{"message":"Recurso no encontrado."}` |
| `409` | `{"message":"No se puede eliminar el proyecto porque contiene archivos."}` |
| `413` | `{"message":"El cuerpo de la solicitud supera el tamaño permitido."}` |
| `500` | `{"message":"Ocurrió un error interno."}` |
| `503` | `{"message":"El servicio de autorización no está disponible."}` |

El filtro toma `request.path` para Proyectos. Express y su router usan el mismo parser y conservan los segmentos codificados hasta reconocer la ruta. Las pruebas enviaron un request-target absoluto por HTTP y verificaron la forma recibida por el servidor. Cubren representación relativa y absoluta, mayúsculas, query, barra final, exclusión de métodos y rutas de Archivos y `HEAD` sin cuerpo. F1-B conserva el despacho de autenticación y `issues` donde corresponde.

La FK `File_projectId_fkey` impone `ON DELETE RESTRICT`. DELETE traduce a `409` solo el `P2003` del borrado de `Project` con SQLSTATE `23503` y esa restricción reconocida por el adaptador. Los E2E observaron los bloqueos en conexiones distintas con `pg_blocking_pids` y confirmaron ambos órdenes.

- Inserción primero. DELETE devuelve `409` y ambas filas permanecen.
- Borrado primero. DELETE devuelve `200` y la inserción falla por la FK, sin fila huérfana.

## Reproducir Vitest y verificaciones

Usa un checkout exclusivo, Node.js 24, dependencias del lockfile, Prisma 7.10.1 generado e imagen local `postgres:16`. Sigue el aislamiento descrito en el [README](README.md). Usa una sesión nueva de PowerShell 7 sin archivos `.env` ni configuración productiva. La URL de reserva apunta a un puerto de loopback sin servicio. Cada fixture sustituye esa URL por la de su base exclusiva y verifica el destino antes de aplicar las migraciones.

```powershell
$env:DATABASE_URL = 'postgresql://fixture:fixture@127.0.0.1:1/unused'
npm run build -w @framelogic/contracts
npm run typecheck -w @framelogic/contracts
npm run typecheck -w @framelogic/database
npm exec --offline -- tsc -p apps/api/tsconfig.json --noEmit --incremental false
npm run build -w api
npm test -w api
$env:APPROVAL_POSTGRES_TEST = '0'
npm run test:e2e -w api -- --exclude '**/*.postgres.e2e-spec.ts'
$env:APPROVAL_POSTGRES_TEST = '1'
npm run test:e2e -w api
Push-Location apps/api
try {
  foreach ($seed in @(42, 7, 97)) {
    npm exec --offline -- vitest run --config vitest.config.e2e.ts test/projects.postgres.e2e-spec.ts --sequence.shuffle.tests --sequence.seed $seed
    if ($LASTEXITCODE -ne 0) { throw "Falló la semilla $seed" }
  }
  npm exec --offline -- prettier --check --end-of-line auto src/app.module.ts src/auth/auth-exception.filter.ts src/auth/auth-exception.filter.spec.ts 'src/projects/*.ts' 'test/projects*.e2e-spec.ts'
} finally {
  Pop-Location
  Remove-Item Env:APPROVAL_POSTGRES_TEST
  Remove-Item Env:DATABASE_URL
}
git diff --check
```

| Suite local en Windows | F1-B | F1-C | Aprobadas | Fallidas | Omitidas |
|---|---:|---:|---:|---:|---:|
| Unitarias de API y contratos | 113 | 72 | 185 | 0 | 0 |
| E2E HTTP con dobles | 37 | 36 | 73 | 0 | 0 |
| E2E con PostgreSQL 16 real | 9 | 7 | 16 | 0 | 0 |
| **Total distinto** | **159** | **115** | **274** | **0** | **0** |

Pasaron 21 ejecuciones repetidas con las semillas `42`, `7` y `97`, incluidas las dos carreras en cada orden. Pasaron los tres typechecks, los builds, el formato y `git diff --check`. La comprobación de formato de contratos respetó el estilo preexistente fuera de las líneas modificadas. Antes del arreglo fallaron las dos regresiones de la URI absoluta por el cuerpo predeterminado de Nest. La ejecución completa posterior pasó.

## Reproducir Postman y Newman

Usa el helper canónico y la colección existente siguiendo los pasos del [README](README.md#repetir-el-recorrido-en-postman). La cuenta de prueba se registra con un correo temporal y se aprueba con un operador sembrado por el fixture. Entre el login aprobado y el bloqueo, la colección crea, lista, consulta, edita y elimina un proyecto de esa cuenta. También comprueba el `404` exacto con el token del operador ajeno. La colección exige loopback y verifica `X-FrameLogic-Test-Instance: approval-postgres` antes del flujo. Desactiva redirecciones y conserva las variables de ejecución solo en memoria.

La ejecución local con Newman `6.2.1` pasó **15/15 solicitudes de F1-B y 6/6 de Proyectos**. Fueron **21 solicitudes y 21 aserciones aprobadas**, con cero fallos, errores u omisiones. En una comprobación separada, una instancia local sin marcador recibió únicamente `GET /health` y la colección se detuvo. El helper temporal terminó con salida 0. Newman se instaló fuera del repositorio y el inventario final de recursos temporales quedó vacío.

## Candidato y publicación

El inventario acumulado comprende estos 15 archivos.

| Área | Archivos |
|---|---|
| API productiva | `apps/api/src/app.module.ts`, `apps/api/src/auth/auth-exception.filter.ts`, `apps/api/src/projects/projects.controller.ts`, `apps/api/src/projects/projects.module.ts` y `apps/api/src/projects/projects.service.ts` |
| Contratos | `packages/contracts/src/projects.ts` y `packages/contracts/src/persistable-text.ts` |
| Pruebas | `apps/api/src/auth/auth-exception.filter.spec.ts`, `apps/api/src/projects/projects-contracts.spec.ts`, `apps/api/src/projects/projects.service.spec.ts`, `apps/api/test/projects.e2e-spec.ts` y `apps/api/test/projects.postgres.e2e-spec.ts` |
| Colección y documentación | `docs/postman/framelogic-auth.postman_collection.json`, `apps/api/README.md` y `apps/api/F1-C4-entrega.md` |

Mensaje propuesto para el commit `feat(api): implementar CRUD de proyectos con propiedad`. Tras la revisión final de Astra High y la autorización de Andrés, incorporar únicamente el inventario al índice, revisar `git diff --cached --check` y crear el commit. Desde el worktree de F1-C, registrar el SHA y publicar la rama autorizada.

```powershell
$branch = 'feature/f1-c-proyectos'
$candidate = git rev-parse HEAD
git status --short --branch
git push -u origin $branch
git ls-remote --exit-code origin "refs/heads/$branch"
```

En GitHub Actions, abrir **Validate**, seleccionar **Run workflow** y elegir `feature/f1-c-proyectos`. El push aislado de esta rama no dispara ese workflow. Verificar que `head_sha` del run equivale a `$candidate` y registrar su enlace, conclusión y resultados de PostgreSQL. Si se emplea un run de PR, identificar aparte el SHA de combinación. CI Linux está pendiente para este candidato.

Entregar a Miguel el SHA completo publicado, el diff contra la base indicada, este documento, el enlace de Validate y los resultados de Vitest y Newman sin datos de sesión. En un checkout exclusivo de ese SHA, repetir con la configuración de arriba y devolver hallazgos con su prueba y entorno. La versión `0.1.217` corresponde a esta preparación. Para integrar contra `main` actualizado, aplicar la política de `AGENTS.md` al manifiesto, lockfile y `CHANGELOG.md`.

## Riesgos y coordinación

- Un bloqueo tras la admisión de una solicitud puede dejar que termine esa operación. La consulta o mutación sigue aplicando la propiedad.
- F1-D conserva la responsabilidad por temporales, compensación de operaciones físicas y validación del nombre efectivo. Falta la prueba conjunta con el almacenamiento privado y la revisión de las rutas al incorporar su módulo.
- La integración contra `main` actualizado requiere repetir la regresión, revisar el registro de módulos y el filtro compartido, y coordinar la secuencia de F1-A, F1-B, F1-C y F1-D. El estado remoto se verificará en esa fase.
- Siguen abiertos el ensayo de rollback compatible con revocación, la integridad adicional de `tokenVersion`, los avisos de dependencias incluidos `cross-spawn` y `ws`, la coordinación MCP/BIM/CAD con Ramón, `.strict()` en respuestas y la validación ISO estricta en contratos. Véase la [entrega de F1-B](F1-B6-entrega.md).
