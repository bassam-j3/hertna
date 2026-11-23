import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  UseGuards,
  Request,
} from '@nestjs/common';
import { RatingsService } from './ratings.service';
import { CreateRatingDto } from './dto/create-rating.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { AuthenticatedRequest } from '../auth/auth-policy';

@Controller('ratings')
@UseGuards(JwtAuthGuard)
export class RatingsController {
  constructor(private readonly ratingsService: RatingsService) {}

  @Post()
  create(
    @Body() createRatingDto: CreateRatingDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.ratingsService.create(createRatingDto, req.user.userId);
  }

  @Get()
  findAll() {
    return this.ratingsService.findAll();
  }

  // Aggregate-only reputation: no rating rows, comments or exchange links.
  @Get('users/:userId/reputation')
  reputation(@Param('userId') userId: string) {
    return this.ratingsService.reputationFor(userId);
  }
}
