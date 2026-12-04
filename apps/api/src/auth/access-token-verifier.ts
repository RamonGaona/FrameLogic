import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { JsonWebTokenError, JwtService } from '@nestjs/jwt';
import { authError } from './auth-errors.js';

export const terminalVersion = 2_147_483_647;
type SessionState = Readonly<{ approved: boolean; tokenVersion: number }>;
type VerifiedToken = Readonly<{
  sub: string;
  exp: number;
  tokenVersion: number;
}>;

function isOrdinaryVersion(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value < terminalVersion
  );
}

export function assertSessionIntegrity(state: SessionState): void {
  if (
    !isOrdinaryVersion(state.tokenVersion) &&
    !(state.tokenVersion === terminalVersion && !state.approved)
  ) {
    throw new InternalServerErrorException('Ocurrió un error interno.');
  }
}

@Injectable()
export class AccessTokenVerifier {
  constructor(private readonly jwt: JwtService) {}

  async verify(authorization: string | undefined): Promise<VerifiedToken> {
    const bearer = /^Bearer +([^\s,]+)$/i.exec(authorization ?? '');
    if (!bearer) throw authError('tokenRequired');
    let payload: Record<string, unknown>;
    try {
      payload = await this.jwt.verifyAsync<Record<string, unknown>>(bearer[1], {
        algorithms: ['HS256'],
      });
    } catch (error) {
      if (error instanceof JsonWebTokenError)
        throw authError('invalidOrExpiredToken');
      throw new InternalServerErrorException('Ocurrió un error interno.');
    }
    const { sub, exp, iat, tokenVersion } = payload ?? {};
    if (
      typeof sub !== 'string' ||
      !sub.trim() ||
      typeof exp !== 'number' ||
      !Number.isFinite(exp) ||
      typeof iat !== 'number' ||
      !Number.isFinite(iat) ||
      !isOrdinaryVersion(tokenVersion)
    ) {
      throw authError('invalidToken');
    }
    return { sub, exp, tokenVersion };
  }

  assertCurrent(
    token: VerifiedToken,
    state: (SessionState & { id: string }) | null,
    scope: 'user' | 'operator',
  ): void {
    this.assertUnexpired(token);
    if (!state || state.id !== token.sub)
      throw authError(
        scope === 'operator' ? 'approvalForbidden' : 'invalidToken',
      );
    assertSessionIntegrity(state);
    if (!state.approved)
      throw authError(
        scope === 'operator' ? 'approvalForbidden' : 'accessForbidden',
      );
    if (token.tokenVersion !== state.tokenVersion)
      throw authError('invalidToken');
  }

  assertUnexpired(token: VerifiedToken): void {
    if (token.exp <= Date.now() / 1000) throw authError('expiredToken');
  }
}
