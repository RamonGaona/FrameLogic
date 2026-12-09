import { randomBytes } from 'node:crypto';
import {
  request as nodeRequest,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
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
  deleteProjectResponseSchema,
  listMyProjectsResponseSchema,
  projectResponseSchema,
  updateProjectResponseSchema,
} from '@framelogic/contracts';
import { AppModule } from '../src/app.module.js';
import { approvalOperators } from './support/approval-postgres.fixture.js';

const { db } = vi.hoisted(() => ({
  db: {
    user: { findUnique: vi.fn() },
    project: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      updateManyAndReturn: vi.fn(),
      deleteMany: vi.fn(),
    },
  },
}));
vi.mock('@framelogic/database', () => ({ prisma: db }));

describe('Proyectos por HTTP', () => {
  const owner = 'project-owner';
  const [operator] = approvalOperators;
  const path = '/projects';
  const time = new Date('2026-12-06T13:00:00.000Z');
  const row = {
    id: 'project-a',
    name: 'A',
    description: null,
    createdAt: time,
    ownerId: owner,
  };
  const projectPath = path + '/' + row.id;
  const output = {
    id: row.id,
    name: row.name,
    description: null,
    createdAt: time.toISOString(),
  };
  const bearer = { type: 'bearer' } as const;
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let jwt: JwtService;
  let ownerToken: string;
  let operatorToken: string;
  let loopbackPort: number;
  let receivedTarget: string | undefined;

  function sendToRequestTarget(
    method: string,
    target: string,
    { token, body }: { token?: string; body?: string } = {},
  ) {
    return new Promise<{ status: number | undefined; text: string }>(
      (resolve, reject) => {
        const req = nodeRequest(
          {
            hostname: '127.0.0.1',
            port: loopbackPort,
            method,
            path: target,
            agent: false,
            headers: {
              ...(token === undefined
                ? {}
                : { Authorization: 'Bearer ' + token }),
              ...(body === undefined
                ? {}
                : {
                    'Content-Type': 'application/json',
                    'Content-Length': Buffer.byteLength(body),
                  }),
            },
          },
          (res) => {
            res.setEncoding('utf8');
            let text = '';
            res.on('data', (chunk: string) => {
              text += chunk;
            });
            res.on('error', reject);
            res.on('end', () => resolve({ status: res.statusCode, text }));
          },
        );
        req.on('error', reject);
        req.setTimeout(2_000, () =>
          req.destroy(new Error('Tiempo agotado en loopback')),
        );
        req.end(body);
      },
    );
  }

  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', randomBytes(32).toString('hex'));
    vi.stubEnv('APPROVAL_OPERATOR_IDS', approvalOperators.join(','));
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication({ logger: false });
    app.use((req: IncomingMessage, _res: ServerResponse, next: () => void) => {
      receivedTarget = req.url;
      next();
    });
    await app.listen(0, '127.0.0.1');
    loopbackPort = Number(new URL(await app.getUrl()).port);
    http = request(app.getHttpServer());
    jwt = module.get(JwtService);
    ownerToken = jwt.sign({ sub: owner, tokenVersion: 0 });
    operatorToken = jwt.sign({ sub: operator, tokenVersion: 0 });
  });

  beforeEach(() => {
    vi.resetAllMocks();
    db.user.findUnique.mockImplementation(async ({ where: { id } }) => ({
      id,
      approved: true,
      tokenVersion: 0,
    }));
  });

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('registra las cinco rutas y devuelve exactamente los campos públicos', async () => {
    db.project.create.mockResolvedValue(row);
    db.project.findMany.mockResolvedValue([row]);
    db.project.findFirst.mockResolvedValue(row);
    db.project.updateManyAndReturn.mockResolvedValue([
      { ...row, name: 'B', updatedAt: time },
    ]);
    db.project.deleteMany.mockResolvedValue({ count: 1 });
    const url = path + '/' + row.id;
    const created = await http
      .post(path)
      .auth(ownerToken, bearer)
      .send({ name: ' A ' })
      .expect(201, output);
    const listed = await http
      .get(path)
      .auth(ownerToken, bearer)
      .expect(200, [output]);
    const read = await http
      .get(url)
      .auth(ownerToken, bearer)
      .expect(200, output);
    const updated = await http
      .patch(url)
      .auth(ownerToken, bearer)
      .send({ name: 'B' })
      .expect(200, { ...output, name: 'B', updatedAt: time.toISOString() });
    const deleted = await http
      .delete(url)
      .auth(ownerToken, bearer)
      .expect(200, { success: true });
    projectResponseSchema.parse(created.body);
    projectResponseSchema.parse(read.body);
    listMyProjectsResponseSchema.parse(listed.body);
    updateProjectResponseSchema.parse(updated.body);
    deleteProjectResponseSchema.parse(deleted.body);
  });

  it('ignora intentos de cambiar el propietario en query o encabezados y lista vacío', async () => {
    db.project.findMany.mockImplementation(async ({ where }) =>
      where.ownerId === owner ? [row] : [],
    );
    await http.get(path).auth(ownerToken, bearer).expect(200, [output]);
    await http
      .get(path)
      .query({ ownerId: owner })
      .set('x-user-id', owner)
      .auth(operatorToken, bearer)
      .expect(200, []);
    expect(db.project.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { ownerId: operator },
      }),
    );
  });

  it('mantiene el 404 equivalente para operador ajeno e id inexistente en las tres rutas', async () => {
    db.project.findFirst.mockResolvedValue(null);
    db.project.updateManyAndReturn.mockResolvedValue([]);
    db.project.deleteMany.mockResolvedValue({ count: 0 });
    for (const method of ['get', 'patch', 'delete'] as const) {
      for (const id of [row.id, 'inexistente']) {
        const req = http[method](path + '/' + id).auth(operatorToken, bearer);
        if (method === 'patch') req.send({ name: 'B' });
        await req.expect(404, { message: 'Recurso no encontrado.' });
      }
    }
    const where = { id: row.id, ownerId: operator };
    expect(db.project.deleteMany).toHaveBeenCalledWith({ where });
    expect(db.project.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where }),
    );
    expect(db.project.updateManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({ where }),
    );
  });

  it('rechaza claves ajenas, id duplicado y cuerpos que incumplen el contrato', async () => {
    const invalid = { message: 'La solicitud de proyectos no es válida.' };
    await http
      .post(path)
      .auth(ownerToken, bearer)
      .send({ name: 'A', ownerId: operator })
      .expect(400, invalid);
    for (const body of [
      { id: row.id, name: 'B' },
      { ownerId: owner },
      {},
      [],
    ]) {
      await http
        .patch(path + '/' + row.id)
        .auth(ownerToken, bearer)
        .send(body)
        .expect(400, invalid);
    }
    expect(db.project.create).not.toHaveBeenCalled();
    expect(db.project.updateManyAndReturn).not.toHaveBeenCalled();
  });

  it.each([
    ['post', path],
    ['get', path],
    ['get', projectPath],
    ['patch', projectPath],
    ['delete', projectPath],
  ] as const)('%s %s devuelve 401 sin credenciales', async (method, url) => {
    const req = http[method](url);
    if (method === 'post' || method === 'patch') req.send({ name: 'Proyecto' });
    await req.expect(401, { message: 'Se requiere un token de acceso.' });
  });

  it('elige 401 para ausencia, invalidez, expiración y revocación antes de validar el cuerpo', async () => {
    const invalidBody = { ownerId: 'ajeno' };
    const invalidOrExpired = { message: 'Token de acceso inválido o vencido.' };
    await http
      .post(path)
      .send(invalidBody)
      .expect(401, { message: 'Se requiere un token de acceso.' });
    await http
      .post(path)
      .auth('token-invalido', bearer)
      .send(invalidBody)
      .expect(401, invalidOrExpired);
    const expired = jwt.sign(
      { sub: owner, tokenVersion: 0 },
      { expiresIn: -60 },
    );
    await http
      .post(path)
      .auth(expired, bearer)
      .send(invalidBody)
      .expect(401, invalidOrExpired);
    db.user.findUnique.mockResolvedValue({
      id: owner,
      approved: true,
      tokenVersion: 1,
    });
    await http
      .post(path)
      .auth(ownerToken, bearer)
      .send(invalidBody)
      .expect(401, { message: 'Token de acceso inválido.' });
    expect(db.project.create).not.toHaveBeenCalled();
  });

  it('bloquea antes de validar y conserva la precedencia de F1-B frente a una versión anterior', async () => {
    db.user.findUnique.mockResolvedValue({
      id: owner,
      approved: false,
      tokenVersion: 1,
    });
    await http
      .patch(path + '/' + row.id)
      .auth(ownerToken, bearer)
      .send({})
      .expect(403, { message: 'Acceso denegado.' });
    expect(db.project.updateManyAndReturn).not.toHaveBeenCalled();
  });

  it.each([
    ['post', path],
    ['patch', projectPath],
  ] as const)(
    'rechaza texto no representable en ambos campos de %s %s',
    async (method, url) => {
      for (const field of ['name', 'description'] as const) {
        for (const value of ['A\u0000B', '\uD800inicio', 'fin\uDC00']) {
          await http[method](url)
            .auth(ownerToken, bearer)
            .send({ name: 'Proyecto', [field]: value })
            .expect(400, {
              message: 'La solicitud de proyectos no es válida.',
            });
        }
      }
      expect(db.project.create).not.toHaveBeenCalled();
      expect(db.project.updateManyAndReturn).not.toHaveBeenCalled();
    },
  );

  it('sanea JSON malformado antes del guard, incluidas variantes de la ruta', async () => {
    for (const req of [
      http.post('/PrOjEcTs/?q=1'),
      http.patch('/PROJECTS/a%2Fb/?q=1'),
    ]) {
      await req
        .set('Content-Type', 'application/json')
        .send('{"name":"detalle interno del parser"')
        .expect(400, { message: 'La solicitud de proyectos no es válida.' });
    }
    expect(db.user.findUnique).not.toHaveBeenCalled();
    expect(db.project.create).not.toHaveBeenCalled();
    expect(db.project.updateManyAndReturn).not.toHaveBeenCalled();
  });

  it('sanea el cuerpo demasiado grande antes del guard', async () => {
    await http
      .post(path)
      .send({ name: 'x'.repeat(102_401) })
      .expect(413, {
        message: 'El cuerpo de la solicitud supera el tamaño permitido.',
      });
    expect(db.user.findUnique).not.toHaveBeenCalled();
    expect(db.project.create).not.toHaveBeenCalled();
  });

  it('reconoce IDs codificados, normaliza el 404 del predicado y conserva HEAD sin cuerpo', async () => {
    const missing = { message: 'Recurso no encontrado.' };
    db.project.findFirst.mockResolvedValue(null);
    await http
      .get('/PROJECTS/a%2Fb/?q=1')
      .auth(ownerToken, bearer)
      .expect(404, missing);
    expect(db.project.findFirst).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ where: { id: 'a/b', ownerId: owner } }),
    );

    const blankId = '/PrOjEcTs/%20%20/?q=1';
    const get = await http
      .get(blankId)
      .auth(ownerToken, bearer)
      .expect(404, missing);
    expect(db.project.findFirst).toHaveBeenCalledTimes(1);
    const head = await http
      .head(blankId)
      .auth(ownerToken, bearer)
      .expect(404)
      .expect('Content-Length', get.headers['content-length']);
    expect(head.text ?? '').toBe('');
  });

  it.each([
    ['post', '/projects/p/files'],
    ['get', '/projects/p/files'],
    ['get', '/files/f'],
    ['delete', '/files/f'],
  ] as const)('protege Archivos en %s %s', async (method, url) => {
    await http[method](url).expect(401, {
      message: 'Se requiere un token de acceso.',
    });
  });

  it.each([
    ['put', '/projects/p'],
    ['post', '/projects/p'],
    ['get', '/projects-extra'],
  ] as const)(
    'conserva la respuesta de Nest fuera del alcance de %s %s',
    async (method, url) => {
      await http[method](url).expect(404, {
        message: 'Cannot ' + method.toUpperCase() + ' ' + url,
        error: 'Not Found',
        statusCode: 404,
      });
    },
  );

  it.each([
    [
      'POST',
      '/PrOjEcTs/?audit=1',
      400,
      'La solicitud de proyectos no es válida.',
    ],
    ['GET', '/PROJECTS/%20%20/?audit=1', 404, 'Recurso no encontrado.'],
  ] as const)(
    'normaliza %s %s con request-target relativo y absoluto',
    async (method, target, status, message) => {
      for (const prefix of ['', 'http://127.0.0.1:' + loopbackPort]) {
        const requestTarget = prefix + target;
        const result = await sendToRequestTarget(method, requestTarget, {
          token: ownerToken,
          body: method === 'POST' ? '{"name":"texto incompleto"' : undefined,
        });
        expect(receivedTarget).toBe(requestTarget);
        expect(result.status).toBe(status);
        expect(JSON.parse(result.text)).toEqual({ message });
      }
      expect(db.project.findFirst).not.toHaveBeenCalled();
      expect(db.project.create).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['POST', '/auth/login'],
    ['POST', '/AUTH/login/?audit=1'],
    ['POST', '/auth/register/?audit=1'],
    ['PATCH', '/internal/users/approval/?audit=1'],
  ])('conserva el 400 público de Auth en %s %s', async (method, target) => {
    const marker = 'F1E_PRUEBA';
    const body = JSON.stringify({ dato: marker }).slice(0, -1);
    for (const prefix of ['', 'http://127.0.0.1:' + loopbackPort]) {
      const requestTarget = prefix + target;
      const result = await sendToRequestTarget(method, requestTarget, { body });
      expect(receivedTarget).toBe(requestTarget);
      expect(result.status).toBe(400);
      expect(JSON.parse(result.text)).toEqual({
        message: 'El cuerpo de la solicitud no es válido.',
      });
      expect(result.text).not.toContain(marker);
    }
    expect(db.user.findUnique).not.toHaveBeenCalled();
  });

  it.each([
    ['POST', '/projects/p/files/'],
    ['GET', '/projects/p/files?audit=1'],
    ['GET', '/files/f'],
    ['DELETE', '/files/f'],
  ] as const)(
    'protege Archivos con destino relativo y absoluto en %s %s',
    async (method, target) => {
      for (const prefix of ['', 'http://127.0.0.1:' + loopbackPort]) {
        const result = await sendToRequestTarget(method, prefix + target);
        expect(receivedTarget).toBe(prefix + target);
        expect(result.status).toBe(401);
        expect(JSON.parse(result.text)).toEqual({
          message: 'Se requiere un token de acceso.',
        });
      }
    },
  );

  it.each([
    ['PUT', '/projects/p'],
    ['GET', '/outside/../projects'],
    ['GET', '/projects/p//'],
  ] as const)(
    'delega %s %s en ambas formas del request-target',
    async (method, target) => {
      for (const prefix of ['', 'http://127.0.0.1:' + loopbackPort]) {
        const requestTarget = prefix + target;
        const result = await sendToRequestTarget(method, requestTarget);
        expect(receivedTarget).toBe(requestTarget);
        expect(result.status).toBe(404);
        expect(JSON.parse(result.text)).toEqual({
          message: 'Cannot ' + method + ' ' + requestTarget,
          error: 'Not Found',
          statusCode: 404,
        });
      }
    },
  );

  it('conserva el ID codificado hasta el router y HEAD absoluto sin cuerpo', async () => {
    db.project.findFirst.mockResolvedValue(null);
    const absolute =
      'http://127.0.0.1:' + loopbackPort + '/PROJECTS/a%2Fb/?q=1';
    const result = await sendToRequestTarget('HEAD', absolute, {
      token: ownerToken,
    });
    expect(receivedTarget).toBe(absolute);
    expect(result).toEqual({ status: 404, text: '' });
    expect(db.project.findFirst).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ where: { id: 'a/b', ownerId: owner } }),
    );
  });

  it('sanea una excepción inesperada durante una consulta de Proyectos', async () => {
    db.project.findMany.mockRejectedValueOnce(
      new Error('detalle interno de Prisma'),
    );
    await http
      .get(path)
      .auth(ownerToken, bearer)
      .expect(500, { message: 'Ocurrió un error interno.' });
  });

  it.each([
    ['P1001', 503, 'El servicio de autorización no está disponible.'],
    ['P2022', 500, 'Ocurrió un error interno.'],
  ] as const)(
    'sanea el fallo de autorización %s en las rutas productivas',
    async (code, status, message) => {
      db.user.findUnique.mockRejectedValueOnce(
        Object.assign(new Error('detalle interno'), {
          name: 'PrismaClientKnownRequestError',
          code,
        }),
      );
      await http.get(path).auth(ownerToken, bearer).expect(status, { message });
      expect(db.project.findMany).not.toHaveBeenCalled();
    },
  );
});
