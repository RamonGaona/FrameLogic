import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
} from '@nestjs/common';
import { BaseExceptionFilter, HttpAdapterHost } from '@nestjs/core';
import type { Request } from 'express';
import { fileErrorMessage, isFileRoute } from '../files/file-http-errors.js';
import { AuthHttpException, authError } from './auth-errors.js';

const authRoutes = new Map([
  ['POST /auth/register', 'register'],
  ['POST /auth/login', 'login'],
  ['PATCH /internal/users/approval', 'approval'],
]);

const invalidTokenMessage = authError('invalidToken').body.message;
const accessTokenMessages = new Set([
  authError('tokenRequired').body.message,
  invalidTokenMessage,
  authError('invalidOrExpiredToken').body.message,
  authError('expiredToken').body.message,
]);

const projectErrorMessages = new Map([
  [HttpStatus.BAD_REQUEST, 'La solicitud de proyectos no es válida.'],
  [HttpStatus.UNAUTHORIZED, invalidTokenMessage],
  [HttpStatus.FORBIDDEN, 'Acceso denegado.'],
  [HttpStatus.NOT_FOUND, 'Recurso no encontrado.'],
  [
    HttpStatus.CONFLICT,
    'No se puede eliminar el proyecto porque contiene archivos.',
  ],
  [
    HttpStatus.PAYLOAD_TOO_LARGE,
    'El cuerpo de la solicitud supera el tamaño permitido.',
  ],
  [HttpStatus.INTERNAL_SERVER_ERROR, 'Ocurrió un error interno.'],
  [
    HttpStatus.SERVICE_UNAVAILABLE,
    'El servicio de autorización no está disponible.',
  ],
]);

function isProjectRoute(method: string, request: Request): boolean {
  // request.path y el router de Express usan el mismo pathname, sin decodificarlo.
  let path: string | undefined;
  try {
    path = request.path?.replace(/\/$/, '').toLowerCase();
  } catch {
    return false;
  }
  if (path === undefined) return false;

  const isRead = method === 'GET' || method === 'HEAD';
  if (path === '/projects') return isRead || method === 'POST';
  // Express delimita el segmento antes de decodificar el parámetro.
  return (
    /^\/projects\/[^/]+$/.test(path) &&
    (isRead || method === 'PATCH' || method === 'DELETE')
  );
}

function projectErrorMessage(exception: unknown, status: HttpStatus): string {
  if (
    status === HttpStatus.UNAUTHORIZED &&
    exception instanceof AuthHttpException &&
    accessTokenMessages.has(exception.body.message)
  ) {
    return exception.body.message;
  }
  return projectErrorMessages.get(status) ?? fallbackMessage(status);
}

@Catch()
export class AuthExceptionFilter extends BaseExceptionFilter<unknown> {
  private readonly logger = new Logger(AuthExceptionFilter.name);

  constructor(private readonly adapterHost: HttpAdapterHost) {
    super();
  }

  override catch(exception: unknown, host: ArgumentsHost): void {
    const { httpAdapter } = this.adapterHost;
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request>();
    const method = httpAdapter.getRequestMethod(request);
    const path = httpAdapter
      .getRequestUrl(request)
      .split('?', 1)[0]
      .replace(/\/$/, '')
      .toLowerCase();
    const operation = authRoutes.get(`${method} ${path}`);
    const projectRoute = !operation && isProjectRoute(method, request);
    const fileRoute = !operation && isFileRoute(method, request);
    if (!operation && !projectRoute && !fileRoute) {
      return super.catch(exception, host);
    }

    const status = this.getStatus(exception);
    const message = projectRoute
      ? projectErrorMessage(exception, status)
      : fileRoute
        ? fileErrorMessage(exception, status)
        : exception instanceof AuthHttpException
          ? exception.body.message
          : fallbackMessage(status);
    const issues =
      operation &&
      status === HttpStatus.BAD_REQUEST &&
      exception instanceof AuthHttpException
        ? exception.body.issues
        : undefined;
    const body = issues ? { message, issues } : { message };

    if (
      status >= HttpStatus.INTERNAL_SERVER_ERROR &&
      !(exception instanceof AuthHttpException)
    ) {
      this.logger.error(
        projectRoute
          ? { event: 'project_request_failed', method, status }
          : fileRoute
            ? { event: 'file_request_failed', method, status }
            : { event: 'auth_request_failed', operation, status },
      );
    }

    const response = ctx.getResponse();
    if (httpAdapter.isHeadersSent(response)) {
      httpAdapter.end(response);
      return;
    }
    httpAdapter.reply(response, body, status);
  }

  private getStatus(exception: unknown): number {
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : this.isHttpError(exception)
          ? exception.statusCode
          : undefined;
    if (
      typeof status === 'number' &&
      Number.isInteger(status) &&
      status >= 400 &&
      status < 600
    ) {
      return status;
    }
    return HttpStatus.INTERNAL_SERVER_ERROR;
  }
}

function fallbackMessage(status: number): string {
  if (status === HttpStatus.BAD_REQUEST) {
    return 'El cuerpo de la solicitud no es válido.';
  }
  if (status === HttpStatus.PAYLOAD_TOO_LARGE) {
    return 'El cuerpo de la solicitud supera el tamaño permitido.';
  }
  return status >= HttpStatus.INTERNAL_SERVER_ERROR
    ? 'Ocurrió un error interno.'
    : 'No se pudo procesar la solicitud.';
}
