import {
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { prisma } from '@framelogic/database';
import {
  ApprovedUserGuard,
  CurrentUser,
  type AuthenticatedUser,
} from '../../src/auth/approved-user.guard.js';
import { AuthModule } from '../../src/auth/auth.module.js';
import {
  ownedFile,
  ownedProject,
  projectsOwnedBy,
} from '../../src/auth/resource-ownership.js';

@Controller('test/ownership')
@UseGuards(ApprovedUserGuard)
export class OwnershipProbe {
  entries = 0;

  @Get('identity')
  identity(@CurrentUser() user: AuthenticatedUser) {
    this.entries++;
    return { id: user.id };
  }

  @Get('projects')
  list(@CurrentUser() user: AuthenticatedUser): Promise<{ id: string }[]> {
    return prisma.project.findMany({
      where: projectsOwnedBy(user),
      select: { id: true },
      orderBy: { id: 'asc' },
    });
  }

  @Get('projects/:projectId')
  async project(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') id: string,
  ) {
    const project = await prisma.project.findFirst({
      where: ownedProject(user, id),
      select: { id: true },
    });
    if (!project) throw new NotFoundException('Recurso no encontrado.');
    return project;
  }

  @Get('projects/:projectId/files/:fileId')
  async file(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Param('fileId') id: string,
  ) {
    const file = await prisma.file.findFirst({
      where: ownedFile(user, projectId, id),
      select: { id: true },
    });
    if (!file) throw new NotFoundException('Recurso no encontrado.');
    return file;
  }

  @Patch('projects/:projectId/files/:fileId')
  async mark(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Param('fileId') id: string,
  ) {
    const result = await prisma.file.updateMany({
      where: ownedFile(user, projectId, id),
      data: { name: 'revisado.txt' },
    });
    if (!result.count) throw new NotFoundException('Recurso no encontrado.');
    return { id };
  }
}

@Module({ imports: [AuthModule], controllers: [OwnershipProbe] })
export class OwnershipProbeModule {}
