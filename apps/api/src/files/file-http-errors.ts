import type { Request } from 'express';
import { HttpException } from '@nestjs/common';
import { AuthHttpException } from '../auth/auth-errors.js';

const messages: Record<number, string> = {
  400: 'La solicitud de archivos no es válida.',
  401: 'Token de acceso inválido.',
  403: 'Acceso denegado.',
  404: 'Recurso no encontrado.',
  413: 'El archivo supera el tamaño permitido.',
  500: 'Ocurrió un error interno.',
  503: 'El servicio de archivos no está disponible.',
};

export function isFileRoute(method: string, request: Request) {
  let path: string | undefined;
  try {
    path = request.path?.replace(/\/$/, '').toLowerCase();
  } catch {
    return false;
  }
  if (path === undefined) return false;
  const read = method === 'GET' || method === 'HEAD';
  if (/^\/projects\/[^/]+\/files$/.test(path)) return read || method === 'POST';
  return /^\/files\/[^/]+$/.test(path) && (read || method === 'DELETE');
}

export function fileErrorMessage(error: unknown, status: number) {
  if (error instanceof AuthHttpException && (status === 401 || status === 403))
    return error.body.message;
  if (
    status === 503 &&
    error instanceof HttpException &&
    error.message === 'El servicio de autorización no está disponible.'
  )
    return error.message;
  return messages[status] ?? messages[500];
}
