import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { uploadFileSchema } from '@framelogic/contracts';
import { PrivateFileStore } from './private-file-store.js';

describe('Disco privado de Archivos', () => {
  const store = new PrivateFileStore();
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'framelogic-private-'));
    vi.stubEnv('FILES_STORAGE_DIR', root);
    const id = randomUUID();
    vi.stubEnv('FILES_VOLUME_ID', id);
    await writeFile(join(root, '.framelogic-volume'), id);
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(root, { recursive: true, force: true });
  });

  it('protege el contenido original cuando se reutiliza la clave', async () => {
    const key = { projectId: 'proyecto', id: randomUUID() };
    await store.save(key, Buffer.from('original'));
    await expect(
      store.save(key, Buffer.from('distinto')),
    ).rejects.toMatchObject({ code: 'EEXIST' });
    expect(await store.read(key)).toEqual(Buffer.from('original'));
  });

  it('requiere una raíz absoluta externa y segmentos de clave válidos', async () => {
    const bytes = Buffer.from('x');
    await expect(
      store.save({ projectId: '..', id: randomUUID() }, bytes),
    ).rejects.toThrow();
    await expect(
      store.save({ projectId: 'proyecto', id: 'a/b' }, bytes),
    ).rejects.toThrow();
    vi.stubEnv('FILES_STORAGE_DIR', 'relativa');
    await expect(
      store.save({ projectId: 'p', id: randomUUID() }, bytes),
    ).rejects.toThrow();
    vi.stubEnv('FILES_STORAGE_DIR', process.cwd());
    await expect(
      store.save({ projectId: 'p', id: randomUUID() }, bytes),
    ).rejects.toThrow();
  });

  it('aplica la política Unicode al nombre sin alterar texto válido', () => {
    for (const name of ['a\u0000b', '\uD800', '\uDC00']) {
      expect(uploadFileSchema.safeParse({ projectId: 'p', name }).success).toBe(
        false,
      );
    }
    const name = '👩‍🔧 sección e\u0301';
    expect(uploadFileSchema.parse({ projectId: 'p', name }).name).toBe(name);
  });
});
