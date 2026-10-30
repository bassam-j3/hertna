import { Injectable } from '@nestjs/common';
import { CreateAlertDto } from './dto/create-alert.dto';
import { PrismaService } from '../prisma/prisma.service';
import { OWNER_ALERT_SELECT } from '../common/projections/resource.projections';

@Injectable()
export class AlertsService {
  constructor(private prisma: PrismaService) {}

  create(createAlertDto: CreateAlertDto, userId: string) {
    return this.prisma.itemAlert.create({
      data: {
        ...createAlertDto,
        userId,
      },
      select: OWNER_ALERT_SELECT,
    });
  }

  findAll(userId: string) {
    return this.prisma.itemAlert.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: OWNER_ALERT_SELECT,
    });
  }

  remove(id: string, userId: string) {
    return this.prisma.itemAlert.deleteMany({
      where: { id, userId },
    });
  }
}
