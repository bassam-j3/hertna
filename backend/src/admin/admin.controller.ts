import {
  Controller,
  Get,
  Patch,
  Param,
  UseGuards,
  Request,
} from '@nestjs/common';
import { AdminService } from './admin.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { AuthenticatedRequest } from '../auth/auth-policy';

/**
 * متحكم الإدارة (Admin Controller)
 *
 * Legacy administration is Super Admin-only until canonical committee
 * assignments exist. The service applies actor and target checks as well.
 */
@Controller('admin')
@UseGuards(JwtAuthGuard)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('users')
  getAllUsers(@Request() req: AuthenticatedRequest) {
    return this.adminService.getAllUsers(req.user);
  }

  @Patch('users/:id/warn')
  warnUser(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.adminService.warnUser(req.user, id);
  }

  @Patch('users/:id/block')
  blockUser(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.adminService.blockUser(req.user, id);
  }

  @Patch('users/:id/activate')
  activateUser(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.adminService.activateUser(req.user, id);
  }

  @Patch('users/:id/promote')
  promoteUser(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.adminService.promoteUser(req.user, id);
  }

  @Get('tickets')
  getAllTickets(@Request() req: AuthenticatedRequest) {
    return this.adminService.getAllTickets(req.user);
  }

  @Patch('tickets/:id/resolve')
  resolveTicket(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.adminService.resolveTicket(req.user, id);
  }

  @Get('initiatives')
  getAllInitiatives(@Request() req: AuthenticatedRequest) {
    return this.adminService.getAllInitiatives(req.user);
  }

  @Patch('initiatives/:id/approve')
  approveInitiative(@Request() req: AuthenticatedRequest) {
    return this.adminService.denyInitiativeCuration(req.user);
  }

  @Patch('initiatives/:id/reject')
  rejectInitiative(@Request() req: AuthenticatedRequest) {
    return this.adminService.denyInitiativeCuration(req.user);
  }
}
