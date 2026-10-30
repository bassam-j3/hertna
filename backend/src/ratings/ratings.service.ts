import { Injectable, NotFoundException } from '@nestjs/common';
import { CreateRatingDto } from './dto/create-rating.dto';
import { PrismaService } from '../prisma/prisma.service';
import { PostType } from '@prisma/client';
import { RATING_BROWSE_SELECT } from '../common/projections/resource.projections';

@Injectable()
export class RatingsService {
  constructor(private prisma: PrismaService) {}

  async create(createRatingDto: CreateRatingDto, authorId: string) {
    const { rating, comment, category, swapItemId, targetUserId } =
      createRatingDto;
    if (swapItemId) {
      const swap = await this.prisma.swapItem.findFirst({
        where: {
          id: swapItemId,
          post: { isAnonymous: false, type: PostType.REQUEST },
        },
        select: { id: true },
      });
      if (!swap) throw new NotFoundException('RATING_RESOURCE_UNAVAILABLE');
    }

    // Create the rating
    const newRating = await this.prisma.rating.create({
      data: {
        rating,
        comment,
        category,
        swapItemId,
        authorId,
        targetUserId,
      },
      select: RATING_BROWSE_SELECT,
    });

    // Recalculate Trust Points: +10 for 5, +5 for 4, 0 for 3, -5 for 2, -10 for 1
    const pointAdjustment = (rating - 3) * 5;

    await this.prisma.user.update({
      where: { id: targetUserId },
      data: {
        trustPoints: { increment: pointAdjustment },
      },
      select: { id: true },
    });

    return newRating;
  }

  findAll() {
    return this.prisma.rating.findMany({
      // Anonymous/orphan associations cannot reconstruct a hidden author.
      where: {
        swapItem: { post: { isAnonymous: false, type: PostType.REQUEST } },
      },
      select: RATING_BROWSE_SELECT,
    });
  }
}
