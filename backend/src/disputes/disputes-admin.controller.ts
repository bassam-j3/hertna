import {
  Controller,
  Post,
  Body,
  Param,
  UseGuards,
  Request,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { AuthenticatedRequest } from '../auth/auth-policy';
import { DisputesService } from './disputes.service';

@Controller('admin/disputes')
@UseGuards(JwtAuthGuard)
export class DisputesAdminController {
  constructor(private readonly disputes: DisputesService) {}

  @Post(':id/assignments')
  assign(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.disputes.assignStaff(id, req.user.userId, body);
  }

  @Post(':id/assignments/:assignmentId/revoke')
  revoke(
    @Param('id') id: string,
    @Param('assignmentId') assignmentId: string,
    @Body() body: Record<string, unknown>,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.disputes.revokeAssignment(
      id,
      assignmentId,
      req.user.userId,
      body?.reason as string | undefined,
    );
  }

  @Post(':id/decisions')
  decision(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.disputes.recordDecision(id, req.user.userId, body);
  }

  @Post(':id/notices')
  notice(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.disputes.recordNotice(
      id,
      String(body?.decisionId),
      req.user.userId,
      body,
    );
  }

  @Post(':id/supervised-statements')
  supervised(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.disputes.supervisedStatement(id, req.user.userId, body);
  }

  @Post(':id/appeal-review')
  appealReview(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.disputes.appealReview(id, req.user.userId, body);
  }

  @Post(':id/finalize')
  finalize(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.disputes.finalize(id, req.user.userId);
  }

  @Post(':id/purge')
  purge(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.disputes.purgeEvidence(id, req.user.userId);
  }

  @Post(':id/purge-history')
  purgeHistory(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.disputes.purgeDecisionHistory(
      id,
      req.user.userId,
      Number(body?.expectedVersion),
    );
  }
}
