import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Request,
  UseGuards,
} from '@nestjs/common';
import { InitiativesService } from './initiatives.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { AuthenticatedRequest } from '../auth/auth-policy';

@Controller('initiatives')
@UseGuards(JwtAuthGuard)
export class InitiativesController {
  constructor(private readonly initiativesService: InitiativesService) {}

  @Post()
  create(
    @Request() req: AuthenticatedRequest,
    @Body() body: Record<string, unknown>,
  ) {
    return this.initiativesService.create(req.user, body);
  }

  @Patch(':id')
  update(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.initiativesService.update(req.user, id, body);
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.initiativesService.approve(req.user, id, body ?? {});
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.initiativesService.reject(req.user, id, body ?? {});
  }

  @Get()
  findAll(@Request() req: AuthenticatedRequest) {
    return this.initiativesService.findAll(req.user);
  }

  @Get(':id')
  findOne(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.initiativesService.findOne(req.user, id);
  }

  @Get(':id/venue')
  @Header('Cache-Control', 'no-store')
  venue(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.initiativesService.venue(req.user, id);
  }

  @Put(':id/membership')
  join(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.initiativesService.join(req.user, id);
  }

  @Delete(':id/membership')
  leave(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.initiativesService.leave(req.user, id);
  }

  @Post(':id/start')
  @HttpCode(200)
  start(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.initiativesService.start(req.user, id);
  }

  @Post(':id/complete')
  @HttpCode(200)
  complete(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.initiativesService.complete(req.user, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.initiativesService.cancel(req.user, id, body ?? {});
  }
}
