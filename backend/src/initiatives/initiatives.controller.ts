import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { InitiativesService } from './initiatives.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('initiatives')
@UseGuards(JwtAuthGuard)
export class InitiativesController {
  constructor(private readonly initiativesService: InitiativesService) {}

  @Post()
  create() {
    return this.initiativesService.create();
  }

  @Get()
  findAll() {
    return this.initiativesService.findAll();
  }

  @Post(':id/join')
  toggleJoin() {
    return this.initiativesService.toggleJoin();
  }
}
