import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { devNull, tmpdir } from 'node:os';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as bcrypt from 'bcrypt';
import type { prisma } from '@framelogic/database';

export const approvalOperators = [
  'operator-a',
  'operator-b',
  'operator-c',
] as const;

export function operatorEmail(id: string): string {
  return `${id}@example.test`;
}

const databaseDir = fileURLToPath(
  new URL('../../../../packages/database/', import.meta.url),
);
const workspaceRequire = createRequire(
  new URL('../../../../packages/database/package.json', import.meta.url),
);
const fullContainerId = /^[0-9a-f]{64}$/;
// Solo la instancia original puede repetir la migración. No se usa la URL del llamador.
const repeatDeploy = new WeakMap<object, () => void>();

export function reapplyApprovalMigrations(
  fixture: Awaited<ReturnType<typeof startApprovalPostgres>>,
): void {
  const deploy = repeatDeploy.get(fixture);
  if (!deploy) throw new Error('El fixture no pertenece a esta ejecución');
  deploy();
}

function localPrismaCli(): string {
  const manifest = workspaceRequire.resolve('prisma/package.json');
  const pkg = JSON.parse(readFileSync(manifest, 'utf8')) as {
    version: string;
    bin: { prisma: string };
  };
  const cli = realpathSync(resolve(dirname(manifest), pkg.bin.prisma));
  const root = realpathSync(resolve(databaseDir, '../..'));
  if (pkg.version !== '7.10.1' || !cli.startsWith(root + sep)) {
    throw new Error('Se requiere la CLI Prisma 7.10.1 de este worktree');
  }
  return cli;
}

export function checkApprovalSchema(
  fixture: Awaited<ReturnType<typeof startApprovalPostgres>>,
) {
  if (!repeatDeploy.has(fixture))
    throw new Error('Fixture de PostgreSQL desconocido');
  run(
    process.execPath,
    [
      localPrismaCli(),
      'migrate',
      'diff',
      '--config',
      'prisma7.config.ts',
      '--from-config-datasource',
      '--to-schema',
      'prisma/schema.prisma',
      '--exit-code',
    ],
    {
      ...systemEnvironment(),
      DATABASE_URL: fixture.url,
      DOTENV_CONFIG_PATH: devNull,
    },
    'la comparación de la base migrada con el esquema Prisma',
    databaseDir,
  );
}

function systemEnvironment(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const key of [
    'PATH',
    'SystemRoot',
    'TEMP',
    'TMP',
    'TMPDIR',
    'HOME',
    'USERPROFILE',
    'LOCALAPPDATA',
  ]) {
    const value = process.env[key];
    if (value !== undefined) env[key] = value;
  }
  return env;
}

class CommandFailure extends Error {
  readonly exitStatus: number | null;
  constructor(message: string, exitStatus: number | null) {
    super(message);
    this.exitStatus = exitStatus;
  }
}

