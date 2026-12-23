import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Delete,
  UseGuards,
  Request,
} from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { AllowUnverified } from '../auth/allow-unverified';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { AuthenticatedRequest } from '../auth/auth-policy';

@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  // Kept as an explicit refusal: notifications come from committed events.
  @Post()
  create() {
    return this.notificationsService.create();
  }

  @Get()
  findAll(@Request() req: AuthenticatedRequest) {
    return this.notificationsService.findAll(req.user.userId);
  }

  /** Owner-scoped badge count: `{ count }` of the caller's unread rows. */
  @Get('unread-count')
  unreadCount(@Request() req: AuthenticatedRequest) {
    return this.notificationsService.unreadCount(req.user.userId);
  }

  @AllowUnverified()
  @Patch('read-all')
  markAllAsRead(@Request() req: AuthenticatedRequest) {
    return this.notificationsService.markAllAsRead(req.user.userId);
  }

  @AllowUnverified()
  @Patch(':id/read')
  markAsRead(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.notificationsService.markAsRead(id, req.user.userId);
  }

  @AllowUnverified()
  @Delete('all')
  deleteAll(@Request() req: AuthenticatedRequest) {
    return this.notificationsService.deleteAll(req.user.userId);
  }

  @AllowUnverified()
  @Delete(':id')
  remove(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.notificationsService.delete(id, req.user.userId);
  }
}
