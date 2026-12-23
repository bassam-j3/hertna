import {
  Injectable,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SessionsService } from './sessions.service';
import { AuditService } from '../audit/audit.service';
import { ClockService } from '../common/clock.service';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import {
  CredentialPurpose,
  Prisma,
  RecoveryMode,
  RecoveryStatus,
  VerificationOutcome,
} from '@prisma/client';
import type { PhoneChallenge, RecoveryCase } from '@prisma/client';
import type { AuthenticatedActor } from './auth-policy';
import { withDetail } from '../common/error-detail';

type VerifiedPhoneChallenge = PhoneChallenge & { verifiedAt: Date };

export interface AdmissionActivationResult {
  user: { id: string } & Record<string, unknown>;
  authVersion: number;
}

function normalizePhone(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  let text = value.trim();
  const arabic = '٠١٢٣٤٥٦٧٨٩';
  const persian = '۰۱۲۳۴۵۶۷۸۹';
  text = text.replace(/[٠-٩]/g, (d) => String(arabic.indexOf(d)));
  text = text.replace(/[۰-۹]/g, (d) => String(persian.indexOf(d)));
  text = text.replace(/[\s\-().]/g, '');
  if (text.startsWith('00')) text = '+' + text.slice(2);
  if (!text.startsWith('+') && /^\d{8,15}$/.test(text)) text = '+' + text;
  return /^\+[1-9]\d{7,14}$/.test(text) ? text : null;
}

function parseDate(value: unknown): Date | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

function secretToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

function getBody(body: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (body[key] !== undefined) return body[key];
  }
  return undefined;
}

/** Undecided phone-change requests one account may have at a time. */
const MAX_OPEN_PHONE_CHANGES = 3;

