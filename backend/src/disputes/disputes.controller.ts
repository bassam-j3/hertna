import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  UseGuards,
  Request,
  UseInterceptors,
  UploadedFile,
  Res,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { AuthenticatedRequest } from '../auth/auth-policy';
import { DisputesService } from './disputes.service';
import type { StrictUploadedFile } from '../upload/interfaces/uploaded-file.interface';
import type { Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import {
  THROTTLE_TTL_MS,
  THROTTLE_UPLOAD_LIMIT,
} from '../security/rate-limit';

@Controller('disputes')
@UseGuards(JwtAuthGuard)
export class DisputesController {
  constructor(private readonly disputes: DisputesService) {}

  @Get(':id')
  getCase(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.disputes.getCase(id, req.user.userId);
  }

  @Post(':id/submissions')
  addSubmission(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.disputes.addSubmission(id, req.user.userId, body);
  }

  @Post(':id/evidence')
  @Throttle({
    default: { limit: THROTTLE_UPLOAD_LIMIT, ttl: THROTTLE_TTL_MS },
  })
  @UseInterceptors(FileInterceptor('file'))
  addEvidence(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @UploadedFile() file: StrictUploadedFile,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.disputes.linkEvidence(id, req.user.userId, body, file);
  }

  @Get(':id/evidence/:evidenceId')
  async readEvidence(
    @Param('id') id: string,
    @Param('evidenceId') evidenceId: string,
    @Request() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    const result = await this.disputes.readEvidence(
      id,
      evidenceId,
      req.user.userId,
    );
    res.setHeader('Content-Type', result.mediaType);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${result.filename}"`,
    );
    res.setHeader('Cache-Control', 'no-store, private');
    res.send(result.buffer);
  }

  @Post(':id/appeal')
  appeal(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.disputes.appeal(id, req.user.userId, body);
  }
}
