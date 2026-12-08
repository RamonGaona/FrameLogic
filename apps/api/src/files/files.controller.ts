import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import {
  ApprovedUserGuard,
  CurrentUser,
  type AuthenticatedUser,
} from '../auth/approved-user.guard.js';
import { FilesService, invalid } from './files.service.js';

// El límite operativo es configurable mientras el equipo fija el valor de despliegue.
function uploadLimitBytes() {
  const limit = Number(process.env.FILES_MAX_BYTES ?? 16 * 1024 * 1024);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 2147483647) {
    throw new Error('FILES_MAX_BYTES debe estar entre 1 y 2147483647.');
  }
  return limit;
}

@Controller()
@UseGuards(ApprovedUserGuard)
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Post('projects/:projectId/files')
  @UseInterceptors(
    FileInterceptor('file', {
      defParamCharset: 'utf8',
      limits: {
        files: 1,
        fields: 1,
        fileSize: uploadLimitBytes(),
        fieldSize: 2048,
        fieldNestingDepth: 0,
      },
    }),
  )
  upload(
    @CurrentUser() user: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Body() body: Record<string, unknown> | undefined,
    @UploadedFile() file?: { originalname: string; buffer: Buffer },
  ) {
    if (!file) throw invalid();
    return this.files.upload(user, projectId, body ?? {}, file);
  }

  @Get('projects/:projectId/files')
  list(@CurrentUser() user: AuthenticatedUser, @Param() params: unknown) {
    return this.files.list(user, params);
  }

  @Get('files/:id')
  async download(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { name, bytes } = await this.files.download(user, params);
    const encoded = encodeURIComponent(name).replace(
      /['()*]/g,
      (c) => '%' + c.charCodeAt(0).toString(16),
    );
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(bytes, {
      type: 'application/octet-stream',
      disposition: "attachment; filename*=UTF-8''" + encoded,
      length: bytes.length,
    });
  }

  @Delete('files/:id')
  delete(@CurrentUser() user: AuthenticatedUser, @Param() params: unknown) {
    return this.files.delete(user, params);
  }
}
