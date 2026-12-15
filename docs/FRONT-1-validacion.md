# Validación de FRONT-1

Desde la raíz del repositorio, usa Node 24 y npm. Estas comprobaciones sirven únicamente las distribuciones locales.

~~~sh
npm ci
npm exec --offline -- playwright install chromium --only-shell
npm run typecheck -w @framelogic/web
npm run test:platform -w @framelogic/web
npm run build:pilot -w @framelogic/web
node --test scripts/ci/verify-pilot.test.mjs
node scripts/ci/verify-pilot.mjs
npm run build -w @framelogic/web
npm exec --offline -- playwright test --config scripts/ci/browser/playwright.config.mjs
~~~

En Linux, instala también las dependencias del SO con `npm exec --offline -- playwright install --with-deps chromium --only-shell`. Validate conserva la preparación de contratos y Prisma y sus regresiones CAD. Web build mantiene las comprobaciones de la distribución técnica. El piloto se reconstruye en memoria para verificar su grafo y se compara byte a byte con la distribución escrita por el build.

Playwright usa Chromium y SwiftShader. Las pruebas comprueban el arranque, el canvas y las operaciones WebGL de los primeros fotogramas de Model Space y del visor nativo. Comprueban por separado los recursos locales. Para Model Space, el navegador intercepta la URL exacta del CDN de That Open y entrega el worker real de la dependencia instalada según el lockfile. Las demás solicitudes externas se bloquean. La importación completa de geometría queda fuera del smoke test. El diálogo se prueba exclusivamente con la galería de desarrollo y la suite de producción verifica que esa ruta esté cerrada.

Playwright asigna puertos locales libres, aísla el contexto de cada prueba y conserva capturas y trazas ante fallos. Para elegir dónde guardar estas evidencias, asigna a `FRONT1_BROWSER_OUTPUT` una carpeta exclusiva y desechable fuera del repositorio. Playwright limpia esa carpeta al iniciar cada ejecución. Usa una ruta nueva para conservar los resultados anteriores. Sin esa variable usa una carpeta temporal. La revisión de cierre debe registrar el SHA exacto probado por Validate en Linux.

## Aislamiento y alcance

El build del piloto rechaza las compilaciones de workers de Vite, incluidas las embebidas. La reconstrucción en memoria usa la misma protección. El verificador exige referencias locales y rechaza las etiquetas <base> y los atributos duplicados de script y link. Chromium observa las solicitudes, los workers y sus intentos de arranque desde antes de cada navegación de producción. Las pruebas usan una copia aislada de la sonda de /registro para comprobar ambos niveles.

## Riesgos pendientes

La auditoría C2 registró 19 paquetes señalados por npm audit, cinco en dependencias de producción del monorepo. Las tres entradas nuevas de Playwright quedaron fuera de ese conjunto. Prioriza la revisión de cross-spawn (crítica), ws (alta) y fast-xml-parser (moderada) antes de habilitar MCP, procesamiento de archivos y CAD con usuarios reales. Determina qué entradas y rutas alcanzan las versiones afectadas y acuerda las mitigaciones para cada entorno. El aislamiento del piloto estático solo acredita su propia distribución.

## Validación Linux tras la publicación autorizada

Validate declara workflow_dispatch en .github/workflows/typecheck.yml. Un push aislado a feature/frontend-foundations queda fuera de su filtro actual. Una vez publicada la rama, comprueba que Actions tenga registrado Validate desde la rama predeterminada y selecciona feature/frontend-foundations como ref al ejecutar manualmente el workflow. Se requiere acceso de escritura al repositorio. Para la API con un token de alcance granular, se requiere permiso de escritura en Actions. Si la definición no está registrada o está deshabilitada en la rama predeterminada, el despacho desde la rama funcional no basta. En ese caso, acuerda la habilitación correspondiente antes de usar la ejecución como evidencia.

Registra el SHA local autorizado antes del push. Para aceptar el resultado, consulta details de la ejecución o el endpoint GET /repos/{owner}/{repo}/actions/runs/{run_id} y comprueba que event sea workflow_dispatch, head_branch sea feature/frontend-foundations y head_sha coincida exactamente con el SHA publicado. Conserva el identificador de la ejecución, los logs de los pasos Linux y la conclusión del job.

## Dependencias nativas y worker en Validate

Después de npm ci, Validate comprueba las rutas y versiones instaladas contra el lockfile, incluidos los enlaces de workspaces. Las dependencias opcionales pueden faltar por plataforma. El paso carga los bindings de Rolldown y Lightning CSS con los dos consumidores y ejecuta una operación mínima de cada uno. Si falta un binding aprobado, usa npm pack con la versión exacta, comprueba el SHA-512 del tarball y extrae solo ese paquete junto al consumidor. El lockfile registra el binding Linux de Rolldown y la versión opcional requerida por Lightning CSS. El script fija la integridad del archivo Linux de Lightning CSS que falta en el lockfile. La instalación conserva los manifiestos y evita una segunda resolución general.

La corrida 49453500697 usó un npm install posterior con package-lock=false. Ese comando cambió 155 paquetes instalados y la traza de Model Space muestra una petición de Fragments 3.6.2. El lockfile fija 3.4.7. El smoke test resuelve el export público del worker, comprueba que el CAD y Playwright usan el mismo archivo y observa la URL construida por FragmentsManager en un proceso Node sin tráfico externo. Fragments 3.4.7 pide el alias dist/worker/worker.mjs; el archivo instalado conserva dist/Worker/worker.mjs. La prueba intercepta únicamente la URL observada y sirve los bytes del export verificado. Si el núcleo BIM no arranca, el diagnóstico identifica la URL esperada y las solicitudes rechazadas.

La comprobación local del árbol con metadatos Linux y binarios sin ejecutar es complementaria. El runner Ubuntu debe confirmar la carga nativa y el smoke test integral sobre el nuevo SHA cuando se autoricen su publicación y despacho.