function run(
  file: string,
  args: string[],
  env: NodeJS.ProcessEnv,
  phase: string,
  cwd?: string,
  timeout = 30_000,
): string {
  try {
    return execFileSync(file, args, {
      cwd,
      env,
      encoding: 'utf8',
      shell: false,
      windowsHide: true,
      timeout,
      killSignal: 'SIGKILL',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch (error) {
    // Los errores de Node pueden incluir el entorno, stdout o stderr del hijo.
    const { code, status } = error as { code?: string; status?: number };
    let detail = '';
    switch (code) {
      case 'ETIMEDOUT':
        detail = ' (tiempo agotado)';
        break;
      case 'ENOENT':
        detail = ' (ejecutable no encontrado)';
        break;
      case 'EACCES':
      case 'EPERM':
        detail = ' (permiso denegado)';
        break;
      default:
        if (typeof status === 'number') detail = ` (salida ${status})`;
    }
    throw new CommandFailure(
      `Falló ${phase}${detail}`,
      typeof status === 'number' ? status : null,
    );
  }
}

function localDockerEndpoint(env: NodeJS.ProcessEnv): string {
  const windows = process.platform === 'win32';
  const context = windows ? 'desktop-linux' : 'default';
  const endpoint = windows
    ? 'npipe:////./pipe/dockerDesktopLinuxEngine'
    : 'unix:///var/run/docker.sock';
  const selected =
    process.env.DOCKER_CONTEXT ||
    run('docker', ['context', 'show'], env, 'la lectura del contexto Docker');
  if (
    (process.env.DOCKER_HOST && process.env.DOCKER_HOST !== endpoint) ||
    selected !== context
  ) {
    throw new Error('El fixture requiere el contexto local de Docker');
  }
  const actual = run(
    'docker',
    ['context', 'inspect', context, '--format', '{{.Endpoints.docker.Host}}'],
    env,
    'la verificación del motor Docker',
  );
  if (actual !== endpoint)
    throw new Error('El endpoint Docker no corresponde al motor local');
  return endpoint;
}

// La configuración temporal no importa paquetes ni escribe la URL en disco.
function deployF1A(deploy: (config: string) => string): string {
  const directory = mkdtempSync(resolve(tmpdir(), 'framelogic-approval-f1a-'));
  let primary: unknown;
  try {
    const migrations = resolve(directory, 'migrations');
    const initial = '20261022034349_init';
    const config = resolve(directory, 'prisma.config.mjs');
    try {
      mkdirSync(resolve(migrations, initial), { recursive: true });
      for (const file of ['migration_lock.toml', `${initial}/migration.sql`]) {
        copyFileSync(
          resolve(databaseDir, 'prisma/migrations', file),
          resolve(migrations, file),
        );
      }
      const schema = JSON.stringify(
        resolve(databaseDir, 'prisma/schema.prisma'),
      );
      writeFileSync(
        config,
        `export default { schema: ${schema}, migrations: { path: "./migrations" }, datasource: { url: process.env.DATABASE_URL } };\n`,
        { flag: 'wx' },
      );
    } catch {
      throw new Error('Falló la preparación de la cadena histórica F1-A');
    }
    return deploy(config);
  } catch (error) {
    primary = error;
    throw error;
  } finally {
    try {
      rmSync(directory, { recursive: true, force: true, maxRetries: 2 });
    } catch {
      const cleanup = new Error(
        `Revisar directorio temporal F1-A: ${directory}`,
      );
      if (primary instanceof Error)
        throw new AggregateError(
          [primary, cleanup],
          `${primary.message}. ${cleanup.message}`,
        );
      throw cleanup;
    }
  }
}

export function startApprovalPostgres() {
  return startPostgres(false);
}

export function startApprovalPostgresFromF1A() {
  return startPostgres(true);
}

async function startPostgres(fromF1A: boolean) {
  const cli = localPrismaCli();
  const env = systemEnvironment();
  const endpoint = localDockerEndpoint(env);
  const docker = (
    args: string[],
    phase: string,
    extraEnv?: NodeJS.ProcessEnv,
    timeout?: number,
  ) =>
    run(
      'docker',
      ['--host', endpoint, ...args],
      { ...env, ...extraEnv },
      phase,
      undefined,
      timeout,
    );

  const suffix = randomBytes(8).toString('hex');
  const container = `framelogic-approval-test-${suffix}`;
  const database = `approval_test_${suffix}`;
  const password = randomBytes(32).toString('hex');
  const label = `framelogic.approval-fixture=${randomBytes(16).toString('hex')}`;
  let id = '';
  let stopped = false;

  function findOwned(timeout?: number) {
    return docker(
      [
        'ps',
        '-aq',
        '--no-trunc',
        '--filter',
        `label=${label}`,
        '--filter',
        `name=^/${container}$`,
      ],
      'la identificación del contenedor para limpieza',
      undefined,
      timeout,
    );
  }

  function removeOwned(owned: string) {
    if (owned) {
      if (!fullContainerId.test(owned) || (id && owned !== id)) {
        throw new Error(
          'La identidad del contenedor para limpieza es incoherente',
        );
      }
      docker(
        ['rm', '--force', '--volumes', owned],
        'la limpieza del contenedor de pruebas',
      );
    }
    stopped = true;
  }

  function stop() {
    if (!stopped) removeOwned(findOwned());
  }

  async function reconcileCreate() {
    const deadline = performance.now() + 3_000;
    let remaining = 3_000;
    let inventoryError: Error | undefined;
    while (remaining > 0) {
      let owned = '';
      try {
        owned = findOwned(Math.min(1_000, Math.ceil(remaining)));
        inventoryError = undefined;
      } catch (error) {
        inventoryError = error as Error;
      }
      if (owned) {
        removeOwned(owned);
        return;
      }
      const pause = Math.min(200, deadline - performance.now());
      if (pause > 0) await delay(pause);
      remaining = deadline - performance.now();
    }
    const reason = inventoryError ? `. ${inventoryError.message}` : '';
    throw new Error(
      `No se pudo confirmar la ausencia de ${container}${reason}`,
    );
  }

  function verifiedUrl() {
    if (
      stopped ||
      docker(
        [
          'inspect',
          '--type',
          'container',
          '--format',
          '{{.State.Running}}',
          id,
        ],
        'la verificación del estado del contenedor',
      ) !== 'true'
    ) {
      throw new Error('El contenedor de pruebas no está activo');
    }
    const binding = docker(
      ['port', id, '5432/tcp'],
      'la verificación del puerto de pruebas',
    );
    const port = /^127\.0\.0\.1:([1-9]\d{0,4})$/.exec(binding)?.[1];
    if (!port || Number(port) > 65535)
      throw new Error('El puerto del fixture no es de loopback válido');
    const actual = docker(
      [
        'exec',
        id,
        'psql',
        '-XAtw',
        '-U',
        'postgres',
        '-d',
        database,
        '-c',
        'SELECT current_database()',
      ],
      'la verificación de la base desechable',
    );
    if (actual !== database)
      throw new Error('La base no corresponde al fixture');
    return `postgresql://postgres:${password}@127.0.0.1:${port}/${database}`;
  }

  function deployMigrations(config = 'prisma7.config.ts') {
    const url = verifiedUrl();
    run(
      process.execPath,
      [cli, 'migrate', 'deploy', '--config', config],
      {
        ...env,
        DATABASE_URL: url,
        DOTENV_CONFIG_PATH: devNull,
        CHECKPOINT_DISABLE: '1',
      },
      'la aplicación de migraciones Prisma',
      databaseDir,
    );
    return url;
  }

  try {
    const created = docker(
      [
        'create',
        '--pull=never',
        '--rm',
        '--name',
        container,
        '--label',
        label,
        '--tmpfs',
        '/var/lib/postgresql/data',
        '--publish',
        '127.0.0.1::5432',
        '--env',
        'POSTGRES_PASSWORD',
        '--env',
        'POSTGRES_DB',
        'postgres:16',
      ],
      'la creación del contenedor',
      { POSTGRES_PASSWORD: password, POSTGRES_DB: database },
    );
    if (!fullContainerId.test(created))
      throw new Error('Docker no devolvió un ID válido');
    id = created;
    docker(['start', id], 'el arranque del contenedor');
    await waitFor(
      () => {
        try {
          docker(
            [
              'exec',
              id,
              'pg_isready',
              '-h',
              '127.0.0.1',
              '-U',
              'postgres',
              '-d',
              database,
            ],
            'la espera de PostgreSQL',
          );
          return true;
        } catch (error) {
          // pg_isready: 1 mientras arranca, 2 si aún no acepta conexiones.
          if (
            error instanceof CommandFailure &&
            (error.exitStatus === 1 || error.exitStatus === 2)
          )
            return false;
          throw error;
        }
      },
      30_000,
      'PostgreSQL de pruebas no inició',
    );

    const url = fromF1A ? deployF1A(deployMigrations) : deployMigrations();
    const fixture = { container, database, url, stop };
    repeatDeploy.set(fixture, deployMigrations);
    return fixture;
  } catch (primary) {
    try {
      if (id) stop();
      else await reconcileCreate();
    } catch (cleanup) {
      throw new AggregateError(
        [primary, cleanup],
        `${(primary as Error).message}. Revisar limpieza de ${container}. ${(cleanup as Error).message}`,
      );
    }
    throw new Error(`${(primary as Error).message} [${container}]`, {
      cause: primary,
    });
  }
}

export async function seedApprovalOperators(
  client: typeof prisma,
  database: string,
  password: string,
) {
  const [current] = await client.$queryRaw<
    { name: string }[]
  >`SELECT current_database() AS name`;
  if (current?.name !== database) {
    throw new Error('La conexión no apunta a la base desechable');
  }

  const hash = await bcrypt.hash(password, 4);
  await client.user.createMany({
    data: approvalOperators.map((id) => ({
      id,
      name: id,
      email: operatorEmail(id),
      password: hash,
      approved: true,
    })),
  });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function waitFor(
  check: () => boolean | Promise<boolean>,
  timeout: number,
  error: string,
) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await check()) return;
    await delay(50);
  }
  throw new Error(error);
}
