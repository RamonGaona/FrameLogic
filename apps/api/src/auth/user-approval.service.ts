import { Injectable, Logger } from '@nestjs/common';
import {
  AccessTokenVerifier,
  assertSessionIntegrity,
  terminalVersion,
} from './access-token-verifier.js';
import {
  setUserApprovalSchema,
  type SetUserApprovalResponse,
} from '@framelogic/contracts';
import { prisma } from '@framelogic/database';
import { readApiEnv } from './api-env.js';
import { authError, validateAuthBody } from './auth-errors.js';

const publicUserFields = {
  id: true,
  name: true,
  email: true,
  approved: true,
  updatedAt: true,
} as const;
const maxAttempts = 3;

@Injectable()
export class UserApprovalService {
  private readonly logger = new Logger(UserApprovalService.name);
  private readonly operatorIds = readOperatorIds();

  constructor(private readonly verifier: AccessTokenVerifier) {}

  async setApproval(
    authorization: string | undefined,
    body: unknown,
  ): Promise<SetUserApprovalResponse> {
    const operatorIds = this.operatorIds;
    if (!operatorIds) {
      throw authError('approvalUnavailable');
    }

    const token = await this.verifier.verify(authorization);
    for (let attempt = 1; ; attempt++) {
      if (!operatorIds.has(token.sub)) throw authError('approvalForbidden');
      try {
        const user = await prisma.$transaction(
          async (tx) => {
            // La autorización se vuelve a comprobar en cada intento, dentro de la transacción.
            this.verifier.assertUnexpired(token);
            const operator = await tx.user.findUnique({
              where: { id: token.sub },
              select: { id: true, approved: true, tokenVersion: true },
            });
            this.verifier.assertCurrent(token, operator, 'operator');

            const { id, approved } = validateAuthBody(
              setUserApprovalSchema,
              body,
              'approval',
            );
            if (id === token.sub && !approved) {
              throw authError('selfBlock');
            }

            const target = await tx.user.findUnique({
              where: { id },
              select: { ...publicUserFields, tokenVersion: true },
            });
            if (!target) {
              throw authError('accountNotFound');
            }
            assertSessionIntegrity(target);
            if (approved && target.tokenVersion === terminalVersion)
              throw authError('terminalAccount');
            if (target.approved === approved) {
              return target;
            }

            return tx.user.update({
              where: { id },
              data: approved
                ? { approved }
                : { approved, tokenVersion: { increment: 1 } },
              select: publicUserFields,
            });
          },
          { isolationLevel: 'Serializable' },
        );

        this.logger.log({
          event: 'user_approval',
          actorId: token.sub,
          targetId: user.id,
          approved: user.approved,
          outcome: 'success',
        });
        return {
          id: user.id,
          name: user.name,
          email: user.email,
          approved: user.approved,
          updatedAt: user.updatedAt.toISOString(),
        };
      } catch (error) {
        const code =
          typeof error === 'object' && error !== null && 'code' in error
            ? error.code
            : undefined;
        if (code === 'P2025') {
          throw authError('accountNotFound');
        }
        if (code !== 'P2034' && !isAdapterWriteConflict(error)) {
          throw error;
        }
        if (attempt === maxAttempts) {
          throw authError('approvalConflict');
        }
      }
    }
  }
}

function readOperatorIds(): ReadonlySet<string> | undefined {
  let value: string | undefined;
  try {
    value = readApiEnv('APPROVAL_OPERATOR_IDS');
  } catch {
    // Una configuración administrativa inaccesible debe dejar la ruta en 503.
    return undefined;
  }

  const entries = value?.split(',').map((id) => id.trim()) ?? [];
  const ids = new Set(entries);
  if (entries.length === 3 && ids.size === 3 && !ids.has('')) {
    return ids;
  }
}

function isAdapterWriteConflict(error: unknown): boolean {
  // Prisma 7 puede propagar el error del adaptador directamente al fallar COMMIT.
  if (!(error instanceof Error) || error.name !== 'DriverAdapterError') {
    return false;
  }

  const cause = error.cause;
  return (
    typeof cause === 'object' &&
    cause !== null &&
    'kind' in cause &&
    cause.kind === 'TransactionWriteConflict'
  );
}
