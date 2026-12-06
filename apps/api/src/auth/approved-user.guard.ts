import {
  createParamDecorator,
  Injectable,
  InternalServerErrorException,
  ServiceUnavailableException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { IncomingMessage } from 'node:http';
import { prisma } from '@framelogic/database';
import { AccessTokenVerifier } from './access-token-verifier.js';

const authenticated = Symbol('authenticated');
export type AuthenticatedUser = Readonly<{
  id: string;
  [authenticated]: string;
}>;
type GuardedRequest = IncomingMessage & { [authenticated]?: AuthenticatedUser };

export function authenticatedUserId(user: AuthenticatedUser): string {
  if (!user?.id || user[authenticated] !== user.id)
    throw new InternalServerErrorException('Ocurrió un error interno.');
  return user.id;
}

export function currentUserFrom(request: GuardedRequest): AuthenticatedUser {
  const user = request[authenticated];
  if (!user)
    throw new InternalServerErrorException('Ocurrió un error interno.');
  return user;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) =>
    currentUserFrom(ctx.switchToHttp().getRequest<GuardedRequest>()),
);

const unavailableCodes = new Set<unknown>(['P1001', 'P1002', 'P1017', 'P2024']);
const unavailableKinds = new Set<unknown>([
  'DatabaseNotReachable',
  'ConnectionClosed',
  'SocketTimeout',
]);

function databaseUnavailable(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === 'PrismaClientKnownRequestError' && 'code' in error)
    return unavailableCodes.has(error.code);
  if (error.name === 'PrismaClientInitializationError' && 'errorCode' in error)
    return unavailableCodes.has(error.errorCode);
  const cause = error.cause;
  return (
    error.name === 'DriverAdapterError' &&
    typeof cause === 'object' &&
    cause !== null &&
    'kind' in cause &&
    unavailableKinds.has(cause.kind)
  );
}

@Injectable()
export class ApprovedUserGuard implements CanActivate {
  constructor(private readonly verifier: AccessTokenVerifier) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<GuardedRequest>();
    delete request[authenticated];
    const token = await this.verifier.verify(request.headers.authorization);
    const state = await this.loadState(token.sub);
    this.verifier.assertCurrent(token, state, 'user');
    request[authenticated] = Object.freeze({
      id: token.sub,
      [authenticated]: token.sub,
    });
    return true;
  }

  private async loadState(id: string) {
    try {
      return await prisma.user.findUnique({
        where: { id },
        select: { id: true, approved: true, tokenVersion: true },
      });
    } catch (error) {
      if (databaseUnavailable(error))
        throw new ServiceUnavailableException(
          'El servicio de autorización no está disponible.',
        );
      throw new InternalServerErrorException('Ocurrió un error interno.');
    }
  }
}
