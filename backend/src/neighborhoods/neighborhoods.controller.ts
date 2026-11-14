import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { NeighborhoodsService } from './neighborhoods.service';

@Controller('neighborhoods')
@UseGuards(JwtAuthGuard)
export class NeighborhoodsController {
  constructor(private readonly neighborhoodsService: NeighborhoodsService) {}

  // Authenticated canonical neighborhood browse: enabled, non-archived rows
  // with centroid estimates only. No arbitrary point search or user origin.
  @Get()
  findAll() {
    return this.neighborhoodsService.listEnabled();
  }
}
