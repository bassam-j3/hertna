import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  ENABLED_NEIGHBORHOOD_SELECT,
  ENABLED_NEIGHBORHOOD_WHERE,
} from './neighborhood.projection';

@Injectable()
export class NeighborhoodsService {
  constructor(private readonly prisma: PrismaService) {}

  listEnabled() {
    return this.prisma.neighborhood.findMany({
      where: ENABLED_NEIGHBORHOOD_WHERE,
      select: ENABLED_NEIGHBORHOOD_SELECT,
      orderBy: [{ city: 'asc' }, { name: 'asc' }, { id: 'asc' }],
    });
  }

  findEnabledById(id: string) {
    return this.prisma.neighborhood.findFirst({
      where: { id, ...ENABLED_NEIGHBORHOOD_WHERE },
      select: ENABLED_NEIGHBORHOOD_SELECT,
    });
  }
}
