import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { Prisma } from '@prisma/client';
import { hasEffectiveRole, type AuthenticatedActor } from '../auth/auth-policy';
import { AuditService } from '../audit/audit.service';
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
    private readonly audit: AuditService,
  ) {}

  private requireSuperAdmin(actor: AuthenticatedActor): void {
    // ADR-0001: PILOT actors are decided by role/accountStatus only.
    if (!hasEffectiveRole(actor, 'super_admin')) {
      throw new ForbiddenException('ADMIN_FORBIDDEN');
    }
  }

  private async requireCanonicalSuperAdmin(
    actor: AuthenticatedActor,
  ): Promise<void> {
    const current = await this.prisma.user.findUnique({
      where: { id: actor.userId },
      select: {
        status: true,
        recordContract: true,
        legacyFrozen: true,
        accountStatus: true,
        archivedAt: true,
        role: true,
      },
    });
    if (
      !current ||
      current.status !== 'active' ||
      current.recordContract !== 'PILOT' ||
      current.legacyFrozen ||
      current.accountStatus !== 'ACTIVE' ||
      current.archivedAt !== null ||
      current.role !== 'super_admin'
    ) {
      throw new ForbiddenException('ADMIN_FORBIDDEN');
    }
  }

  async getAllUsers(actor: AuthenticatedActor) {
    this.requireSuperAdmin(actor);
    return this.prisma.user.findMany({
      select: MODERATOR_USER_SELECT,
    });
  }

  /**
   * ADR-0001: a PILOT target is a regular user by `role` and is sanctioned
   * through `accountStatus`/`role`; legacy QUARANTINED targets keep the
   * `userType`/`status` columns. The contract is re-checked in the write.
   */
  private async updateRegularUser(
    actor: AuthenticatedActor,
    id: string,
    data: {
      pilot: Prisma.UserUpdateManyMutationInput;
      legacy: Prisma.UserUpdateManyMutationInput;
    },
  ) {
    this.requireSuperAdmin(actor);
    if (id === actor.userId) {
      throw new ForbiddenException('ADMIN_TARGET_FORBIDDEN');
    }
    const target = await this.prisma.user.findUnique({
      where: { id },
      select: { recordContract: true },
    });
    const pilot = target?.recordContract === 'PILOT';
    // Check the target in the write itself, so a concurrent promotion cannot
    // turn a checked regular user into a privileged sanction target.
    const [user] = await this.prisma.user.updateManyAndReturn({
      where: pilot
        ? {
            id,
            recordContract: 'PILOT',
            legacyFrozen: false,
            role: 'user',
            accountStatus: { in: ['ACTIVE', 'BLOCKED'] },
          }
        : {
            id,
            recordContract: 'QUARANTINED',
            userType: 'user',
            status: { in: ['active', 'blocked'] },
          },
      data: pilot ? data.pilot : data.legacy,
      select: MODERATOR_USER_SELECT,
    });
    if (!user) {
      // The same denial for unknown, invalid and privileged target IDs.
      throw new ForbiddenException('ADMIN_TARGET_FORBIDDEN');
    }
    return user;
  }

  warnUser(actor: AuthenticatedActor, id: string) {
    const warn = { warnings: { increment: 1 } };
    return this.updateRegularUser(actor, id, { pilot: warn, legacy: warn });
  }

  async blockUser(actor: AuthenticatedActor, id: string) {
    const user = await this.updateRegularUser(actor, id, {
      // `status` is mirrored so the legacy deny precondition stays consistent
      // with accountStatus (ADR-0001: never read as an authority for PILOT).
      pilot: { accountStatus: 'BLOCKED', status: 'blocked' },
      legacy: { status: 'blocked' },
    });
    // الحظر يُبطِل كل جلسات الجهاز فوراً (PILOT_SPEC §38/§49/§68):
    // لا يبقى refresh family حيّاً بعد الحظر — لا إقلاع من كعكة التحديث.
    await this.sessions.logoutAll(user.id);
    return user;
  }

  activateUser(actor: AuthenticatedActor, id: string) {
    return this.updateRegularUser(actor, id, {
      pilot: { accountStatus: 'ACTIVE', status: 'active' },
      legacy: { status: 'active' },
    });
  }

  promoteUser(actor: AuthenticatedActor, id: string) {
    // This legacy command has exactly one approved destination role. It never
    // consumes a caller-supplied role or grants Super Admin.
    // PILOT promotion changes `role` (jurisdiction still needs an explicit
    // committee assignment); `userType` is mirrored until the ADR-0001
    // contract migration drops it.
    return this.updateRegularUser(actor, id, {
      pilot: { role: 'committee', userType: 'committee' },
      legacy: { userType: 'committee' },
    });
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

  async changeUserRole(
    actor: AuthenticatedActor,
    id: string,
    body: Record<string, unknown>,
  ): Promise<unknown> {
    await this.requireCanonicalSuperAdmin(actor);
    const role = asRole(body.role ?? body.userType ?? body.accountRole);
    if (!role) throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
    if (id === actor.userId)
      throw new ForbiddenException('ADMIN_TARGET_FORBIDDEN');

    const target = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        recordContract: true,
        legacyFrozen: true,
        status: true,
        role: true,
        userType: true,
        verificationStatus: true,
      },
    });
    if (
      !target ||
      target.recordContract !== 'PILOT' ||
      target.legacyFrozen ||
      // A49: staff are drawn from verified residents only.
      target.verificationStatus !== 'VERIFIED' ||
      target.status !== 'active'
    ) {
      throw new ForbiddenException('ADMIN_TARGET_FORBIDDEN');
    }

    const now = this.nowDate();
    const updated = await this.prisma.$transaction(async (tx) => {
      // revoke active assignments if no longer committee
      if (role !== 'committee') {
        await tx.committeeAssignment.updateMany({
          where: { userId: id, revokedAt: null },
          data: {
            revokedAt: now,
            revokedById: actor.userId,
            revocationReason: 'ROLE_CHANGED',
          },
        });
      }

      const sessions = await tx.authSession.findMany({
        where: { userId: id, revokedAt: null },
        select: { id: true },
      });
      const sessionIds = sessions.map((session) => session.id);
      if (sessionIds.length > 0) {
        await tx.authSession.updateMany({
          where: { id: { in: sessionIds }, revokedAt: null },
          data: { revokedAt: now, revocationReason: 'W02_ROLE_CHANGED' },
        });
        await tx.refreshCredential.updateMany({
          where: { sessionId: { in: sessionIds }, revokedAt: null },
          data: { revokedAt: now, revocationReason: 'W02_ROLE_CHANGED' },
        });
      }

      return tx.user.update({
        where: { id },
        data: {
          role,
          userType: role,
          authVersion: { increment: 1 },
        },
        select: {
          id: true,
          name: true,
          status: true,
          userType: true,
          role: true,
          authVersion: true,
        },
      });
    });

    try {
      await this.audit.record({
        actorId: actor.userId,
        purpose: 'ADMINISTRATION',
        subjectType: 'USER',
        subjectId: id,
        resultCode: 'ROLE_CHANGED',
        safeMetadata: { count: 1 },
      });
    } catch {
      // ignore
    }

    return updated;
  }

  async getNeighborhoodAssignments(
    actor: AuthenticatedActor,
    id: string,
  ): Promise<unknown> {
    const current = await this.prisma.user.findUnique({
      where: { id: actor.userId },
      select: {
        status: true,
        recordContract: true,
        legacyFrozen: true,
        accountStatus: true,
        archivedAt: true,
        role: true,
      },
    });
    const activePilot =
      current !== null &&
      current.status === 'active' &&
      current.recordContract === 'PILOT' &&
      !current.legacyFrozen &&
      current.accountStatus === 'ACTIVE' &&
      current.archivedAt === null;
    const isSuperAdmin = activePilot && current?.role === 'super_admin';
    const isSelfCommittee =
      activePilot && current?.role === 'committee' && id === actor.userId;
    if (!isSuperAdmin && !isSelfCommittee) {
      throw new ForbiddenException('ADMIN_FORBIDDEN');
    }

    const assignments = await this.prisma.committeeAssignment.findMany({
      where: { userId: id },
      select: {
        id: true,
        userId: true,
        neighborhoodId: true,
        grantedAt: true,
        grantPurpose: true,
        revokedAt: true,
        revocationReason: true,
        neighborhood: {
          select: { id: true, name: true, city: true, slug: true },
        },
      },
      orderBy: { grantedAt: 'desc' },
    });
    return { userId: id, assignments };
  }

  async setNeighborhoodAssignments(
    actor: AuthenticatedActor,
    id: string,
    body: Record<string, unknown>,
  ): Promise<unknown> {
    await this.requireCanonicalSuperAdmin(actor);

    const target = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        recordContract: true,
        legacyFrozen: true,
        status: true,
        role: true,
      },
    });
    if (
      !target ||
      target.recordContract !== 'PILOT' ||
      target.legacyFrozen ||
      target.status !== 'active' ||
      target.role !== 'committee'
    ) {
      throw new ForbiddenException('ADMIN_TARGET_FORBIDDEN');
    }

    // parse desired assignments
    type Desired = { neighborhoodId: string; grantPurpose?: string };
    const desired: Desired[] = [];
    if (Array.isArray(body.assignments)) {
      for (const entry of body.assignments) {
        if (entry && typeof entry === 'object') {
          const e = entry as Record<string, unknown>;
          if (typeof e.neighborhoodId === 'string') {
            desired.push({
              neighborhoodId: e.neighborhoodId,
              grantPurpose:
                typeof e.grantPurpose === 'string' ? e.grantPurpose : undefined,
            });
          }
        }
      }
    } else if (Array.isArray(body.neighborhoodIds)) {
      for (const nid of body.neighborhoodIds) {
        if (typeof nid === 'string') desired.push({ neighborhoodId: nid });
      }
    } else if (typeof body.neighborhoodId === 'string') {
      desired.push({ neighborhoodId: body.neighborhoodId });
    }

    const uniqueIds = [...new Set(desired.map((d) => d.neighborhoodId))];
    if (uniqueIds.length !== desired.length) {
      throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
    }

    // validate neighborhoods
    const neighborhoods = await this.prisma.neighborhood.findMany({
      where: { id: { in: uniqueIds } },
      select: { id: true, archivedAt: true },
    });
    if (neighborhoods.length !== uniqueIds.length) {
      throw new NotFoundException('ADMIN_RESOURCE_UNAVAILABLE');
    }
    for (const n of neighborhoods) {
      if (n.archivedAt !== null)
        throw new NotFoundException('ADMIN_RESOURCE_UNAVAILABLE');
    }

    const now = this.nowDate();
    const defaultPurpose =
      typeof body.grantPurpose === 'string' &&
      body.grantPurpose.trim().length > 0
        ? body.grantPurpose.trim()
        : 'PILOT_COMMITTEE_JURISDICTION';

    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.committeeAssignment.findMany({
        where: { userId: id },
      });

      const existingByNeighborhood = new Map(
        existing.map((a) => [a.neighborhoodId, a]),
      );
      const desiredSet = new Set(uniqueIds);

      // revoke active assignments not desired
      for (const a of existing) {
        if (a.revokedAt === null && !desiredSet.has(a.neighborhoodId)) {
          await tx.committeeAssignment.update({
            where: { id: a.id },
            data: {
              revokedAt: now,
              revokedById: actor.userId,
              revocationReason: 'JURISDICTION_REMOVED',
            },
          });
        }
      }

      // create or ensure desired
      for (const d of desired) {
        const ex = existingByNeighborhood.get(d.neighborhoodId);
        if (ex) {
          if (ex.revokedAt !== null) {
            // cannot reactivate (append-only)
            throw new ConflictException('ADMIN_RESOURCE_UNAVAILABLE');
          }
          // already active; optionally update grantPurpose? immutable except revoke fields
          continue;
        }
        await tx.committeeAssignment.create({
          data: {
            userId: id,
            neighborhoodId: d.neighborhoodId,
            grantedById: actor.userId,
            grantedAt: now,
            grantPurpose: (d.grantPurpose ?? defaultPurpose).slice(0, 120),
          },
        });
      }

      const active = await tx.committeeAssignment.findMany({
        where: { userId: id, revokedAt: null },
        select: {
          id: true,
          userId: true,
          neighborhoodId: true,
          grantedAt: true,
          grantPurpose: true,
          revokedAt: true,
          neighborhood: {
            select: { id: true, name: true, city: true, slug: true },
          },
        },
        orderBy: { grantedAt: 'desc' },
      });
      return active;
    });

    try {
      await this.audit.record({
        actorId: actor.userId,
        purpose: 'ADMINISTRATION',
        subjectType: 'USER',
        subjectId: id,
        resultCode: 'ASSIGNMENTS_UPDATED',
        safeMetadata: { count: result.length },
      });
    } catch {
      // ignore
    }

    return { userId: id, assignments: result };
  }

  private nowDate(): Date {
    return new Date();
  }
}

function asRole(value: unknown): 'user' | 'committee' | 'super_admin' | null {
  if (value === 'user' || value === 'committee' || value === 'super_admin')
    return value;
  return null;
}
