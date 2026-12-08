import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import {
  deleteFileSchema,
  downloadFileSchema,
  listFilesSchema,
  uploadFileSchema,
} from '@framelogic/contracts';
import { prisma } from '@framelogic/database';
import { randomUUID } from 'node:crypto';
import type { AuthenticatedUser } from '../auth/approved-user.guard.js';
import {
  filesOwnedBy,
  ownedFile,
  ownedProject,
} from '../auth/resource-ownership.js';
import {
  PrivateFileStore,
  unavailable,
  type FileKey,
} from './private-file-store.js';

const fileFields = {
  id: true,
  name: true,
  size: true,
  createdAt: true,
} as const;
const uploadFields = { ...fileFields, projectId: true } as const;
export function invalid() {
  return new BadRequestException({
    message: 'La solicitud de archivos no es válida.',
  });
}
function absent(): never {
  throw new NotFoundException({ message: 'Recurso no encontrado.' });
}

type Transaction = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
async function lockKey(tx: Transaction, id: string) {
  // Misma llave para subir, recuperar un COMMIT incierto y reconciliar en otro proceso.
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${id}, 0))`;
}

@Injectable()
export class FilesService implements OnApplicationBootstrap {
  private readonly logger = new Logger(FilesService.name);
  constructor(private readonly store: PrivateFileStore) {}

  // El bloqueo por archivo abarca la escritura, fsync y la confirmación.
  private readonly writeTimeout = Number(
    process.env.FILES_TRANSACTION_TIMEOUT_MS ?? 30000,
  );

  async onApplicationBootstrap() {
    if (
      !Number.isSafeInteger(this.writeTimeout) ||
      this.writeTimeout < 1 ||
      this.writeTimeout > 2147483647
    )
      throw new Error(
        'FILES_TRANSACTION_TIMEOUT_MS debe estar entre 1 y 2147483647.',
      );
    if (process.env.FILES_STORAGE_DIR) {
      try {
        await this.reconcile();
      } catch (error) {
        if (!(error instanceof HttpException && error.getStatus() === 503))
          throw error;
        this.logger.warn({ event: 'file_reconciliation_deferred' });
      }
    }
  }

  async reconcile() {
    let removed = 0;
    let missing = 0;
    for await (const key of this.store.keys()) {
      await prisma.$transaction(
        async (tx) => {
          await lockKey(tx, key.id);
          const row = await tx.file.findFirst({
            where: key,
            select: { id: true },
          });
          if (!row) {
            await this.store.delete(key);
            removed++;
          }
        },
        { timeout: this.writeTimeout },
      );
    }
    for (const key of await prisma.file.findMany({
      select: { id: true, projectId: true },
    })) {
      if (
        !(await this.store.exists(key)) &&
        (await prisma.file.count({ where: key }))
      )
        missing++;
    }
    await this.store.verifyVolume();
    if (missing || removed)
      this.logger.warn({ event: 'file_reconciliation', removed, missing });
    return { removed, missing };
  }

  async upload(
    user: AuthenticatedUser,
    projectId: string,
    body: Record<string, unknown>,
    file?: { buffer: Buffer; originalname: string },
  ) {
    if (
      !file ||
      !Buffer.isBuffer(file.buffer) ||
      Object.hasOwn(body, 'projectId')
    )
      throw invalid();
    const parsed = uploadFileSchema.safeParse({
      ...body,
      projectId,
      name: body.name === undefined ? file.originalname : body.name,
    });
    if (!parsed.success || !parsed.data.name) throw invalid();
    const name = parsed.data.name;
    const key: FileKey = { projectId, id: randomUUID() };
    const where = ownedProject(user, projectId);
    let saved = false;
    try {
      return await prisma.$transaction(
        async (tx) => {
          await lockKey(tx, key.id);
          if (!(await tx.project.findFirst({ where, select: { id: true } })))
            absent();
          await this.store.save(key, file.buffer);
          saved = true;
          await this.store.verifyVolume();
          // La conexión anidada comprueba de nuevo la propiedad al insertar.
          const row = await tx.file.create({
            data: {
              id: key.id,
              name,
              size: file.buffer.length,
              project: { connect: where },
            },
            select: uploadFields,
          });
          await this.store.verifyVolume();
          return row;
        },
        { timeout: this.writeTimeout },
      );
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (saved) {
        return prisma
          .$transaction(
            async (tx) => {
              await lockKey(tx, key.id);
              const row = await tx.file.findFirst({
                where: ownedFile(user, projectId, key.id),
                select: uploadFields,
              });
              if (row) {
                await this.store.verifyVolume();
                return row;
              }
              if (!(await tx.file.count({ where: { id: key.id } })))
                await this.store.delete(key);
              if (!(await tx.project.count({ where }))) absent();
              throw unavailable();
            },
            { timeout: this.writeTimeout },
          )
          .catch((failure: unknown) => {
            if (failure instanceof HttpException) throw failure;
            throw unavailable();
          });
      }
      throw unavailable();
    }
  }

  async list(user: AuthenticatedUser, params: unknown) {
    const parsed = listFilesSchema.safeParse(params);
    if (!parsed.success) throw invalid();
    const project = await prisma.project.findFirst({
      where: ownedProject(user, parsed.data.projectId),
      select: {
        files: {
          select: fileFields,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        },
      },
    });
    if (!project) return absent();
    await this.store.verifyVolume();
    return project.files;
  }

  async download(user: AuthenticatedUser, params: unknown) {
    const parsed = downloadFileSchema.safeParse(params);
    if (!parsed.success) throw invalid();
    const where = { id: parsed.data.id, ...filesOwnedBy(user) };
    const row = await prisma.file.findFirst({ where, select: uploadFields });
    if (!row) return absent();
    try {
      const bytes = await this.store.read(row);
      if (bytes.length !== row.size) throw unavailable();
      return { bytes, name: row.name };
    } catch {
      if (!(await prisma.file.count({ where }))) absent();
      throw unavailable();
    }
  }

  async delete(user: AuthenticatedUser, params: unknown) {
    const parsed = deleteFileSchema.safeParse(params);
    if (!parsed.success) throw invalid();
    const where = { id: parsed.data.id, ...filesOwnedBy(user) };
    const key = await prisma.file.findFirst({
      where,
      select: { id: true, projectId: true },
    });
    if (!key) return absent();
    await prisma.$transaction(async (tx) => {
      await this.store.verifyVolume();
      const { count } = await tx.file.deleteMany({
        where: ownedFile(user, key.projectId, key.id),
      });
      if (!count) return absent();
      // Si el volumen deja de estar disponible durante la mutación, hacer rollback.
      await this.store.verifyVolume();
    });
    await this.store.delete(key).catch(() => {
      throw unavailable();
    });
    return { success: true };
  }
}
