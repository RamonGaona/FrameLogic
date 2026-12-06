import { NotFoundException } from '@nestjs/common';
import {
  authenticatedUserId,
  type AuthenticatedUser,
} from './approved-user.guard.js';

export function projectsOwnedBy(user: AuthenticatedUser) {
  return { ownerId: authenticatedUserId(user) };
}

export function filesOwnedBy(user: AuthenticatedUser) {
  return { project: projectsOwnedBy(user) };
}

// Prisma puede omitir valores undefined en un filtro. Una operación individual
// exige identificadores concretos incluso si la invoca código sin tipos.
function resourceId(id: string): string {
  if (typeof id !== 'string' || !id.trim())
    throw new NotFoundException('Recurso no encontrado.');
  return id;
}

export function ownedProject(user: AuthenticatedUser, id: string) {
  return { id: resourceId(id), ...projectsOwnedBy(user) };
}

export function ownedFile(
  user: AuthenticatedUser,
  projectId: string,
  id: string,
) {
  return {
    id: resourceId(id),
    projectId: resourceId(projectId),
    ...filesOwnedBy(user),
  };
}
