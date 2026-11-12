import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { Prisma } from '@prisma/client';
import type { AuthenticatedActor } from '../auth/auth-policy';
import { MODERATOR_USER_SELECT } from '../common/projections/user.projections';
import { SessionsService } from '../auth/sessions.service';
import {
  MODERATOR_INITIATIVE_SELECT,
  MODERATOR_TICKET_SELECT,
} from '../common/projections/moderation.projections';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionsService,
  ) {}

  private requireSuperAdmin(actor: AuthenticatedActor): void {
    if (actor.status !== 'active' || actor.userType !== 'super_admin') {
      throw new ForbiddenException('ADMIN_FORBIDDEN');
    }
  }

  async getAllUsers(actor: AuthenticatedActor) {
    this.requireSuperAdmin(actor);
    return this.prisma.user.findMany({
      select: MODERATOR_USER_SELECT,
    });
  }

  private async updateRegularUser(
    actor: AuthenticatedActor,
    id: string,
    data: Prisma.UserUpdateManyMutationInput,
  ) {
    this.requireSuperAdmin(actor);
    if (id === actor.userId) {
      throw new ForbiddenException('ADMIN_TARGET_FORBIDDEN');
    }
    // Check the target in the write itself, so a concurrent promotion cannot
    // turn a checked regular user into a privileged sanction target.
    const [user] = await this.prisma.user.updateManyAndReturn({
      where: { id, userType: 'user', status: { in: ['active', 'blocked'] } },
      data,
      select: MODERATOR_USER_SELECT,
    });
    if (!user) {
      // The same denial for unknown, invalid and privileged target IDs.
      throw new ForbiddenException('ADMIN_TARGET_FORBIDDEN');
    }
    return user;
  }

  warnUser(actor: AuthenticatedActor, id: string) {
    return this.updateRegularUser(actor, id, { warnings: { increment: 1 } });
  }

  async blockUser(actor: AuthenticatedActor, id: string) {
    const user = await this.updateRegularUser(actor, id, { status: 'blocked' });
    // الحظر يُبطِل كل جلسات الجهاز فوراً (PILOT_SPEC §38/§49/§68):
    // لا يبقى refresh family حيّاً بعد الحظر — لا إقلاع من كعكة التحديث.
    await this.sessions.logoutAll(user.id);
    return user;
  }

  activateUser(actor: AuthenticatedActor, id: string) {
    return this.updateRegularUser(actor, id, { status: 'active' });
  }

  promoteUser(actor: AuthenticatedActor, id: string) {
    // This legacy command has exactly one approved destination role. It never
    // consumes a caller-supplied role or grants Super Admin.
    return this.updateRegularUser(actor, id, { userType: 'committee' });
  }

  async getAllTickets(actor: AuthenticatedActor) {
    this.requireSuperAdmin(actor);
    return this.prisma.supportTicket.findMany({
      select: MODERATOR_TICKET_SELECT,
      orderBy: { createdAt: 'desc' },
    });
  }

  async resolveTicket(actor: AuthenticatedActor, id: string) {
    this.requireSuperAdmin(actor);
    const [ticket] = await this.prisma.supportTicket.updateManyAndReturn({
      where: { id },
      data: { status: 'resolved' },
      select: MODERATOR_TICKET_SELECT,
    });
    if (!ticket) throw new NotFoundException('ADMIN_RESOURCE_UNAVAILABLE');
    return ticket;
  }

  async getAllInitiatives(actor: AuthenticatedActor) {
    this.requireSuperAdmin(actor);
    const initiatives = await this.prisma.communityInitiative.findMany({
      select: MODERATOR_INITIATIVE_SELECT,
      orderBy: { createdAt: 'desc' },
    });
    return initiatives.map((initiative) => ({
      ...initiative,
      publication: 'quarantined' as const,
    }));
  }

  denyInitiativeCuration(actor: AuthenticatedActor): never {
    this.requireSuperAdmin(actor);
    throw new ForbiddenException('INITIATIVE_CURATION_UNAVAILABLE');
  }
}
