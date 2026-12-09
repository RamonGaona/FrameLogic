import { randomBytes } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import * as bcrypt from 'bcrypt';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import {
  createAccountResponseSchema,
  loginResponseSchema,
  setUserApprovalResponseSchema,
} from '@framelogic/contracts';
import request from 'supertest';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  approvalOperators as operators,
  operatorEmail,
  reapplyApprovalMigrations,
  seedApprovalOperators,
  startApprovalPostgres,
  waitFor,
} from './support/approval-postgres.fixture.js';

// Activar con APPROVAL_POSTGRES_TEST=1. Cada ejecución crea su propio PostgreSQL.
describe.skipIf(process.env.APPROVAL_POSTGRES_TEST !== '1')(
  'Aprobación con PostgreSQL',
  () => {
    const path = '/internal/users/approval';
    const password = randomBytes(16).toString('hex');
    let app: INestApplication | undefined;
    let prisma: (typeof import('@framelogic/database'))['prisma'] | undefined;
    let http: ReturnType<typeof request>;
    let jwt: JwtService;
    let fixture: Awaited<ReturnType<typeof startApprovalPostgres>> | undefined;

    const login = (email: string) =>
      http.post('/auth/login').send({ email, password });
    const approval = (token: string, id: string, approved: boolean) =>
      http.patch(path).auth(token, { type: 'bearer' }).send({ id, approved });

    beforeAll(async () => {
      fixture = await startApprovalPostgres();
      vi.stubEnv('DATABASE_URL', fixture.url);
      vi.stubEnv('JWT_SECRET', randomBytes(32).toString('hex'));
      vi.stubEnv('APPROVAL_OPERATOR_IDS', operators.join(','));
      ({ prisma } = await import('@framelogic/database'));
      await seedApprovalOperators(prisma, fixture.database, password);
      // Verificar el valor inicial antes de que los casos de revocación lo cambien.
      const versions = await prisma.user.findMany({
        select: { tokenVersion: true },
      });
      expect(versions.map((user) => user.tokenVersion)).toEqual(
        operators.map(() => 0),
      );
      const { AppModule } = await import('../src/app.module.js');
      const module = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      jwt = module.get(JwtService);
      app = module.createNestApplication({ logger: false });
      await app.listen(0, '127.0.0.1');
      http = request(app.getHttpServer());
    }, 60_000);

    beforeEach(async () => {
      await prisma!.user.updateMany({
        where: { id: { in: [...operators] } },
        data: { approved: true },
      });
    });

    afterAll(async () => {
      try {
        await app?.close();
        await prisma?.$disconnect();
      } finally {
        vi.unstubAllEnvs();
        fixture?.stop();
      }
    }, 30_000);

    it('aplica la cadena versionada y conserva historial y datos al repetir migrate deploy', async () => {
      const directory = new URL(
        '../../../packages/database/prisma/migrations/',
        import.meta.url,
      );
      const expected = readdirSync(directory, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort();
      expect(expected).toEqual([
        '20261022034349_init',
        '20261203000000_add_user_token_version',
      ]);
      const history = () => prisma!.$queryRaw<
        {
          id: string;
          migration_name: string;
          checksum: string;
          started_at: Date;
          logs: string | null;
          finished_at: Date | null;
          rolled_back_at: Date | null;
          applied_steps_count: number;
        }[]
      >`
        SELECT id, migration_name, checksum, started_at, finished_at, rolled_back_at, applied_steps_count, logs
        FROM "_prisma_migrations" ORDER BY started_at, migration_name
      `;
      const users = () =>
        prisma!.user.findMany({
          orderBy: { id: 'asc' },
          include: { projects: { include: { files: true } } },
        });
      const before = await history();
      expect(before.map((row) => row.migration_name)).toEqual(expected);
      for (const row of before) {
        expect(row.finished_at).toBeInstanceOf(Date);
        expect(row.rolled_back_at).toBeNull();
        expect(row.applied_steps_count).toBeGreaterThan(0);
      }
      const columns = await prisma!.$queryRaw`
        SELECT data_type, is_nullable, column_default FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'User' AND column_name = 'tokenVersion'`;
      expect(columns).toEqual([
        { data_type: 'integer', is_nullable: 'NO', column_default: '0' },
      ]);
      const project = await prisma!.project.create({
        data: {
          name: 'Proyecto de instalación limpia',
          ownerId: operators[0],
          files: { create: { name: 'prueba.txt', size: 12 } },
        },
        include: { files: true },
      });
      const seeded = await users();
      expect(seeded.map((user) => user.id)).toEqual(
        expect.arrayContaining([...operators]),
      );
      const owner = seeded.find((user) => user.id === operators[0]);
      expect(owner?.projects).toEqual([project]);
      expect(project.files).toHaveLength(1);
      expect(project.files[0].projectId).toBe(project.id);
      reapplyApprovalMigrations(fixture!);
      expect(isDeepStrictEqual(await history(), before)).toBe(true);
      // Comparar también los hashes sin incluir los registros en el diagnóstico.
      expect(isDeepStrictEqual(await users(), seeded)).toBe(true);
    }, 60_000);

    it('registra, aprueba y bloquea por HTTP sin cambiar la contraseña guardada', async () => {
      const email = 'new-account@example.test';
      const name = 'Cuenta de prueba';
      const { body: registerBody } = await http
        .post('/auth/register')
        .send({ name, email, password })
        .expect(201);
      const registered = verifyBody(createAccountResponseSchema, registerBody, [
        'id',
        'name',
        'email',
        'approved',
        'createdAt',
      ]);
      expect(registered).toMatchObject({ name, email, approved: false });
      const { id } = registered;
      const before = await prisma!.user.findUniqueOrThrow({ where: { id } });
      expect(before.tokenVersion).toBe(0);
      const [first, second, third] = await Promise.all(
        operators.map(async (operatorId) => {
          const { body } = await login(operatorEmail(operatorId)).expect(200);
          return (await verifyLogin(body, operatorId)).accessToken;
        }),
      );

      const denied = { message: 'La cuenta no está aprobada.' };
      await login(email).expect(401, denied);
      await checkApproval(first, true, 0);
      const { body: loginBody } = await login(email).expect(200);
      const session = await verifyLogin(loginBody, id);
      expect(session.user).toEqual({ id, name, email, approved: true });
      await approval(session.accessToken, id, true).expect(403, {
        message: 'No tiene permiso para administrar cuentas.',
      });
      await checkApproval(second, false, 1);
      await login(email).expect(401, denied);

      await checkApproval(third, true, 1);
      await checkApproval(third, false, 2);

      const after = await prisma!.user.findUniqueOrThrow({ where: { id } });
      expect(after.approved).toBe(false);
      expect(after.name).toBe(before.name);
      expect(after.email).toBe(before.email);
      expect(after.password === before.password).toBe(true);

      async function checkApproval(
        token: string,
        approved: boolean,
        version: number,
      ) {
        const { body } = await approval(token, id, approved).expect(200);
        const result = verifyBody(setUserApprovalResponseSchema, body, [
          'id',
          'name',
          'email',
          'approved',
          'updatedAt',
        ]);
        expect(result).toMatchObject({ id, name, email, approved });
        const stored = await prisma!.user.findUniqueOrThrow({
          where: { id },
          select: { approved: true, tokenVersion: true },
        });
        expect(stored.approved).toBe(approved);
        expect(stored.tokenVersion).toBe(version);
      }

      async function verifyLogin(body: unknown, subject: string) {
        const session = verifyBody(loginResponseSchema, body, [
          'accessToken',
          'user',
        ]);
        expect(Object.keys((body as typeof session).user).sort()).toEqual([
          'approved',
          'email',
          'id',
          'name',
        ]);
        expect(session.user.id).toBe(subject);
        const claims = await jwt.verifyAsync<{
          sub: string;
          iat: number;
          exp: number;
        }>(session.accessToken, { algorithms: ['HS256'] });
        expect(Object.keys(claims).sort()).toEqual([
          'exp',
          'iat',
          'sub',
          'tokenVersion',
        ]);
        expect(claims.sub).toBe(subject);
        expect(claims.exp - claims.iat).toBe(86_400);
        return session;
      }
    });

    it('preserva un operador activo ante bloqueos cruzados concurrentes', async () => {
      const [first, second, third] = operators;
      const states = () =>
        prisma!.user.findMany({
          where: { id: { in: [...operators] } },
          orderBy: { id: 'asc' },
          select: { id: true, approved: true, tokenVersion: true },
        });
      const previous = await states();
      const [firstLogin, secondLogin] = await Promise.all([
        login(operatorEmail(first)).expect(200),
        login(operatorEmail(second)).expect(200),
      ]);
      const firstToken: string = firstLogin.body.accessToken;
      const secondToken: string = secondLogin.body.accessToken;
      await approval(firstToken, third, false).expect(200);

      let attempts: Promise<number[]> | undefined;
      try {
        await prisma!.$transaction(async (tx) => {
          // SHARE permite ambas lecturas y detiene las escrituras hasta el commit.
          await tx.$executeRaw`LOCK TABLE "User" IN SHARE MODE`;
          attempts = Promise.all([
            approval(firstToken, second, false).then(({ status }) => status),
            approval(secondToken, first, false).then(({ status }) => status),
          ]);
          await waitFor(
            async () => {
              const [locks] = await tx.$queryRaw<{ waiting: number }[]>`
            SELECT count(*)::int AS waiting
            FROM pg_locks
            WHERE relation = '"User"'::regclass AND mode = 'RowExclusiveLock' AND NOT granted
          `;
              return locks.waiting === 2;
            },
            3_000,
            'Las dos transacciones de aprobación no coincidieron',
          );
        });
      } finally {
        if (attempts)
          expect((await attempts).sort((a, b) => a - b)).toEqual([200, 403]);
      }

      const active = await prisma!.user.findMany({
        where: { id: { in: [...operators] }, approved: true },
        select: { id: true },
      });
      expect(active).toHaveLength(1);
      for (const [i, state] of (await states()).entries()) {
        expect(state.tokenVersion).toBe(
          previous[i].tokenVersion + (state.approved ? 0 : 1),
        );
      }
      const survivor = active[0].id;
      await approval(
        survivor === first ? secondToken : firstToken,
        survivor,
        false,
      ).expect(403);
    }, 15_000);

    it('revoca todas las sesiones durante dos ciclos y serializa dos bloqueos del mismo operador', async () => {
      const [actor, target] = operators;
      const loginAs = async (id: string) =>
        (await login(operatorEmail(id)).expect(200)).body.accessToken as string;
      const admin = await loginAs(actor);
      const first = await loginAs(target);
      const issued = (await jwt.verifyAsync<{ iat: number }>(first)).iat;
      await waitFor(
        () => Math.floor(Date.now() / 1000) > issued,
        2_000,
        'No avanzó el reloj de emisión',
      );
      const second = await loginAs(target);
      expect(first !== second).toBe(true);
      const state = () =>
        prisma!.user.findUniqueOrThrow({
          where: { id: target },
          select: { approved: true, tokenVersion: true, updatedAt: true },
        });
      const initial = await state();
      const use = (token: string) => approval(token, target, true);
      await use(first).expect(200);
      await use(second).expect(200);
      expect(await state()).toEqual(initial);
      const sessions = [first, second];
      for (const increment of [1, 2]) {
        const responses = await Promise.all([
          approval(admin, target, false),
          approval(admin, target, false),
        ]);
        expect(responses.map((r) => r.status)).toEqual([200, 200]);
        expect(responses[0].body.updatedAt).toBe(responses[1].body.updatedAt);
        const blocked = await state();
        expect(blocked).toMatchObject({
          approved: false,
          tokenVersion: initial.tokenVersion + increment,
        });
        await approval(admin, target, false).expect(200);
        expect(await state()).toEqual(blocked);
        for (const token of sessions) await use(token).expect(403);
        await approval(admin, target, true).expect(200);
        const restored = await state();
        expect(restored).toMatchObject({
          approved: true,
          tokenVersion: blocked.tokenVersion,
        });
        for (const token of sessions) await use(token).expect(401);
        const fresh = await loginAs(target);
        await use(fresh).expect(200);
        expect(await state()).toEqual(restored);
        sessions.push(fresh);
      }
    }, 20_000);

    it('bloquea desde la versión máxima ordinaria y conserva el estado terminal ante reintentos', async () => {
      const admin = (await login(operatorEmail(operators[0])).expect(200)).body
        .accessToken;
      const { id } = await prisma!.user.create({
        data: {
          name: 'Límite',
          email: 'limite@example.test',
          approved: true,
          tokenVersion: 2_147_483_646,
          password: await bcrypt.hash(password, 4),
        },
        select: { id: true },
      });
      await login('limite@example.test').expect(200);
      const state = () =>
        prisma!.user.findUniqueOrThrow({
          where: { id },
          select: { approved: true, tokenVersion: true, updatedAt: true },
        });
      await approval(admin, id, false).expect(200);
      const terminal = await state();
      expect(terminal).toMatchObject({
        approved: false,
        tokenVersion: 2_147_483_647,
      });
      await login('limite@example.test').expect(401);
      await approval(admin, id, false).expect(200);
      await approval(admin, id, true).expect(409);
      expect(await state()).toEqual(terminal);
    });
  },
);

function verifyBody<T>(
  schema: {
    safeParse(input: unknown): { success: true; data: T } | { success: false };
  },
  body: unknown,
  keys: string[],
): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new Error('La respuesta HTTP incumple su contrato Zod.');
  }
  expect(Object.keys(body as object).sort()).toEqual(keys.sort());
  return parsed.data;
}
