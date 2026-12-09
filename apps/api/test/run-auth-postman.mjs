import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { NestFactory } from '@nestjs/core';
import {
  approvalOperators,
  seedApprovalOperators,
  startApprovalPostgres,
} from './support/approval-postgres.fixture.ts';

async function run() {
  const newmanPath =
    process.argv[2] === '--newman' ? process.argv[3] : undefined;
  if (process.argv.length > 2 && !newmanPath)
    throw new Error('Se requiere el directorio del paquete Newman.');
  const password = newmanPath
    ? randomBytes(24).toString('hex')
    : process.env.FRAMELOGIC_POSTMAN_OPERATOR_PASSWORD;
  if (!password || password.length < 8 || Buffer.byteLength(password) > 72) {
    throw new Error(
      'Configura FRAMELOGIC_POSTMAN_OPERATOR_PASSWORD con una contraseña ficticia de al menos 8 caracteres y como máximo 72 bytes.',
    );
  }

  const shutdown = new Promise((resolve) => {
    process.once('SIGINT', resolve);
    process.once('SIGTERM', resolve);
    process.stdin.once('end', resolve);
  });
  const fixture = await startApprovalPostgres();
  let app;
  let prisma;
  let storage;
  try {
    storage = await mkdtemp(join(tmpdir(), 'framelogic-postman-'));
    process.env.FILES_STORAGE_DIR = storage;
    process.env.FILES_VOLUME_ID = randomUUID();
    await writeFile(
      join(storage, '.framelogic-volume'),
      process.env.FILES_VOLUME_ID,
      { flag: 'wx' },
    );
    process.env.DATABASE_URL = fixture.url;
    process.env.JWT_SECRET = randomBytes(32).toString('hex');
    process.env.APPROVAL_OPERATOR_IDS = approvalOperators.join(',');
    ({ prisma } = await import('@framelogic/database'));
    await seedApprovalOperators(prisma, fixture.database, password);

    const { AppModule } = await import('../dist/app.module.js');
    app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    app.use((_request, response, next) => {
      response.setHeader('X-FrameLogic-Test-Instance', 'approval-postgres');
      next();
    });
    await app.listen(0, '127.0.0.1');
    if (newmanPath) {
      const newman = createRequire(import.meta.url)(resolve(newmanPath));
      const baseUrl = await app.getUrl();
      const collection = fileURLToPath(
        new URL(
          '../../../docs/postman/framelogic-auth.postman_collection.json',
          import.meta.url,
        ),
      );
      const summary = await new Promise((ok, fail) =>
        newman.run(
          {
            collection,
            environment: {
              values: [
                { key: 'baseUrl', value: baseUrl },
                { key: 'operatorPassword', value: password },
              ],
            },
            ignoreRedirects: true,
            reporters: [],
            timeoutRequest: 10000,
            timeout: 90000,
          },
          (error, result) => (error ? fail(error) : ok(result)),
        ),
      );
      const { stats, failures } = summary.run;
      console.log(
        JSON.stringify({
          requests: stats.requests,
          assertions: stats.assertions,
          failures: failures.length,
        }),
      );
      assert.equal(failures.length, 0);
      for (const counters of [stats.requests, stats.assertions]) {
        assert.equal(counters.total, 21);
        assert.equal(counters.pending, 0);
        assert.equal(counters.failed, 0);
      }
      return;
    }
    process.stdin.resume();
    console.log(`API temporal en ${await app.getUrl()}`);
    console.log(`Contenedor de pruebas ${fixture.container}`);
    await shutdown;
  } finally {
    process.stdin.pause();
    try {
      await app?.close();
    } finally {
      try {
        await prisma?.$disconnect();
      } finally {
        try {
          fixture.stop();
        } finally {
          if (storage) await rm(storage, { recursive: true, force: true });
        }
      }
    }
  }
}

try {
  await run();
} catch {
  console.error(
    'El entorno de Postman no se completó. Comprueba Docker, la compilación de la API y la variable de contraseña ficticia.',
  );
  process.exitCode = 1;
}
