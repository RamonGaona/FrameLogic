import { HttpException, Logger, type ArgumentsHost } from '@nestjs/common';
import { BaseExceptionFilter, HttpAdapterHost } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthExceptionFilter } from './auth-exception.filter.js';
import { AuthHttpException, authError } from './auth-errors.js';

describe('AuthExceptionFilter', () => {
  const adapter = new ExpressAdapter();
  const adapterHost = new HttpAdapterHost();
  adapterHost.httpAdapter = adapter;
  const filter = new AuthExceptionFilter(adapterHost);
  const request = {
    method: 'POST',
    originalUrl: '/auth/login',
    body: { password: 'VALOR_DE_PRUEBA' },
    headers: { authorization: 'VALOR_DE_PRUEBA' },
  };
  const response = { headersSent: false };
  const hostFor = (method: string, originalUrl: string) =>
    ({
      switchToHttp: () => ({
        getRequest: () =>
          Object.assign(Object.create(adapter.getInstance().request), {
            ...request,
            method,
            originalUrl,
            url: originalUrl,
          }),
        getResponse: () => response,
      }),
    }) as ArgumentsHost;
  const host = hostFor(request.method, request.originalUrl);

  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['POST', '/PrOjEcTs/?q=1'],
    ['GET', '/projects?limit=10'],
    ['GET', '/projects/a%2Fb/'],
    ['HEAD', '/projects'],
    ['HEAD', '/projects/a%2Fb'],
    ['PATCH', '/projects/id'],
    ['DELETE', '/projects/id'],
    ['POST', 'http://example.test/PrOjEcTs/?q=1'],
    ['GET', 'http://example.test/PROJECTS/a%2Fb/?q=1'],
    ['HEAD', 'http://example.test/projects/id'],
  ])(
    'normaliza %s %s sin propagar el cuerpo interno',
    (method, originalUrl) => {
      const reply = vi
        .spyOn(adapter, 'reply')
        .mockImplementation(() => undefined);
      filter.catch(
        new HttpException({ message: 'privado', issues: ['privado'] }, 400),
        hostFor(method, originalUrl),
      );
      expect(reply).toHaveBeenCalledExactlyOnceWith(
        response,
        { message: 'La solicitud de proyectos no es válida.' },
        400,
      );
    },
  );

  it.each([
    ['POST', '/projects/p/files'],
    ['GET', '/projects/p/files/'],
    ['GET', '/files/f'],
    ['DELETE', '/files/f'],
    ['GET', 'http://example.test/projects/p/files'],
    ['POST', 'http://example.test/projects/p/files/'],
  ])('reconoce la ruta de archivos %s %s', (method, originalUrl) => {
    const reply = vi
      .spyOn(adapter, 'reply')
      .mockImplementation(() => undefined);
    filter.catch(
      new HttpException('detalle privado', 400),
      hostFor(method, originalUrl),
    );
    expect(reply).toHaveBeenCalledExactlyOnceWith(
      response,
      { message: 'La solicitud de archivos no es válida.' },
      400,
    );
  });

  it.each([
    ['POST', '/projects/id'],
    ['PATCH', '/projects'],
    ['DELETE', '/projects'],
    ['PUT', '/projects/id'],
    ['GET', '/projects-extra'],
    ['GET', '/projects//'],
    ['GET', '/projects/id//'],
    ['GET', '/health'],
    ['PUT', 'http://example.test/projects/id'],
    ['GET', 'http://example.test/outside/../projects'],
    ['GET', 'http://example.test/auth/login'],
    ['POST', 'http://example.test/auth/login-extra'],
  ])(
    'delega %s %s al filtro base sin cambiar la excepción',
    (method, originalUrl) => {
      const baseCatch = vi
        .spyOn(BaseExceptionFilter.prototype, 'catch')
        .mockImplementation(() => {});
      const foreignHost = hostFor(method, originalUrl);
      const error = new HttpException(
        { message: 'Respuesta de otra ruta' },
        422,
      );
      filter.catch(error, foreignHost);
      expect(baseCatch).toHaveBeenCalledExactlyOnceWith(error, foreignHost);
    },
  );

  it.each([
    ['tokenRequired', 'Se requiere un token de acceso.'],
    ['invalidToken', 'Token de acceso inválido.'],
    ['invalidOrExpiredToken', 'Token de acceso inválido o vencido.'],
    ['expiredToken', 'Token de acceso vencido.'],
  ] as const)('conserva el mensaje de sesión %s', (key, message) => {
    const reply = vi
      .spyOn(adapter, 'reply')
      .mockImplementation(() => undefined);
    filter.catch(authError(key), hostFor('GET', '/projects'));
    expect(reply).toHaveBeenCalledExactlyOnceWith(response, { message }, 401);
  });

  it('clasifica login absoluto como operación de Auth', () => {
    const reply = vi
      .spyOn(adapter, 'reply')
      .mockImplementation(() => undefined);
    const base = vi
      .spyOn(BaseExceptionFilter.prototype, 'catch')
      .mockImplementation(() => {});
    filter.catch(
      new HttpException('Detalle de prueba', 422),
      hostFor('POST', 'http://example.test/auth/login'),
    );
    expect(base).not.toHaveBeenCalled();
    expect(reply).toHaveBeenCalledExactlyOnceWith(
      response,
      { message: 'No se pudo procesar la solicitud.' },
      422,
    );
  });

  it('sanea mensajes ajenos al guard y conserva otros códigos HTTP', () => {
    const reply = vi
      .spyOn(adapter, 'reply')
      .mockImplementation(() => undefined);
    const projectHost = hostFor('GET', '/projects');
    filter.catch(
      new AuthHttpException({ message: 'privado' }, 401),
      projectHost,
    );
    expect(reply).toHaveBeenNthCalledWith(
      1,
      response,
      { message: 'Token de acceso inválido.' },
      401,
    );
    filter.catch(new HttpException({ message: 'privado' }, 422), projectHost);
    expect(reply).toHaveBeenNthCalledWith(
      2,
      response,
      { message: 'No se pudo procesar la solicitud.' },
      422,
    );
  });

  it('registra solo la operación y el estado ante una excepción inesperada', () => {
    const reply = vi
      .spyOn(adapter, 'reply')
      .mockImplementation(() => undefined);
    const log = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});

    filter.catch(new Error('DETALLE_INTERNO_DE_PRUEBA'), host);

    expect(reply).toHaveBeenCalledExactlyOnceWith(
      response,
      { message: 'Ocurrió un error interno.' },
      500,
    );
    expect(log).toHaveBeenCalledExactlyOnceWith({
      event: 'auth_request_failed',
      operation: 'login',
      status: 500,
    });
  });

  it('conserva el estado de una excepción HTTP sin confiar en su cuerpo', () => {
    const reply = vi
      .spyOn(adapter, 'reply')
      .mockImplementation(() => undefined);
    const exception = new HttpException(
      {
        message: 'DETALLE_INTERNO_DE_PRUEBA',
        issues: ['DETALLE_INTERNO_DE_PRUEBA'],
        error: 'DETALLE_INTERNO_DE_PRUEBA',
      },
      422,
    );

    filter.catch(exception, host);

    expect(reply).toHaveBeenCalledExactlyOnceWith(
      response,
      { message: 'No se pudo procesar la solicitud.' },
      422,
    );
  });
});
