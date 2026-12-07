import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApprovedUserGuard,
  CurrentUser,
  type AuthenticatedUser,
} from '../auth/approved-user.guard.js';
import { ProjectsService } from './projects.service.js';

@Controller('projects')
@UseGuards(ApprovedUserGuard)
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    return this.projects.create(user, body);
  }

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.projects.list(user);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthenticatedUser, @Param() params: unknown) {
    return this.projects.get(user, params);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.projects.update(user, id, body);
  }

  @Delete(':id')
  delete(@CurrentUser() user: AuthenticatedUser, @Param() params: unknown) {
    return this.projects.delete(user, params);
  }
}
