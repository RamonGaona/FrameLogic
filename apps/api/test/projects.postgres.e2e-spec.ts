import { randomBytes } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  approvalOperators,
  startApprovalPostgres,
  waitFor,
} from './support/approval-postgres.fixture.js';

type Database = (typeof import('@framelogic/database'))['prisma'];
type Connection = Pick<Database, '$queryRaw' | 'file'>;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

describe.skipIf(process.env.APPROVAL_POSTGRES_TEST !== '1')(
  'Proyectos con PostgreSQL 16',
  () => {
    const ownerId = 'projects-test-owner';
    const crudOwnerId = 'projects-crud-owner';
    const [operatorId] = approvalOperators;
    const path = '/projects';
    const bearer = { type: 'bearer' } as const;
    const notFound = { message: 'Recurso no encontrado.' };
    const conflict = {
      message: 'No se puede eliminar el proyecto porque contiene archivos.',
    };
    let fixture: Awaited<ReturnType<typeof startApprovalPostgres>> | undefined;
    let prisma: Database;
    let app: INestApplication;
    let http: ReturnType<typeof request>;
    let owner: string;
    let crudOwner: string;
    let operator: string;

    beforeAll(async () => {
      fixture = await startApprovalPostgres();
      vi.stubEnv('DATABASE_URL', fixture.url);
      vi.stubEnv('JWT_SECRET', randomBytes(32).toString('hex'));
      vi.stubEnv('APPROVAL_OPERATOR_IDS', approvalOperators.join(','));
      ({ prisma } = await import('@framelogic/database'));
      const [current] = await prisma.$queryRaw<
        { name: string }[]
      >`SELECT current_database() AS name`;
      if (current?.name !== fixture.database)
        throw new Error('Base desechable incorrecta');
      await prisma.user.createMany({
        data: [ownerId, crudOwnerId, operatorId].map((id) => ({
          id,
          name: id,
          email: id + '@example.test',
          password: 'fixture',
          approved: true,
        })),
      });
      const { AppModule } = await import('../src/app.module.js');
      const module = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = module.createNestApplication({ logger: false });
      await app.listen(0, '127.0.0.1');
      http = request(app.getHttpServer());
      const jwt = module.get(JwtService);
      owner = jwt.sign({ sub: ownerId, tokenVersion: 0 });
      crudOwner = jwt.sign({ sub: crudOwnerId, tokenVersion: 0 });
      operator = jwt.sign({ sub: operatorId, tokenVersion: 0 });
    }, 60_000);

    afterAll(async () => {
      try {
        await app?.close();
      } finally {
        try {
          await prisma?.$disconnect();
        } finally {
          vi.unstubAllEnvs();
          fixture?.stop();
        }
      }
    });

    const remove = (id: string, token = owner) =>
      http.delete(path + '/' + id).auth(token, bearer);
    const newProject = (name: string) =>
      prisma.project.create({ data: { name, ownerId } });
    const fileData = (id: string, projectId: string) => ({
      id,
      projectId,
      name: 'fixture.ifc',
      size: 0,
    });

    it('persiste el CRUD productivo y excluye las filas ajenas del listado', async () => {
      const foreign = await prisma.project.create({
        data: { name: 'Ajeno', ownerId: operatorId },
      });
      const created = await http
        .post(path)
        .auth(crudOwner, bearer)
        .send({ name: ' Proyecto ', description: ' Inicial ' })
        .expect(201);
      const { id } = created.body;
      const url = path + '/' + id;
      const createdProject = await prisma.project.findUniqueOrThrow({
        where: { id },
      });
      expect(createdProject.ownerId).toBe(crudOwnerId);
      const expected = {
        id,
        name: 'Proyecto',
        description: 'Inicial',
        createdAt: createdProject.createdAt.toISOString(),
      };
      expect(created.body).toEqual(expected);
      await http.get(path).auth(crudOwner, bearer).expect(200, [expected]);
      await http.get(url).auth(crudOwner, bearer).expect(200, expected);
      const changed = await http
        .patch(url)
        .auth(crudOwner, bearer)
        .send({ name: ' Editado ' })
        .expect(200);
      const updatedProject = await prisma.project.findUniqueOrThrow({
        where: { id },
      });
      expect(updatedProject).toMatchObject({
        name: 'Editado',
        description: 'Inicial',
        createdAt: createdProject.createdAt,
      });
      expect(changed.body).toEqual({
        ...expected,
        name: 'Editado',
        createdAt: updatedProject.createdAt.toISOString(),
        updatedAt: updatedProject.updatedAt.toISOString(),
      });
      await http
        .patch(url)
        .auth(crudOwner, bearer)
        .send({ description: '' })
        .expect(200);
      expect(
        (await prisma.project.findUniqueOrThrow({ where: { id } })).description,
      ).toBe('');
      await http
        .patch(url)
        .auth(crudOwner, bearer)
        .send({ description: null })
        .expect(200);
      expect(
        (await prisma.project.findUniqueOrThrow({ where: { id } })).description,
      ).toBeNull();
      await remove(id, crudOwner).expect(200, { success: true });
      await http.get(url).auth(crudOwner, bearer).expect(404, notFound);
      expect(await prisma.project.findUnique({ where: { id } })).toBeNull();
      expect(
        await prisma.project.findUnique({ where: { id: foreign.id } }),
      ).toEqual(foreign);
    });

    it('mantiene el 404 para un proyecto ajeno con archivos y verifica la FK real', async () => {
      const project = await newProject('Con archivo');
      const data = fileData('restricted-file', project.id);
      await prisma.file.create({ data });
      const url = path + '/' + project.id;
      await http.get(url).auth(operator, bearer).expect(404, notFound);
      await http
        .patch(url)
        .auth(operator, bearer)
        .send({ name: 'Cambio ajeno' })
        .expect(404, notFound);
      await remove(project.id, operator).expect(404, notFound);
      await remove('inexistente', operator).expect(404, notFound);
      await expect(
        prisma.project.deleteMany({ where: { id: project.id, ownerId } }),
      ).rejects.toMatchObject({
        name: 'PrismaClientKnownRequestError',
        code: 'P2003',
        meta: {
          modelName: 'Project',
          driverAdapterError: {
            cause: {
              originalCode: '23503',
              kind: 'ForeignKeyConstraintViolation',
              constraint: { index: 'File_projectId_fkey' },
            },
          },
        },
      });
      await remove(project.id).expect(409, conflict);
      expect(
        await prisma.project.findUnique({ where: { id: project.id } }),
      ).toEqual(project);
      expect(
        await prisma.file.findUnique({ where: { id: data.id } }),
      ).toMatchObject(data);
    });

    const invalidText = ['A\u0000B', '\uD800inicio', 'fin\uDC00'];

    it('rechaza POST con texto no representable sin crear filas', async () => {
      const before = await prisma.project.count();
      for (const field of ['name', 'description'] as const) {
        for (const value of invalidText) {
          await http
            .post(path)
            .auth(owner, bearer)
            .send({ name: 'Proyecto rechazado', [field]: value })
            .expect(400, {
              message: 'La solicitud de proyectos no es válida.',
            });
          expect(await prisma.project.count()).toBe(before);
        }
      }
    });

    it('rechaza PATCH con texto no representable sin cambiar la fila ni updatedAt', async () => {
      const project = await prisma.project.create({
        data: {
          name: 'Proyecto original',
          description: 'Descripción original',
          ownerId,
          updatedAt: new Date('2026-01-01T00:00:00.000Z'),
        },
      });
      const where = { id: project.id };
      for (const field of ['name', 'description'] as const) {
        for (const value of invalidText) {
          await http
            .patch(path + '/' + project.id)
            .auth(owner, bearer)
            .send({
              name: 'Nombre cambiado',
              description: 'Descripción cambiada',
              [field]: value,
            })
            .expect(400, {
              message: 'La solicitud de proyectos no es válida.',
            });
          expect(await prisma.project.findUniqueOrThrow({ where })).toEqual(
            project,
          );
        }
      }
    });

    it('persiste Unicode válido fielmente en POST y PATCH después de trim', async () => {
      const original = { name: 'Diseño 🚀', description: 'Cañón, á y e\u0301' };
      const created = await http
        .post(path)
        .auth(owner, bearer)
        .send({
          name: ' ' + original.name + ' ',
          description: '\t' + original.description + '\n',
        })
        .expect(201);
      const where = { id: created.body.id };
      const row = await prisma.project.findUniqueOrThrow({ where });
      expect(row).toMatchObject({ ...original, ownerId });
      expect(created.body).toEqual({
        id: row.id,
        ...original,
        createdAt: row.createdAt.toISOString(),
      });

      const edited = { name: 'Órbita 🌍', description: 'Año y \uD800\uDC00' };
      const changed = await http
        .patch(path + '/' + row.id)
        .auth(owner, bearer)
        .send({
          name: ' ' + edited.name + ' ',
          description: '\t' + edited.description + '\n',
        })
        .expect(200);
      const updated = await prisma.project.findUniqueOrThrow({ where });
      expect(updated).toMatchObject({
        ...edited,
        ownerId,
        createdAt: row.createdAt,
      });
      expect(changed.body).toEqual({
        id: updated.id,
        ...edited,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      });
    });

    async function backendPid(connection: Connection): Promise<number> {
      const [row] = await connection.$queryRaw<
        { pid: number }[]
      >`SELECT pg_backend_pid() AS pid`;
      return row.pid;
    }

    function holdTransaction(action: (tx: Connection) => Promise<unknown>) {
      const ready = deferred<number>();
      const release = deferred<void>();
      const finished = prisma.$transaction(
        async (tx) => {
          const pid = await backendPid(tx);
          await action(tx);
          ready.resolve(pid);
          await release.promise;
        },
        { timeout: 20_000 },
      );
      void finished.catch(ready.reject);

      return {
        ready: ready.promise,
        async commit() {
          release.resolve(undefined);
          await finished;
        },
      };
    }

    async function waitForDelete(blocker: number): Promise<number> {
      let deletePid: number | undefined;
      await waitFor(
        async () => {
          const [row] = await prisma.$queryRaw<{ pid: number }[]>`
          SELECT pid FROM pg_stat_activity
          WHERE datname = current_database()
            AND query LIKE 'DELETE FROM %'
            AND ${blocker}::integer = ANY(pg_blocking_pids(pid))
        `;
          deletePid = row?.pid;
          return deletePid !== undefined;
        },
        5_000,
        'DELETE no quedó esperando el bloqueo de la transacción',
      );
      if (deletePid === undefined)
        throw new Error('Backend de DELETE no identificado');
      return deletePid;
    }

    it('si la inserción confirma primero, el DELETE concurrente devuelve 409 y conserva ambas filas', async () => {
      const project = await newProject('Primero el archivo');
      const data = fileData('first-file', project.id);
      const holding = holdTransaction((tx) => tx.file.create({ data }));
      const deleting = holding.ready.then(() => remove(project.id));
      void deleting.catch(() => {});
      try {
        await waitForDelete(await holding.ready);
      } finally {
        try {
          await holding.commit();
        } finally {
          await deleting;
        }
      }
      const response = await deleting;
      expect(response.status).toBe(409);
      expect(response.body).toEqual(conflict);
      expect(
        await prisma.project.findUnique({ where: { id: project.id } }),
      ).toEqual(project);
      expect(
        await prisma.file.findUnique({ where: { id: data.id } }),
      ).toMatchObject(data);
    }, 25_000);

    it('si el DELETE confirma primero, la inserción concurrente falla por la FK', async () => {
      const project = await newProject('Primero el borrado');
      const data = fileData('losing-file', project.id);
      const holding = holdTransaction(
        (tx) => tx.$queryRaw`
        SELECT id FROM "Project" WHERE id = ${project.id} FOR UPDATE
      `,
      );
      const deleting = holding.ready.then(() => remove(project.id));
      void deleting.catch(() => {});
      let inserting: Promise<unknown> | undefined;
      try {
        const deletePid = await waitForDelete(await holding.ready);
        const connected = deferred<number>();
        inserting = prisma.$transaction(
          async (tx) => {
            connected.resolve(await backendPid(tx));
            return tx.file.create({ data });
          },
          { timeout: 15_000 },
        );
        void inserting.catch(connected.reject);
        const insertPid = await connected.promise;
        await waitFor(
          async () => {
            const [row] = await prisma.$queryRaw<{ waiting: boolean }[]>`
              SELECT ${deletePid}::integer = ANY(pg_blocking_pids(${insertPid}::integer)) AS waiting
            `;
            return row.waiting;
          },
          5_000,
          'La inserción no quedó detrás del DELETE',
        );
      } finally {
        try {
          await holding.commit();
        } finally {
          await Promise.allSettled([deleting, inserting]);
        }
      }
      await expect(inserting).rejects.toMatchObject({
        code: 'P2003',
        meta: {
          driverAdapterError: {
            cause: { constraint: { index: 'File_projectId_fkey' } },
          },
        },
      });
      const response = await deleting;
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ success: true });
      expect(
        await prisma.project.findUnique({ where: { id: project.id } }),
      ).toBeNull();
      expect(
        await prisma.file.findUnique({ where: { id: data.id } }),
      ).toBeNull();
    }, 25_000);
  },
);
