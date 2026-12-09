import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { request as httpRequest } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
  lstat,
} from 'node:fs/promises';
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
  waitFor,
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
      const id = randomUUID();
      vi.stubEnv('FILES_VOLUME_ID', id);
      await writeFile(join(root, '.framelogic-volume'), id);
      vi.stubEnv('FILES_MAX_BYTES', String(16 * 1024 * 1024));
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
      await upload()
        .attach('file', Buffer.alloc(16 * 1024 * 1024 + 1), 'x')
        .expect(413);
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
        .attach('file', Buffer.alloc(16 * 1024 * 1024), 'x')
        .expect(201);
      expect(body.name).toBe('planos/sección.pdf');
      expect((await readFile(physical(body.id))).length).toBe(16 * 1024 * 1024);
      await del(body.id).expect(200);
    }, 45_000);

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

    it('preserva filas y binarios con volumen ausente, sin marcador o con otra identidad', async () => {
      const { body } = await upload()
        .attach('file', bytes, 'preservar')
        .expect(201);
      const count = await db!.file.count();
      const replacement = join(root, 'otro-volumen');
      const orphan = join(
        replacement,
        'projects',
        projectId,
        'files',
        randomUUID(),
      );
      vi.stubEnv('FILES_STORAGE_DIR', replacement);
      try {
        for (const state of ['ausente', 'vacío', 'ajeno']) {
          if (state === 'vacío') {
            await mkdir(join(replacement, 'projects', projectId, 'files'), {
              recursive: true,
            });
            await writeFile(orphan, bytes);
          }
          if (state === 'ajeno')
            await writeFile(
              join(replacement, '.framelogic-volume'),
              randomUUID(),
            );
          await upload().attach('file', bytes, 'nueva').expect(503);
          await get(url).expect(503);
          await get('/files/' + body.id).expect(503);
          await del(body.id).expect(503);
          await expect(service.reconcile()).rejects.toMatchObject({
            status: 503,
          });
          await service.onApplicationBootstrap();
          expect(await db!.file.count()).toBe(count);
          if (state === 'ausente')
            await expect(lstat(replacement)).rejects.toMatchObject({
              code: 'ENOENT',
            });
          else expect(await readFile(orphan)).toEqual(bytes);
        }
      } finally {
        vi.stubEnv('FILES_STORAGE_DIR', root);
      }
      expect((await get('/files/' + body.id).expect(200)).body).toEqual(bytes);
      await del(body.id).expect(200);
    });

    it('revierte los metadatos si cambia el volumen durante la eliminación', async () => {
      const { body } = await upload()
        .attach('file', bytes, 'recuperable')
        .expect(201);
      const verify = store.verifyVolume.bind(store);
      const expected = process.env.FILES_VOLUME_ID!;
      const check = vi
        .spyOn(store, 'verifyVolume')
        .mockImplementationOnce(verify)
        .mockImplementationOnce(async () => {
          vi.stubEnv('FILES_VOLUME_ID', randomUUID());
          await verify();
        });
      try {
        await del(body.id).expect(503);
      } finally {
        check.mockRestore();
        vi.stubEnv('FILES_VOLUME_ID', expected);
      }
      expect((await get('/files/' + body.id).expect(200)).body).toEqual(bytes);
      await del(body.id).expect(200);
    });

    it('usa el mismo contrato HTTP con destino absoluto o relativo', async () => {
      const base = await app!.getUrl();
      const target = url + '/?vista=lista';
      const results = [];
      for (const path of [target, base + target]) {
        results.push(
          await new Promise<{ status?: number; body: unknown }>(
            (resolve, reject) => {
              const req = httpRequest(
                base,
                {
                  path,
                  method: 'POST',
                  headers: { 'content-type': 'application/json' },
                },
                (res) => {
                  let text = '';
                  res.setEncoding('utf8').on('data', (chunk) => {
                    text += chunk;
                  });
                  res.on('end', () =>
                    resolve({ status: res.statusCode, body: JSON.parse(text) }),
                  );
                  res.on('error', reject);
                },
              );
              req.on('error', reject);
              req.end('{');
            },
          ),
        );
      }
      expect(results[0]).toEqual({
        status: 400,
        body: { message: 'La solicitud de archivos no es válida.' },
      });
      expect(results[1]).toEqual(results[0]);
    });

    it('confirma una carga de 16 MiB con escritura superior a cinco segundos', async () => {
      const data = Buffer.alloc(16 * 1024 * 1024, 73);
      const save = store.save.bind(store);
      const disk = vi
        .spyOn(store, 'save')
        .mockImplementationOnce(async (key, content) => {
          await delay(5700);
          await save(key, content);
        });
      try {
        const { body } = await upload()
          .attach('file', data, 'piloto.bin')
          .expect(201);
        expect(body.size).toBe(data.length);
        expect((await readFile(physical(body.id))).equals(data)).toBe(true);
        await del(body.id).expect(200);
      } finally {
        disk.mockRestore();
      }
    }, 45000);

    it.each(['subida', 'eliminación'] as const)(
      'si confirma primero la %s, conserva el contrato y los bytes',
      async (first) => {
        const client = db!;
        const project = await http
          .post('/projects')
          .auth(owner, { type: 'bearer' })
          .send({ name: 'Carrera ' + first })
          .expect(201);
        const id: string = project.body.id;
        const path = '/projects/' + id;
        const control = await upload()
          .attach('file', bytes, 'control')
          .expect(201);
        const diskFiles = async () =>
          (await readdir(root, { recursive: true, withFileTypes: true }))
            .filter((entry) => !entry.isDirectory())
            .map((entry) => join(entry.parentPath, entry.name))
            .sort();
        const before = await diskFiles();
        const post = () =>
          http
            .post(path + '/files')
            .auth(owner, { type: 'bearer' })
            .attach('file', bytes, 'carrera')
            .then((res) => res);
        const remove = () =>
          http
            .delete(path)
            .auth(owner, { type: 'bearer' })
            .then((res) => res);
        let posting: ReturnType<typeof post> | undefined;
        let deleting: ReturnType<typeof remove> | undefined;

        async function waitingBehind(blocker: number, verb: string) {
          let pid = 0;
          await waitFor(
            async () => {
              const rows = await client.$queryRaw<{ pid: number }[]>`
              SELECT pid FROM pg_stat_activity WHERE datname = current_database()
              AND query LIKE ${verb + '%'} AND ${blocker}::integer = ANY(pg_blocking_pids(pid))
            `;
              pid = rows[0]?.pid ?? 0;
              return pid !== 0;
            },
            5_000,
            'No se observó ' + verb + ' esperando al PID ' + blocker,
          );
          return pid;
        }

        try {
          // El candado de coordinación se libera al salir de esta transacción.
          // Ambas solicitudes ya están en cola en backends distintos para entonces.
          await client.$transaction(
            async (tx) => {
              const [gate] = await tx.$queryRaw<{ pid: number }[]>`
              SELECT pg_backend_pid() AS pid FROM "Project" WHERE id = ${id} FOR UPDATE
            `;
              if (first === 'subida') {
                posting = post();
                const insertPid = await waitingBehind(gate.pid, 'INSERT');
                deleting = remove();
                await waitingBehind(insertPid, 'DELETE');
              } else {
                deleting = remove();
                const deletePid = await waitingBehind(gate.pid, 'DELETE');
                posting = post();
                await waitingBehind(deletePid, 'INSERT');
              }
            },
            { timeout: 20_000 },
          );
        } finally {
          await Promise.allSettled([posting, deleting]);
        }
        const uploaded = (await posting)!;
        const deleted = (await deleting)!;
        const where = { projectId: id };
        if (first === 'subida') {
          expect(uploaded.status).toBe(201);
          expect(deleted.status).toBe(409);
          expect(deleted.body).toEqual({
            message:
              'No se puede eliminar el proyecto porque contiene archivos.',
          });
          await get(path).expect(200, project.body);
          expect(await client.file.findMany({ where })).toEqual([
            expect.objectContaining({
              id: uploaded.body.id,
              projectId: id,
              name: 'carrera',
              size: bytes.length,
            }),
          ]);
          expect(
            (await get('/files/' + uploaded.body.id).expect(200)).body,
          ).toEqual(bytes);
          expect(
            await readFile(
              join(root, 'projects', id, 'files', uploaded.body.id),
            ),
          ).toEqual(bytes);
          await del(uploaded.body.id).expect(200);
        } else {
          expect(deleted.status).toBe(200);
          expect(deleted.body).toEqual({ success: true });
          expect(uploaded.status).toBe(404);
          expect(uploaded.body).toEqual(missing);
          expect(await client.project.count({ where: { id } })).toBe(0);
          expect(await client.file.count({ where })).toBe(0);
        }
        expect(await diskFiles()).toEqual(before);
        expect(
          (await get('/files/' + control.body.id).expect(200)).body,
        ).toEqual(bytes);
        await del(control.body.id).expect(200);
      },
      30_000,
    );

    it('rechaza al construir la API un plazo inválido antes de la reconciliación', async () => {
      const { AppModule } = await import('../src/app.module.js');
      const previous = process.env.FILES_TRANSACTION_TIMEOUT_MS;
      vi.stubEnv('FILES_TRANSACTION_TIMEOUT_MS', '0');
      try {
        await expect(
          Test.createTestingModule({ imports: [AppModule] }).compile(),
        ).rejects.toThrow('FILES_TRANSACTION_TIMEOUT_MS');
      } finally {
        vi.stubEnv('FILES_TRANSACTION_TIMEOUT_MS', previous);
      }
    });

    it('el CLI valida el plazo antes de recorrer el volumen y acepta el predeterminado', async () => {
      const cli = fileURLToPath(
        new URL('../dist/files/reconcile.js', import.meta.url),
      );
      const empty = await mkdtemp(join(tmpdir(), 'framelogic-cli-'));
      let isolated:
        Awaited<ReturnType<typeof startApprovalPostgres>> | undefined;
      const run = (value?: string) => {
        const config: NodeJS.ProcessEnv = {
          ...process.env,
          DATABASE_URL: isolated!.url,
          FILES_STORAGE_DIR: empty,
        };
        if (value === undefined) delete config.FILES_TRANSACTION_TIMEOUT_MS;
        else config.FILES_TRANSACTION_TIMEOUT_MS = value;
        const child = spawnSync(process.execPath, [cli], {
          env: config,
          windowsHide: true,
          timeout: 10_000,
        });
        if (child.error) throw child.error;
        return child.status;
      };
      try {
        isolated = await startApprovalPostgres();
        await writeFile(
          join(empty, '.framelogic-volume'),
          process.env.FILES_VOLUME_ID!,
        );
        expect(run('0')).toBe(1);
        expect(await readdir(empty)).toEqual(['.framelogic-volume']);
        const dir = join(empty, 'projects', projectId, 'files');
        await mkdir(dir, { recursive: true });
        const orphan = join(dir, randomUUID());
        await writeFile(orphan, bytes);
        expect(run('-1')).toBe(1);
        expect(await readFile(orphan)).toEqual(bytes);
        expect(run()).toBe(0);
        expect(await readdir(dir)).toEqual([]);
        expect(run('2000')).toBe(0);
      } finally {
        try {
          isolated?.stop();
        } finally {
          await rm(empty, { recursive: true, force: true });
        }
      }
    }, 60_000);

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
