import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
} from 'node:fs';
import { devNull, tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  reapplyApprovalMigrations,
  startApprovalPostgres,
  startApprovalPostgresFromF1A,
} from './approval-postgres.fixture.js';

type Options = {
  env: NodeJS.ProcessEnv;
  cwd?: string;
  shell: boolean;
  timeout: number;
  killSignal: string;
};
const { execute } = vi.hoisted(() => ({
  execute: vi.fn<(file: string, args: string[], options: Options) => string>(),
}));
vi.mock('node:child_process', () => ({ execFileSync: execute }));
vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs')>();
  return {
    ...fs,
    copyFileSync: vi.fn(fs.copyFileSync),
    mkdtempSync: vi.fn(fs.mkdtempSync),
    rmSync: vi.fn(fs.rmSync),
    readFileSync: vi.fn(fs.readFileSync),
    realpathSync: vi.fn(fs.realpathSync),
  };
});

describe('Fixture de PostgreSQL desechable', () => {
  const id = 'a'.repeat(64);
  const windows = process.platform === 'win32';
  const context = windows ? 'desktop-linux' : 'default';
  const endpoint = windows
    ? 'npipe:////./pipe/dockerDesktopLinuxEngine'
    : 'unix:///var/run/docker.sock';
  const databaseDir = fileURLToPath(
    new URL('../../../../packages/database/', import.meta.url),
  );
  let container: string, label: string, database: string, password: string;
  let owned: string,
    running: string,
    binding: string,
    actualDb: string | undefined;
  let contextEndpoint: string,
    selectedContext: string,
    failAt: string,
    cleanupFails: boolean;
  const migrations = () =>
    execute.mock.calls.filter(([file]) => file === process.execPath);
  const removals = () =>
    execute.mock.calls.filter(([, args]) => args[2] === 'rm');
  const inventory = vi.fn<() => string>();
  let readinessError: Error | undefined;
  const inspectDeploy = vi.fn<(config: string) => void>();

  beforeEach(() => {
    vi.stubEnv('DOCKER_CONTEXT', undefined);
    vi.stubEnv('DOCKER_HOST', undefined);
    selectedContext = context;
    contextEndpoint = endpoint;
    owned = '';
    running = 'true';
    binding = '127.0.0.1:45123';
    actualDb = undefined;
    failAt = '';
    cleanupFails = false;
    readinessError = undefined;
    inspectDeploy.mockReset();
    vi.mocked(mkdtempSync).mockClear();
    inventory.mockReset().mockImplementation(() => owned);
    execute.mockReset().mockImplementation((file, args, options) => {
      if (file === process.execPath) {
        inspectDeploy(args[4]);
        if (failAt === 'migrate')
          throw new Error('Error interno ' + options.env.DATABASE_URL);
        return '';
      }
      expect(file).toBe('docker');
      if (args[0] === 'context') {
        if (args[1] === 'show') {
          expect(args).toEqual(['context', 'show']);
          return selectedContext;
        }
        expect(args).toEqual([
          'context',
          'inspect',
          context,
          '--format',
          '{{.Endpoints.docker.Host}}',
        ]);
        return contextEndpoint;
      }
      expect(args.slice(0, 2)).toEqual(['--host', endpoint]);
      switch (args[2]) {
        case 'create':
          container = args[args.indexOf('--name') + 1];
          label = args[args.indexOf('--label') + 1];
          database = options.env.POSTGRES_DB!;
          expect(container).toMatch(/^framelogic-approval-test-[0-9a-f]{16}$/);
          expect(label).toMatch(/^framelogic\.approval-fixture=[0-9a-f]{32}$/);
          expect(database).toBe(
            container.replace('framelogic-approval-test-', 'approval_test_'),
          );
          password = options.env.POSTGRES_PASSWORD!;
          owned = id;
          if (failAt === 'create')
            throw new Error('Respuesta perdida con ' + password);
          return id;
        case 'start':
          expect(args.slice(2)).toEqual(['start', id]);
          if (failAt === 'start') throw new Error('Error interno ' + password);
          return id;
        case 'inspect':
          expect(args.slice(2)).toEqual([
            'inspect',
            '--type',
            'container',
            '--format',
            '{{.State.Running}}',
            id,
          ]);
          return running;
        case 'port':
          expect(args.slice(2)).toEqual(['port', id, '5432/tcp']);
          return binding;
        case 'exec':
          if (args[4] === 'psql') {
            expect(args.slice(2)).toEqual([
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
            ]);
            return actualDb ?? database;
          }
          expect(args.slice(2)).toEqual([
            'exec',
            id,
            'pg_isready',
            '-h',
            '127.0.0.1',
            '-U',
            'postgres',
            '-d',
            database,
          ]);
          if (readinessError) throw readinessError;
          return '';
        case 'ps':
          expect(args.slice(2)).toEqual([
            'ps',
            '-aq',
            '--no-trunc',
            '--filter',
            'label=' + label,
            '--filter',
            'name=^/' + container + '$',
          ]);
          return inventory();
        case 'rm':
          expect(args.slice(2)).toEqual(['rm', '--force', '--volumes', id]);
          if (cleanupFails) throw new Error('Detalle privado ' + password);
          owned = '';
          return id;
        default:
          throw new Error('Operación Docker inesperada');
      }
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it.each(['versión no autorizada', 'realpath externo'])(
    'rechaza Prisma con %s',
    async (condition) => {
      if (condition === 'versión no autorizada') {
        vi.mocked(readFileSync).mockReturnValueOnce(
          JSON.stringify({
            version: '7.10.2',
            bin: { prisma: 'build/index.js' },
          }),
        );
      } else {
        vi.mocked(realpathSync).mockReturnValueOnce(
          resolve(
            databaseDir,
            '../../../otro-worktree/node_modules/prisma/build/index.js',
          ),
        );
      }
      await expect(startApprovalPostgres()).rejects.toThrow(
        /CLI Prisma 7.10.1 de este worktree/,
      );
      expect(execute).not.toHaveBeenCalled();
    },
  );

  it('resuelve la CLI local del workspace y verifica el destino antes de cada aplicación', async () => {
    const fixture = await startApprovalPostgres();
    expect(Object.keys(fixture).sort()).toEqual([
      'container',
      'database',
      'stop',
      'url',
    ]);
    reapplyApprovalMigrations(fixture);
    const manifest = createRequire(
      resolve(databaseDir, 'package.json'),
    ).resolve('prisma/package.json');
    const cli = resolve(dirname(manifest), 'build/index.js');
    expect(migrations()).toHaveLength(2);
    for (const [, args, options] of migrations()) {
      expect(args).toEqual([
        cli,
        'migrate',
        'deploy',
        '--config',
        'prisma7.config.ts',
      ]);
      expect(options.cwd).toBe(databaseDir);
      expect(options.shell).toBe(false);
      expect(options.env.DATABASE_URL === fixture.url).toBe(true);
    }
    const steps = execute.mock.calls.map(([file, args]) =>
      file === process.execPath
        ? 'prisma'
        : args.includes('psql')
          ? 'identity'
          : args[2],
    );
    expect(steps.slice(-8)).toEqual([
      'inspect',
      'port',
      'identity',
      'prisma',
      'inspect',
      'port',
      'identity',
      'prisma',
    ]);
  });

  it('aísla la URL, dotenv, las precargas y los motores del proceso padre', async () => {
    for (const key of [
      'DATABASE_URL',
      'DIRECT_URL',
      'PGHOST',
      'NODE_OPTIONS',
      'NODE_PATH',
      'DOTENV_CONFIG_PATH',
      'DOTENV_CONFIG_OVERRIDE',
      'PRISMA_SCHEMA_ENGINE_BINARY',
    ]) {
      vi.stubEnv(key, 'externo');
    }
    const fixture = await startApprovalPostgres();
    const child = migrations()[0][2].env;
    expect(child.DATABASE_URL === fixture.url).toBe(true);
    const target = new URL(fixture.url);
    expect([target.hostname, target.port, target.pathname]).toEqual([
      '127.0.0.1',
      '45123',
      '/' + database,
    ]);
    expect(target.password === password && password.length === 64).toBe(true);
    expect(child.DOTENV_CONFIG_PATH).toBe(devNull);
    for (const key of [
      'DIRECT_URL',
      'PGHOST',
      'NODE_OPTIONS',
      'NODE_PATH',
      'DOTENV_CONFIG_OVERRIDE',
      'PRISMA_SCHEMA_ENGINE_BINARY',
      'POSTGRES_PASSWORD',
    ])
      expect(child[key]).toBeUndefined();
    expect(process.env.DATABASE_URL).toBe('externo');
  });

  it('rechaza una copia del fixture con otra URL antes de repetir la migración', async () => {
    const fixture = await startApprovalPostgres();
    expect(() =>
      reapplyApprovalMigrations({ ...fixture, url: 'externa' }),
    ).toThrow(/no pertenece/);
    expect(migrations()).toHaveLength(1);
  });

  it.each([
    'host heredado',
    'contexto heredado',
    'contexto seleccionado',
    'endpoint remoto',
  ])('rechaza %s antes de crear el contenedor', async (condition) => {
    if (condition === 'host heredado')
      vi.stubEnv('DOCKER_HOST', 'tcp://example.invalid');
    if (condition === 'contexto heredado')
      vi.stubEnv('DOCKER_CONTEXT', 'remoto');
    if (condition === 'contexto seleccionado') selectedContext = 'remoto';
    if (condition === 'endpoint remoto')
      contextEndpoint = 'ssh://example.invalid';
    await expect(startApprovalPostgres()).rejects.toThrow(/local/);
    expect(execute.mock.calls.some(([, args]) => args.includes('create'))).toBe(
      false,
    );
    expect(migrations()).toHaveLength(0);
  });

  it.each([
    'inactivo',
    'publicación externa',
    'publicación múltiple',
    'puerto inválido',
    'otra base',
  ])('impide migrar con destino incoherente: %s', async (condition) => {
    if (condition === 'inactivo') running = 'false';
    if (condition === 'publicación externa') binding = '0.0.0.0:45123';
    if (condition === 'publicación múltiple') binding += '\n0.0.0.0:45123';
    if (condition === 'puerto inválido') binding = '127.0.0.1:65536';
    if (condition === 'otra base') actualDb = 'otra';
    await expect(startApprovalPostgres()).rejects.toThrow(
      /(activo|puerto|base)/,
    );
    expect(migrations()).toHaveLength(0);
    expect(removals().map(([, args]) => args.at(-1))).toEqual([id]);
  });

  it.each(['create', 'start', 'migrate'])(
    'limpia el recurso propio cuando falla %s',
    async (phase) => {
      failAt = phase;
      const failure = await startApprovalPostgres().catch(
        (error: Error) => error,
      );
      expect(failure).toBeInstanceOf(Error);
      const message = (failure as Error).message;
      expect(message).toMatch(/Falló/);
      expect(
        message.includes(password) || message.includes('postgresql://'),
      ).toBe(false);
      expect(removals().map(([, args]) => args.at(-1))).toEqual([id]);
    },
  );

  it('limpia de forma idempotente y rechaza un ID ajeno', async () => {
    const fixture = await startApprovalPostgres();
    owned = 'b'.repeat(64);
    expect(() => fixture.stop()).toThrow(/identidad/);
    expect(removals()).toHaveLength(0);
    owned = id;
    fixture.stop();
    fixture.stop();
    expect(removals()).toHaveLength(1);
    expect(() => reapplyApprovalMigrations(fixture)).toThrow(/activo/);
    expect(migrations()).toHaveLength(1);
  });

  it('reconcilia una creación incierta que aparece después de un inventario vacío', async () => {
    vi.useFakeTimers();
    failAt = 'create';
    inventory.mockReturnValueOnce('');
    const failure = expect(startApprovalPostgres()).rejects.toThrow(
      /creación del contenedor/,
    );
    expect(inventory).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(200);
    await failure;
    expect(inventory).toHaveBeenCalledTimes(2);
    expect(removals().map(([, args]) => args.at(-1))).toEqual([id]);
    expect(migrations()).toHaveLength(0);
  });

  it.each(['inventario vacío', 'motor inaccesible'])(
    'limita la búsqueda con %s y conserva la incertidumbre',
    async (condition) => {
      vi.useFakeTimers();
      failAt = 'create';
      inventory.mockImplementation(() => {
        if (condition === 'motor inaccesible')
          throw Object.assign(new Error(password), { code: 'ETIMEDOUT' });
        return '';
      });
      const result = startApprovalPostgres().catch(
        (error: AggregateError) => error,
      );
      await vi.advanceTimersByTimeAsync(3_000);
      const failure = (await result) as AggregateError;
      expect(failure).toBeInstanceOf(AggregateError);
      expect(failure.errors[0].message).toBe(
        'Falló la creación del contenedor',
      );
      expect(failure.message).toContain(
        'No se pudo confirmar la ausencia de ' + container,
      );
      if (condition === 'motor inaccesible')
        expect(failure.message).toContain('tiempo agotado');
      expect(failure.message.includes(password)).toBe(false);
      const lookups = execute.mock.calls.filter(([, args]) => args[2] === 'ps');
      expect(lookups).toHaveLength(15);
      expect(lookups[0][2].timeout).toBe(1_000);
      expect(lookups.at(-1)![2].timeout).toBe(200);
      expect(
        lookups.every(([, , options]) => options.killSignal === 'SIGKILL'),
      ).toBe(true);
      expect(removals()).toHaveLength(0);
      expect(migrations()).toHaveLength(0);
    },
  );

  it.each([
    [{ code: 'ETIMEDOUT' }, 'tiempo agotado'],
    [{ code: 'ENOENT' }, 'ejecutable no encontrado'],
    [{ code: 'EACCES' }, 'permiso denegado'],
    [{ status: 125 }, 'salida 125'],
  ] as const)(
    'conserva el diagnóstico de disponibilidad %j',
    async (attributes, detail) => {
      readinessError = Object.assign(new Error('detalle privado'), attributes);
      const result = await startApprovalPostgres().catch(
        (error: Error) => error,
      );
      expect((result as Error).message).toBe(
        `Falló la espera de PostgreSQL (${detail}) [${container}]`,
      );
      expect(removals()).toHaveLength(1);
      expect(migrations()).toHaveLength(0);
    },
  );

  it('despliega solo los bytes de F1-A y vuelve a la cadena canónica al reaplicar', async () => {
    const initial = '20261022034349_init';
    let directory = '';
    inspectDeploy.mockImplementationOnce((config) => {
      directory = dirname(config);
      expect(dirname(directory)).toBe(resolve(tmpdir()));
      const migrationsDir = resolve(directory, 'migrations');
      expect(readdirSync(directory).sort()).toEqual([
        'migrations',
        'prisma.config.mjs',
      ]);
      expect(readdirSync(migrationsDir).sort()).toEqual([
        initial,
        'migration_lock.toml',
      ]);
      expect(readdirSync(resolve(migrationsDir, initial))).toEqual([
        'migration.sql',
      ]);
      for (const file of ['migration_lock.toml', `${initial}/migration.sql`]) {
        const source = readFileSync(
          resolve(databaseDir, 'prisma/migrations', file),
        );
        const copy = readFileSync(resolve(migrationsDir, file));
        expect(copy.equals(source)).toBe(true);
        const sha256 = (bytes: Buffer) =>
          createHash('sha256').update(bytes).digest('hex');
        expect(sha256(copy)).toBe(sha256(source));
      }
      const contents = readFileSync(config, 'utf8');
      expect(contents).toContain(
        JSON.stringify(resolve(databaseDir, 'prisma/schema.prisma')),
      );
      expect(
        contents.includes(password) || contents.includes('postgresql://'),
      ).toBe(false);
    });
    const fixture = await startApprovalPostgresFromF1A();
    expect(existsSync(directory)).toBe(false);
    expect(() => reapplyApprovalMigrations({ ...fixture })).toThrow(
      /no pertenece/,
    );
    reapplyApprovalMigrations(fixture);
    expect(inspectDeploy.mock.calls).toEqual([
      [resolve(directory, 'prisma.config.mjs')],
      ['prisma7.config.ts'],
    ]);
    fixture.stop();
  });

  it.each(['preparación', 'migración', 'destino'])(
    'retira el temporal F1-A al fallar %s',
    async (phase) => {
      if (phase === 'preparación')
        vi.mocked(copyFileSync).mockImplementationOnce(() => {
          throw new Error('detalle privado');
        });
      if (phase === 'migración') failAt = 'migrate';
      if (phase === 'destino') actualDb = 'otra';
      const expected = {
        preparación: /preparación/,
        migración: /migraciones Prisma/,
        destino: /base no corresponde/,
      };
      await expect(startApprovalPostgresFromF1A()).rejects.toThrow(
        expected[phase as keyof typeof expected],
      );
      expect(mkdtempSync).toHaveBeenCalledTimes(1);
      const directory = vi.mocked(mkdtempSync).mock.results[0].value as string;
      expect(existsSync(directory)).toBe(false);
      expect(migrations()).toHaveLength(phase === 'migración' ? 1 : 0);
      expect(removals()).toHaveLength(1);
    },
  );

  it('preserva el error histórico si también falla la limpieza temporal', async () => {
    failAt = 'migrate';
    vi.mocked(rmSync).mockImplementationOnce(() => {
      throw new Error('detalle privado');
    });
    const failure = await startApprovalPostgresFromF1A().catch(
      (error: Error) => error,
    );
    const directory = vi.mocked(mkdtempSync).mock.results[0].value as string;
    try {
      const cause = (failure as Error).cause as AggregateError;
      expect(cause).toBeInstanceOf(AggregateError);
      expect(cause.errors[0].message).toBe(
        'Falló la aplicación de migraciones Prisma',
      );
      expect(cause.errors[1].message).toContain(directory);
      expect((failure as Error).message.includes(password)).toBe(false);
      expect((failure as Error).message).not.toMatch(
        /postgresql:\/\/|detalle privado/,
      );
      expect(removals()).toHaveLength(1);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('conserva el diagnóstico principal y el de limpieza, ambos saneados', async () => {
    failAt = 'migrate';
    cleanupFails = true;
    const failure = await startApprovalPostgres().catch(
      (error: AggregateError) => error,
    );
    expect(failure).toBeInstanceOf(AggregateError);
    const { message, errors } = failure as AggregateError;
    expect(errors.map((error: Error) => error.message)).toEqual([
      'Falló la aplicación de migraciones Prisma',
      'Falló la limpieza del contenedor de pruebas',
    ]);
    expect(message).toContain(container);
    expect(
      message.includes(password) || message.includes('postgresql://'),
    ).toBe(false);
  });
});
