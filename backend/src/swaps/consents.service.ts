import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import {
  Prisma,
  DisclosureScope,
  AccountStatus,
  AdmissionStatus,
  RecordContract,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { OutboxService } from '../outbox/outbox.service';

type SwapClient = Pick<PrismaService, 'swapItem'>;

@Injectable()
export class ConsentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
  ) {}

  private async swapForParticipant(
    swapId: string,
    userId: string,
    client: SwapClient = this.prisma,
  ) {
    const swap = await client.swapItem.findUnique({
      where: { id: swapId },
    });
    if (!swap) throw new NotFoundException('SWAP_RESOURCE_UNAVAILABLE');
    const isRequester = swap.borrowerId === userId;
    const isHelper = swap.lenderId === userId;
    if (!isRequester && !isHelper)
      throw new ForbiddenException('SWAP_RESOURCE_UNAVAILABLE');
    if (swap.status !== 'ACCEPTED' && swap.status !== 'ACTIVE') {
      throw new ConflictException('SWAP_RESOURCE_UNAVAILABLE');
    }
    return { swap, isRequester, isHelper };
  }

  private async lockSwapParentFirst(
    tx: Prisma.TransactionClient,
    swapId: string,
  ) {
    const context = await tx.swapItem.findUnique({
      where: { id: swapId },
      select: { postId: true },
    });
    if (!context) throw new NotFoundException('SWAP_RESOURCE_UNAVAILABLE');
    if (context.postId) {
      await tx.$queryRaw`SELECT id FROM posts WHERE id = ${context.postId} FOR UPDATE`;
    }
    await tx.$queryRaw`SELECT id FROM swap_items WHERE id = ${swapId} FOR UPDATE`;
  }

  private counterpartId(
    swap: { borrowerId: string; lenderId: string },
    userId: string,
  ) {
    return swap.borrowerId === userId ? swap.lenderId : swap.borrowerId;
  }

  private ownerDataVersion(
    user: { identityVersion?: number | null; phoneVersion?: number | null },
    scope: DisclosureScope,
  ) {
    if (scope === 'IDENTITY') return user.identityVersion ?? 1;
    if (scope === 'PHONE') return user.phoneVersion ?? 1;
    return 1;
  }

  private scopeOf(scope: string): DisclosureScope {
    if (
      scope === 'IDENTITY' ||
      scope === 'PHONE' ||
      scope === 'MEETING_POINT'
    ) {
      return scope;
    }
    throw new BadRequestException('SWAP_RESOURCE_UNAVAILABLE');
  }

  private ineligible(user: {
    accountStatus: AccountStatus | null;
    archivedAt: Date | null;
    recordContract: RecordContract;
    admission: AdmissionStatus | null;
  }): boolean {
    if (user.archivedAt) return true;
    if (
      user.accountStatus === 'BLOCKED' ||
      user.accountStatus === 'SUSPENDED' ||
      user.accountStatus === 'ARCHIVED'
    ) {
      return true;
    }
    if (user.recordContract === 'PILOT' && user.admission !== 'ADMITTED') {
      return true;
    }
    return false;
  }

  async upsertDisclosure(
    swapId: string,
    userId: string,
    scope: string,
    body: Record<string, unknown>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockSwapParentFirst(tx, swapId);
      await this.swapForParticipant(swapId, userId, tx);
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user) throw new NotFoundException('SWAP_RESOURCE_UNAVAILABLE');
      if (this.ineligible(user))
        throw new ForbiddenException('SWAP_RESOURCE_UNAVAILABLE');
      const parsedScope = this.scopeOf(scope);
      let protectedValue: Buffer | null = null;
      if (parsedScope === 'IDENTITY') {
        protectedValue = Buffer.from(
          JSON.stringify({ name: user.name, avatar: user.avatar ?? null }),
          'utf8',
        );
      } else if (parsedScope === 'PHONE') {
        protectedValue = Buffer.from(
          JSON.stringify({ phone: user.phone }),
          'utf8',
        );
      } else {
        const snapshot = body?.snapshot ?? body?.meetingPoint ?? null;
        protectedValue = Buffer.from(
          JSON.stringify({ meetingPoint: snapshot }),
          'utf8',
        );
      }

      const last = await tx.disclosureSnapshot.findFirst({
        where: { swapId, ownerId: userId, scope: parsedScope },
        orderBy: { version: 'desc' },
      });
      const version = (last?.version ?? 0) + 1;
      const dataVersion =
        parsedScope === 'MEETING_POINT'
          ? version
          : this.ownerDataVersion(user, parsedScope);

      const snapshot = await tx.disclosureSnapshot.create({
        data: {
          swapId,
          ownerId: userId,
          scope: parsedScope,
          version,
          ownerDataVersion: dataVersion,
          protectedValue:
            protectedValue as unknown as Uint8Array<ArrayBuffer> | null,
          encryptionKeyRef: 'w06-local',
        },
      });

      // Changing shared data invalidates every affected prior grant.
      await tx.consentGrant.updateMany({
        where: {
          swapId,
          ownerId: userId,
          scope: parsedScope,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
          revocationReason: 'DATA_VERSION_CHANGED',
        },
      });

      return {
        id: snapshot.id,
        version: snapshot.version,
        scope: parsedScope,
        dataVersion,
      };
    });
  }

  async grantConsent(
    swapId: string,
    userId: string,
    scope: string,
    body: Record<string, unknown>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockSwapParentFirst(tx, swapId);
      const { swap } = await this.swapForParticipant(swapId, userId, tx);
      const recipientId = this.counterpartId(swap, userId);
      const owner = await tx.user.findUnique({ where: { id: userId } });
      if (!owner) throw new NotFoundException('SWAP_RESOURCE_UNAVAILABLE');
      if (this.ineligible(owner))
        throw new ForbiddenException('SWAP_RESOURCE_UNAVAILABLE');
      const parsedScope = this.scopeOf(scope);
      const currentOwnerVersion = this.ownerDataVersion(owner, parsedScope);

      const latest = await tx.disclosureSnapshot.findFirst({
        where: {
          swapId,
          ownerId: userId,
          scope: parsedScope,
          revokedAt: null,
        },
        orderBy: { version: 'desc' },
      });
      if (!latest) throw new ConflictException('SWAP_RESOURCE_UNAVAILABLE');

      const requestedId = body?.snapshotId as string | undefined;
      // An explicit stale snapshot is rejected up front.
      if (requestedId && requestedId !== latest.id) {
        throw new ConflictException('SWAP_RESOURCE_UNAVAILABLE');
      }

      const existingForLatest = await tx.consentGrant.findFirst({
        where: {
          swapId,
          ownerId: userId,
          recipientId,
          scope: parsedScope,
          dataVersion: latest.version,
        },
      });

      // Re-granting after revocation cannot reuse the revoked row or the
      // unique (swap, owner, recipient, scope, dataVersion) key, so publish a
      // fresh disclosure version that carries the same protected value.
      let snapshot = latest;
      if (existingForLatest?.revokedAt) {
        const newVersion = latest.version + 1;
        const ownerDataVersion =
          parsedScope === 'MEETING_POINT' ? newVersion : currentOwnerVersion;
        snapshot = await tx.disclosureSnapshot.create({
          data: {
            swapId,
            ownerId: userId,
            scope: parsedScope,
            version: newVersion,
            ownerDataVersion,
            protectedValue: latest.protectedValue,
            encryptionKeyRef: latest.encryptionKeyRef,
          },
        });
      }

      // An explicit old/foreign snapshot is stale consent, not current data.
      if (
        snapshot.ownerId !== userId ||
        snapshot.swapId !== swapId ||
        snapshot.scope !== parsedScope ||
        snapshot.revokedAt
      ) {
        throw new ConflictException('SWAP_RESOURCE_UNAVAILABLE');
      }
      const expectedOwnerVersion =
        parsedScope === 'MEETING_POINT'
          ? snapshot.version
          : currentOwnerVersion;
      if (snapshot.ownerDataVersion !== expectedOwnerVersion) {
        throw new ConflictException('SWAP_RESOURCE_UNAVAILABLE');
      }
      const dataVersion = snapshot.version;

      const existing = await tx.consentGrant.findFirst({
        where: {
          swapId,
          ownerId: userId,
          recipientId,
          scope: parsedScope,
          dataVersion,
        },
      });
      if (existing && !existing.revokedAt) {
        return {
          id: existing.id,
          scope: parsedScope,
          dataVersion,
          grantedAt: existing.grantedAt,
        };
      }

      const grant = await tx.consentGrant.create({
        data: {
          swapId,
          ownerId: userId,
          recipientId,
          scope: parsedScope,
          dataVersion,
          snapshotId: snapshot.id,
          grantedAt: new Date(),
        },
      });
      await this.outbox.write(tx, {
        dedupKey: `consent:grant:${grant.id}`,
        eventType: 'CONSENT_GRANTED',
        aggregateType: 'CONSENT_GRANT',
        aggregateId: grant.id,
        aggregateVersion: 1,
        purpose: 'CONSENT',
        safeMetadata: { swapId, scope: parsedScope },
      });

      return {
        id: grant.id,
        scope: parsedScope,
        dataVersion,
        grantedAt: grant.grantedAt,
      };
    });
  }

  async revokeConsent(
    swapId: string,
    userId: string,
    scope: string,
    reason?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockSwapParentFirst(tx, swapId);
      const { swap } = await this.swapForParticipant(swapId, userId, tx);
      const parsedScope = this.scopeOf(scope);
      const recipientId = this.counterpartId(swap, userId);
      const activeGrants = await tx.consentGrant.findMany({
        where: {
          swapId,
          ownerId: userId,
          recipientId,
          scope: parsedScope,
          revokedAt: null,
        },
      });
      for (const grant of activeGrants) {
        await tx.consentGrant.update({
          where: { id: grant.id },
          data: {
            revokedAt: new Date(),
            revocationReason: reason ?? 'REVOKED',
          },
        });
        await this.outbox.write(tx, {
          dedupKey: `consent:revoke:${grant.id}`,
          eventType: 'CONSENT_REVOKED',
          aggregateType: 'CONSENT_GRANT',
          aggregateId: grant.id,
          aggregateVersion: 1,
          purpose: 'CONSENT',
          safeMetadata: { swapId, scope: parsedScope },
        });
      }
      return { revoked: true, scope: parsedScope };
    });
  }

  /**
   * The protected value of [grant] when it is still the current, effective
   * disclosure of its owner; `undefined` when the grant is stale (its snapshot
   * was superseded, revoked or purged, or the owner's data changed since).
   */
  private async currentGrantValue(
    grant: {
      swapId: string;
      ownerId: string;
      scope: DisclosureScope;
      snapshotId: string;
      dataVersion: number;
    },
    owner: { identityVersion?: number | null; phoneVersion?: number | null },
  ): Promise<{ value: unknown } | undefined> {
    const snapshot = await this.prisma.disclosureSnapshot.findUnique({
      where: { id: grant.snapshotId },
    });
    if (!snapshot || snapshot.revokedAt || snapshot.purgedAt) return undefined;
    // Only the latest unrevoked snapshot for this owner/scope is current.
    const latest = await this.prisma.disclosureSnapshot.findFirst({
      where: {
        swapId: grant.swapId,
        ownerId: grant.ownerId,
        scope: grant.scope,
        revokedAt: null,
      },
      orderBy: { version: 'desc' },
    });
    if (!latest || latest.id !== snapshot.id) return undefined;
    const expectedOwnerVersion =
      grant.scope === 'MEETING_POINT'
        ? snapshot.version
        : this.ownerDataVersion(owner, grant.scope);
    if (snapshot.ownerDataVersion !== expectedOwnerVersion) return undefined;
    if (grant.dataVersion !== snapshot.version) return undefined;

    let value: unknown = null;
    if (snapshot.protectedValue) {
      try {
        value = JSON.parse(
          Buffer.from(snapshot.protectedValue as Uint8Array).toString('utf8'),
        );
      } catch {
        value = null;
      }
    }
    return { value };
  }

  async readCounterpartDisclosures(swapId: string, userId: string) {
    const { swap } = await this.swapForParticipant(swapId, userId);
    const reader = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!reader || this.ineligible(reader))
      throw new ForbiddenException('SWAP_RESOURCE_UNAVAILABLE');
    const counterpartId = this.counterpartId(swap, userId);

    const grants = await this.prisma.consentGrant.findMany({
      where: {
        swapId,
        ownerId: counterpartId,
        recipientId: userId,
        revokedAt: null,
      },
    });

    const result: Record<string, unknown> = {};
    if (grants.length === 0) return result;
    const owner = await this.prisma.user.findUnique({
      where: { id: counterpartId },
    });
    if (!owner || this.ineligible(owner)) return result;
    for (const grant of grants) {
      const current = await this.currentGrantValue(grant, owner);
      if (current) result[grant.scope] = current.value;
    }

    // no-store handled by controller headers
    return result;
  }

  /**
   * The caller's OWN effective grants to the counterpart on this exchange,
   * per scope, so the owner can see what they are currently sharing. Only the
   * owner's own data is returned; nothing about the counterpart.
   */
  async readOwnDisclosures(swapId: string, userId: string) {
    const { swap } = await this.swapForParticipant(swapId, userId);
    const owner = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!owner || this.ineligible(owner))
      throw new ForbiddenException('SWAP_RESOURCE_UNAVAILABLE');
    const recipientId = this.counterpartId(swap, userId);
    const grants = await this.prisma.consentGrant.findMany({
      where: { swapId, ownerId: userId, recipientId, revokedAt: null },
    });
    const result: Record<string, unknown> = {};
    for (const grant of grants) {
      const current = await this.currentGrantValue(grant, owner);
      if (!current) continue;
      result[grant.scope] = {
        grantedAt: grant.grantedAt,
        value: current.value,
      };
    }
    return result;
  }
}
