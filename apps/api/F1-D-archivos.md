# F1-D · Archivos

Rama `feature/f1-d-archivos`, basada en F1-B `28a41a392559b74df4b85301f1d29d351aac4c1c`. Proyectos se integra por separado. Los cuatro endpoints aplican el guard de F1-B y la propiedad del proyecto también a operadores.

| Operación | Entrada | Resultado |
| --- | --- | --- |
| POST /projects/:projectId/files | Multipart con un binario `file` y `name` opcional. El ID procede de la URL. | 201 con id, name, size en bytes, projectId y createdAt |
| GET /projects/:projectId/files | Proyecto propio | 200 con la lista, sin projectId, o una lista vacía |
| GET /files/:id | Archivo propio | 200 con descarga binaria y nombre UTF-8 |
| DELETE /files/:id | Archivo propio | 200 con `{ "success": true }` |

El cliente recibe el mismo 404 para recursos ajenos e inexistentes. El nombre visible se valida con Zod y la política Unicode acordada, tanto si viene de `name` como del nombre original. El nombre nunca se usa para resolver una ruta.

## Disco privado

Configure `FILES_STORAGE_DIR` como carpeta absoluta, persistente, externa al repositorio y a los directorios servidos por HTTP. En Windows conceda acceso solo a la cuenta de servicio y al administrador. Cada despliegue debe emparejar su base con su propio volumen. Todas las instancias de esa base necesitan ver el mismo volumen. Para restaurar, recupere el volumen y PostgreSQL del mismo punto de respaldo antes de iniciar la API.

La clave es `projects/{projectId}/files/{fileId}`, con UUID de archivo generado por el servidor. El MVP recibe y entrega el binario en memoria. `FILES_MAX_BYTES` configura el límite por archivo al arrancar. El valor provisional para pruebas y desarrollo es 16 MiB. Campos desconocidos producen 400 y superar el límite del archivo produce 413.

La subida guarda los bytes con creación exclusiva y comprueba la propiedad al insertar la fila. La transacción mantiene un bloqueo asesor por ID que también usa la reconciliación. Si la confirmación se pierde, se verifica el estado bajo el mismo bloqueo. Si PostgreSQL sigue inaccesible se conserva el físico y se devuelve 503. Dos peticiones POST independientes representan dos subidas.

El borrado confirma la eliminación de la fila antes de retirar el binario. Si la limpieza falla, el recurso ya es inaccesible por HTTP y la operación devuelve 503. Al arrancar con almacenamiento configurado se eliminan binarios huérfanos de claves generadas y se cuentan las filas sin contenido para investigar o restaurar. Desde la raíz del worktree, con la base y el volumen del despliegue configurados:

```powershell
npm run build -w @framelogic/contracts
npm run build -w api
node apps/api/dist/files/reconcile.js
```

El comando devuelve estado distinto de cero si detecta filas sin contenido o si no completa la revisión.

## Verificación local

Con el cliente Prisma generado, los contratos compilados, Docker Desktop activo y la imagen local postgres:16, desde la raíz del worktree:

```powershell
$env:DATABASE_URL = 'postgresql://127.0.0.1:1/unused_unit_test'
npm run test -w api
$env:APPROVAL_POSTGRES_TEST = '1'
npm run test:e2e -w api
```

La suite de Archivos crea un PostgreSQL 16 desechable identificado antes de sembrar operadores ficticios y usa una carpeta temporal para los bytes. El cierre conjunto debe probar el registro de ambos módulos, la convivencia de los filtros HTTP y el borrado de un proyecto con archivos a través de la API integrada.

## Evidencia local previa a publicación

El 7 de diciembre de 2026, Windows, sobre los cambios locales de esta rama basados en `28a41a3`:

- Compilación de contratos y API y comprobación TypeScript de API y pruebas completadas.
- 116 pruebas unitarias aprobadas sin PostgreSQL. 59 E2E aprobadas, de las que 37 usan dobles de base y 22 ejecutan PostgreSQL 16 desechable. Trece de estas últimas corresponden a Archivos. Algunas inyectan fallos de disco o de confirmación sobre la base real.
- El comando compilado de reconciliación retiró un binario huérfano de prueba y devolvió código 0.
- Lint de la API sin errores. Permanecen cinco avisos en archivos heredados de F1-B.
- Quedan pendientes la publicación del SHA, CI, revisión independiente y confirmación conjunta del límite por carga.
