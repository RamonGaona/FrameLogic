import { IncomingMessage } from 'node:http';
import { Socket } from 'node:net';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host.js';
import { JwtService } from '@nestjs/jwt';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccessTokenVerifier } from '../auth/access-token-verifier.js';
import {
  ApprovedUserGuard,
  currentUserFrom,
  type AuthenticatedUser,
} from '../auth/approved-user.guard.js';
import { ProjectsService } from './projects.service.js';

const { project, lookup } = vi.hoisted(() => ({
  lookup: vi.fn(),
  project: {
    create: vi.fn(),
    findMany: vi.fn(),
    findFirst: vi.fn(),
    updateManyAndReturn: vi.fn(),
    deleteMany: vi.fn(),
  },
}));

vi.mock('@framelogic/database', () => ({
  prisma: { project, user: { findUnique: lookup } },
}));

describe('ProjectsService', () => {
  const jwt = new JwtService({ secret: Buffer.alloc(32, 1) });
  const guard = new ApprovedUserGuard(new AccessTokenVerifier(jwt));
  const service = new ProjectsService();
  const ownerId = 'owner';
  const id = 'existing-project';
  const where = { id, ownerId };
  const select = { id: true, name: true, description: true, createdAt: true };
  const time = new Date('2026-12-06T13:00:00.000Z');
  const row = { id, name: 'Proyecto', description: null, createdAt: time };
  const response = { ...row, createdAt: time.toISOString() };
  let owner: AuthenticatedUser;

  beforeEach(async () => {
    vi.resetAllMocks();
    const request = new IncomingMessage(new Socket());
    request.headers.authorization =
      'Bearer ' +
      jwt.sign({ sub: ownerId, tokenVersion: 0 }, { expiresIn: 60 });
    lookup.mockResolvedValue({ id: ownerId, approved: true, tokenVersion: 0 });
    await guard.canActivate(new ExecutionContextHost([request]));
    owner = currentUserFrom(request);
  });

  it('crea con el principal, transforma los campos permitidos y proyecta la salida', async () => {
    project.create.mockResolvedValue({ ...row, ownerId, updatedAt: time });
    const name = 'N'.repeat(120);
    const description = 'D'.repeat(500);
    await expect(
      service.create(owner, {
        name: ' ' + name + ' ',
        description: ' ' + description + ' ',
      }),
    ).resolves.toEqual(response);
    expect(project.create).toHaveBeenCalledExactlyOnceWith({
      data: { name, description, ownerId },
      select,
    });
  });

  it.each([
    undefined,
    null,
    [],
    'texto',
    {},
    { name: ' ' },
    { name: 'N'.repeat(121) },
    { name: 'A', description: 'D'.repeat(501) },
    { name: 'A', description: null },
    { name: 'A', ownerId: 'ajeno' },
  ])('rechaza un cuerpo de creación inválido (%j)', async (body) => {
    await expect(service.create(owner, body)).rejects.toMatchObject({
      status: 400,
    });
    expect(project.create).not.toHaveBeenCalled();
  });

  it('lista y consulta usando el alcance del propietario y la selección pública', async () => {
    project.findMany.mockResolvedValue([row]);
    project.findFirst.mockResolvedValue(row);
    await expect(service.list(owner)).resolves.toEqual([response]);
    await expect(service.get(owner, { id })).resolves.toEqual(response);
    expect(project.findMany).toHaveBeenCalledExactlyOnceWith({
      where: { ownerId },
      select,
    });
    expect(project.findFirst).toHaveBeenCalledExactlyOnceWith({
      where,
      select,
    });
  });

  it.each([
    null,
    'texto',
    [],
    {},
    { id, name: 'válido' },
    { id: 'ajeno', name: 'válido' },
    { ownerId: 'ajeno', name: 'válido' },
    { name: 'N'.repeat(121) },
    { description: 'D'.repeat(501) },
  ])('rechaza un cuerpo de edición inválido (%j)', async (body) => {
    await expect(service.update(owner, id, body)).rejects.toMatchObject({
      status: 400,
    });
    expect(project.updateManyAndReturn).not.toHaveBeenCalled();
  });

  it.each([
    [{ name: ' Editado ' }, { name: 'Editado' }],
    [{ description: null }, { description: null }],
    [{ description: '  ' }, { description: '' }],
  ])(
    'persiste la edición validada %j en la misma operación',
    async (body, data) => {
      project.updateManyAndReturn.mockResolvedValue([
        { ...row, ...data, updatedAt: time },
      ]);
      await expect(service.update(owner, id, body)).resolves.toEqual({
        ...response,
        ...data,
        updatedAt: time.toISOString(),
      });
      expect(project.updateManyAndReturn).toHaveBeenCalledExactlyOnceWith({
        where,
        data,
        select: { ...select, updatedAt: true },
      });
    },
  );

  it('rechaza parámetros vacíos y propiedades extra antes de consultar', async () => {
    await expect(service.get(owner, { id: '' })).rejects.toMatchObject({
      status: 400,
    });
    await expect(
      service.update(owner, '', { name: 'Otro' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(service.delete(owner, { id, ownerId })).rejects.toMatchObject({
      status: 400,
    });
    expect(project.findFirst).not.toHaveBeenCalled();
    expect(project.updateManyAndReturn).not.toHaveBeenCalled();
    expect(project.deleteMany).not.toHaveBeenCalled();
  });

  it('devuelve el mismo 404 cuando las operaciones individuales no encuentran fila', async () => {
    project.findFirst.mockResolvedValue(null);
    project.updateManyAndReturn.mockResolvedValue([]);
    project.deleteMany.mockResolvedValue({ count: 0 });
    for (const query of [
      service.get(owner, { id }),
      service.update(owner, id, { name: 'Otro' }),
      service.delete(owner, { id }),
    ]) {
      await expect(query).rejects.toMatchObject({
        status: 404,
        response: { message: 'Recurso no encontrado.' },
      });
    }
    expect(project.deleteMany).toHaveBeenCalledExactlyOnceWith({ where });
  });

  it('confirma una eliminación propia', async () => {
    project.deleteMany.mockResolvedValue({ count: 1 });
    await expect(service.delete(owner, { id })).resolves.toEqual({
      success: true,
    });
    expect(project.deleteMany).toHaveBeenCalledExactlyOnceWith({ where });
  });

  function foreignKey(index?: string) {
    return Object.assign(new Error('detalle interno File_projectId_fkey'), {
      name: 'PrismaClientKnownRequestError',
      code: 'P2003',
      meta: {
        modelName: 'Project',
        driverAdapterError: {
          cause: {
            originalCode: '23503',
            kind: 'ForeignKeyConstraintViolation',
            constraint: index ? { index } : { fields: ['projectId'] },
          },
        },
      },
    });
  }

  it('traduce exclusivamente la FK probada durante el borrado', async () => {
    const error = foreignKey('File_projectId_fkey');
    project.deleteMany.mockRejectedValueOnce(error);
    project.create.mockRejectedValueOnce(error);
    await expect(service.delete(owner, { id })).rejects.toMatchObject({
      status: 409,
      response: {
        message: 'No se puede eliminar el proyecto porque contiene archivos.',
      },
    });
    await expect(service.create(owner, { name: 'A' })).rejects.toMatchObject({
      status: 500,
    });
  });

  it.each([
    ['otra FK', foreignKey('Other_projectId_fkey')],
    ['FK ambigua', foreignKey()],
    ['error desconocido', new Error('detalle interno File_projectId_fkey')],
  ])('sanea el borrado fallido por %s', async (_scenario, error) => {
    project.deleteMany.mockRejectedValue(error);
    await expect(service.delete(owner, { id })).rejects.toMatchObject({
      status: 500,
      response: { message: 'Ocurrió un error interno.' },
    });
  });
});
