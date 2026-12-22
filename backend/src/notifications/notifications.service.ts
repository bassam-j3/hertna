import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  OWNER_NOTIFICATION_SELECT,
  ownerNotification,
} from '../common/projections/resource.projections';

const NOT_AVAILABLE = 'NOTIFICATION_RESOURCE_UNAVAILABLE';

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Only a committed outbox event may produce a notification. An authenticated
   * caller authoring one would be simulated delivery, so it is refused.
   */
  create(): never {
    throw new ForbiddenException(NOT_AVAILABLE);
  }

  async findAll(userId: string) {
    const rows = await this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: OWNER_NOTIFICATION_SELECT,
    });
    return rows.map(ownerNotification);
  }

  async unreadCount(userId: string): Promise<{ count: number }> {
    const count = await this.prisma.notification.count({
      where: { userId, read: false },
    });
    return { count };
  }

  async markAsRead(id: string, userId: string) {
    await this.requireRecipient(id, userId);
    const updated = await this.prisma.notification.update({
      where: { id },
      data: { read: true },
      select: OWNER_NOTIFICATION_SELECT,
    });
    return ownerNotification(updated);
  }

  markAllAsRead(userId: string) {
    return this.prisma.notification.updateMany({
      where: { userId, read: false },
      data: { read: true },
    });
  }

  deleteAll(userId: string) {
    return this.prisma.notification.deleteMany({
      // Delivered provenance is retained: a notification that proved a notice
      // cannot be erased by its recipient.
      where: { userId, deliveries: { none: {} } },
    });
  }

  async delete(id: string, userId: string) {
    await this.requireRecipient(id, userId);
    return this.prisma.notification.deleteMany({
      where: { id, userId, deliveries: { none: {} } },
    });
  }

  private async requireRecipient(id: string, userId: string) {
    const row = await this.prisma.notification.findUnique({
      where: { id },
      select: { id: true, userId: true },
    });
    if (!row) throw new NotFoundException(NOT_AVAILABLE);
    if (row.userId !== userId) throw new ForbiddenException(NOT_AVAILABLE);
  }
}
