import { randomBytes } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { describe, it, expect, vi } from 'vitest';
import {
  AccessTokenVerifier,
  terminalVersion,
} from './access-token-verifier.js';

describe('AccessTokenVerifier', () => {
  const jwt = new JwtService({ secret: randomBytes(32) });
  const verifier = new AccessTokenVerifier(jwt);
  const claims = { sub: 'cuenta', tokenVersion: 3 };
  const bearer = (payload: object) =>
    'Bearer ' + jwt.sign(payload, { expiresIn: '1h' });

  it('verifica firma, sujeto, expiración y versión', async () => {
    const token = await verifier.verify(bearer(claims));
    expect(token).toMatchObject(claims);
    expect(token.exp).toBeGreaterThan(Date.now() / 1000);
    verifier.assertCurrent(
      token,
      { id: claims.sub, approved: true, tokenVersion: 3 },
      'user',
    );
    expect(() =>
      verifier.assertCurrent(
        token,
        { id: 'otra', approved: true, tokenVersion: 3 },
        'user',
      ),
    ).toThrow(expect.objectContaining({ status: 401 }));
    expect(() => verifier.assertCurrent(token, null, 'user')).toThrow(
      expect.objectContaining({ status: 401 }),
    );
    expect(() =>
      verifier.assertCurrent(
        token,
        { id: claims.sub, approved: false, tokenVersion: 4 },
        'user',
      ),
    ).toThrow(expect.objectContaining({ status: 403 }));
  });

  it.each([
    undefined,
    'Basic abc',
    'Bearer',
    'Bearer abc,def',
    'Bearer abc.def',
  ])('rechaza cabecera inválida %s', async (header) => {
    await expect(verifier.verify(header)).rejects.toMatchObject({
      status: 401,
    });
  });
  it.each([undefined, -1, 0.5, '0', terminalVersion, terminalVersion + 1])(
    'rechaza versión %s',
    async (tokenVersion) => {
      await expect(
        verifier.verify(bearer({ ...claims, tokenVersion })),
      ).rejects.toMatchObject({ status: 401 });
    },
  );
  it.each([undefined, '', ' ', 42])('rechaza sujeto %s', async (sub) => {
    await expect(
      verifier.verify(bearer({ ...claims, sub })),
    ).rejects.toMatchObject({ status: 401 });
  });
  it('distingue fallos de firma, algoritmo o vigencia de un fallo interno', async () => {
    const other = new JwtService({ secret: randomBytes(32) });
    for (const token of [
      other.sign(claims, { expiresIn: '1h' }),
      jwt.sign(claims, { algorithm: 'HS384', expiresIn: '1h' }),
      jwt.sign(claims, { expiresIn: -60 }),
      jwt.sign(claims, { expiresIn: '1h', noTimestamp: true }),
    ]) {
      await expect(verifier.verify('Bearer ' + token)).rejects.toMatchObject({
        status: 401,
      });
    }
    const spy = vi
      .spyOn(jwt, 'verifyAsync')
      .mockRejectedValueOnce(new Error('detalle privado'));
    try {
      await expect(verifier.verify(bearer(claims))).rejects.toMatchObject({
        status: 500,
        message: 'Ocurrió un error interno.',
      });
    } finally {
      spy.mockRestore();
    }
  });
});
