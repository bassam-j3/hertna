import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { AuditService } from '../audit/audit.service';
import { ClockService } from '../common/clock.service';
import { withDetail } from '../common/error-detail';
import { normalizePhone } from '../common/phone';
import {
  OWNER_PROFILE_SELECT,
  ownerProfile,
} from '../common/projections/user.projections';
import { ENABLED_NEIGHBORHOOD_WHERE } from '../neighborhoods/neighborhood.projection';
import { OutboxService } from '../outbox/outbox.service';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthenticatedActor } from './auth-policy';
import { CredentialsService } from './credentials.service';

const UNAVAILABLE = 'AUTH_REGISTRATION_UNAVAILABLE';
const NOT_FOUND = 'ADMIN_RESOURCE_UNAVAILABLE';
const REVIEW_REFERENCE = 'SELF_REGISTRATION_REVIEW';
const MAX_NAME = 80;
const MIN_PASSWORD = 6;
/** bcrypt ignores everything after 72 bytes. */
const MAX_PASSWORD_BYTES = 72;
const MAX_REASON = 300;
const LIST_LIMIT = 200;

const REGISTRATION_SELECT = {
  id: true,
  name: true,
  normalizedPhone: true,
  neighborhoodId: true,
  canonicalNeighborhood: { select: { name: true, city: true } },
  verificationStatus: true,
  verificationReason: true,
  verificationDecidedAt: true,
  selfRegisteredAt: true,
} as const satisfies Prisma.UserSelect;

type RegistrationRow = Prisma.UserGetPayload<{
  select: typeof REGISTRATION_SELECT;
}>;

function registrationView(row: RegistrationRow) {
  return {
    id: row.id,
    name: row.name,
    phone: row.normalizedPhone,
    neighborhoodId: row.neighborhoodId,
    neighborhoodName: row.canonicalNeighborhood?.name ?? null,
    city: row.canonicalNeighborhood?.city ?? null,
    verificationStatus: row.verificationStatus,
    reason: row.verificationReason,
    decidedAt: row.verificationDecidedAt,
    createdAt: row.selfRegisteredAt,
  };
}

/** Nobody ever receives this secret: the record is consumed as it is made. */
const unusedSecretHash = () => crypto.randomBytes(32).toString('hex');

/**
 * A49: residents create their own account and may read at once. The committee
 * of the chosen neighborhood, or Super Admin, verifies or rejects it.
 */