@Injectable()
export class CredentialsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
  ) {}

  private now(): Date {
    return this.clock.now();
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

  private async requireStaffForNeighborhood(
    actor: AuthenticatedActor,
    neighborhoodId: string,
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
      (current.role !== 'committee' && current.role !== 'super_admin')
    ) {
      throw new ForbiddenException('ADMIN_FORBIDDEN');
    }
    if (current.role === 'super_admin') return;
    const assignment = await this.prisma.committeeAssignment.findFirst({
      where: {
        userId: actor.userId,
        neighborhoodId,
        revokedAt: null,
      },
    });
    if (!assignment) throw new ForbiddenException('ADMIN_FORBIDDEN');
  }

  private async staffNeighborhoodIds(
    actor: AuthenticatedActor,
  ): Promise<string[] | null> {
    const current = await this.prisma.user.findUnique({
      where: { id: actor.userId },
      select: {
        role: true,
        recordContract: true,
        legacyFrozen: true,
        accountStatus: true,
        archivedAt: true,
        status: true,
      },
    });
    if (
      !current ||
      current.status !== 'active' ||
      current.recordContract !== 'PILOT' ||
      current.legacyFrozen ||
      current.accountStatus !== 'ACTIVE' ||
      current.archivedAt !== null ||
      (current.role !== 'committee' && current.role !== 'super_admin')
    ) {
      throw new ForbiddenException('ADMIN_FORBIDDEN');
    }
    if (current.role === 'super_admin') return null;
    const assignments = await this.prisma.committeeAssignment.findMany({
      where: { userId: actor.userId, revokedAt: null },
      select: { neighborhoodId: true },
    });
    return assignments.map((a) => a.neighborhoodId);
  }

  private async auditRecord(params: {
    actorId?: string | null;
    purpose: 'ADMISSION' | 'AUTHENTICATION' | 'RECOVERY' | 'ADMINISTRATION';
    subjectType: string;
    subjectId: string;
    resultCode: string;
    safeMetadata?: Record<string, number | boolean>;
    tx?: Prisma.TransactionClient;
  }): Promise<void> {
    await this.audit.record({
      actorId: params.actorId ?? null,
      purpose: params.purpose,
      subjectType: params.subjectType,
      subjectId: params.subjectId,
      resultCode: params.resultCode,
      safeMetadata: params.safeMetadata,
      tx: params.tx,
      occurredAt: this.now(),
    });
  }

  // ---------- Invitations ----------

  async issueInvitation(
    actor: AuthenticatedActor,
    body: Record<string, unknown>,
  ): Promise<unknown> {
    await this.requireCanonicalSuperAdmin(actor);
    const phone = normalizePhone(getBody(body, ['phone', 'normalizedPhone']));
    if (!phone) throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
    const neighborhoodId =
      typeof body.neighborhoodId === 'string' ? body.neighborhoodId : '';
    if (!neighborhoodId)
      throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
    const neighborhood = await this.prisma.neighborhood.findUnique({
      where: { id: neighborhoodId },
      select: { id: true, archivedAt: true },
    });
    if (!neighborhood || neighborhood.archivedAt !== null) {
      throw new NotFoundException('ADMIN_RESOURCE_UNAVAILABLE');
    }

    let subjectUserId: string | null = null;
    const existing = await this.prisma.user.findFirst({
      where: { OR: [{ normalizedPhone: phone }, { phone }] },
      select: {
        id: true,
        normalizedPhone: true,
        neighborhoodId: true,
        recordContract: true,
        legacyFrozen: true,
        admission: true,
        status: true,
      },
    });
    if (existing) {
      if (
        existing.recordContract !== 'PILOT' ||
        existing.legacyFrozen ||
        existing.status !== 'active' ||
        existing.admission === 'ADMITTED' ||
        existing.normalizedPhone !== phone ||
        existing.neighborhoodId !== neighborhoodId
      ) {
        throw new ConflictException('ADMIN_RESOURCE_UNAVAILABLE');
      }
      subjectUserId = existing.id;
    }

    // prevent duplicate live invitation
    const live = await this.prisma.invitation.findFirst({
      where: {
        normalizedPhone: phone,
        neighborhoodId,
        purpose: CredentialPurpose.ADMISSION,
        revokedAt: null,
        consumedAt: null,
        expiresAt: { gt: this.now() },
      },
    });
    if (live) throw new ConflictException('ADMIN_RESOURCE_UNAVAILABLE');

    const now = this.now();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const token = secretToken();
    const hash = hashToken(token);
    const invitation = await this.prisma.$transaction(async (tx) => {
      const created = await tx.invitation.create({
        data: {
          secretHash: hash,
          purpose: CredentialPurpose.ADMISSION,
          subjectUserId,
          normalizedPhone: phone,
          neighborhoodId,
          authorizedById: actor.userId,
          authorizedAt: now,
          createdAt: now,
          expiresAt,
        },
      });
      await this.auditRecord({
        actorId: actor.userId,
        purpose: 'ADMISSION',
        subjectType: 'INVITATION',
        subjectId: created.id,
        resultCode: 'INVITATION_ISSUED',
        safeMetadata: { count: 1 },
        tx,
      });
      return created;
    });

    return {
      id: invitation.id,
      purpose: 'ADMISSION',
      normalizedPhone: phone,
      neighborhoodId,
      subjectUserId,
      createdAt: invitation.createdAt,
      expiresAt: invitation.expiresAt,
      status: 'ACTIVE',
      invitationToken: token,
    };
  }

  async listInvitations(
    actor: AuthenticatedActor,
    neighborhoodFilter?: string,
  ): Promise<unknown[]> {
    const scoped = await this.staffNeighborhoodIds(actor);
    // if scoped is null => super admin (all)
    const where: Prisma.InvitationWhereInput = {};
    if (scoped !== null) {
      if (scoped.length === 0) return [];
      where.neighborhoodId = { in: scoped };
    }
    if (neighborhoodFilter) {
      where.neighborhoodId = where.neighborhoodId
        ? { in: scoped!.filter((id) => id === neighborhoodFilter) }
        : neighborhoodFilter;
      if (scoped !== null && !scoped.includes(neighborhoodFilter)) {
        return [];
      }
    }
    const now = this.now();
    const rows = await this.prisma.invitation.findMany({
      where,
      select: {
        id: true,
        purpose: true,
        normalizedPhone: true,
        neighborhoodId: true,
        subjectUserId: true,
        createdAt: true,
        authorizedAt: true,
        expiresAt: true,
        consumedAt: true,
        consumedById: true,
        revokedAt: true,
        revocationReason: true,
        verificationReference: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((r) => {
      let status = 'ACTIVE';
      if (r.consumedAt) status = 'CONSUMED';
      else if (r.revokedAt) status = 'REVOKED';
      else if (r.expiresAt <= now) status = 'EXPIRED';
      return {
        id: r.id,
        purpose: r.purpose,
        normalizedPhone: r.normalizedPhone,
        neighborhoodId: r.neighborhoodId,
        subjectUserId: r.subjectUserId,
        createdAt: r.createdAt,
        authorizedAt: r.authorizedAt,
        expiresAt: r.expiresAt,
        consumedAt: r.consumedAt,
        consumedById: r.consumedById,
        revokedAt: r.revokedAt,
        revocationReason: r.revocationReason,
        verificationReference: r.verificationReference,
        status,
      };
    });
  }

  async getInvitation(actor: AuthenticatedActor, id: string): Promise<unknown> {
    const invitation = await this.prisma.invitation.findUnique({
      where: { id },
      select: {
        id: true,
        purpose: true,
        normalizedPhone: true,
        neighborhoodId: true,
        subjectUserId: true,
        createdAt: true,
        authorizedAt: true,
        expiresAt: true,
        consumedAt: true,
        consumedById: true,
        revokedAt: true,
        revocationReason: true,
        verificationReference: true,
        challenges: {
          select: {
            id: true,
            purpose: true,
            outcome: true,
            createdAt: true,
            deliveredAt: true,
            expiresAt: true,
            verifiedAt: true,
            failedAttempts: true,
            maxAttempts: true,
            normalizedPhone: true,
            neighborhoodId: true,
            subjectUserId: true,
          },
          orderBy: { createdAt: 'desc' },
        },
        setups: {
          select: {
            id: true,
            purpose: true,
            expiresAt: true,
            createdAt: true,
            authorizedAt: true,
            consumedAt: true,
            consumedById: true,
            revokedAt: true,
            revocationReason: true,
            failedAttempts: true,
            maxAttempts: true,
            phoneChallengeId: true,
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!invitation) throw new NotFoundException('ADMIN_RESOURCE_UNAVAILABLE');
    await this.requireStaffForNeighborhood(actor, invitation.neighborhoodId);
    return invitation;
  }

  // ---------- Challenges ----------

  async issueChallenge(
    actor: AuthenticatedActor,
    body: Record<string, unknown>,
  ): Promise<unknown> {
    const purposeRaw =
      typeof body.purpose === 'string' ? body.purpose : 'ADMISSION';
    let purpose: CredentialPurpose;
    if (purposeRaw === 'ADMISSION') purpose = CredentialPurpose.ADMISSION;
    else if (purposeRaw === 'RECOVERY') purpose = CredentialPurpose.RECOVERY;
    else if (purposeRaw === 'PHONE_CHANGE_EXISTING')
      purpose = CredentialPurpose.PHONE_CHANGE_EXISTING;
    else if (purposeRaw === 'PHONE_CHANGE_NEW')
      purpose = CredentialPurpose.PHONE_CHANGE_NEW;
    else throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');

    let invitationId: string | null = null;
    let recoveryCaseId: string | null = null;
    let subjectUserId: string | null = null;
    let subjectAuthVersion: number | null = null;
    let normalizedPhone: string = '';
    let neighborhoodId: string = '';

    if (purpose === CredentialPurpose.ADMISSION) {
      invitationId =
        typeof body.invitationId === 'string' ? body.invitationId : '';
      if (!invitationId)
        throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
      const invitation = await this.prisma.invitation.findUnique({
        where: { id: invitationId },
        select: {
          id: true,
          purpose: true,
          normalizedPhone: true,
          neighborhoodId: true,
          subjectUserId: true,
          revokedAt: true,
          consumedAt: true,
          expiresAt: true,
        },
      });
      if (!invitation || invitation.purpose !== CredentialPurpose.ADMISSION) {
        throw new NotFoundException('ADMIN_RESOURCE_UNAVAILABLE');
      }
      if (
        invitation.revokedAt ||
        invitation.consumedAt ||
        invitation.expiresAt <= this.now()
      ) {
        throw new ConflictException('ADMIN_RESOURCE_UNAVAILABLE');
      }
      subjectUserId = invitation.subjectUserId;
      subjectAuthVersion = null;
      normalizedPhone = invitation.normalizedPhone;
      neighborhoodId = invitation.neighborhoodId;
    } else {
      recoveryCaseId =
        typeof body.recoveryCaseId === 'string' ? body.recoveryCaseId : '';
      if (!recoveryCaseId)
        throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
      const rc = await this.prisma.recoveryCase.findUnique({
        where: { id: recoveryCaseId },
        select: {
          id: true,
          mode: true,
          status: true,
          subjectUserId: true,
          subjectAuthVersion: true,
          normalizedPhone: true,
          newNormalizedPhone: true,
          neighborhoodId: true,
          revokedAt: true,
          expiresAt: true,
          consumedAt: true,
        },
      });
      if (!rc || rc.revokedAt || rc.consumedAt || rc.expiresAt <= this.now()) {
        throw new NotFoundException('ADMIN_RESOURCE_UNAVAILABLE');
      }
      if (
        rc.status !== RecoveryStatus.OPEN &&
        rc.status !== RecoveryStatus.VERIFIED
      ) {
        throw new ConflictException('ADMIN_RESOURCE_UNAVAILABLE');
      }
      subjectUserId = rc.subjectUserId;
      subjectAuthVersion = rc.subjectAuthVersion;
      neighborhoodId = rc.neighborhoodId;
      if (purpose === CredentialPurpose.RECOVERY) {
        if (
          rc.mode !== RecoveryMode.REGISTERED_PHONE &&
          rc.mode !== RecoveryMode.LOST_PHONE
        ) {
          throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
        }
        normalizedPhone = rc.normalizedPhone;
      } else if (purpose === CredentialPurpose.PHONE_CHANGE_EXISTING) {
        if (rc.mode !== RecoveryMode.PHONE_CHANGE)
          throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
        normalizedPhone = rc.normalizedPhone;
      } else {
        if (rc.mode !== RecoveryMode.PHONE_CHANGE)
          throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
        if (!rc.newNormalizedPhone)
          throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
        normalizedPhone = rc.newNormalizedPhone;
      }
    }

    if (!normalizedPhone || !neighborhoodId) {
      throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
    }

    await this.requireStaffForNeighborhood(actor, neighborhoodId);
    if (subjectUserId && subjectUserId === actor.userId) {
      throw new ForbiddenException('ADMIN_FORBIDDEN');
    }

    // avoid issuing when a verified unconsumed challenge already exists for same binding
    const existingVerified = await this.prisma.phoneChallenge.findFirst({
      where: {
        purpose,
        invitationId,
        recoveryCaseId,
        normalizedPhone,
        neighborhoodId,
        outcome: VerificationOutcome.VERIFIED,
        revokedAt: null,
        consumedAt: null,
        expiresAt: { gt: this.now() },
      },
    });
    if (existingVerified)
      throw new ConflictException('ADMIN_RESOURCE_UNAVAILABLE');

    const now = this.now();
    const expiresAt = new Date(now.getTime() + 10 * 60 * 1000);
    const code = secretToken().slice(0, 12);
    const deliveryReference =
      typeof body.deliveryReference === 'string' &&
      body.deliveryReference.trim().length > 0
        ? body.deliveryReference.trim()
        : 'SUPERVISED_DELIVERY';

    const challengePayload = {
      secretHash: hashToken(code),
      purpose,
      subjectUserId,
      subjectAuthVersion,
      normalizedPhone,
      neighborhoodId,
      invitationId,
      recoveryCaseId,
      authorizedById: actor.userId,
      authorizedAt: now,
      createdAt: now,
      deliveryReference,
      deliveredAt: now,
      outcome: VerificationOutcome.PENDING,
      expiresAt,
      maxAttempts: 5,
    };
    const challenge = await this.prisma.$transaction(async (tx) => {
      const created = await tx.phoneChallenge.create({
        data: challengePayload,
      });
      await this.auditRecord({
        actorId: actor.userId,
        purpose:
          purpose === CredentialPurpose.ADMISSION ? 'ADMISSION' : 'RECOVERY',
        subjectType: 'PHONE_CHALLENGE',
        subjectId: created.id,
        resultCode: 'CHALLENGE_ISSUED',
        safeMetadata: { count: 1 },
        tx,
      });
      return created;
    });

    return {
      id: challenge.id,
      purpose: challenge.purpose,
      normalizedPhone: challenge.normalizedPhone,
      neighborhoodId: challenge.neighborhoodId,
      expiresAt: challenge.expiresAt,
      maxAttempts: challenge.maxAttempts,
      challengeToken: code,
    };
  }

  async verifyChallenge(
    actor: AuthenticatedActor,
    id: string,
    body: Record<string, unknown>,
  ): Promise<unknown> {
    const challenge = await this.prisma.phoneChallenge.findUnique({
      where: { id },
      select: {
        id: true,
        purpose: true,
        subjectUserId: true,
        normalizedPhone: true,
        neighborhoodId: true,
        invitationId: true,
        recoveryCaseId: true,
        authorizedById: true,
        authorizedAt: true,
        deliveredAt: true,
        expiresAt: true,
        outcome: true,
        verifiedAt: true,
        revokedAt: true,
        consumedAt: true,
        failedAttempts: true,
        maxAttempts: true,
        secretHash: true,
      },
    });
    if (!challenge) throw new NotFoundException('ADMIN_RESOURCE_UNAVAILABLE');
    await this.requireStaffForNeighborhood(actor, challenge.neighborhoodId);
    if (challenge.subjectUserId && challenge.subjectUserId === actor.userId) {
      throw new ForbiddenException('ADMIN_FORBIDDEN');
    }
    if (challenge.revokedAt)
      throw new ConflictException('ADMIN_RESOURCE_UNAVAILABLE');
    if (challenge.consumedAt)
      throw new ConflictException('ADMIN_RESOURCE_UNAVAILABLE');
    if (
      challenge.outcome !== VerificationOutcome.PENDING ||
      challenge.verifiedAt !== null
    ) {
      throw new ConflictException('ADMIN_RESOURCE_UNAVAILABLE');
    }
    const now = this.now();
    if (challenge.expiresAt <= now) {
      await this.prisma.phoneChallenge.update({
        where: { id },
        data: { outcome: VerificationOutcome.FAILED },
      });
      throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
    }

    const code = getBody(body, ['code', 'challengeToken', 'secret', 'otp']);
    if (typeof code !== 'string' || code.trim().length === 0) {
      throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
    }
    const providedHash = hashToken(code.trim());

    if (!safeEqualHex(providedHash, challenge.secretHash)) {
      const nextAttempts = challenge.failedAttempts + 1;
      await this.prisma.phoneChallenge.update({
        where: { id },
        data: {
          failedAttempts: nextAttempts,
          outcome:
            nextAttempts >= challenge.maxAttempts
              ? VerificationOutcome.FAILED
              : VerificationOutcome.PENDING,
        },
      });
      await this.auditRecord({
        actorId: actor.userId,
        purpose:
          challenge.purpose === CredentialPurpose.ADMISSION
            ? 'ADMISSION'
            : 'RECOVERY',
        subjectType: 'PHONE_CHALLENGE',
        subjectId: challenge.id,
        resultCode: 'CHALLENGE_FAILED',
        safeMetadata: { attempt: nextAttempts },
      });
      if (nextAttempts >= challenge.maxAttempts) {
        throw new ConflictException('ADMIN_RESOURCE_UNAVAILABLE');
      }
      throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
    }

    const verificationReference =
      typeof body.verificationReference === 'string' &&
      body.verificationReference.trim().length > 0
        ? body.verificationReference.trim()
        : 'SUPERVISED_PHONE_VERIFICATION';

    const verifiedAt = now;
    const deliveredAt = challenge.deliveredAt ?? now;
    if (verifiedAt < deliveredAt) {
      throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
    }

    const updated = await this.prisma.phoneChallenge.update({
      where: { id },
      data: {
        outcome: VerificationOutcome.VERIFIED,
        verifiedAt,
        verifiedById: actor.userId,
        verificationReference,
      },
    });

    await this.auditRecord({
      actorId: actor.userId,
      purpose:
        challenge.purpose === CredentialPurpose.ADMISSION
          ? 'ADMISSION'
          : 'RECOVERY',
      subjectType: 'PHONE_CHALLENGE',
      subjectId: challenge.id,
      resultCode: 'CHALLENGE_VERIFIED',
      safeMetadata: { attempt: challenge.failedAttempts },
    });

    return {
      id: updated.id,
      purpose: updated.purpose,
      outcome: updated.outcome,
      verifiedAt: updated.verifiedAt,
      expiresAt: updated.expiresAt,
    };
  }

  // ---------- Admission setup ----------

  async issueAdmissionSetup(
    actor: AuthenticatedActor,
    invitationId: string,
  ): Promise<unknown> {
    await this.requireCanonicalSuperAdmin(actor);
    const now = this.now();
    const invitation = await this.prisma.invitation.findUnique({
      where: { id: invitationId },
      select: {
        id: true,
        purpose: true,
        normalizedPhone: true,
        neighborhoodId: true,
        subjectUserId: true,
        revokedAt: true,
        consumedAt: true,
        expiresAt: true,
      },
    });
    if (!invitation || invitation.purpose !== CredentialPurpose.ADMISSION) {
      throw new NotFoundException('ADMIN_RESOURCE_UNAVAILABLE');
    }
    if (
      invitation.revokedAt ||
      invitation.consumedAt ||
      invitation.expiresAt <= now
    ) {
      throw new ConflictException('ADMIN_RESOURCE_UNAVAILABLE');
    }

    const challenge = await this.prisma.phoneChallenge.findFirst({
      where: {
        invitationId,
        purpose: CredentialPurpose.ADMISSION,
        outcome: VerificationOutcome.VERIFIED,
        revokedAt: null,
        consumedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { verifiedAt: 'desc' },
    });
    if (!challenge || !challenge.verifiedAt || challenge.verifiedAt > now) {
      throw new ConflictException('ADMIN_RESOURCE_UNAVAILABLE');
    }

    const existingSetup = await this.prisma.credentialSetup.findFirst({
      where: {
        invitationId,
        consumedAt: null,
        revokedAt: null,
        expiresAt: { gt: now },
      },
    });
    if (existingSetup)
      throw new ConflictException('ADMIN_RESOURCE_UNAVAILABLE');

    const token = secretToken();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000);
    const setup = await this.prisma.$transaction(async (tx) => {
      const created = await tx.credentialSetup.create({
        data: {
          secretHash: hashToken(token),
          purpose: CredentialPurpose.ADMISSION,
          subjectUserId: invitation.subjectUserId,
          subjectAuthVersion: null,
          normalizedPhone: invitation.normalizedPhone,
          neighborhoodId: invitation.neighborhoodId,
          invitationId: invitation.id,
          phoneChallengeId: challenge.id,
          verificationReference:
            challenge.verificationReference ?? 'SUPERVISED_ADMISSION_SETUP',
          authorizedById: actor.userId,
          authorizedAt: now,
          createdAt: now,
          expiresAt,
        },
      });
      await this.auditRecord({
        actorId: actor.userId,
        purpose: 'ADMISSION',
        subjectType: 'CREDENTIAL_SETUP',
        subjectId: created.id,
        resultCode: 'SETUP_ISSUED',
        safeMetadata: { count: 1 },
        tx,
      });
      return created;
    });

    return {
      id: setup.id,
      purpose: 'ADMISSION',
      invitationId: invitation.id,
      phoneChallengeId: challenge.id,
      createdAt: setup.createdAt,
      expiresAt: setup.expiresAt,
      setupToken: token,
    };
  }

  async issueCredentialSetupForInvitation(
    actor: AuthenticatedActor,
    body: Record<string, unknown>,
  ): Promise<unknown> {
    const invitationId =
      typeof body.invitationId === 'string' ? body.invitationId : '';
    if (!invitationId)
      throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
    return this.issueAdmissionSetup(actor, invitationId);
  }

  // ---------- Recovery ----------

  private parseRecoveryMode(body: Record<string, unknown>): RecoveryMode {
    const modeRaw =
      typeof body.mode === 'string'
        ? body.mode.toUpperCase()
        : 'REGISTERED_PHONE';
    if (modeRaw === 'REGISTERED_PHONE' || modeRaw === 'REGISTERED')
      return RecoveryMode.REGISTERED_PHONE;
    if (modeRaw === 'LOST_PHONE' || modeRaw === 'LOST')
      return RecoveryMode.LOST_PHONE;
    if (modeRaw === 'PHONE_CHANGE' || modeRaw === 'CHANGE')
      return RecoveryMode.PHONE_CHANGE;
    throw new BadRequestException('AUTH_REGISTRATION_UNAVAILABLE');
  }

  private readonly recoverySubjectSelect = {
    id: true,
    normalizedPhone: true,
    phone: true,
    neighborhoodId: true,
    recordContract: true,
    legacyFrozen: true,
    status: true,
    accountStatus: true,
    admission: true,
    role: true,
    authVersion: true,
  } as const;

  /**
   * Opens a review case for an eligible resident, or returns the one already
   * under review. Returns null when the account cannot use this process.
   *
   * A phone change to another number is a different request: the number of a
   * case is immutable, so it gets its own case instead of being dropped. The
   * older case stays, because a signed-out caller must not be able to close a
   * resident's request; the cap keeps repeats from flooding the queue.
   */
  private async openRecoveryCase(
    user: Prisma.UserGetPayload<{
      select: CredentialsService['recoverySubjectSelect'];
    }> | null,
    mode: RecoveryMode,
    newPhone: string | null,
  ) {
    const phone = user && (user.normalizedPhone ?? normalizePhone(user.phone));
    if (
      !user ||
      !phone ||
      user.recordContract !== 'PILOT' ||
      user.legacyFrozen ||
      user.status !== 'active' ||
      user.accountStatus !== 'ACTIVE' ||
      user.admission !== 'ADMITTED' ||
      user.role !== 'user' ||
      typeof user.authVersion !== 'number' ||
      user.authVersion <= 0 ||
      !user.neighborhoodId
    ) {
      return null;
    }
    const authVersion = user.authVersion;
    const neighborhoodId = user.neighborhoodId;
    const now = this.now();
    const open = await this.prisma.recoveryCase.findMany({
      where: {
        subjectUserId: user.id,
        mode,
        subjectAuthVersion: authVersion,
        status: {
          in: [
            RecoveryStatus.OPEN,
            RecoveryStatus.VERIFIED,
            RecoveryStatus.AUTHORIZED,
          ],
        },
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
    });
    const same = open.find((row) => row.newNormalizedPhone === newPhone);
    if (same) return { recoveryCase: same, alreadyOpen: true };
    if (open.length >= MAX_OPEN_PHONE_CHANGES) {
      return { recoveryCase: open[0], alreadyOpen: true };
    }

    const recoveryCase = await this.prisma.$transaction(async (tx) => {
      const created = await tx.recoveryCase.create({
        data: {
          purpose:
            mode === RecoveryMode.PHONE_CHANGE
              ? CredentialPurpose.PHONE_CHANGE_NEW
              : CredentialPurpose.RECOVERY,
          mode,
          status: RecoveryStatus.OPEN,
          subjectUserId: user.id,
          subjectAuthVersion: authVersion,
          normalizedPhone: phone,
          newNormalizedPhone: newPhone,
          neighborhoodId,
          createdAt: now,
          expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
        },
      });
      await this.auditRecord({
        actorId: user.id,
        purpose: 'RECOVERY',
        subjectType: 'RECOVERY_CASE',
        subjectId: created.id,
        resultCode: 'RECOVERY_REQUESTED',
        safeMetadata: { count: 1 },
        tx,
      });
      return created;
    });
    return { recoveryCase, alreadyOpen: false };
  }

  /**
   * Signed-out request. The answer is always the same, so it never tells
   * whether a phone is registered (docs/PILOT_SPEC.md, admission and recovery).
   */
  async requestRecovery(
    body: Record<string, unknown>,
  ): Promise<{ requested: true }> {
    const phone = normalizePhone(getBody(body, ['phone', 'normalizedPhone']));
    if (!phone) throw new BadRequestException('AUTH_REGISTRATION_UNAVAILABLE');
    const mode = this.parseRecoveryMode(body);
    let newPhone: string | null = null;
    if (mode === RecoveryMode.PHONE_CHANGE) {
      newPhone = normalizePhone(
        getBody(body, ['newPhone', 'newNormalizedPhone']),
      );
      if (!newPhone || newPhone === phone)
        throw new BadRequestException('AUTH_REGISTRATION_UNAVAILABLE');
    }
    const user = await this.prisma.user.findFirst({
      where: { OR: [{ normalizedPhone: phone }, { phone }] },
      select: this.recoverySubjectSelect,
    });
    await this.openRecoveryCase(user, mode, newPhone);
    return { requested: true };
  }

  /**
   * Signed-in request for the caller's own account. The session identifies the
   * account, so the caller gets a real outcome and a reference. A new number
   * that is already taken is shown to the reviewer only, not to the caller.
   */
  async requestOwnRecovery(
    actor: AuthenticatedActor,
    body: Record<string, unknown>,
  ) {
    const mode = this.parseRecoveryMode(body);
    const user = await this.prisma.user.findUnique({
      where: { id: actor.userId },
      select: this.recoverySubjectSelect,
    });
    let newPhone: string | null = null;
    if (mode === RecoveryMode.PHONE_CHANGE) {
      newPhone = normalizePhone(
        getBody(body, ['newPhone', 'newNormalizedPhone']),
      );
      if (!newPhone || newPhone === user?.normalizedPhone)
        throw new BadRequestException(
          withDetail('AUTH_REGISTRATION_UNAVAILABLE', 'NEW_PHONE_INVALID'),
        );
    }
    if (user && user.role !== 'user') {
      throw new ConflictException(
        withDetail('AUTH_REGISTRATION_UNAVAILABLE', 'STAFF_ACCOUNT_RECOVERY'),
      );
    }
    const opened = await this.openRecoveryCase(user, mode, newPhone);
    if (!opened) throw new ConflictException('AUTH_REGISTRATION_UNAVAILABLE');
    return {
      requested: true as const,
      reference: opened.recoveryCase.id.slice(0, 8).toUpperCase(),
      alreadyOpen: opened.alreadyOpen,
      expiresAt: opened.recoveryCase.expiresAt,
    };
  }

  /** How many cases in the reviewer's own scope still wait for a decision. */
  async recoverySummary(
    actor: AuthenticatedActor,
  ): Promise<{ pending: number }> {
    const scoped = await this.staffNeighborhoodIds(actor);
    return {
      pending: await this.prisma.recoveryCase.count({
        where: {
          status: { in: [RecoveryStatus.OPEN, RecoveryStatus.VERIFIED] },
          expiresAt: { gt: this.now() },
          ...(scoped === null ? {} : { neighborhoodId: { in: scoped } }),
        },
      }),
    };
  }

  async listRecoveries(
    actor: AuthenticatedActor,
    modeFilter?: string,
  ): Promise<unknown[]> {
    const scoped = await this.staffNeighborhoodIds(actor);
    const where: Prisma.RecoveryCaseWhereInput = {};
    if (scoped !== null) {
      if (scoped.length === 0) return [];
      where.neighborhoodId = { in: scoped };
    }
    if (modeFilter) {
      // allow filtering by mode (string)
      const m = modeFilter.toUpperCase();
      if (
        m === 'REGISTERED_PHONE' ||
        m === 'LOST_PHONE' ||
        m === 'PHONE_CHANGE'
      ) {
        where.mode = m;
      }
    }
    const rows = await this.prisma.recoveryCase.findMany({
      where,
      select: {
        id: true,
        purpose: true,
        mode: true,
        status: true,
        subjectUserId: true,
        subjectAuthVersion: true,
        normalizedPhone: true,
        newNormalizedPhone: true,
        neighborhoodId: true,
        createdAt: true,
        expiresAt: true,
        authorizedAt: true,
        verifiedAt: true,
        consumedAt: true,
        revokedAt: true,
        revocationReason: true,
        authorizedById: true,
        verifiedById: true,
        subjectUser: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    // Only system administration, which decides the change, learns that a
    // requested new number already belongs to another account.
    const takenPhones = new Set<string>();
    if (scoped === null) {
      const wanted = rows
        .filter((r) => r.status === 'OPEN' || r.status === 'VERIFIED')
        .flatMap((r) => r.newNormalizedPhone ?? []);
      const owners = wanted.length
        ? await this.prisma.user.findMany({
            where: {
              OR: [
                { normalizedPhone: { in: wanted } },
                { phone: { in: wanted } },
              ],
            },
            select: { normalizedPhone: true, phone: true },
          })
        : [];
      for (const owner of owners) {
        if (owner.normalizedPhone) takenPhones.add(owner.normalizedPhone);
        if (owner.phone) takenPhones.add(owner.phone);
      }
    }
    return rows.map((r) => ({
      ...(r.newNormalizedPhone && takenPhones.has(r.newNormalizedPhone)
        ? { newPhoneInUse: true }
        : {}),
      // Names stay with system administration, like the user list.
      ...(scoped === null ? { subjectName: r.subjectUser.name } : {}),
      id: r.id,
      purpose: r.purpose,
      mode: r.mode,
      status: r.status,
      subjectUserId: r.subjectUserId,
      subjectAuthVersion: r.subjectAuthVersion,
      normalizedPhone: r.normalizedPhone,
      newNormalizedPhone: r.newNormalizedPhone,
      neighborhoodId: r.neighborhoodId,
      createdAt: r.createdAt,
      expiresAt: r.expiresAt,
      authorizedAt: r.authorizedAt,
      verifiedAt: r.verifiedAt,
      consumedAt: r.consumedAt,
      revokedAt: r.revokedAt,
      revocationReason: r.revocationReason,
    }));
  }

  /**
   * Residents who can vouch for the account holder of one case: the rules of
   * `buildLostPhoneEvidence`, so everyone listed is acceptable. Names and
   * phones make this a system-administration read, like the user list.
   */
  async recoveryWitnesses(
    actor: AuthenticatedActor,
    id: string,
  ): Promise<unknown[]> {
    await this.requireCanonicalSuperAdmin(actor);
    const rc = await this.prisma.recoveryCase.findUnique({
      where: { id },
      select: { subjectUserId: true, neighborhoodId: true, createdAt: true },
    });
    if (!rc) throw new NotFoundException('ADMIN_RESOURCE_UNAVAILABLE');
    const before = { lt: rc.createdAt };
    const rows = await this.prisma.user.findMany({
      where: {
        id: { notIn: [rc.subjectUserId, actor.userId] },
        recordContract: 'PILOT',
        legacyFrozen: false,
        admission: 'ADMITTED',
        accountStatus: 'ACTIVE',
        archivedAt: null,
        status: 'active',
        neighborhoodId: rc.neighborhoodId,
        createdAt: before,
        admittedAt: before,
        phoneVerifiedAt: before,
      },
      select: {
        id: true,
        name: true,
        normalizedPhone: true,
        phone: true,
        createdAt: true,
        admittedAt: true,
        phoneVerifiedAt: true,
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      phone: r.normalizedPhone ?? r.phone,
      // The earliest relationship date the approval accepts for them.
      relationshipFrom: new Date(
        Math.max(
          ...[r.createdAt, r.admittedAt, r.phoneVerifiedAt].map((d) =>
            d ? d.getTime() : 0,
          ),
        ),
      ),
    }));
  }

  async getRecovery(actor: AuthenticatedActor, id: string): Promise<unknown> {
    const rc = await this.prisma.recoveryCase.findUnique({
      where: { id },
      select: {
        id: true,
        purpose: true,
        mode: true,
        status: true,
        subjectUserId: true,
        subjectAuthVersion: true,
        normalizedPhone: true,
        newNormalizedPhone: true,
        neighborhoodId: true,
        createdAt: true,
        expiresAt: true,
        authorizedAt: true,
        authorizedById: true,
        verifiedAt: true,
        verifiedById: true,
        consumedAt: true,
        revokedAt: true,
        revocationReason: true,
        challenges: {
          select: {
            id: true,
            purpose: true,
            outcome: true,
            createdAt: true,
            deliveredAt: true,
            expiresAt: true,
            verifiedAt: true,
            failedAttempts: true,
            maxAttempts: true,
            normalizedPhone: true,
            neighborhoodId: true,
            subjectUserId: true,
          },
          orderBy: { createdAt: 'desc' },
        },
        setups: {
          select: {
            id: true,
            purpose: true,
            expiresAt: true,
            createdAt: true,
            authorizedAt: true,
            consumedAt: true,
            consumedById: true,
            revokedAt: true,
            failedAttempts: true,
            maxAttempts: true,
            phoneChallengeId: true,
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!rc) throw new NotFoundException('ADMIN_RESOURCE_UNAVAILABLE');
    await this.requireStaffForNeighborhood(actor, rc.neighborhoodId);
    return rc;
  }

  private async findVerifiedChallenge(
    recoveryCaseId: string,
    purpose: CredentialPurpose,
    explicitId?: string,
  ): Promise<VerifiedPhoneChallenge> {
    const now = this.now();
    if (explicitId) {
      const c = await this.prisma.phoneChallenge.findUnique({
        where: { id: explicitId },
      });
      if (
        !c ||
        c.recoveryCaseId !== recoveryCaseId ||
        c.purpose !== purpose ||
        c.outcome !== VerificationOutcome.VERIFIED ||
        c.revokedAt !== null ||
        c.verifiedAt === null ||
        c.verifiedAt > now ||
        c.expiresAt <= now ||
        c.failedAttempts >= c.maxAttempts
      ) {
        throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
      }
      return c as VerifiedPhoneChallenge;
    }
    const candidates = await this.prisma.phoneChallenge.findMany({
      where: {
        recoveryCaseId,
        purpose,
        outcome: VerificationOutcome.VERIFIED,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { verifiedAt: 'desc' },
    });
    const valid = candidates.find(
      (c): c is VerifiedPhoneChallenge =>
        c.verifiedAt !== null &&
        c.verifiedAt <= now &&
        c.failedAttempts < c.maxAttempts,
    );
    if (!valid) throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
    return valid;
  }

  async authorizeRecovery(
    actor: AuthenticatedActor,
    id: string,
    body: Record<string, unknown>,
  ): Promise<unknown> {
    await this.requireCanonicalSuperAdmin(actor);
    const rc = await this.prisma.recoveryCase.findUnique({
      where: { id },
    });
    if (!rc) throw new NotFoundException('ADMIN_RESOURCE_UNAVAILABLE');
    if (rc.revokedAt || rc.consumedAt || rc.expiresAt <= this.now()) {
      throw new ConflictException('ADMIN_RESOURCE_UNAVAILABLE');
    }
    if (
      rc.status !== RecoveryStatus.OPEN &&
      rc.status !== RecoveryStatus.VERIFIED
    ) {
      throw new ConflictException('ADMIN_RESOURCE_UNAVAILABLE');
    }

    if (rc.newNormalizedPhone) {
      const owner = await this.prisma.user.findFirst({
        where: {
          OR: [
            { normalizedPhone: rc.newNormalizedPhone },
            { phone: rc.newNormalizedPhone },
          ],
        },
        select: { id: true },
      });
      if (owner) {
        throw new ConflictException(
          withDetail('ADMIN_RESOURCE_UNAVAILABLE', 'NEW_PHONE_IN_USE'),
        );
      }
    }

    const now = this.now();
    const verificationReference =
      typeof body.verificationReference === 'string' &&
      body.verificationReference.trim().length > 0
        ? body.verificationReference.trim()
        : null;

    let updateData: Prisma.RecoveryCaseUncheckedUpdateInput = {
      status: RecoveryStatus.AUTHORIZED,
      authorizedById: actor.userId,
      authorizedAt: now,
      verifiedById: actor.userId,
      verifiedAt: now,
      verificationReference:
        verificationReference ??
        rc.verificationReference ??
        'SUPERVISED_RECOVERY_PROOF',
    };

    const mode = rc.mode;
    let challengeId: string | null = null;

    if (mode === RecoveryMode.REGISTERED_PHONE) {
      const explicit =
        typeof body.proofChallengeId === 'string'
          ? body.proofChallengeId
          : undefined;
      const p = await this.findVerifiedChallenge(
        rc.id,
        CredentialPurpose.RECOVERY,
        explicit,
      );
      if (p.verifiedAt > now || p.expiresAt <= now) {
        throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
      }
      if (p.verifiedAt > now || now > p.expiresAt) {
        throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
      }
      // authorizedAt must be between verifiedAt and expiresAt
      if (now < p.verifiedAt || now > p.expiresAt) {
        throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
      }
      updateData = {
        ...updateData,
        registeredPhoneProofId: p.id,
        verifiedById: p.verifiedById ?? actor.userId,
        verifiedAt: p.verifiedAt,
        verificationReference:
          verificationReference ??
          p.verificationReference ??
          'SUPERVISED_RECOVERY_PROOF',
      };
      challengeId = p.id;
    } else if (mode === RecoveryMode.LOST_PHONE) {
      const evidence = await this.buildLostPhoneEvidence(actor, rc, body, now);
      updateData = {
        ...updateData,
        verifiedById: actor.userId,
        verifiedAt: now,
        verificationReference:
          verificationReference ?? 'SUPERVISED_LOST_PHONE_PROOF',
        inPersonVerifierId: evidence.inPersonVerifierId,
        inPersonVerifiedAt: evidence.inPersonVerifiedAt,
        attestorId: evidence.attestorId,
        attestationReference: evidence.attestationReference,
        attestedAt: evidence.attestedAt,
        relationshipEstablishedAt: evidence.relationshipEstablishedAt,
        attestorPhoneVerifiedAt: evidence.attestorPhoneVerifiedAt,
      };
      challengeId = null;
    } else if (mode === RecoveryMode.PHONE_CHANGE) {
      const explicitExisting =
        typeof body.existingProofChallengeId === 'string'
          ? body.existingProofChallengeId
          : undefined;
      const explicitNew =
        typeof body.newProofChallengeId === 'string'
          ? body.newProofChallengeId
          : undefined;

      let existingProof: PhoneChallenge | null = null;
      const useLostPhoneForExisting =
        body.useLostPhoneForExisting === true ||
        body.existingPhoneProofId === null;
      if (!useLostPhoneForExisting) {
        try {
          existingProof = await this.findVerifiedChallenge(
            rc.id,
            CredentialPurpose.PHONE_CHANGE_EXISTING,
            explicitExisting,
          );
        } catch {
          existingProof = null;
        }
      }
      const newProof = await this.findVerifiedChallenge(
        rc.id,
        CredentialPurpose.PHONE_CHANGE_NEW,
        explicitNew,
      );
      if (newProof.verifiedAt > now || now > newProof.expiresAt) {
        throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
      }

      const lostEvidence = !existingProof
        ? await this.buildLostPhoneEvidence(actor, rc, body, now)
        : null;

      updateData = {
        ...updateData,
        existingPhoneProofId: existingProof ? existingProof.id : null,
        newPhoneProofId: newProof.id,
        verifiedById: actor.userId,
        verifiedAt: now,
        verificationReference:
          verificationReference ??
          newProof.verificationReference ??
          'SUPERVISED_PHONE_CHANGE_PROOF',
        ...(lostEvidence
          ? {
              inPersonVerifierId: lostEvidence.inPersonVerifierId,
              inPersonVerifiedAt: lostEvidence.inPersonVerifiedAt,
              attestorId: lostEvidence.attestorId,
              attestationReference: lostEvidence.attestationReference,
              attestedAt: lostEvidence.attestedAt,
              relationshipEstablishedAt: lostEvidence.relationshipEstablishedAt,
              attestorPhoneVerifiedAt: lostEvidence.attestorPhoneVerifiedAt,
            }
          : {}),
      };
      challengeId = newProof.id;
    } else {
      throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
    }

    // check authorizedAt window for recovery proofs (registered/phone-change)
    // already checked for registered above; for phone change new proof
    if (mode === RecoveryMode.PHONE_CHANGE) {
      // ensure authorizedAt <= newProof.expiresAt
      if (
        now >
        (await this.prisma.phoneChallenge.findUnique({
          where: { id: challengeId! },
        }))!.expiresAt
      ) {
        throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
      }
    }

    const authorizedAt = now;
    const expiresAt = rc.expiresAt;
    if (authorizedAt < rc.createdAt || authorizedAt > expiresAt) {
      throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
    }

    // update case then issue setup
    const procPhone =
      mode === RecoveryMode.PHONE_CHANGE
        ? rc.newNormalizedPhone!
        : rc.normalizedPhone;

    const setupToken = secretToken();
    const setupExpiresAt = new Date(now.getTime() + 15 * 60 * 1000);

    const result = await this.prisma.$transaction(async (tx) => {
      const updatedCase = await tx.recoveryCase.update({
        where: { id: rc.id },
        data: {
          ...updateData,
          authorizedAt,
        },
      });

      // prevent duplicate setup for same recovery case
      const existingSetup = await tx.credentialSetup.findFirst({
        where: { recoveryCaseId: rc.id, revokedAt: null },
      });
      if (existingSetup)
        throw new ConflictException('ADMIN_RESOURCE_UNAVAILABLE');

      const setup = await tx.credentialSetup.create({
        data: {
          secretHash: hashToken(setupToken),
          purpose:
            mode === RecoveryMode.PHONE_CHANGE
              ? CredentialPurpose.PHONE_CHANGE_NEW
              : CredentialPurpose.RECOVERY,
          subjectUserId: rc.subjectUserId,
          subjectAuthVersion: rc.subjectAuthVersion,
          normalizedPhone: procPhone,
          neighborhoodId: rc.neighborhoodId,
          recoveryCaseId: rc.id,
          phoneChallengeId: challengeId,
          verificationReference:
            (updateData.verificationReference as string) ??
            rc.verificationReference ??
            'SUPERVISED_RECOVERY_PROOF',
          authorizedById: actor.userId,
          authorizedAt: now,
          createdAt: now,
          expiresAt: setupExpiresAt,
        },
      });

      await this.auditRecord({
        actorId: actor.userId,
        purpose: 'RECOVERY',
        subjectType: 'RECOVERY_CASE',
        subjectId: rc.id,
        resultCode: 'RECOVERY_AUTHORIZED',
        safeMetadata: { count: 1 },
        tx,
      });
      await this.auditRecord({
        actorId: actor.userId,
        purpose: 'RECOVERY',
        subjectType: 'CREDENTIAL_SETUP',
        subjectId: setup.id,
        resultCode: 'SETUP_ISSUED',
        safeMetadata: { count: 1 },
        tx,
      });

      return { updatedCase, setup };
    });

    return {
      id: result.updatedCase.id,
      mode: result.updatedCase.mode,
      status: result.updatedCase.status,
      authorizedAt: result.updatedCase.authorizedAt,
      expiresAt: result.updatedCase.expiresAt,
      setupToken,
      setupExpiresAt,
    };
  }

  async authorizePhoneChange(
    actor: AuthenticatedActor,
    id: string,
    body: Record<string, unknown>,
  ): Promise<unknown> {
    const rc = await this.prisma.recoveryCase.findUnique({ where: { id } });
    if (!rc) throw new NotFoundException('ADMIN_RESOURCE_UNAVAILABLE');
    if (rc.mode !== RecoveryMode.PHONE_CHANGE) {
      throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
    }
    return this.authorizeRecovery(actor, id, body);
  }

  private async buildLostPhoneEvidence(
    actor: AuthenticatedActor,
    rc: RecoveryCase,
    body: Record<string, unknown>,
    now: Date,
  ): Promise<{
    inPersonVerifierId: string;
    inPersonVerifiedAt: Date;
    attestorId: string;
    attestationReference: string;
    attestedAt: Date;
    relationshipEstablishedAt: Date;
    attestorPhoneVerifiedAt: Date;
  }> {
    const inPersonVerifierId =
      typeof body.inPersonVerifierId === 'string' &&
      body.inPersonVerifierId.trim().length > 0
        ? body.inPersonVerifierId.trim()
        : actor.userId;
    const attestorId =
      typeof body.attestorId === 'string' ? body.attestorId.trim() : '';
    const attestationReference =
      typeof body.attestationReference === 'string'
        ? body.attestationReference.trim()
        : '';
    const relationshipEstablishedAt = parseDate(body.relationshipEstablishedAt);
    if (!attestorId || !attestationReference || !relationshipEstablishedAt) {
      throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
    }

    const witness = await this.prisma.user.findUnique({
      where: { id: attestorId },
      select: {
        id: true,
        recordContract: true,
        legacyFrozen: true,
        admission: true,
        accountStatus: true,
        archivedAt: true,
        status: true,
        neighborhoodId: true,
        phoneVerifiedAt: true,
        createdAt: true,
        admittedAt: true,
      },
    });
    if (
      !witness ||
      witness.recordContract !== 'PILOT' ||
      witness.legacyFrozen ||
      witness.admission !== 'ADMITTED' ||
      witness.accountStatus !== 'ACTIVE' ||
      witness.archivedAt !== null ||
      witness.status !== 'active' ||
      witness.neighborhoodId !== rc.neighborhoodId ||
      witness.phoneVerifiedAt === null ||
      witness.admittedAt === null
    ) {
      throw new BadRequestException(
        withDetail('ADMIN_RESOURCE_UNAVAILABLE', 'WITNESS_NOT_ELIGIBLE'),
      );
    }

    const attestorPhoneVerifiedAt =
      parseDate(body.attestorPhoneVerifiedAt) ?? witness.phoneVerifiedAt;

    if (
      attestorId === rc.subjectUserId ||
      attestorId === actor.userId ||
      attestorId === inPersonVerifierId
    ) {
      throw new BadRequestException(
        withDetail('ADMIN_RESOURCE_UNAVAILABLE', 'WITNESS_NOT_ELIGIBLE'),
      );
    }
    // in-person verifier staff jurisdiction
    await this.requireStaffForNeighborhood(actor, rc.neighborhoodId);
    // verifier distinct
    if (inPersonVerifierId === rc.subjectUserId) {
      throw new BadRequestException('ADMIN_RESOURCE_UNAVAILABLE');
    }
    if (
      witness.createdAt > relationshipEstablishedAt ||
      witness.admittedAt > relationshipEstablishedAt ||
      attestorPhoneVerifiedAt > relationshipEstablishedAt ||
      relationshipEstablishedAt >= rc.createdAt
    ) {
      throw new BadRequestException(
        withDetail('ADMIN_RESOURCE_UNAVAILABLE', 'RELATIONSHIP_DATE_INVALID'),
      );
    }

    return {
      inPersonVerifierId,
      inPersonVerifiedAt: now,
      attestorId,
      attestationReference,
      attestedAt: now,
      relationshipEstablishedAt,
      attestorPhoneVerifiedAt,
    };
  }

  // ---------- Consumption ----------

  async consumeCredentialSetup(
    body: Record<string, unknown>,
    kind: 'RECOVERY' | 'PHONE_CHANGE',
  ): Promise<unknown> {
    const token = getBody(body, [
      'setupToken',
      'credentialToken',
      'resetToken',
      'token',
    ]);
    if (typeof token !== 'string' || token.trim().length === 0) {
      throw new BadRequestException('AUTH_SESSION_UNAVAILABLE');
    }
    const tokenHash = hashToken(token.trim());
    const password =
      typeof body.password === 'string' ? body.password : undefined;

    const setup = await this.prisma.credentialSetup.findUnique({
      where: { secretHash: tokenHash },
      include: { recoveryCase: true },
    });
    if (!setup || !setup.recoveryCase) {
      throw new BadRequestException('AUTH_SESSION_UNAVAILABLE');
    }
    const rc = setup.recoveryCase;
    if (setup.revokedAt || setup.consumedAt) {
      throw new ConflictException('AUTH_SESSION_UNAVAILABLE');
    }
    if (setup.expiresAt <= this.now()) {
      throw new BadRequestException('AUTH_SESSION_UNAVAILABLE');
    }
    if (setup.failedAttempts >= setup.maxAttempts) {
      throw new ConflictException('AUTH_SESSION_UNAVAILABLE');
    }

    const expectedPurpose =
      kind === 'RECOVERY'
        ? CredentialPurpose.RECOVERY
        : CredentialPurpose.PHONE_CHANGE_NEW;
    if (setup.purpose !== expectedPurpose) {
      throw new BadRequestException('AUTH_SESSION_UNAVAILABLE');
    }
    if (rc.revokedAt || rc.consumedAt || rc.expiresAt <= this.now()) {
      throw new ConflictException('AUTH_SESSION_UNAVAILABLE');
    }
    if (rc.status !== RecoveryStatus.AUTHORIZED) {
      throw new ConflictException('AUTH_SESSION_UNAVAILABLE');
    }
    if (
      rc.mode === RecoveryMode.REGISTERED_PHONE ||
      rc.mode === RecoveryMode.LOST_PHONE
    ) {
      if (kind !== 'RECOVERY')
        throw new BadRequestException('AUTH_SESSION_UNAVAILABLE');
    } else if (rc.mode === RecoveryMode.PHONE_CHANGE) {
      if (kind !== 'PHONE_CHANGE')
        throw new BadRequestException('AUTH_SESSION_UNAVAILABLE');
    } else {
      throw new BadRequestException('AUTH_SESSION_UNAVAILABLE');
    }

    if (kind === 'RECOVERY') {
      if (typeof password !== 'string' || password.length < 6) {
        throw new BadRequestException('AUTH_SESSION_UNAVAILABLE');
      }
    }

    const user = await this.prisma.user.findUnique({
      where: { id: rc.subjectUserId },
      select: {
        id: true,
        status: true,
        recordContract: true,
        legacyFrozen: true,
        accountStatus: true,
        admission: true,
        role: true,
        authVersion: true,
        phoneVersion: true,
        normalizedPhone: true,
        neighborhoodId: true,
      },
    });
    if (
      !user ||
      user.status !== 'active' ||
      user.recordContract !== 'PILOT' ||
      user.legacyFrozen ||
      user.accountStatus !== 'ACTIVE' ||
      user.admission !== 'ADMITTED' ||
      user.role !== 'user' ||
      typeof user.authVersion !== 'number' ||
      user.authVersion !== rc.subjectAuthVersion ||
      user.neighborhoodId !== rc.neighborhoodId
    ) {
      throw new ConflictException('AUTH_SESSION_UNAVAILABLE');
    }

    const T = this.now();
    try {
      await this.prisma.$transaction(async (tx) => {
        // revoke sessions first (trigger requires no live sessions at old version)
        const sessions = await tx.authSession.findMany({
          where: { userId: user.id, revokedAt: null },
          select: { id: true, familyId: true },
        });
        const sessionIds = sessions.map((s) => s.id);
        if (sessionIds.length > 0) {
          await tx.authSession.updateMany({
            where: { id: { in: sessionIds }, revokedAt: null },
            data: {
              revokedAt: T,
              revocationReason: 'W02_RECOVERY_CREDENTIAL_CHANGE',
            },
          });
          await tx.refreshCredential.updateMany({
            where: { sessionId: { in: sessionIds }, revokedAt: null },
            data: {
              revokedAt: T,
              revocationReason: 'W02_RECOVERY_CREDENTIAL_CHANGE',
            },
          });
        }

        // consume proof challenges
        const proofIds: string[] = [];
        if (rc.mode === RecoveryMode.REGISTERED_PHONE) {
          if (rc.registeredPhoneProofId)
            proofIds.push(rc.registeredPhoneProofId);
        } else if (rc.mode === RecoveryMode.PHONE_CHANGE) {
          if (rc.newPhoneProofId) proofIds.push(rc.newPhoneProofId);
          if (rc.existingPhoneProofId) proofIds.push(rc.existingPhoneProofId);
        }
        for (const pid of proofIds) {
          const res = await tx.phoneChallenge.updateMany({
            where: { id: pid, consumedAt: null, revokedAt: null },
            data: { consumedAt: T },
          });
          if (res.count !== 1) {
            throw new ConflictException('AUTH_SESSION_UNAVAILABLE');
          }
        }

        // consume recovery case
        const caseRes = await tx.recoveryCase.updateMany({
          where: {
            id: rc.id,
            status: RecoveryStatus.AUTHORIZED,
            consumedAt: null,
            revokedAt: null,
          },
          data: { status: RecoveryStatus.CONSUMED, consumedAt: T },
        });
        if (caseRes.count !== 1) {
          throw new ConflictException('AUTH_SESSION_UNAVAILABLE');
        }

        // consume setup
        const setupRes = await tx.credentialSetup.updateMany({
          where: { id: setup.id, consumedAt: null, revokedAt: null },
          data: { consumedAt: T, consumedById: user.id },
        });
        if (setupRes.count !== 1) {
          throw new ConflictException('AUTH_SESSION_UNAVAILABLE');
        }

        // update user
        if (kind === 'RECOVERY') {
          const passwordHash = await bcrypt.hash(password!, 10);
          await tx.user.update({
            where: { id: user.id },
            data: {
              passwordHash,
              authVersion: (user.authVersion ?? 0) + 1,
            },
          });
        } else {
          if (!rc.newNormalizedPhone)
            throw new ConflictException('AUTH_SESSION_UNAVAILABLE');
          await tx.user.update({
            where: { id: user.id },
            data: {
              normalizedPhone: rc.newNormalizedPhone,
              phone: rc.newNormalizedPhone,
              phoneVerifiedAt: (await tx.phoneChallenge.findUnique({
                where: { id: rc.newPhoneProofId! },
              }))!.verifiedAt!,
              phoneVersion: (user.phoneVersion ?? 0) + 1,
              authVersion: (user.authVersion ?? 0) + 1,
            },
          });
        }

        await this.auditRecord({
          actorId: user.id,
          purpose: 'RECOVERY',
          subjectType: 'CREDENTIAL_SETUP',
          subjectId: setup.id,
          resultCode: 'SETUP_CONSUMED',
          safeMetadata: { count: 1 },
          tx,
        });
      });
    } catch (e) {
      if (e instanceof ConflictException || e instanceof BadRequestException)
        throw e;
      // Prisma unique violation on normalizedPhone
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes('Unique constraint') || msg.includes('P2002')) {
        throw new ConflictException('AUTH_SESSION_UNAVAILABLE');
      }
      throw new BadRequestException('AUTH_SESSION_UNAVAILABLE');
    }

    return { completed: true, kind };
  }

  // ---------- Admission activation ----------

  async activateAdmission(
    body: Record<string, unknown>,
  ): Promise<AdmissionActivationResult> {
    const providedPhone = normalizePhone(
      getBody(body, ['phone', 'normalizedPhone']),
    );
    const password = typeof body.password === 'string' ? body.password : '';
    if (password.length < 6)
      throw new BadRequestException('AUTH_REGISTRATION_UNAVAILABLE');

    const token = getBody(body, [
      'setupToken',
      'activationToken',
      'credentialToken',
      'token',
      'invitationToken',
    ]);
    if (typeof token !== 'string' || token.trim().length === 0) {
      throw new BadRequestException('AUTH_REGISTRATION_UNAVAILABLE');
    }
    const tokenHash = hashToken(token.trim());

    const setup = await this.prisma.credentialSetup.findUnique({
      where: { secretHash: tokenHash },
      include: { invitation: true, phoneChallenge: true },
    });
    const phone = providedPhone ?? setup?.normalizedPhone;
    if (!phone) throw new BadRequestException('AUTH_REGISTRATION_UNAVAILABLE');
    const name =
      typeof body.name === 'string' && body.name.trim().length > 0
        ? body.name.trim()
        : `Member ${phone.slice(-4)}`;
    if (
      !setup ||
      setup.purpose !== CredentialPurpose.ADMISSION ||
      setup.revokedAt ||
      setup.consumedAt
    ) {
      throw new BadRequestException('AUTH_REGISTRATION_UNAVAILABLE');
    }
    if (setup.expiresAt <= this.now()) {
      throw new BadRequestException('AUTH_REGISTRATION_UNAVAILABLE');
    }
    if (setup.failedAttempts >= setup.maxAttempts) {
      throw new ConflictException('AUTH_REGISTRATION_UNAVAILABLE');
    }
    const invitation = setup.invitation;
    const challenge = setup.phoneChallenge;
    if (!invitation || invitation.purpose !== CredentialPurpose.ADMISSION) {
      throw new BadRequestException('AUTH_REGISTRATION_UNAVAILABLE');
    }
    if (
      invitation.revokedAt ||
      invitation.consumedAt ||
      invitation.expiresAt <= this.now()
    ) {
      throw new BadRequestException('AUTH_REGISTRATION_UNAVAILABLE');
    }
    if (!challenge || challenge.purpose !== CredentialPurpose.ADMISSION) {
      throw new BadRequestException('AUTH_REGISTRATION_UNAVAILABLE');
    }
    if (
      challenge.revokedAt ||
      challenge.consumedAt ||
      challenge.outcome !== VerificationOutcome.VERIFIED ||
      !challenge.verifiedAt
    ) {
      throw new BadRequestException('AUTH_REGISTRATION_UNAVAILABLE');
    }
    if (
      challenge.expiresAt <= this.now() ||
      challenge.verifiedAt > this.now()
    ) {
      throw new BadRequestException('AUTH_REGISTRATION_UNAVAILABLE');
    }
    if (
      invitation.normalizedPhone !== phone ||
      setup.normalizedPhone !== phone ||
      challenge.normalizedPhone !== phone
    ) {
      throw new BadRequestException('AUTH_REGISTRATION_UNAVAILABLE');
    }
    if (
      invitation.neighborhoodId !== setup.neighborhoodId ||
      setup.neighborhoodId !== challenge.neighborhoodId
    ) {
      throw new BadRequestException('AUTH_REGISTRATION_UNAVAILABLE');
    }
    if (
      setup.invitationId !== invitation.id ||
      setup.phoneChallengeId !== challenge.id
    ) {
      throw new BadRequestException('AUTH_REGISTRATION_UNAVAILABLE');
    }

    const T = this.now();

    let userId: string | null = invitation.subjectUserId ?? null;

    try {
      await this.prisma.$transaction(async (tx) => {
        // resolve or create user UNADMITTED
        if (!userId) {
          const found = await tx.user.findFirst({
            where: { OR: [{ normalizedPhone: phone }, { phone }] },
            select: { id: true },
          });
          if (found) {
            userId = found.id;
          } else {
            const created = await tx.user.create({
              data: {
                name,
                phone,
                passwordHash: await bcrypt.hash(password, 10),
                city: 'Pilot city',
                neighborhood: 'Pilot neighborhood',
                userType: 'user',
                status: 'active',
                isVerified: false,
                trustPoints: 0,
                helpsGiven: 0,
                neighborhoodId: invitation.neighborhoodId,
                normalizedPhone: phone,
                recordContract: 'PILOT',
                legacyFrozen: false,
                role: 'user',
                accountStatus: 'ACTIVE',
                admission: 'UNADMITTED',
                authVersion: 1,
                identityVersion: 1,
                phoneVersion: 1,
              },
              select: { id: true },
            });
            userId = created.id;
          }
        }

        if (!userId)
          throw new BadRequestException('AUTH_REGISTRATION_UNAVAILABLE');

        // eligibility for existing
        const existingUser = await tx.user.findUnique({
          where: { id: userId },
          select: {
            id: true,
            recordContract: true,
            legacyFrozen: true,
            status: true,
            accountStatus: true,
            admission: true,
            normalizedPhone: true,
            neighborhoodId: true,
            authVersion: true,
          },
        });
        if (
          !existingUser ||
          existingUser.recordContract !== 'PILOT' ||
          existingUser.legacyFrozen ||
          existingUser.status !== 'active' ||
          existingUser.accountStatus !== 'ACTIVE' ||
          (existingUser.admission !== 'UNADMITTED' &&
            existingUser.admission !== 'INVITED') ||
          existingUser.normalizedPhone !== phone ||
          existingUser.neighborhoodId !== invitation.neighborhoodId
        ) {
          throw new BadRequestException('AUTH_REGISTRATION_UNAVAILABLE');
        }

        // claim challenge before setup: the setup proof check requires the
        // verified challenge to carry the same consumption timestamp.
        const chRes = await tx.phoneChallenge.updateMany({
          where: {
            id: challenge.id,
            consumedAt: null,
            outcome: VerificationOutcome.VERIFIED,
            revokedAt: null,
          },
          data: { consumedAt: T },
        });
        if (chRes.count !== 1)
          throw new ConflictException('AUTH_REGISTRATION_UNAVAILABLE');

        // claim setup
        const setupRes = await tx.credentialSetup.updateMany({
          where: { id: setup.id, consumedAt: null, revokedAt: null },
          data: { consumedAt: T, consumedById: userId },
        });
        if (setupRes.count !== 1)
          throw new ConflictException('AUTH_REGISTRATION_UNAVAILABLE');

        // claim invitation
        const invRes = await tx.invitation.updateMany({
          where: { id: invitation.id, consumedAt: null, revokedAt: null },
          data: { consumedAt: T, consumedById: userId },
        });
        if (invRes.count !== 1)
          throw new ConflictException('AUTH_REGISTRATION_UNAVAILABLE');

        // revoke sessions at old version (if any)
        const sessions = await tx.authSession.findMany({
          where: { userId, revokedAt: null },
          select: { id: true },
        });
        const sessionIds = sessions.map((s) => s.id);
        if (sessionIds.length > 0) {
          await tx.authSession.updateMany({
            where: { id: { in: sessionIds }, revokedAt: null },
            data: {
              revokedAt: T,
              revocationReason: 'W02_ADMISSION_ACTIVATION',
            },
          });
          await tx.refreshCredential.updateMany({
            where: { sessionId: { in: sessionIds }, revokedAt: null },
            data: {
              revokedAt: T,
              revocationReason: 'W02_ADMISSION_ACTIVATION',
            },
          });
        }

        // update user to ADMITTED
        // For existing (subject) users, set password
        const updateData: Prisma.UserUncheckedUpdateInput = {
          admission: 'ADMITTED',
          admissionInvitationId: invitation.id,
          phoneVerifiedAt: challenge.verifiedAt!,
          admittedAt: T,
          name: name,
        };
        if (invitation.subjectUserId) {
          updateData.passwordHash = await bcrypt.hash(password, 10);
          updateData.authVersion = (existingUser.authVersion ?? 0) + 1;
        } else {
          // new user already has password hash; still ensure
          // (no authVersion increment needed)
        }
        await tx.user.update({
          where: { id: userId },
          data: updateData,
        });

        await this.auditRecord({
          actorId: userId,
          purpose: 'ADMISSION',
          subjectType: 'USER',
          subjectId: userId,
          resultCode: 'ADMISSION_ACTIVATED',
          safeMetadata: { count: 1 },
          tx,
        });
      });

      const updated = await this.prisma.user.findUnique({
        where: { id: userId! },
        select: {
          id: true,
          name: true,
          avatar: true,
          city: true,
          neighborhood: true,
          phone: true,
          bio: true,
          isVerified: true,
          joinedDate: true,
          phoneVerifiedAt: true,
          status: true,
          warnings: true,
          userType: true,
          receivedRatings: {
            where: { id: { not: undefined } },
            select: { rating: true },
          },
          asLenderSwaps: {
            where: { id: { not: undefined } },
            select: { id: true },
          },
        },
      });
      // Note: reputation projections are simplified; use ownerProfile-compatible shape
      const profile: AdmissionActivationResult['user'] = {
        id: updated!.id,
        name: updated!.name,
        avatar: updated!.avatar,
        city: updated!.city,
        neighborhood: updated!.neighborhood,
        phone: updated!.phone,
        bio: updated!.bio,
        isVerified: updated!.isVerified,
        joinedDate: updated!.joinedDate,
        phoneVerified: updated!.phoneVerifiedAt !== null,
        status: updated!.status,
        warnings: updated!.warnings,
        userType: updated!.userType,
        ratingAverage: null,
        ratingCount: 0,
        completedHelpCount: 0,
      };

      const authVersion = invitation.subjectUserId
        ? (await this.prisma.user.findUnique({
            where: { id: userId! },
            select: { authVersion: true },
          }))!.authVersion!
        : 1;

      return { user: profile, authVersion };
    } catch (e) {
      if (e instanceof ConflictException || e instanceof BadRequestException)
        throw e;
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes('Unique constraint') || msg.includes('P2002')) {
        throw new ConflictException('AUTH_REGISTRATION_UNAVAILABLE');
      }
      throw new BadRequestException('AUTH_REGISTRATION_UNAVAILABLE');
    }
  }

  // ---------- Phone change complete ----------

  async phoneChangeComplete(body: Record<string, unknown>): Promise<unknown> {
    return this.consumeCredentialSetup(body, 'PHONE_CHANGE');
  }

  // ---------- sessions list ----------

  async listSessions(
    userId: string,
    currentSessionId?: string,
  ): Promise<unknown[]> {
    const now = this.now();
    const rows = await this.prisma.authSession.findMany({
      where: { userId },
      select: {
        id: true,
        transport: true,
        clientClass: true,
        authenticatedAt: true,
        absoluteExpiresAt: true,
        lastSeenAt: true,
        revokedAt: true,
        revocationReason: true,
      },
      orderBy: { authenticatedAt: 'desc' },
      take: 50,
    });
    return rows.map((r) => ({
      id: r.id,
      transport: r.transport,
      clientClass: r.clientClass,
      authenticatedAt: r.authenticatedAt,
      absoluteExpiresAt: r.absoluteExpiresAt,
      lastSeenAt: r.lastSeenAt,
      revokedAt: r.revokedAt,
      revocationReason: r.revocationReason,
      active: !r.revokedAt && r.absoluteExpiresAt > now,
      current: currentSessionId === r.id,
    }));
  }

  // ---------- auth recovery setup alias ----------

  async consumeRecoverySetup(body: Record<string, unknown>): Promise<unknown> {
    const token = getBody(body, [
      'setupToken',
      'credentialToken',
      'activationToken',
      'token',
    ]);
    if (typeof token === 'string' && token.trim().length > 0) {
      const setup = await this.prisma.credentialSetup.findUnique({
        where: { secretHash: hashToken(token.trim()) },
        select: { purpose: true },
      });
      if (setup?.purpose === CredentialPurpose.ADMISSION) {
        return this.activateAdmission(body);
      }
    }
    return this.consumeCredentialSetup(body, 'RECOVERY');
  }
}
