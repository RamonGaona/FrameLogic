import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import {
  createProjectSchema,
  deleteProjectSchema,
  getProjectSchema,
  updateProjectSchema,
  type ProjectResponse,
} from '@framelogic/contracts';
import { prisma } from '@framelogic/database';
import {
  authenticatedUserId,
  type AuthenticatedUser,
} from '../auth/approved-user.guard.js';
import { ownedProject, projectsOwnedBy } from '../auth/resource-ownership.js';

const publicFields = {
  id: true,
  name: true,
  description: true,
  createdAt: true,
} as const;

function publicProject(
  project: Omit<ProjectResponse, 'createdAt'> & { createdAt: Date },
): ProjectResponse {
  const { id, name, description, createdAt } = project;
  return { id, name, description, createdAt: createdAt.toISOString() };
}

function validate<T>(
  schema: {
    safeParse(input: unknown): { success: true; data: T } | { success: false };
  },
  input: unknown,
): T {
  const result = schema.safeParse(input);
  if (!result.success) throw invalidRequest();
  return result.data;
}

function invalidRequest() {
  return new BadRequestException({
    message: 'La solicitud de proyectos no es válida.',
  });
}

function notFound(): never {
  throw new NotFoundException({ message: 'Recurso no encontrado.' });
}

function internalError(): never {
  throw new InternalServerErrorException({
    message: 'Ocurrió un error interno.',
  });
}

function isProjectFilesRestriction(error: unknown): boolean {
  if (
    !(error instanceof Error) ||
    error.name !== 'PrismaClientKnownRequestError' ||
    !('code' in error) ||
    error.code !== 'P2003' ||
    !('meta' in error)
  ) {
    return false;
  }
  // Forma verificada sobre Prisma 7.10.1 con adapter-pg y PostgreSQL 16.
  const meta = error.meta as
    | {
        modelName?: unknown;
        driverAdapterError?: {
          cause?: {
            originalCode?: unknown;
            kind?: unknown;
            constraint?: { index?: unknown };
          };
        };
      }
    | undefined;
  const cause = meta?.driverAdapterError?.cause;
  return (
    meta?.modelName === 'Project' &&
    cause?.originalCode === '23503' &&
    cause.kind === 'ForeignKeyConstraintViolation' &&
    cause.constraint?.index === 'File_projectId_fkey'
  );
}

@Injectable()
export class ProjectsService {
  async create(user: AuthenticatedUser, body: unknown) {
    const data = validate(createProjectSchema, body);
    const ownerId = authenticatedUserId(user);
    const project = await prisma.project
      .create({ data: { ...data, ownerId }, select: publicFields })
      .catch(internalError);
    return publicProject(project);
  }

  async list(user: AuthenticatedUser) {
    const projects = await prisma.project
      .findMany({ where: projectsOwnedBy(user), select: publicFields })
      .catch(internalError);
    return projects.map(publicProject);
  }

  async get(user: AuthenticatedUser, params: unknown) {
    const { id } = validate(getProjectSchema, params);
    const project = await prisma.project
      .findFirst({ where: ownedProject(user, id), select: publicFields })
      .catch(internalError);
    if (!project) notFound();
    return publicProject(project);
  }

  async update(user: AuthenticatedUser, routeId: string, body: unknown) {
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.hasOwn(body, 'id')
    ) {
      throw invalidRequest();
    }
    const { id, ...data } = validate(updateProjectSchema, {
      ...body,
      id: routeId,
    });
    const [project] = await prisma.project
      .updateManyAndReturn({
        where: ownedProject(user, id),
        data,
        select: { ...publicFields, updatedAt: true },
      })
      .catch(internalError);
    if (!project) notFound();
    return {
      ...publicProject(project),
      updatedAt: project.updatedAt.toISOString(),
    };
  }

  async delete(user: AuthenticatedUser, params: unknown) {
    const { id } = validate(deleteProjectSchema, params);
    const where = ownedProject(user, id);
    const { count } = await prisma.project
      .deleteMany({ where })
      .catch((error: unknown) => {
        if (isProjectFilesRestriction(error)) {
          throw new ConflictException({
            message:
              'No se puede eliminar el proyecto porque contiene archivos.',
          });
        }
        return internalError();
      });
    if (count === 0) notFound();
    return { success: true };
  }
}
