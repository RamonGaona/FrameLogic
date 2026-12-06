import { randomBytes } from 'node:crypto';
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
import type { OwnershipProbe } from './support/ownership-probe.js';

describe.skipIf(process.env.APPROVAL_POSTGRES_TEST !== '1')(
  'Autorización ordinaria con PostgreSQL',
  () => {
    const [operator] = approvalOperators;
    const password = randomBytes(24).toString('hex');
    const path = '/test/ownership';
    let fixture: Awaited<ReturnType<typeof startApprovalPostgres>> | undefined;
    let db: (typeof import('@framelogic/database'))['prisma'] | undefined;
    let app: INestApplication | undefined;
    let http: ReturnType<typeof request>;
    let probe: OwnershipProbe;
    let owner: string, ownerToken: string, adminToken: string;
    const tokenFor = async (email: string) => {
      const result = await http
        .post('/auth/login')
        .send({ email, password })
        .expect(200);
      return String(result.body.accessToken);
    };
    const setApproval = (approved: boolean) =>
      http
        .patch('/internal/users/approval')
        .auth(adminToken, { type: 'bearer' })
        .send({ id: owner, approved })
        .expect(200);
    const get = (suffix: string, token = ownerToken) =>
      http.get(path + suffix).auth(token, { type: 'bearer' });
    const mark = (projectId: string, token: string) =>
      http
        .patch(path + '/projects/' + projectId + '/files/file-a')
        .auth(token, { type: 'bearer' });

    beforeAll(async () => {
      fixture = await startApprovalPostgres();
      vi.stubEnv('DATABASE_URL', fixture.url);
      vi.stubEnv('JWT_SECRET', randomBytes(32).toString('hex'));
      vi.stubEnv('APPROVAL_OPERATOR_IDS', approvalOperators.join(','));
      ({ prisma: db } = await import('@framelogic/database'));
      await seedApprovalOperators(db, fixture.database, password);
      // Importar el módulo después de fijar la URL: database mantiene un cliente único.
      const { OwnershipProbe, OwnershipProbeModule } =
        await import('./support/ownership-probe.js');
      const module = await Test.createTestingModule({
        imports: [OwnershipProbeModule],
      }).compile();
      app = module.createNestApplication({ logger: false });
      await app.listen(0, '127.0.0.1');
      http = request(app.getHttpServer());
      probe = module.get(OwnershipProbe);
      adminToken = await tokenFor(operatorEmail(operator));
      owner = (
        await http
          .post('/auth/register')
          .send({ name: 'Propietaria', email: 'owner@example.test', password })
          .expect(201)
      ).body.id;
      await setApproval(true);
      ownerToken = await tokenFor('owner@example.test');
      await db.project.create({
        data: {
          id: 'project-a',
          name: 'A',
          ownerId: owner,
          files: { create: { id: 'file-a', name: 'inicial.txt', size: 12 } },
        },
      });
      await db.project.create({
        data: { id: 'project-b', name: 'B', ownerId: owner },
      });
    }, 60_000);

    afterAll(async () => {
      try {
        await app?.close();
      } finally {
        try {
          await db?.$disconnect();
        } finally {
          vi.unstubAllEnvs();
          fixture?.stop();
        }
      }
    });

    it('identifica al titular y vuelve a autorizar tras bloqueo y rehabilitación', async () => {
      const before = probe.entries;
      await http.get(path + '/identity').expect(401);
      await get('/identity?userId=' + operator)
        .set('x-user-id', operator)
        .expect(200, { id: owner });
      await setApproval(false);
      await get('/identity').expect(403);
      await setApproval(true);
      await get('/identity').expect(401);
      expect(probe.entries).toBe(before + 1);
      ownerToken = await tokenFor('owner@example.test');
      await get('/identity').expect(200, { id: owner });
      expect(probe.entries).toBe(before + 2);
    });

    it('filtra listas y lecturas por dueño incluso para operadores', async () => {
      await get('/projects').expect(200, [
        { id: 'project-a' },
        { id: 'project-b' },
      ]);
      await get('/projects?ownerId=' + owner, adminToken).expect(200, []);
      await get('/projects/project-a').expect(200, { id: 'project-a' });
      const missing = await get('/projects/missing').expect(404);
      await get('/projects/project-a', adminToken).expect(404, missing.body);
      await get('/projects/project-a/files/file-a').expect(200, {
        id: 'file-a',
      });
      const absentFile = await get('/projects/project-a/files/missing').expect(
        404,
      );
      await get('/projects/project-a/files/file-a', adminToken).expect(
        404,
        absentFile.body,
      );
      await get('/projects/project-b/files/file-a').expect(
        404,
        absentFile.body,
      );
    });

    it('restringe la escritura por archivo, proyecto y propietario en la misma operación', async () => {
      const readFile = () =>
        db!.file.findUniqueOrThrow({ where: { id: 'file-a' } });
      const before = await readFile();
      const denied = await mark('project-a', adminToken)
        .send({ ownerId: owner })
        .expect(404);
      await mark('project-b', ownerToken).expect(404, denied.body);
      expect(await readFile()).toEqual(before);
      await mark('project-a', ownerToken).expect(200, { id: 'file-a' });
      expect(await readFile()).toEqual({ ...before, name: 'revisado.txt' });
    });
  },
);
