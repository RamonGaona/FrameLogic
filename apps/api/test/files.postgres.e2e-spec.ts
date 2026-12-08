import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  approvalOperators,
  operatorEmail,
  seedApprovalOperators,
  startApprovalPostgres,
} from './support/approval-postgres.fixture.js';
import type { FilesService } from '../src/files/files.service.js';
import type { PrivateFileStore } from '../src/files/private-file-store.js';

describe.skipIf(process.env.APPROVAL_POSTGRES_TEST !== '1')(
  'Archivos HTTP con PostgreSQL y disco privados',
  () => {
    let fixture: Awaited<ReturnType<typeof startApprovalPostgres>> | undefined;
    let db: (typeof import('@framelogic/database'))['prisma'] | undefined;
    let app: INestApplication | undefined;
    let http: ReturnType<typeof request>;
    let service: FilesService;
    let store: PrivateFileStore;
    let root: string;
    let owner: string, other: string;
    const [ownerId, otherId] = approvalOperators;
    const projectId = 'test-files';
    const url = '/projects/' + projectId + '/files';
    const bytes = Buffer.from([0, 255, 3, 128, 1]);
    const missing = { message: 'Recurso no encontrado.' };
    const upload = (token = owner) =>
      http.post(url).auth(token, { type: 'bearer' });
    const get = (path: string, token = owner) =>
      http.get(path).auth(token, { type: 'bearer' });
    const del = (id: string, token = owner) =>
      http.delete('/files/' + id).auth(token, { type: 'bearer' });
    const physical = (id: string) =>
      join(root, 'projects', projectId, 'files', id);

    beforeAll(async () => {
      fixture = await startApprovalPostgres();
      root = await mkdtemp(join(tmpdir(), 'framelogic-files-'));
      vi.stubEnv('FILES_STORAGE_DIR', root);
      vi.stubEnv('FILES_MAX_BYTES', '4096');
      vi.stubEnv('DATABASE_URL', fixture.url);
      vi.stubEnv('JWT_SECRET', randomBytes(32).toString('hex'));
      vi.stubEnv('APPROVAL_OPERATOR_IDS', approvalOperators.join(','));
      const password = randomBytes(24).toString('hex');
      ({ prisma: db } = await import('@framelogic/database'));
      await seedApprovalOperators(db, fixture.database, password);
      await db.project.create({
        data: { id: projectId, ownerId, name: 'Pruebas' },
      });
      const { AppModule } = await import('../src/app.module.js');
      const module = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      service = module.get(
        (await import('../src/files/files.service.js')).FilesService,
      );
      store = module.get(
        (await import('../src/files/private-file-store.js')).PrivateFileStore,
      );
      app = module.createNestApplication({ logger: false });
      await app.listen(0, '127.0.0.1');
      http = request(app.getHttpServer());
      const token = async (id: string) =>
        (
          await http
            .post('/auth/login')
            .send({ email: operatorEmail(id), password })
            .expect(200)
        ).body.accessToken as string;
      owner = await token(ownerId);
      other = await token(otherId);
    }, 90_000);

    afterAll(async () => {
      try {
        await app?.close();
      } finally {
        try {
          await db?.$disconnect();
        } finally {
          vi.unstubAllEnvs();
          fixture?.stop();
          if (root) await rm(root, { recursive: true, force: true });
        }
      }
    });

    it('sube, lista, descarga y elimina conservando bytes y Unicode', async () => {
      const name = 'Memoria 🏗️.pdf';
      const { body } = await upload().attach('file', bytes, name).expect(201);
      expect(body).toEqual({
        id: expect.any(String),
        name,
        size: bytes.length,
        projectId,
        createdAt: expect.any(String),
      });
      expect(await readFile(physical(body.id))).toEqual(bytes);
      const { projectId: _projectId, ...item } = body;
      expect((await get(url).expect(200)).body).toContainEqual(item);
      const downloaded = await get('/files/' + body.id)
        .expect(200)
        .expect('Content-Type', 'application/octet-stream');
      expect(downloaded.body).toEqual(bytes);
      expect(downloaded.headers['content-disposition']).toContain(
        encodeURIComponent(name),
      );
      await del(body.id).expect(200, { success: true });
      await expect(readFile(physical(body.id))).rejects.toMatchObject({
        code: 'ENOENT',
      });
      await get('/files/' + body.id).expect(404, missing);
    });

    it('usa el nombre opcional y permite archivos vacíos', async () => {
      const { body } = await upload()
        .field('name', '  diseño 👷  ')
        .attach('file', Buffer.alloc(0), 'original')
        .expect(201);
      expect(body.name).toBe('diseño 👷');
      expect(body.size).toBe(0);
      await del(body.id).expect(200);
    });

    it('exige autenticación y aísla archivos incluso entre operadores', async () => {
      await http.get(url).expect(401);
      await http.post(url).attach('file', bytes, 'x').expect(401);
      const { body } = await upload()
        .attach('file', bytes, 'archivo')
        .expect(201);
      await upload(other).attach('file', bytes, 'otro').expect(404, missing);
      await http
        .post('/projects/ausente/files')
        .auth(owner, { type: 'bearer' })
        .attach('file', bytes, 'otro')
        .expect(404, missing);
      await get(url, other).expect(404, missing);
      await get('/projects/ausente/files').expect(404, missing);
      await get('/files/' + body.id, other).expect(404, missing);
      await get('/files/ausente').expect(404, missing);
      await del(body.id, other).expect(404, missing);
      await del('ausente').expect(404, missing);
      expect(await readFile(physical(body.id))).toEqual(bytes);
      await del(body.id).expect(200);
    });

    it('rechaza campos fuera del contrato, nombre inválido y binario ausente', async () => {
      for (const field of ['ownerId', 'projectId']) {
        await upload()
          .field(field, projectId)
          .attach('file', bytes, 'x')
          .expect(400);
      }
      await upload()
        .field('name', 'x\0y')
        .attach('file', bytes, 'x')
        .expect(400);
      await upload().field('name', '  ').attach('file', bytes, 'x').expect(400);
      await upload().field('name', 'x').expect(400);
      await upload().attach('otro', bytes, 'x').expect(400);
      await upload().attach('file', Buffer.alloc(4097), 'x').expect(413);
    });

    it('no crea metadatos si falla el disco', async () => {
      const before = await db!.file.count();
      const spy = vi
        .spyOn(store, 'save')
        .mockRejectedValueOnce(new Error('detalle privado'));
      try {
        await upload().attach('file', bytes, 'x').expect(503, {
          message: 'El servicio de archivos no está disponible.',
        });
      } finally {
        spy.mockRestore();
      }
      expect(await db!.file.count()).toBe(before);
    });

    it('compensa si se borra el proyecto entre guardar el binario y confirmar la fila', async () => {
      const project = await db!.project.create({
        data: { ownerId, name: 'Carrera' },
      });
      let diskPath = '';
      const save = store.save.bind(store);
      const spy = vi
        .spyOn(store, 'save')
        .mockImplementationOnce(async (key, buffer) => {
          await save(key, buffer);
          diskPath = join(root, 'projects', project.id, 'files', key.id);
          await db!.project.delete({ where: { id: project.id } });
        });
      try {
        await http
          .post('/projects/' + project.id + '/files')
          .auth(owner, { type: 'bearer' })
          .attach('file', bytes, 'x')
          .expect(404, missing);
      } finally {
        spy.mockRestore();
      }
      expect(diskPath).not.toBe('');
      await expect(readFile(diskPath)).rejects.toMatchObject({
        code: 'ENOENT',
      });
      expect(await db!.file.count({ where: { projectId: project.id } })).toBe(
        0,
      );
    });

    it('recupera un COMMIT confirmado aunque se pierda su respuesta', async () => {
      const client = db!;
      const transact = client.$transaction.bind(client);
      const spy = vi
        .spyOn(client, '$transaction')
        .mockImplementationOnce(async (fn) => {
          await transact(fn);
          throw new Error('Resultado de COMMIT incierto');
        });
      try {
        const { body } = await upload()
          .attach('file', bytes, 'confirmado')
          .expect(201);
        expect(await readFile(physical(body.id))).toEqual(bytes);
        expect(
          await client.file.count({ where: { projectId, name: 'confirmado' } }),
        ).toBe(1);
        await del(body.id).expect(200);
      } finally {
        spy.mockRestore();
      }
    });

    it('conserva el binario si no puede verificar un COMMIT incierto', async () => {
      const client = db!;
      const transact = client.$transaction.bind(client);
      const spy = vi
        .spyOn(client, '$transaction')
        .mockImplementationOnce(async (fn) => {
          await transact(fn);
          throw new Error('Resultado de COMMIT incierto');
        })
        .mockRejectedValueOnce(new Error('Sin conexión'));
      try {
        await upload().attach('file', bytes, 'incierto').expect(503);
        const row = await client.file.findFirstOrThrow({
          where: { projectId, name: 'incierto' },
        });
        expect(await readFile(physical(row.id))).toEqual(bytes);
        await del(row.id).expect(200);
      } finally {
        spy.mockRestore();
      }
    });

    it('repara el disco si falla la limpieza posterior al borrado', async () => {
      const { body } = await upload()
        .attach('file', bytes, 'pendiente')
        .expect(201);
      const spy = vi
        .spyOn(store, 'delete')
        .mockRejectedValueOnce(new Error('Fallo de disco'));
      try {
        await del(body.id).expect(503);
      } finally {
        spy.mockRestore();
      }
      await get('/files/' + body.id).expect(404, missing);
      expect(await readFile(physical(body.id))).toEqual(bytes);
      expect(await service.reconcile()).toEqual({ removed: 1, missing: 0 });
      await expect(readFile(physical(body.id))).rejects.toMatchObject({
        code: 'ENOENT',
      });
    });

    it('mantiene el formato de error en el parser HTTP previo al controlador', async () => {
      await upload()
        .set('Content-Type', 'application/json')
        .send('{')
        .expect(400, {
          message: 'La solicitud de archivos no es válida.',
        });
      const unmatched = await http
        .patch(url)
        .set('Content-Type', 'application/json')
        .send('{')
        .expect(400);
      expect(unmatched.body).not.toEqual({
        message: 'La solicitud de archivos no es válida.',
      });
    });

    it('acepta el límite exacto y mantiene el nombre visible separado de la clave', async () => {
      const { body } = await upload()
        .field('name', 'planos/sección.pdf')
        .attach('file', Buffer.alloc(4096), 'x')
        .expect(201);
      expect(body.name).toBe('planos/sección.pdf');
      expect((await readFile(physical(body.id))).length).toBe(4096);
      await del(body.id).expect(200);
    });

    it('no retira una subida en curso durante una reconciliación paralela', async () => {
      const client = db!;
      let signalSaved!: () => void, resume!: () => void;
      const saved = new Promise<void>((resolve) => {
        signalSaved = resolve;
      });
      const release = new Promise<void>((resolve) => {
        resume = resolve;
      });
      const save = store.save.bind(store);
      const spy = vi
        .spyOn(store, 'save')
        .mockImplementationOnce(async (key, buffer) => {
          await save(key, buffer);
          signalSaved();
          await release;
        });
      const posting = upload()
        .attach('file', bytes, 'simultáneo')
        .expect(201)
        .then((r) => r.body);
      let scan: ReturnType<FilesService['reconcile']> | undefined;
      try {
        await Promise.race([saved, posting]);
        scan = service.reconcile();
        await expect
          .poll(
            async () => {
              const [state] = await client.$queryRaw<
                { waiting: boolean }[]
              >`SELECT EXISTS (
          SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND NOT granted
        ) AS waiting`;
              return state.waiting;
            },
            { timeout: 2500 },
          )
          .toBe(true);
      } finally {
        resume();
        spy.mockRestore();
        await Promise.all([posting, scan]);
      }
      const item = await posting;
      expect(await readFile(physical(item.id))).toEqual(bytes);
      await del(item.id).expect(200);
    });

    it('reconcilia huérfanos y reporta filas sin binario', async () => {
      const orphan = randomUUID();
      await mkdir(join(root, 'projects', projectId, 'files'), {
        recursive: true,
      });
      await writeFile(physical(orphan), bytes);
      const row = await db!.file.create({
        data: { id: randomUUID(), projectId, name: 'faltante', size: 5 },
      });
      try {
        expect(await service.reconcile()).toEqual({ removed: 1, missing: 1 });
        await expect(readFile(physical(orphan))).rejects.toMatchObject({
          code: 'ENOENT',
        });
        await get('/files/' + row.id).expect(503);
      } finally {
        await db!.file.delete({ where: { id: row.id } });
      }
    });
  },
);
