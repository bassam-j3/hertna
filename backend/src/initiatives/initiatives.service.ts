import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { OutboxService } from '../outbox/outbox.service';
import { ClockService } from '../common/clock.service';
import { ConfigService } from '@nestjs/config';
import { hasEffectiveRole, requireJwtSecret } from '../auth/auth-policy';
import {
  AccountStatus,
  AdmissionStatus,
  InitiativeCategory,
  InitiativeEventType,
  InitiativeStatus,
  ModerationStatus,
  RecordContract,
} from '@prisma/client';
import type { Prisma } from '@prisma/client';
import type { AuthenticatedActor } from '../auth/auth-policy';
import crypto from 'crypto';
import { withDetail } from '../common/error-detail';

const DAY_MS = 24 * 60 * 60 * 1000;

// Arabic attendee notice. The curator's reason is quoted as given; a closing
// full stop is added only when the reason does not already end a sentence.
export function initiativeCancelledMessage(reason: string): string {
  const text = `أُلغيت المبادرة، والسبب: ${reason}`;
  return /[.!?؟]$/u.test(reason) ? text : `${text}.`;
}

function asText(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  return fallback;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function asDate(value: unknown): Date | null {
  if (value instanceof Date) return value;
  if (typeof value === 'string' || typeof value === 'number') {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return null;
}

function asBool(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return undefined;
}

interface SafeInitiativeRow {
  id: string;
  title: string;
  description: string;
  category: InitiativeCategory;
  categoryLabel: string;
  date: string;
  time: string;
  status: InitiativeStatus;
  moderationStatus: ModerationStatus | null;
  version: number | null;
  materialRevision: number | null;
  maxParticipants: number | null;
  capacity: number | null;
  neighborhoodId: string | null;
  neighborhood: {
    id: string;
    city: string;
    name: string;
    slug: string;
    centroidLat: number | null;
    centroidLng: number | null;
  } | null;
  _count?: { participants: number };
  participantCount?: number;
  scheduledStartAt: Date | null;
  scheduledEndAt: Date | null;
  timeZone: string | null;
  createdAt: Date;
  updatedAt: Date;
  materialLockedAt: Date | null;
  cancellationReason: string | null;
  organizerId: string;
}

@Injectable()
export class InitiativesService {
  private readonly logger = new Logger(InitiativesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly clock: ClockService,
    private readonly config: ConfigService,
  ) {}

  // ---------- encryption ----------
  private venueKey(): Buffer {
    const secret = requireJwtSecret(this.config.get<unknown>('JWT_SECRET'));
    return crypto.scryptSync(secret, 'haretna-initiative-venue', 32);
  }

  private encryptVenue(plaintext: string): Buffer {
    const key = this.venueKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const ciphertext = Buffer.concat([
      cipher.update(plaintext, 'utf8'),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, ciphertext]);
  }

  private decryptVenue(blob: Buffer): string {
    const key = this.venueKey();
    const iv = blob.subarray(0, 12);
    const tag = blob.subarray(12, 28);
    const ciphertext = blob.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return plaintext.toString('utf8');
  }

  /**
   * The published meeting place. The key comes from JWT_SECRET, so a rotated
   * secret (or a demo seed run from another machine) leaves an unreadable
   * copy. The same row keeps the text it was encrypted from, and the caller
   * has already passed the consent and membership checks, so that is served
   * instead of failing. Null when no place was written.
   */
  private publishedVenue(row: {
    protectedVenue: Uint8Array | null;
    location: string;
  }): string | null {
    let location = row.location;
    if (row.protectedVenue) {
      try {
        location = this.decryptVenue(Buffer.from(row.protectedVenue));
      } catch {
        this.logger.warn('Initiative venue key mismatch; using stored text');
      }
    }
    return location.trim() || null;
  }

  // ---------- helpers ----------
  private async loadUser(tx: Prisma.TransactionClient, userId: string) {
    return tx.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        accountStatus: true,
        admission: true,
        recordContract: true,
        legacyFrozen: true,
        archivedAt: true,
        neighborhoodId: true,
      },
    });
  }

  private isSuperAdmin(
    user: {
      role: string | null;
      accountStatus: string | null;
      admission: string | null;
      recordContract: string;
      legacyFrozen: boolean;
      archivedAt: Date | null;
    } | null,
  ): boolean {
    // ADR-0001: PILOT identity is decided by role/accountStatus only.
    if (!user) return false;
    if (user.role !== 'super_admin') return false;
    if (user.accountStatus !== AccountStatus.ACTIVE) return false;
    if (user.admission !== null && user.admission !== AdmissionStatus.ADMITTED)
      return false;
    if (user.recordContract !== RecordContract.PILOT) return false;
    if (user.legacyFrozen) return false;
    if (user.archivedAt) return false;
    return true;
  }

  private async isAssignedCommittee(
    tx: Prisma.TransactionClient,
    userId: string,
    neighborhoodId: string,
  ): Promise<boolean> {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        accountStatus: true,
        admission: true,
        recordContract: true,
        legacyFrozen: true,
        archivedAt: true,
      },
    });
    if (!user || user.role !== 'committee') return false;
    if (user.accountStatus !== AccountStatus.ACTIVE) return false;
    if (user.admission !== null && user.admission !== AdmissionStatus.ADMITTED)
      return false;
    if (user.recordContract !== RecordContract.PILOT) return false;
    if (user.legacyFrozen) return false;
    if (user.archivedAt) return false;
    const assignment = await tx.committeeAssignment.findFirst({
      where: { userId, neighborhoodId, revokedAt: null },
    });
    return !!assignment;
  }

  private async assertCurator(
    tx: Prisma.TransactionClient,
    actor: AuthenticatedActor,
    neighborhoodId: string,
  ) {
    // A curator is a current PILOT Super Admin (global) or a PILOT committee
    // member assigned to this neighborhood (ADR-0001: role, not userType).
    const user = await this.loadUser(tx, actor.userId);
    if (this.isSuperAdmin(user)) return;
    const ok = await this.isAssignedCommittee(tx, actor.userId, neighborhoodId);
    if (!ok) throw new ForbiddenException('INITIATIVE_CURATION_UNAVAILABLE');
  }

  private async assertReviewer(
    tx: Prisma.TransactionClient,
    actor: AuthenticatedActor,
    neighborhoodId: string,
    organizerId: string,
  ) {
    // An uninvolved current PILOT Super Admin, or an assigned committee member.
    await this.assertCurator(tx, actor, neighborhoodId);
    if (actor.userId === organizerId) {
      throw new ForbiddenException(
        withDetail('INITIATIVE_CURATION_UNAVAILABLE', 'INITIATIVE_SELF_REVIEW'),
      );
    }
  }

  private async isAuthorizedNeighborhoodActor(
    tx: Prisma.TransactionClient,
    actor: AuthenticatedActor,
    neighborhoodId: string | null,
  ): Promise<boolean> {
    const user = await this.loadUser(tx, actor.userId);
    if (this.isSuperAdmin(user)) return true;
    if (!neighborhoodId) return false;
    return this.isAssignedCommittee(tx, actor.userId, neighborhoodId);
  }

  private safeInitiative(
    row: SafeInitiativeRow,
    myMembership: string,
    viewerId: string,
  ) {
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      category: row.category,
      categoryLabel: row.categoryLabel,
      date: row.date,
      time: row.time,
      status: row.status,
      moderationStatus: row.moderationStatus,
      version: row.version,
      materialRevision: row.materialRevision,
      maxParticipants: row.maxParticipants,
      capacity: row.capacity,
      neighborhoodId: row.neighborhoodId,
      neighborhood: row.neighborhood
        ? {
            id: row.neighborhood.id,
            city: row.neighborhood.city,
            name: row.neighborhood.name,
            slug: row.neighborhood.slug,
            centroidLat: row.neighborhood.centroidLat,
            centroidLng: row.neighborhood.centroidLng,
          }
        : null,
      participantCount: row._count?.participants ?? row.participantCount ?? 0,
      myMembership,
      // Only about the viewer: the organizer is never named to others.
      organizedByMe: row.organizerId === viewerId,
      scheduledStartAt: row.scheduledStartAt,
      scheduledEndAt: row.scheduledEndAt,
      timeZone: row.timeZone,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      materialLockedAt: row.materialLockedAt,
      cancelReason: row.cancellationReason,
    };
  }

  private async participantCount(
    tx: Prisma.TransactionClient,
    initiativeId: string,
  ) {
    return tx.initiativeParticipant.count({
      where: { initiativeId, leftAt: null },
    });
  }

  private async myMembershipFor(
    tx: Prisma.TransactionClient,
    initiativeId: string,
    userId: string,
  ): Promise<'NONE' | 'JOINED' | 'LEFT'> {
    const p = await tx.initiativeParticipant.findUnique({
      where: { userId_initiativeId: { userId, initiativeId } },
    });
    if (!p) return 'NONE';
    return p.leftAt === null ? 'JOINED' : 'LEFT';
  }

  // ---------- create ----------
  async create(actor: AuthenticatedActor, body: Record<string, unknown>) {
    const title = asText(body?.title).trim();
    const description = asText(body?.description).trim();
    const category =
      body?.category === undefined
        ? undefined
        : (asText(body.category) as InitiativeCategory);
    const date = asText(body?.date).trim();
    const time = asText(body?.time).trim();
    const location = asText(body?.location).trim();
    const timeZone = asText(body?.timeZone).trim();
    const scheduledStartAt = asDate(body?.scheduledStartAt);
    const scheduledEndAt = asDate(body?.scheduledEndAt);
    const maxParticipants = asNumber(body?.maxParticipants);
    const neighborhoodId = asText(body?.neighborhoodId).trim();
    const consent = asBool(body?.venuePublicationConsent);

    if (
      !title ||
      !description ||
      !date ||
      !time ||
      !location ||
      !timeZone ||
      !scheduledStartAt ||
      !scheduledEndAt ||
      !neighborhoodId ||
      consent === undefined
    ) {
      // Legacy authenticated-only creation bodies lack pilot jurisdiction and
      // publication proof. Fail closed without echoing any supplied venue data.
      throw new ForbiddenException('INITIATIVE_CURATION_UNAVAILABLE');
    }

    // valid timeZone
    const tzRows = await this.prisma.$queryRaw<Array<{ valid: number }>>`
      SELECT 1 AS valid FROM pg_timezone_names WHERE name = ${timeZone}
    `;
    if (!tzRows || tzRows.length === 0) {
      throw new BadRequestException('INITIATIVE_RESOURCE_UNAVAILABLE');
    }

    return this.prisma.$transaction(async (tx) => {
      // lock neighborhood? not required
      const neighborhood = await tx.neighborhood.findUnique({
        where: { id: neighborhoodId },
      });
      if (!neighborhood)
        throw new NotFoundException('INITIATIVE_RESOURCE_UNAVAILABLE');

      await this.assertCurator(tx, actor, neighborhoodId);

      const now = this.clock.now();
      const capacity = maxParticipants ?? null;

      const data: Prisma.CommunityInitiativeCreateInput = {
        id: undefined,
        title,
        description,
        category: category ?? 'CLEANUP',
        date,
        time,
        location,
        maxParticipants: maxParticipants ?? null,
        status: InitiativeStatus.UPCOMING,
        organizer: { connect: { id: actor.userId } },
        recordContract: RecordContract.PILOT,
        legacyFrozen: false,
        neighborhood: { connect: { id: neighborhoodId } },
        version: 1,
        materialRevision: 1,
        moderationStatus: ModerationStatus.PENDING,
        scheduledStartAt,
        scheduledEndAt,
        timeZone,
        capacity,
        materialLockedAt: null,
      };

      if (consent) {
        data.protectedVenue = new Uint8Array(this.encryptVenue(location));
        data.venueEncryptionKeyRef = 'jwt-secret-scrypt-v1';
        data.venueVersion = 1;
        data.venuePublicationGrantedBy = { connect: { id: actor.userId } };
        data.venuePublicationConsentedAt = now;
        data.venueConsentRevokedAt = null;
      }

      const created = await tx.communityInitiative.create({ data });

      // event CREATED
      await tx.initiativeEvent.create({
        data: {
          initiativeId: created.id,
          participantId: null,
          actorId: actor.userId,
          type: InitiativeEventType.CREATED,
          initiativeVersion: 1,
          materialRevision: 1,
          effectiveAt: now,
          verificationReference: 'initiative-create',
          dedupKey: `initiative:created:${created.id}:1`,
        },
      });

      const count = await this.participantCount(tx, created.id);
      const membership = await this.myMembershipFor(
        tx,
        created.id,
        actor.userId,
      );
      return this.safeInitiative(
        { ...created, _count: { participants: count }, neighborhood },
        membership,
        actor.userId,
      );
    });
  }

  // ---------- update ----------
  async update(
    actor: AuthenticatedActor,
    id: string,
    body: Record<string, unknown>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM community_initiatives WHERE id = ${id} FOR UPDATE`;
      const current = await tx.communityInitiative.findUnique({
        where: { id },
        include: { neighborhood: true },
      });
      if (!current)
        throw new NotFoundException('INITIATIVE_RESOURCE_UNAVAILABLE');

      // visibility/authorization: curator in jurisdiction or super admin
      await this.assertCurator(tx, actor, current.neighborhoodId ?? '');

      if (current.materialLockedAt) {
        throw new ConflictException('INITIATIVE_MATERIAL_LOCKED');
      }

      // expected version validation
      const expectedVersion = asNumber(body?.expectedVersion);
      if (
        expectedVersion !== undefined &&
        current.version !== expectedVersion
      ) {
        throw new ConflictException('INITIATIVE_VERSION_CONFLICT');
      }

      // Determine material changes
      const has = (k: string) => Object.keys(body).includes(k);

      let materialChanged = false;
      if (has('title') && asText(body.title).trim() !== current.title)
        materialChanged = true;
      if (
        has('description') &&
        asText(body.description).trim() !== current.description
      )
        materialChanged = true;
      if (has('date') && asText(body.date).trim() !== current.date)
        materialChanged = true;
      if (has('time') && asText(body.time).trim() !== current.time)
        materialChanged = true;
      if (has('location') && asText(body.location).trim() !== current.location)
        materialChanged = true;
      if (has('timeZone') && asText(body.timeZone).trim() !== current.timeZone)
        materialChanged = true;
      if (has('category') && body.category !== current.category)
        materialChanged = true;
      if (has('scheduledStartAt')) {
        const d = asDate(body.scheduledStartAt);
        if (
          d &&
          (!current.scheduledStartAt ||
            d.getTime() !== new Date(current.scheduledStartAt).getTime())
        )
          materialChanged = true;
      }
      if (has('scheduledEndAt')) {
        const d = asDate(body.scheduledEndAt);
        if (
          d &&
          (!current.scheduledEndAt ||
            d.getTime() !== new Date(current.scheduledEndAt).getTime())
        )
          materialChanged = true;
      }
      if (has('maxParticipants')) {
        const n = asNumber(body.maxParticipants);
        if (n !== current.maxParticipants) {
          // maxParticipants/capacity not material per SQL, but track separately
        }
      }
      // venue consent change
      const currentConsent =
        current.venueConsentRevokedAt === null &&
        !!current.venuePublicationGrantedById;
      if (has('venuePublicationConsent')) {
        const newConsent = asBool(body.venuePublicationConsent);
        if (newConsent !== undefined && newConsent !== currentConsent)
          materialChanged = true;
      }

      // capacity floor check
      const newMax = has('maxParticipants')
        ? asNumber(body.maxParticipants)
        : current.maxParticipants;
      const registrations = await this.participantCount(tx, id);
      if (newMax !== null && newMax !== undefined && newMax < registrations) {
        throw new ConflictException('INITIATIVE_CAPACITY_CONFLICT');
      }

      // timeZone validation if provided
      if (has('timeZone')) {
        const tz = asText(body.timeZone).trim();
        const tzRows = await this.prisma.$queryRaw<Array<{ valid: number }>>`
          SELECT 1 AS valid FROM pg_timezone_names WHERE name = ${tz}
        `;
        if (!tzRows || tzRows.length === 0) {
          throw new BadRequestException('INITIATIVE_RESOURCE_UNAVAILABLE');
        }
      }

      const now = this.clock.now();
      const updateData: Prisma.CommunityInitiativeUncheckedUpdateInput = {};

      if (has('title')) updateData.title = asText(body.title).trim();
      if (has('description'))
        updateData.description = asText(body.description).trim();
      if (has('date')) updateData.date = asText(body.date).trim();
      if (has('time')) updateData.time = asText(body.time).trim();
      if (has('location')) updateData.location = asText(body.location).trim();
      if (has('timeZone')) updateData.timeZone = asText(body.timeZone).trim();
      if (has('category'))
        updateData.category = asText(body.category) as InitiativeCategory;
      if (has('scheduledStartAt')) {
        const d = asDate(body.scheduledStartAt);
        if (d) updateData.scheduledStartAt = d;
      }
      if (has('scheduledEndAt')) {
        const d = asDate(body.scheduledEndAt);
        if (d) updateData.scheduledEndAt = d;
      }
      if (has('maxParticipants')) {
        updateData.maxParticipants = asNumber(body.maxParticipants) ?? null;
        updateData.capacity = asNumber(body.maxParticipants) ?? null;
      }

      if (materialChanged) {
        // reset moderation
        updateData.materialRevision = (current.materialRevision ?? 0) + 1;
        updateData.moderationStatus = ModerationStatus.PENDING;
        updateData.reviewerId = null;
        updateData.reviewedRevision = null;
        updateData.reviewedAt = null;
        updateData.reviewPurpose = null;
        updateData.reviewReference = null;
        updateData.version = (current.version ?? 0) + 1;

        // venue consent handling
        if (has('venuePublicationConsent')) {
          const newConsent = asBool(body.venuePublicationConsent);
          if (newConsent) {
            const loc = has('location')
              ? asText(body.location).trim()
              : current.location;
            updateData.protectedVenue = new Uint8Array(this.encryptVenue(loc));
            updateData.venueEncryptionKeyRef = 'jwt-secret-scrypt-v1';
            updateData.venueVersion = (current.venueVersion ?? 0) + 1;
            updateData.venuePublicationGrantedById = actor.userId;
            updateData.venuePublicationConsentedAt = now;
            updateData.venueConsentRevokedAt = null;
          } else {
            updateData.protectedVenue = null;
            updateData.venueConsentRevokedAt = now;
          }
        } else if (has('location')) {
          // material location changed; if consent previously granted, re-encrypt? keep consent state
          if (
            current.venueConsentRevokedAt === null &&
            current.venuePublicationGrantedById
          ) {
            updateData.protectedVenue = new Uint8Array(
              this.encryptVenue(asText(body.location).trim()),
            );
            updateData.venueVersion = (current.venueVersion ?? 0) + 1;
          }
        }
      } else {
        // non-material: still handle venue consent? If consent provided but not materialChanged? We treated consent change as material. So here no consent change.
        // but capacity already set.
      }

      const updated = await tx.communityInitiative.update({
        where: { id },
        data: updateData,
        include: { neighborhood: true },
      });

      if (materialChanged) {
        await tx.initiativeEvent.create({
          data: {
            initiativeId: id,
            participantId: null,
            actorId: actor.userId,
            type: InitiativeEventType.CREATED,
            initiativeVersion: updated.version!,
            materialRevision: updated.materialRevision!,
            effectiveAt: now,
            verificationReference: 'initiative-material-edit',
            dedupKey: `initiative:material:${id}:${updated.version}`,
          },
        });
      }

      const count = await this.participantCount(tx, id);
      const membership = await this.myMembershipFor(tx, id, actor.userId);
      return this.safeInitiative(
        { ...updated, _count: { participants: count } },
        membership,
        actor.userId,
      );
    });
  }

  // ---------- approve ----------
  async approve(
    actor: AuthenticatedActor,
    id: string,
    body: Record<string, unknown>,
  ) {
    const materialRevision = asNumber(body?.materialRevision);
    const expectedVersion = asNumber(body?.expectedVersion);
    if (materialRevision === undefined || expectedVersion === undefined) {
      throw new BadRequestException('INITIATIVE_RESOURCE_UNAVAILABLE');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM community_initiatives WHERE id = ${id} FOR UPDATE`;
      const current = await tx.communityInitiative.findUnique({
        where: { id },
        include: { neighborhood: true },
      });
      if (!current)
        throw new NotFoundException('INITIATIVE_RESOURCE_UNAVAILABLE');

      await this.assertReviewer(
        tx,
        actor,
        current.neighborhoodId ?? '',
        current.organizerId,
      );

      if (current.materialRevision !== materialRevision) {
        throw new ConflictException('INITIATIVE_REVISION_CONFLICT');
      }
      if (current.version !== expectedVersion) {
        throw new ConflictException('INITIATIVE_VERSION_CONFLICT');
      }

      const now = this.clock.now();
      const reviewPurpose =
        asText(body?.reviewPurpose).trim() || 'INITIATIVE_MODERATION_APPROVAL';
      const reviewReference =
        asText(body?.reviewReference).trim() ||
        `initiative:${id}:revision:${materialRevision}`;
      const updated = await tx.communityInitiative.update({
        where: { id },
        data: {
          moderationStatus: ModerationStatus.APPROVED,
          reviewerId: actor.userId,
          reviewedRevision: materialRevision,
          reviewedAt: now,
          reviewPurpose,
          reviewReference,
        },
        include: { neighborhood: true },
      });

      await tx.initiativeEvent.create({
        data: {
          initiativeId: id,
          participantId: null,
          actorId: actor.userId,
          type: InitiativeEventType.APPROVED,
          initiativeVersion: updated.version!,
          materialRevision: updated.materialRevision!,
          effectiveAt: now,
          verificationReference: 'initiative-approve',
          dedupKey: `initiative:approved:${id}:${updated.materialRevision}`,
        },
      });

      const count = await this.participantCount(tx, id);
      const membership = await this.myMembershipFor(tx, id, actor.userId);
      return this.safeInitiative(
        { ...updated, _count: { participants: count } },
        membership,
        actor.userId,
      );
    });
  }

  // ---------- reject ----------
  async reject(
    actor: AuthenticatedActor,
    id: string,
    body: Record<string, unknown>,
  ) {
    const materialRevision = asNumber(body?.materialRevision);
    const expectedVersion = asNumber(body?.expectedVersion);
    if (materialRevision === undefined || expectedVersion === undefined) {
      throw new BadRequestException('INITIATIVE_RESOURCE_UNAVAILABLE');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM community_initiatives WHERE id = ${id} FOR UPDATE`;
      const current = await tx.communityInitiative.findUnique({
        where: { id },
        include: { neighborhood: true },
      });
      if (!current)
        throw new NotFoundException('INITIATIVE_RESOURCE_UNAVAILABLE');

      await this.assertReviewer(
        tx,
        actor,
        current.neighborhoodId ?? '',
        current.organizerId,
      );

      if (current.materialRevision !== materialRevision) {
        throw new ConflictException('INITIATIVE_REVISION_CONFLICT');
      }
      if (current.version !== expectedVersion) {
        throw new ConflictException('INITIATIVE_VERSION_CONFLICT');
      }

      const now = this.clock.now();
      const reviewPurpose =
        asText(body?.reviewPurpose).trim() || 'INITIATIVE_MODERATION_REJECTION';
      const reviewReference =
        asText(body?.reviewReference).trim() ||
        `initiative:${id}:revision:${materialRevision}`;
      const updated = await tx.communityInitiative.update({
        where: { id },
        data: {
          moderationStatus: ModerationStatus.REJECTED,
          reviewerId: actor.userId,
          reviewedRevision: materialRevision,
          reviewedAt: now,
          reviewPurpose,
          reviewReference,
        },
        include: { neighborhood: true },
      });

      await tx.initiativeEvent.create({
        data: {
          initiativeId: id,
          participantId: null,
          actorId: actor.userId,
          type: InitiativeEventType.REJECTED,
          initiativeVersion: updated.version!,
          materialRevision: updated.materialRevision!,
          effectiveAt: now,
          verificationReference: 'initiative-reject',
          dedupKey: `initiative:rejected:${id}:${updated.materialRevision}`,
        },
      });

      const count = await this.participantCount(tx, id);
      const membership = await this.myMembershipFor(tx, id, actor.userId);
      return this.safeInitiative(
        { ...updated, _count: { participants: count } },
        membership,
        actor.userId,
      );
    });
  }

  // ---------- findAll ----------
  async findAll(actor: AuthenticatedActor) {
    const isAuthReviewer = async (neighborhoodId: string | null) => {
      if (hasEffectiveRole(actor, 'super_admin')) return true;
      if (!neighborhoodId) return false;
      if (hasEffectiveRole(actor, 'committee')) {
        const a = await this.prisma.committeeAssignment.findFirst({
          where: { userId: actor.userId, neighborhoodId, revokedAt: null },
        });
        return !!a;
      }
      return false;
    };

    const initiatives = await this.prisma.communityInitiative.findMany({
      where: {
        OR: [
          { neighborhood: { pilotEnabled: true, archivedAt: null } },
          { neighborhoodId: null },
        ],
      },
      include: { neighborhood: true },
      orderBy: { createdAt: 'desc' },
    });

    const result: Array<ReturnType<typeof this.safeInitiative>> = [];
    for (const init of initiatives) {
      const authorized = await isAuthReviewer(init.neighborhoodId);
      if (init.moderationStatus !== ModerationStatus.APPROVED && !authorized) {
        continue;
      }
      const count = await this.prisma.initiativeParticipant.count({
        where: { initiativeId: init.id, leftAt: null },
      });
      const membership = await this.myMembershipFor(
        this.prisma,
        init.id,
        actor.userId,
      );
      result.push(
        this.safeInitiative(
          { ...init, _count: { participants: count } },
          membership,
          actor.userId,
        ),
      );
    }
    return result;
  }

  // ---------- findOne ----------
  async findOne(actor: AuthenticatedActor, id: string) {
    const init = await this.prisma.communityInitiative.findUnique({
      where: { id },
      include: { neighborhood: true },
    });
    if (!init) throw new NotFoundException('INITIATIVE_RESOURCE_UNAVAILABLE');

    const pilotOk = !init.neighborhood || init.neighborhood.pilotEnabled;
    const authorized = await this.isAuthorizedNeighborhoodActor(
      this.prisma,
      actor,
      init.neighborhoodId,
    );

    const visible =
      (init.moderationStatus === ModerationStatus.APPROVED && pilotOk) ||
      (authorized && init.moderationStatus !== ModerationStatus.APPROVED);

    // also allow approved with null neighborhood
    if (
      init.moderationStatus === ModerationStatus.APPROVED &&
      init.neighborhood === null
    ) {
      // visible
    }

    if (!visible)
      throw new NotFoundException('INITIATIVE_RESOURCE_UNAVAILABLE');

    const count = await this.prisma.initiativeParticipant.count({
      where: { initiativeId: id, leftAt: null },
    });
    const membership = await this.myMembershipFor(
      this.prisma,
      id,
      actor.userId,
    );
    const view = this.safeInitiative(
      { ...init, _count: { participants: count } },
      membership,
      actor.userId,
    ) as Record<string, unknown>;
    if (!authorized) {
      delete view.moderationStatus;
      delete view.version;
      delete view.materialRevision;
    }
    return view;
  }

  // ---------- venue ----------
  async venue(actor: AuthenticatedActor, id: string) {
    const init = await this.prisma.communityInitiative.findUnique({
      where: { id },
      include: { neighborhood: true },
    });
    if (!init) throw new NotFoundException('INITIATIVE_RESOURCE_UNAVAILABLE');

    const authorizedVisibility =
      init.moderationStatus === ModerationStatus.APPROVED &&
      (init.neighborhood === null || init.neighborhood.pilotEnabled);
    if (!authorizedVisibility) {
      throw new NotFoundException('INITIATIVE_RESOURCE_UNAVAILABLE');
    }

    if (
      init.status !== InitiativeStatus.UPCOMING &&
      init.status !== InitiativeStatus.ACTIVE
    ) {
      throw new NotFoundException('INITIATIVE_RESOURCE_UNAVAILABLE');
    }

    const consentActive =
      init.venueConsentRevokedAt === null && !!init.venuePublicationGrantedById;
    if (!consentActive || !init.protectedVenue) {
      throw new ForbiddenException('INITIATIVE_VENUE_UNAVAILABLE');
    }

    const membership = await this.prisma.initiativeParticipant.findUnique({
      where: {
        userId_initiativeId: { userId: actor.userId, initiativeId: id },
      },
    });
    if (!membership || membership.leftAt !== null) {
      throw new ForbiddenException('INITIATIVE_VENUE_UNAVAILABLE');
    }

    return {
      location: this.publishedVenue(init),
      venueVersion: init.venueVersion,
    };
  }

  // ---------- join ----------
  async join(actor: AuthenticatedActor, id: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM community_initiatives WHERE id = ${id} FOR UPDATE`;
      const init = await tx.communityInitiative.findUnique({
        where: { id },
        include: { neighborhood: true },
      });
      if (!init) throw new NotFoundException('INITIATIVE_RESOURCE_UNAVAILABLE');

      if (init.status === InitiativeStatus.CANCELLED) {
        throw new ForbiddenException('INITIATIVE_JOIN_UNAVAILABLE');
      }
      if (
        init.moderationStatus !== ModerationStatus.APPROVED ||
        init.status !== InitiativeStatus.UPCOMING
      ) {
        throw new ConflictException(
          withDetail('INITIATIVE_MEMBERSHIP_UNAVAILABLE', 'INITIATIVE_CLOSED'),
        );
      }

      const now = this.clock.now();

      const existing = await tx.initiativeParticipant.findUnique({
        where: {
          userId_initiativeId: { userId: actor.userId, initiativeId: id },
        },
      });
      if (existing && existing.leftAt === null) {
        // Repeat joins are idempotent even when the initiative is at capacity.
        return { membership: 'JOINED' };
      }

      // capacity check
      const registrations = await tx.initiativeParticipant.count({
        where: { initiativeId: id, leftAt: null },
      });
      if (
        init.capacity !== null &&
        init.capacity !== undefined &&
        registrations >= init.capacity
      ) {
        throw new ConflictException(
          withDetail('INITIATIVE_CAPACITY_EXHAUSTED', 'INITIATIVE_FULL'),
        );
      }

      // set material lock if null
      if (!init.materialLockedAt) {
        await tx.communityInitiative.update({
          where: { id },
          data: { materialLockedAt: now },
        });
        init.materialLockedAt = now;
      }

      let participantId: string;
      let joinedNow = false;
      if (existing) {
        // reactivate
        await tx.initiativeParticipant.update({
          where: { id: existing.id },
          data: { leftAt: null },
        });
        participantId = existing.id;
        joinedNow = true;
      } else {
        const created = await tx.initiativeParticipant.create({
          data: {
            userId: actor.userId,
            initiativeId: id,
            recordContract: RecordContract.PILOT,
            legacyFrozen: false,
            joinedAt: now,
            leftAt: null,
          },
        });
        participantId = created.id;
        joinedNow = true;
      }

      if (joinedNow) {
        await tx.initiativeEvent.create({
          data: {
            initiativeId: id,
            participantId,
            actorId: actor.userId,
            type: InitiativeEventType.JOINED,
            initiativeVersion: init.version!,
            materialRevision: init.materialRevision!,
            effectiveAt: now,
            verificationReference: 'initiative-join',
            dedupKey: `initiative:joined:${id}:${actor.userId}:${now.getTime()}`,
          },
        });
      }

      return { membership: 'JOINED' };
    });
  }

  // ---------- leave ----------
  async leave(actor: AuthenticatedActor, id: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM community_initiatives WHERE id = ${id} FOR UPDATE`;
      const init = await tx.communityInitiative.findUnique({ where: { id } });
      if (!init) throw new NotFoundException('INITIATIVE_RESOURCE_UNAVAILABLE');

      if (
        init.moderationStatus !== ModerationStatus.APPROVED ||
        init.status !== InitiativeStatus.UPCOMING
      ) {
        throw new ConflictException(
          withDetail('INITIATIVE_MEMBERSHIP_UNAVAILABLE', 'INITIATIVE_CLOSED'),
        );
      }

      const now = this.clock.now();
      const existing = await tx.initiativeParticipant.findUnique({
        where: {
          userId_initiativeId: { userId: actor.userId, initiativeId: id },
        },
      });

      if (existing && existing.leftAt === null) {
        await tx.initiativeParticipant.update({
          where: { id: existing.id },
          data: { leftAt: now },
        });
        await tx.initiativeEvent.create({
          data: {
            initiativeId: id,
            participantId: existing.id,
            actorId: actor.userId,
            type: InitiativeEventType.LEFT,
            initiativeVersion: init.version!,
            materialRevision: init.materialRevision!,
            effectiveAt: now,
            verificationReference: 'initiative-leave',
            dedupKey: `initiative:left:${id}:${actor.userId}:${now.getTime()}`,
          },
        });
      }

      const currentMembership = await this.myMembershipFor(
        tx,
        id,
        actor.userId,
      );
      return { membership: currentMembership };
    });
  }

  // ---------- start ----------
  async start(actor: AuthenticatedActor, id: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM community_initiatives WHERE id = ${id} FOR UPDATE`;
      const init = await tx.communityInitiative.findUnique({ where: { id } });
      if (!init) throw new NotFoundException('INITIATIVE_RESOURCE_UNAVAILABLE');

      await this.assertCurator(tx, actor, init.neighborhoodId ?? '');

      if (
        init.moderationStatus !== ModerationStatus.APPROVED ||
        init.status !== InitiativeStatus.UPCOMING
      ) {
        throw new ConflictException('INITIATIVE_STATE_CONFLICT');
      }

      const now = this.clock.now();
      const newVersion = (init.version ?? 0) + 1;

      await tx.communityInitiative.update({
        where: { id },
        data: {
          status: InitiativeStatus.ACTIVE,
          startedAt: now,
          version: newVersion,
        },
      });

      // freeze active participants
      await tx.initiativeParticipant.updateMany({
        where: { initiativeId: id, leftAt: null },
        data: {
          frozenAt: now,
          frozenMaterialRevision: init.materialRevision,
          frozenInitiativeVersion: newVersion,
        },
      });

      await tx.initiativeEvent.create({
        data: {
          initiativeId: id,
          participantId: null,
          actorId: actor.userId,
          type: InitiativeEventType.STARTED,
          initiativeVersion: newVersion,
          materialRevision: init.materialRevision!,
          effectiveAt: now,
          verificationReference: 'initiative-start',
          dedupKey: `initiative:started:${id}:${newVersion}`,
        },
      });

      const updated = await tx.communityInitiative.findUnique({
        where: { id },
        include: { neighborhood: true },
      });
      if (!updated) {
        throw new NotFoundException('INITIATIVE_RESOURCE_UNAVAILABLE');
      }
      const count = await this.participantCount(tx, id);
      const membership = await this.myMembershipFor(tx, id, actor.userId);
      return this.safeInitiative(
        { ...updated, _count: { participants: count } },
        membership,
        actor.userId,
      );
    });
  }

  // ---------- complete ----------
  async complete(actor: AuthenticatedActor, id: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM community_initiatives WHERE id = ${id} FOR UPDATE`;
      const init = await tx.communityInitiative.findUnique({ where: { id } });
      if (!init) throw new NotFoundException('INITIATIVE_RESOURCE_UNAVAILABLE');

      await this.assertCurator(tx, actor, init.neighborhoodId ?? '');

      if (init.status !== InitiativeStatus.ACTIVE) {
        throw new ConflictException('INITIATIVE_STATE_CONFLICT');
      }

      const now = this.clock.now();
      const newVersion = (init.version ?? 0) + 1;

      const updated = await tx.communityInitiative.update({
        where: { id },
        data: {
          status: InitiativeStatus.COMPLETED,
          completedAt: now,
          version: newVersion,
        },
        include: { neighborhood: true },
      });

      await tx.initiativeEvent.create({
        data: {
          initiativeId: id,
          participantId: null,
          actorId: actor.userId,
          type: InitiativeEventType.COMPLETED,
          initiativeVersion: newVersion,
          materialRevision: init.materialRevision!,
          effectiveAt: now,
          verificationReference: 'initiative-complete',
          dedupKey: `initiative:completed:${id}:${newVersion}`,
        },
      });

      const count = await this.participantCount(tx, id);
      const membership = await this.myMembershipFor(tx, id, actor.userId);
      return this.safeInitiative(
        { ...updated, _count: { participants: count } },
        membership,
        actor.userId,
      );
    });
  }

  // ---------- cancel ----------
  async cancel(
    actor: AuthenticatedActor,
    id: string,
    body: Record<string, unknown>,
  ) {
    const reason = asText(body?.reason).trim().slice(0, 120);
    if (!reason)
      throw new BadRequestException('INITIATIVE_CANCEL_REASON_REQUIRED');

    return this.prisma.$transaction(async (tx) => {
      // The database refuses a cancellation dated after its own transaction
      // clock, so take the time from there: an app clock that is only
      // milliseconds ahead would otherwise fail a valid cancellation.
      const [{ now }] = await tx.$queryRaw<Array<{ now: Date }>>`
        SELECT date_trunc('milliseconds', transaction_timestamp()) AS now
      `;
      await tx.$queryRaw`SELECT id FROM community_initiatives WHERE id = ${id} FOR UPDATE`;
      const init = await tx.communityInitiative.findUnique({ where: { id } });
      if (!init) throw new NotFoundException('INITIATIVE_RESOURCE_UNAVAILABLE');

      await this.assertCurator(tx, actor, init.neighborhoodId ?? '');

      if (
        init.status !== InitiativeStatus.UPCOMING &&
        init.status !== InitiativeStatus.ACTIVE
      ) {
        throw new ConflictException('INITIATIVE_STATE_CONFLICT');
      }

      const newVersion = (init.version ?? 0) + 1;

      await tx.communityInitiative.update({
        where: { id },
        data: {
          status: InitiativeStatus.CANCELLED,
          cancelledAt: now,
          cancelledById: actor.userId,
          cancellationReason: reason,
          version: newVersion,
        },
      });

      // attendees
      const attendees = await tx.initiativeParticipant.findMany({
        where: { initiativeId: id, leftAt: null },
        select: { userId: true },
      });

      for (const a of attendees) {
        const dedupKey = `initiative:cancel:${id}:${a.userId}:${newVersion}`;
        const event = await this.outbox.write(tx, {
          dedupKey,
          eventType: 'INITIATIVE_CANCELLED',
          aggregateType: 'INITIATIVE',
          aggregateId: id,
          aggregateVersion: newVersion,
          purpose: 'INITIATIVE',
          createdAt: now,
          availableAt: now,
          retainUntil: new Date(now.getTime() + 180 * DAY_MS),
        });
        const notification = await tx.notification.create({
          data: {
            userId: a.userId,
            title: 'إلغاء المبادرة',
            message: initiativeCancelledMessage(reason),
            type: 'SYSTEM',
            createdAt: now,
          },
        });
        const delivery = await tx.notificationDelivery.create({
          data: {
            eventId: event.id,
            recipientId: a.userId,
            notificationId: notification.id,
            dedupKey: `initiative:cancel:delivery:${id}:${a.userId}:${newVersion}`,
            eventVersion: newVersion,
            purpose: 'INITIATIVE',
            status: 'PENDING',
            attempts: 0,
            createdAt: now,
            retainUntil: event.retainUntil,
          },
        });
        await tx.notificationDelivery.update({
          where: { id: delivery.id },
          data: {
            status: 'DELIVERED',
            attempts: 1,
            lastAttemptAt: now,
            deliveredAt: now,
          },
        });
      }

      await tx.initiativeEvent.create({
        data: {
          initiativeId: id,
          participantId: null,
          actorId: actor.userId,
          type: InitiativeEventType.CANCELLED,
          initiativeVersion: newVersion,
          materialRevision: init.materialRevision!,
          effectiveAt: now,
          reasonCode: reason,
          verificationReference: 'initiative-cancel',
          dedupKey: `initiative:cancelled:${id}:${newVersion}`,
        },
      });

      const updated = await tx.communityInitiative.findUnique({
        where: { id },
        include: { neighborhood: true },
      });
      if (!updated) {
        throw new NotFoundException('INITIATIVE_RESOURCE_UNAVAILABLE');
      }
      const count = await this.participantCount(tx, id);
      const membership = await this.myMembershipFor(tx, id, actor.userId);
      return this.safeInitiative(
        { ...updated, _count: { participants: count } },
        membership,
        actor.userId,
      );
    });
  }
}
