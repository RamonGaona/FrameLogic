import { randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import * as bcrypt from 'bcrypt';
import { expect, it, vi } from 'vitest';
import {
  checkApprovalSchema,
  reapplyApprovalMigrations,
  startApprovalPostgresFromF1A,
} from './support/approval-postgres.fixture.js';

type Database = (typeof import('@framelogic/database'))['prisma'];

function history(db: Database) {
  return db.$queryRaw<
    {
      id: string;
      migration_name: string;
      checksum: string;
      logs: string | null;
      started_at: Date;
      finished_at: Date | null;
      rolled_back_at: Date | null;
      applied_steps_count: number;
    }[]
  >`
    SELECT id, migration_name, checksum, started_at, finished_at, rolled_back_at, applied_steps_count, logs
    FROM "_prisma_migrations" ORDER BY started_at, migration_name`;
}

async function historicalData(db: Database) {
  const users = await db.$queryRaw<
    { id: string; approved: boolean; password: string }[]
  >`
    SELECT id, name, email, password, approved, "createdAt", "updatedAt" FROM "User" ORDER BY id`;
  const projects = await db.$queryRaw<{ id: string; ownerId: string }[]>`
    SELECT id, name, description, "ownerId", "createdAt", "updatedAt" FROM "Project" ORDER BY id`;
  const files = await db.$queryRaw<{ id: string; projectId: string }[]>`
    SELECT id, name, size, "projectId", "createdAt" FROM "File" ORDER BY id`;
  return { users, projects, files };
}

it.skipIf(process.env.APPROVAL_POSTGRES_TEST !== '1')(
  'actualiza F1-A a tokenVersion cero y conserva las filas y el historial al reaplicar',
  async () => {
    const fixture = await startApprovalPostgresFromF1A();
    let db: Database | undefined;
    try {
      vi.stubEnv('DATABASE_URL', fixture.url);
      ({ prisma: db } = await import('@framelogic/database'));
      const [identity] = await db.$queryRaw<
        { name: string }[]
      >`SELECT current_database() AS name`;
      expect(identity.name).toBe(fixture.database);
      const initial = await history(db);
      expect(initial.map((row) => row.migration_name)).toEqual([
        '20261022034349_init',
      ]);
      expect(initial[0].finished_at).toBeInstanceOf(Date);
      expect(initial[0].rolled_back_at).toBeNull();
      expect(initial[0].applied_steps_count).toBeGreaterThan(0);
      const columns = await db.$queryRaw`
        SELECT column_name FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'User' AND column_name = 'tokenVersion'`;
      expect(columns).toEqual([]);

      const hash = await bcrypt.hash(randomBytes(24).toString('hex'), 4);
      for (const id of ['approved', 'pending', 'blocked']) {
        await db.$executeRaw`INSERT INTO "User" (id, name, email, password, approved, "updatedAt")
          VALUES (${id}, ${id}, ${id + '@example.test'}, ${hash}, ${id !== 'pending'}, CURRENT_TIMESTAMP)`;
      }
      expect(
        await db.$executeRaw`UPDATE "User" SET approved = false, "updatedAt" = CURRENT_TIMESTAMP
        WHERE id = ${'blocked'} AND approved = true`,
      ).toBe(1);
      await db.$executeRaw`INSERT INTO "Project" (id, name, description, "ownerId", "updatedAt")
        VALUES (${'project-a'}, ${'Proyecto de prueba'}, ${'F1-A'}, ${'approved'}, CURRENT_TIMESTAMP)`;
      await db.$executeRaw`INSERT INTO "File" (id, name, size, "projectId")
        VALUES (${'file-a'}, ${'prueba.txt'}, ${12}::integer, ${'project-a'})`;
      const before = await historicalData(db);
      expect(before.users.map(({ id, approved }) => [id, approved])).toEqual([
        ['approved', true],
        ['blocked', false],
        ['pending', false],
      ]);
      expect(before.users.every((user) => user.password === hash)).toBe(true);
      expect(before.projects.map((row) => [row.id, row.ownerId])).toEqual([
        ['project-a', 'approved'],
      ]);
      expect(before.files.map((row) => [row.id, row.projectId])).toEqual([
        ['file-a', 'project-a'],
      ]);

      reapplyApprovalMigrations(fixture);
      const applied = await history(db);
      expect(applied.map((row) => row.migration_name)).toEqual([
        '20261022034349_init',
        '20261203000000_add_user_token_version',
      ]);
      expect(isDeepStrictEqual(applied[0], initial[0])).toBe(true);
      expect(applied[1].finished_at).toBeInstanceOf(Date);
      expect(applied[1].rolled_back_at).toBeNull();
      expect(applied[1].applied_steps_count).toBeGreaterThan(0);
      expect(isDeepStrictEqual(await historicalData(db), before)).toBe(true);
      const versions = () =>
        db!.user.findMany({
          select: { id: true, tokenVersion: true },
          orderBy: { id: 'asc' },
        });
      expect(await versions()).toEqual(
        before.users.map(({ id }) => ({ id, tokenVersion: 0 })),
      );
      const created = await db.user.create({
        data: { name: 'Nueva', email: 'new@example.test', password: hash },
        select: { tokenVersion: true },
      });
      expect(created.tokenVersion).toBe(0);
      const afterCreation = await historicalData(db);
      const persistedVersions = await versions();
      reapplyApprovalMigrations(fixture);
      expect(isDeepStrictEqual(await history(db), applied)).toBe(true);
      expect(isDeepStrictEqual(await historicalData(db), afterCreation)).toBe(
        true,
      );
      expect(await versions()).toEqual(persistedVersions);
      checkApprovalSchema(fixture);
    } finally {
      try {
        await db?.$disconnect();
      } finally {
        vi.unstubAllEnvs();
        fixture.stop();
      }
    }
  },
  90_000,
);
