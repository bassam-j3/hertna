import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Res,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SessionsService } from '../auth/sessions.service';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { UploadService } from './upload.service';
import { FileValidationPipe } from './pipes/file-validation.pipe';
import type { StrictUploadedFile } from './interfaces/uploaded-file.interface';
import type { Response } from 'express';

@Controller()
export class UploadController {
  constructor(
    private readonly uploadService: UploadService,
    private readonly sessions: SessionsService,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  @Post('uploads')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(FileInterceptor('file'))
  async upload(
    @Req() req: any,
    @UploadedFile(
      new FileValidationPipe({
        maxSizeBytes: 5 * 1024 * 1024,
        allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
      }),
    )
    file: StrictUploadedFile,
    @Body('visibility') visibility?: string,
    @Query('visibility') visibilityQuery?: string,
    @Body('purpose') purpose?: string,
    @Body('pathPrefix') pathPrefix?: string,
  ) {
    const resolvedVisibility =
      visibility ||
      visibilityQuery ||
      req?.body?.visibility ||
      req?.query?.visibility;
    const vis = resolvedVisibility === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC';
    return this.uploadService.uploadFile(
      file,
      'uploads',
      pathPrefix || '',
      vis as any,
      purpose || 'REQUEST_IMAGE',
      req.user?.id,
    );
  }

  @Get('media/:id')
  async readMedia(
    @Param('id') id: string,
    @Req() req: any,
    @Res() res: Response,
  ) {
    const authHeader = req.headers?.authorization;
    let actorId: string | undefined;
    let actorRole: string | undefined;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      try {
        const payload = this.jwtService.verify(token) as { sub?: string };
        if (payload?.sub) {
          const user = await this.prisma.user.findUnique({
            where: { id: payload.sub },
            select: { id: true, role: true, userType: true },
          });
          if (user) {
            actorId = user.id;
            actorRole = (user as any).role || (user as any).userType;
          }
        }
      } catch {
        // invalid token -> unauthenticated
      }
    }
    if (!actorId && req.user) {
      actorId = req.user.id;
      actorRole = req.user.role || req.user.userType;
    }

    try {
      const result = await this.uploadService.readObject(
        id,
        actorId,
        actorRole,
      );
      res.setHeader('Content-Type', result.mediaType);
      res.setHeader('Content-Length', result.buffer.length);
      if (result.visibility === 'PRIVATE') {
        res.setHeader('Cache-Control', 'no-store, private');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=3600');
      }
      res.send(result.buffer);
    } catch (err: any) {
      const status = err?.status || 500;
      res
        .status(status)
        .json({ statusCode: status, message: err?.message || 'Error' });
    }
  }

  @Delete('uploads/:id')
  @UseGuards(JwtAuthGuard)
  async purge(@Param('id') id: string, @Req() req: any) {
    return this.uploadService.purgeObject(
      id,
      req.user?.id,
      req.user?.role || req.user?.userType,
    );
  }

  @Get('storage/health')
  async health() {
    return this.uploadService.healthCheck();
  }
}
