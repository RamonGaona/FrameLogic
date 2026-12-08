import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import {
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  realpath,
  unlink,
} from 'node:fs/promises';
import { existsSync } from 'node:fs';
import {
  dirname,
  isAbsolute,
  join,
  parse,
  relative,
  resolve,
  sep,
} from 'node:path';
import { fileURLToPath } from 'node:url';

export type FileKey = { projectId: string; id: string };
const generatedId =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const segment = /^[A-Za-z0-9_-]+$/;
const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
function validSegment(value: string) {
  return segment.test(value) && !reserved.test(value);
}
function missing(error: unknown) {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}
export function unavailable() {
  return new ServiceUnavailableException({
    message: 'El servicio de archivos no está disponible.',
  });
}
function inside(parent: string, child: string) {
  const path = relative(parent, child);
  return path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path);
}
function workspaceRoot() {
  let dir = dirname(fileURLToPath(import.meta.url));
  while (dir !== dirname(dir)) {
    if (existsSync(join(dir, 'packages', 'contracts', 'package.json')))
      return dir;
    dir = dirname(dir);
  }
  return process.cwd();
}

@Injectable()
export class PrivateFileStore {
  private async root() {
    const configured = process.env.FILES_STORAGE_DIR;
    if (!configured || !isAbsolute(configured)) throw unavailable();
    const root = resolve(configured);
    const workspace = await realpath(workspaceRoot());
    if (
      inside(workspace, root) ||
      inside(root, workspace) ||
      root === parse(root).root
    )
      throw unavailable();
    let ancestor = root;
    while (!existsSync(ancestor)) {
      const parent = dirname(ancestor);
      if (parent === ancestor) throw unavailable();
      ancestor = parent;
    }
    if (relative(ancestor, await realpath(ancestor)) !== '')
      throw unavailable();
    await mkdir(root, { recursive: true, mode: 0o700 });
    if (relative(root, await realpath(root)) !== '') throw unavailable();
    return root;
  }

  private async path(key: FileKey, create: boolean) {
    if (!validSegment(key.projectId) || !validSegment(key.id))
      throw unavailable();
    let dir = await this.root();
    for (const part of ['projects', key.projectId, 'files']) {
      dir = join(dir, part);
      if (create) await mkdir(dir, { recursive: true, mode: 0o700 });
      if (!(await lstat(dir)).isDirectory()) throw unavailable();
    }
    return join(dir, key.id);
  }

  async save(key: FileKey, bytes: Buffer) {
    const path = await this.path(key, true);
    const file = await open(path, 'wx', 0o600);
    try {
      try {
        await file.writeFile(bytes);
        await file.sync();
      } finally {
        await file.close();
      }
    } catch (error) {
      // Solo se limpia después de ganar la creación exclusiva de esta clave.
      await unlink(path);
      throw error;
    }
  }

  async read(key: FileKey) {
    const path = await this.path(key, false);
    if (!(await lstat(path)).isFile()) throw unavailable();
    return readFile(path);
  }

  async delete(key: FileKey) {
    try {
      const path = await this.path(key, false);
      if (!(await lstat(path)).isFile()) throw unavailable();
      await unlink(path);
    } catch (error) {
      if (!missing(error)) throw error;
    }
  }

  async exists(key: FileKey) {
    try {
      return (await lstat(await this.path(key, false))).isFile();
    } catch (error) {
      if (missing(error)) return false;
      throw error;
    }
  }

  async *keys(): AsyncGenerator<FileKey> {
    const projects = join(await this.root(), 'projects');
    await mkdir(projects, { recursive: true, mode: 0o700 });
    if (!(await lstat(projects)).isDirectory()) throw unavailable();
    for (const project of await readdir(projects, { withFileTypes: true })) {
      if (!project.isDirectory() || !validSegment(project.name)) continue;
      const files = join(projects, project.name, 'files');
      try {
        if (!(await lstat(files)).isDirectory()) continue;
        for (const file of await readdir(files, { withFileTypes: true })) {
          if (file.isFile() && generatedId.test(file.name))
            yield { projectId: project.name, id: file.name };
        }
      } catch (error) {
        if (!missing(error)) throw error;
      }
    }
  }
}
