import { randomBytes } from 'node:crypto';
import { IncomingMessage } from 'node:http';
import { Socket } from 'node:net';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host.js';
import { JwtService } from '@nestjs/jwt';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AccessTokenVerifier,
  terminalVersion,
} from './access-token-verifier.js';
import { ApprovedUserGuard, currentUserFrom } from './approved-user.guard.js';
import {
  projectsOwnedBy,
  filesOwnedBy,
  ownedFile,
  ownedProject,
} from './resource-ownership.js';

const { lookup } = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock('@framelogic/database', () => ({
  prisma: { user: { findUnique: lookup } },
}));

describe('ApprovedUserGuard e identidad de solicitud', () => {
  const jwt = new JwtService({ secret: randomBytes(32) });
  const guard = new ApprovedUserGuard(new AccessTokenVerifier(jwt));
  const id = 'user-a';
  const token = (version: number, ttl = 60) =>
    'Bearer ' +
    jwt.sign({ sub: id, tokenVersion: version }, { expiresIn: ttl });
  let request: IncomingMessage;
  let ctx: ExecutionContextHost;
  beforeEach(() => {
    request = new IncomingMessage(new Socket());
    ctx = new ExecutionContextHost([request]);
    lookup
      .mockReset()
      .mockResolvedValue({ id, approved: true, tokenVersion: 3 });
    request.headers.authorization = token(3);
  });

  it('adjunta solo la identidad del sub vigente y la usa en los predicados', async () => {
    Object.assign(request, {
      user: { id: 'ajeno' },
      body: { ownerId: 'ajeno' },
      query: { userId: 'ajeno' },
      params: { id: 'ajeno' },
    });
    request.headers['x-user-id'] = 'ajeno';
    expect(await guard.canActivate(ctx)).toBe(true);
    expect(lookup).toHaveBeenCalledExactlyOnceWith({
      where: { id },
      select: { id: true, approved: true, tokenVersion: true },
    });
    const principal = currentUserFrom(request);
    expect(principal.id).toBe(id);
    expect(Object.keys(principal)).toEqual(['id']);
    expect(Object.isFrozen(principal)).toBe(true);
    expect(projectsOwnedBy(principal)).toEqual({ ownerId: id });
    expect(filesOwnedBy(principal)).toEqual({ project: { ownerId: id } });
  });

  it('exige identidad verificada incluso si la solicitud ya trae user', () => {
    const unguarded = Object.assign(new IncomingMessage(new Socket()), {
      user: { id },
    });
    expect(() => currentUserFrom(unguarded)).toThrow(
      expect.objectContaining({ status: 500 }),
    );
  });

  it('mantiene el dueño verificado en operaciones individuales y rechaza filtros incompletos', async () => {
    await guard.canActivate(ctx);
    const user = currentUserFrom(request);
    expect(ownedProject(user, 'p')).toEqual({ id: 'p', ownerId: id });
    expect(ownedFile(user, 'p', 'f')).toEqual({
      id: 'f',
      projectId: 'p',
      project: { ownerId: id },
    });
    expect(() => projectsOwnedBy({ ...user, id: 'ajeno' })).toThrow();
    expect(() => ownedProject(user, '')).toThrow();
    expect(() => ownedFile(user, ' ', 'f')).toThrow();
    expect(() => ownedFile(user, 'p', '')).toThrow();
  });

  it('el predicado individual identifica exclusivamente la tupla del dueño', async () => {
    const operator = 'operator-a';
    request.headers.authorization =
      'Bearer ' +
      jwt.sign({ sub: operator, tokenVersion: 0 }, { expiresIn: 60 });
    lookup.mockResolvedValueOnce({
      id: operator,
      approved: true,
      tokenVersion: 0,
    });
    await guard.canActivate(ctx);
    const user = currentUserFrom(request);
    const ownProject = { id: 'p', ownerId: operator };
    const ownFile = { id: 'f', projectId: 'p', project: { ownerId: operator } };
    expect(ownedProject(user, 'p')).toEqual(ownProject);
    expect(ownedProject(user, 'p')).not.toEqual({ ...ownProject, ownerId: id });
    expect(ownedProject(user, 'ausente')).not.toEqual(ownProject);
    expect(ownedFile(user, 'p', 'f')).toEqual(ownFile);
    expect(ownedFile(user, 'p', 'f')).not.toEqual({
      ...ownFile,
      project: { ownerId: id },
    });
    expect(ownedFile(user, 'otro', 'f')).not.toEqual(ownFile);
    expect(ownedFile(user, 'p', 'ausente')).not.toEqual(ownFile);
  });

  it.each(['ausente', 'inválido', 'expirado', 'sin versión'])(
    'rechaza JWT %s antes de consultar PostgreSQL',
    async (kind) => {
      const headers: Record<string, string | undefined> = {
        ausente: undefined,
        inválido: 'Basic abc',
        expirado: token(3, -1),
        'sin versión': 'Bearer ' + jwt.sign({ sub: id }, { expiresIn: 60 }),
      };
      request.headers.authorization = headers[kind];
      await expect(guard.canActivate(ctx)).rejects.toMatchObject({
        status: 401,
      });
      expect(lookup).not.toHaveBeenCalled();
      expect(() => currentUserFrom(request)).toThrow();
    },
  );

  it.each([
    ['inexistente', null, 401],
    ['bloqueada', { id, approved: false, tokenVersion: 4 }, 403],
    ['rehabilitada', { id, approved: true, tokenVersion: 4 }, 401],
    ['terminal', { id, approved: false, tokenVersion: terminalVersion }, 403],
    ['incoherente', { id, approved: true, tokenVersion: terminalVersion }, 500],
  ] as const)(
    'deniega una cuenta %s y descarta una identidad previa',
    async (_, state, status) => {
      await guard.canActivate(ctx);
      lookup.mockResolvedValueOnce(state);
      await expect(guard.canActivate(ctx)).rejects.toMatchObject({ status });
      expect(() => currentUserFrom(request)).toThrow();
    },
  );

  it('rechaza la sesión si vence durante la consulta', async () => {
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
    try {
      lookup.mockImplementationOnce(async () => {
        clock.mockReturnValue(now + 61_000);
        return { id, approved: true, tokenVersion: 3 };
      });
      await expect(guard.canActivate(ctx)).rejects.toMatchObject({
        status: 401,
      });
      expect(lookup).toHaveBeenCalledOnce();
      expect(() => currentUserFrom(request)).toThrow();
    } finally {
      clock.mockRestore();
    }
  });

  it.each([
    ['PrismaClientKnownRequestError', { code: 'P1001' }, 503],
    ['PrismaClientInitializationError', { errorCode: 'P1002' }, 503],
    ['DriverAdapterError', { cause: { kind: 'ConnectionClosed' } }, 503],
    ['DriverAdapterError', { cause: { kind: 'SocketTimeout' } }, 503],
    ['DriverAdapterError', { cause: { kind: 'DatabaseNotReachable' } }, 503],
    ['PrismaClientKnownRequestError', { code: 'P2022' }, 500],
    ['DriverAdapterError', { cause: { kind: 'AuthenticationFailed' } }, 500],
    ['Error', { code: 'P1001' }, 500],
  ] as const)(
    'clasifica %s %j en %i sin divulgar el error',
    async (name, fields, status) => {
      lookup.mockRejectedValueOnce(
        Object.assign(new Error('detalle privado'), { name }, fields),
      );
      await expect(guard.canActivate(ctx)).rejects.toMatchObject({
        status,
        message:
          status === 503
            ? 'El servicio de autorización no está disponible.'
            : 'Ocurrió un error interno.',
      });
      expect(() => currentUserFrom(request)).toThrow();
    },
  );
});