@Injectable()
export class RegistrationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly credentials: CredentialsService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
  ) {}

  /** Public: names only, no centroids. */
  neighborhoods() {
    return this.prisma.neighborhood.findMany({
      where: ENABLED_NEIGHBORHOOD_WHERE,
      select: { id: true, city: true, name: true, slug: true },
      orderBy: [{ city: 'asc' }, { name: 'asc' }, { id: 'asc' }],
    });
  }

  async signup(body: Record<string, unknown>) {
    const name =
      typeof body.name === 'string'
        ? body.name.trim().replace(/\s+/g, ' ')
        : '';
    if (name.length < 2 || name.length > MAX_NAME) {
      throw new BadRequestException(withDetail(UNAVAILABLE, 'NAME_INVALID'));
    }
    const phone = normalizePhone(body.phone);
    // A Syrian number must be a mobile, so that the committee can call it.
    if (!phone || (phone.startsWith('+963') && !/^\+9639\d{8}$/.test(phone))) {
      throw new BadRequestException(withDetail(UNAVAILABLE, 'PHONE_INVALID'));
    }
    const password = typeof body.password === 'string' ? body.password : '';
    if (
      password.length < MIN_PASSWORD ||
      Buffer.byteLength(password) > MAX_PASSWORD_BYTES
    ) {
      throw new BadRequestException(
        withDetail(UNAVAILABLE, 'PASSWORD_INVALID'),
      );
    }
    const neighborhood =
      typeof body.neighborhoodId === 'string'
        ? await this.prisma.neighborhood.findFirst({
            where: { id: body.neighborhoodId, ...ENABLED_NEIGHBORHOOD_WHERE },
            select: { id: true, name: true, city: true },
          })
        : null;
    if (!neighborhood) {
      throw new BadRequestException(
        withDetail(UNAVAILABLE, 'NEIGHBORHOOD_INVALID'),
      );
    }

    const taken = await this.prisma.user.findFirst({
      where: { OR: [{ normalizedPhone: phone }, { phone }] },
      select: { id: true },
    });
    if (taken) throw this.phoneTaken();
    const now = this.clock.now();
    // An invited number belongs to the invitation: its holder activates it.
    const invited = await this.prisma.invitation.findFirst({
      where: {
        normalizedPhone: phone,
        revokedAt: null,
        consumedAt: null,
        expiresAt: { gt: now },
      },
      select: { id: true },
    });
    if (invited) {
      throw new ConflictException(
        withDetail(UNAVAILABLE, 'INVITATION_PENDING'),
      );
    }

    const passwordHash = await bcrypt.hash(password, 10);
    try {
      const user = await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            name,
            phone,
            normalizedPhone: phone,
            passwordHash,
            city: neighborhood.city,
            neighborhood: neighborhood.name,
            neighborhoodId: neighborhood.id,
            userType: 'user',
            role: 'user',
            status: 'active',
            accountStatus: 'ACTIVE',
            isVerified: false,
            trustPoints: 0,
            helpsGiven: 0,
            recordContract: 'PILOT',
            legacyFrozen: false,
            admission: 'UNADMITTED',
            authVersion: 1,
            identityVersion: 1,
            phoneVersion: 1,
            verificationStatus: 'PENDING_VERIFICATION',
            selfRegisteredAt: now,
          },
          select: OWNER_PROFILE_SELECT,
        });
        await this.record(tx, created.id, created.id, 'SELF_REGISTERED', now);
        return created;
      });
      return { user: ownerProfile(user), authVersion: 1 };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw this.phoneTaken();
      }
      throw error;
    }
  }

  /** Pending first, then the most recent decisions. */
  async list(actor: AuthenticatedActor) {
    const scope = await this.credentials.staffNeighborhoodIds(actor);
    const where = {
      selfRegisteredAt: { not: null },
      accountStatus: 'ACTIVE',
      ...(scope === null ? {} : { neighborhoodId: { in: scope } }),
    } satisfies Prisma.UserWhereInput;
    const [pending, decided] = await Promise.all([
      this.prisma.user.findMany({
        where: { ...where, verificationStatus: 'PENDING_VERIFICATION' },
        select: REGISTRATION_SELECT,
        orderBy: [{ selfRegisteredAt: 'asc' }, { id: 'asc' }],
        take: LIST_LIMIT,
      }),
      this.prisma.user.findMany({
        where: {
          ...where,
          verificationStatus: { not: 'PENDING_VERIFICATION' },
        },
        select: REGISTRATION_SELECT,
        orderBy: [{ verificationDecidedAt: 'desc' }, { id: 'asc' }],
        take: 20,
      }),
    ]);
    return [...pending, ...decided].map(registrationView);
  }

  /**
   * Admits the resident with the same proof chain an invitation leaves
   * (invitation, verified phone, credential), all authorized by the reviewer.
   * The password and the open sessions stay, so the change is immediate.
   */
  approve(actor: AuthenticatedActor, id: string) {
    return this.decide(actor, id, async (tx, subject, now) => {
      const binding = {
        purpose: 'ADMISSION' as const,
        normalizedPhone: subject.normalizedPhone,
        neighborhoodId: subject.neighborhoodId,
        subjectUserId: id,
        authorizedById: actor.userId,
        authorizedAt: now,
        createdAt: now,
        expiresAt: new Date(now.getTime() + 60_000),
        consumedAt: now,
        verificationReference: REVIEW_REFERENCE,
      };
      const invitation = await tx.invitation.create({
        data: {
          ...binding,
          secretHash: unusedSecretHash(),
          consumedById: id,
        },
        select: { id: true },
      });
      const challenge = await tx.phoneChallenge.create({
        data: {
          ...binding,
          secretHash: unusedSecretHash(),
          invitationId: invitation.id,
          deliveryReference: REVIEW_REFERENCE,
          deliveredAt: now,
          outcome: 'VERIFIED',
          verifiedAt: now,
          verifiedById: actor.userId,
        },
        select: { id: true },
      });
      await tx.credentialSetup.create({
        data: {
          ...binding,
          secretHash: unusedSecretHash(),
          invitationId: invitation.id,
          phoneChallengeId: challenge.id,
          consumedById: id,
        },
      });
      return {
        event: 'REGISTRATION_APPROVED',
        data: {
          verificationStatus: 'VERIFIED',
          verificationReason: null,
          admission: 'ADMITTED',
          admissionInvitationId: invitation.id,
          phoneVerifiedAt: now,
          admittedAt: now,
        },
      };
    });
  }

  reject(
    actor: AuthenticatedActor,
    id: string,
    body: Record<string, unknown> | undefined,
  ) {
    const raw = body?.reason;
    const reason = typeof raw === 'string' ? raw.trim() : '';
    if (reason.length > MAX_REASON) throw new BadRequestException(NOT_FOUND);
    return this.decide(actor, id, (_tx, subject) => {
      if (subject.verificationStatus === 'REJECTED') throw this.decided();
      return Promise.resolve({
        event: 'REGISTRATION_REJECTED',
        data: {
          verificationStatus: 'REJECTED',
          verificationReason: reason || null,
        },
      });
    });
  }

  private async decide(
    actor: AuthenticatedActor,
    id: string,
    outcome: (
      tx: Prisma.TransactionClient,
      subject: {
        normalizedPhone: string;
        neighborhoodId: string;
        verificationStatus: string;
      },
      now: Date,
    ) => Promise<{ event: string; data: Prisma.UserUncheckedUpdateInput }>,
  ) {
    // Staff first: a resident learns nothing about which accounts exist.
    await this.credentials.staffNeighborhoodIds(actor);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${id} FOR UPDATE`;
      const subject = await tx.user.findFirst({
        where: {
          id,
          selfRegisteredAt: { not: null },
          recordContract: 'PILOT',
          role: 'user',
          accountStatus: 'ACTIVE',
        },
        select: {
          normalizedPhone: true,
          neighborhoodId: true,
          verificationStatus: true,
          authVersion: true,
        },
      });
      const { normalizedPhone, neighborhoodId, authVersion } = subject ?? {};
      if (!subject || !normalizedPhone || !neighborhoodId || !authVersion) {
        throw new NotFoundException(NOT_FOUND);
      }
      await this.credentials.requireStaffForNeighborhood(actor, neighborhoodId);
      // A rejection can be corrected; a verified resident is only sanctioned
      // through the user administration.
      if (subject.verificationStatus === 'VERIFIED') throw this.decided();

      const now = this.clock.now();
      const { event, data } = await outcome(
        tx,
        {
          normalizedPhone,
          neighborhoodId,
          verificationStatus: subject.verificationStatus,
        },
        now,
      );
      const row = await tx.user.update({
        where: { id },
        data: { ...data, verificationDecidedAt: now },
        select: REGISTRATION_SELECT,
      });
      await this.outbox.write(tx, {
        dedupKey: `registration:${id}:${event}:${now.getTime()}`,
        eventType: event,
        aggregateType: 'USER',
        aggregateId: id,
        aggregateVersion: authVersion,
        purpose: 'ADMISSION',
        createdAt: now,
      });
      await this.record(tx, actor.userId, id, event, now);
      return registrationView(row);
    });
  }

  private record(
    tx: Prisma.TransactionClient,
    actorId: string,
    subjectId: string,
    resultCode: string,
    occurredAt: Date,
  ) {
    return this.audit.record({
      actorId,
      purpose: 'ADMISSION',
      subjectType: 'USER',
      subjectId,
      resultCode,
      safeMetadata: { count: 1 },
      tx,
      occurredAt,
    });
  }

  private decided() {
    return new ConflictException(
      withDetail(NOT_FOUND, 'REGISTRATION_ALREADY_DECIDED'),
    );
  }

  private phoneTaken() {
    return new ConflictException(
      withDetail(UNAVAILABLE, 'PHONE_ALREADY_REGISTERED'),
    );
  }
}
