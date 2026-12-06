import { randomBytes } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../src/app.module.js';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  OwnershipProbe,
  OwnershipProbeModule,
} from './support/ownership-probe.js';

const { lookup } = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock('@framelogic/database', () => ({
  prisma: { user: { findUnique: lookup } },
}));

describe('Errores HTTP del guard ordinario', () => {
  let app: INestApplication;
  let token: string;
  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', randomBytes(32).toString('hex'));
    const module = await Test.createTestingModule({
      imports: [OwnershipProbeModule],
    }).compile();
    app = module.createNestApplication({ logger: false });
    await app.listen(0, '127.0.0.1');
    token = await module
      .get(JwtService)
      .signAsync({ sub: 'user-a', tokenVersion: 0 });
  });
  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('la aplicación productiva no registra el controlador de prueba', async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const production = module.createNestApplication({ logger: false });
    try {
      await production.listen(0, '127.0.0.1');
      await request(production.getHttpServer())
        .get('/test/ownership/identity')
        .expect(404);
    } finally {
      await production.close();
    }
  });

  it.each([
    ['P1001', 503, 'El servicio de autorización no está disponible.'],
    ['P2022', 500, 'Ocurrió un error interno.'],
  ] as const)(
    'responde ante %s sin ejecutar el controlador',
    async (code, status, message) => {
      lookup.mockRejectedValueOnce(
        Object.assign(new Error('detalle privado'), {
          name: 'PrismaClientKnownRequestError',
          code,
        }),
      );
      const response = await request(app.getHttpServer())
        .get('/test/ownership/identity')
        .auth(token, { type: 'bearer' })
        .expect(status);
      expect(response.body.message).toBe(message);
      expect(response.text).not.toContain('detalle privado');
      expect(app.get(OwnershipProbe).entries).toBe(0);
    },
  );
});
