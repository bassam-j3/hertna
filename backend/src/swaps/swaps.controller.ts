import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  Request,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { SwapsService } from './swaps.service';
import { ConsentsService } from './consents.service';
import { DisputesService } from '../disputes/disputes.service';
import { CreateSwapDto } from './dto/create-swap.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { AuthenticatedRequest } from '../auth/auth-policy';

@Controller('swaps')
@UseGuards(JwtAuthGuard)
export class SwapsController {
  constructor(
    private readonly swapsService: SwapsService,
    private readonly consents: ConsentsService,
    private readonly disputes: DisputesService,
  ) {}

  @Post()
  create(
    @Body() createSwapDto: CreateSwapDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.swapsService.create(createSwapDto, req.user.userId);
  }

  @Get('my-swaps')
  findMySwaps(@Request() req: AuthenticatedRequest) {
    return this.swapsService.findMySwaps(req.user.userId);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.swapsService.findOne(id, req.user.userId);
  }

  @Post(':id/terms')
  proposeTerms(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.swapsService.proposeTerms(id, req.user.userId, body);
  }

  @Post(':id/accept')
  accept(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.swapsService.accept(id, req.user.userId, body);
  }

  @Post(':id/terms/:version/acknowledgments')
  acknowledge(
    @Param('id') id: string,
    @Param('version') version: string,
    @Body() body: Record<string, unknown>,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.swapsService.acknowledgeTerms(
      id,
      req.user.userId,
      Number(version),
      body,
    );
  }

  @Post(':id/handover')
  handover(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.swapsService.handover(id, req.user.userId, body);
  }

  @Post(':id/fulfillment')
  fulfillment(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.swapsService.fulfillment(id, req.user.userId, body);
  }

  @Post(':id/withdraw')
  withdraw(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.swapsService.withdraw(id, req.user.userId, body);
  }

  @Post(':id/decline')
  decline(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.swapsService.decline(id, req.user.userId, body);
  }

  @Post(':id/cancel')
  cancel(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.swapsService.cancel(id, req.user.userId, body);
  }

  // disclosures
  @Put(':id/disclosures/:scope')
  upsertDisclosure(
    @Param('id') id: string,
    @Param('scope') scope: string,
    @Body() body: Record<string, unknown>,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.consents.upsertDisclosure(id, req.user.userId, scope, body);
  }

  // consents
  @Put(':id/consents/:scope')
  grantConsent(
    @Param('id') id: string,
    @Param('scope') scope: string,
    @Body() body: Record<string, unknown>,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.consents.grantConsent(id, req.user.userId, scope, body);
  }

  @Delete(':id/consents/:scope')
  revokeConsent(
    @Param('id') id: string,
    @Param('scope') scope: string,
    @Body() body: { reason?: string },
    @Request() req: AuthenticatedRequest,
  ) {
    return this.consents.revokeConsent(
      id,
      req.user.userId,
      scope,
      body?.reason,
    );
  }

  @Get(':id/counterpart-disclosures')
  async counterpartDisclosures(
    @Param('id') id: string,
    @Request() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader('Cache-Control', 'no-store');
    return this.consents.readCounterpartDisclosures(id, req.user.userId);
  }

  @Get(':id/my-disclosures')
  async ownDisclosures(
    @Param('id') id: string,
    @Request() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader('Cache-Control', 'no-store');
    return this.consents.readOwnDisclosures(id, req.user.userId);
  }

  @Post(':id/disputes')
  openDispute(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.disputes.openCase(id, req.user.userId, body);
  }

  @Patch(':id/status')
  updateStatus() {
    return this.swapsService.updateStatus();
  }
}
