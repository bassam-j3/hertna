import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UploadService } from '../upload/upload.service';
import { Prisma } from '@prisma/client';
import { ClockService } from '../common/clock.service';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface DecisionHistoryPurgeRow {
  receiptId: string;
  purgedAt: Date;
  replayed: boolean;
}

@Injectable()
export class RetentionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly upload: UploadService,
    private readonly clock: ClockService,
  ) {}

  async purgeStoredObjectFamily(
    storedObjectId: string,
    actorId?: string,
  ): Promise<{ id: string; status: string; receiptHash: string | null }> {
    return this.upload.purgeObject(storedObjectId, actorId);
  }

  async minimizeSubmissionBodies(caseId?: string): Promise<number> {
    const now = this.clock.now();
    const where: Prisma.CaseSubmissionWhereInput = {
      protectedBody: { not: null },
      purgedAt: null,
    };
    if (caseId) where.caseId = caseId;
    const submissions = await this.prisma.caseSubmission.findMany({
      where,
      include: { case: true },
    });
    let count = 0;
    for (const submission of submissions) {
      const dispute = submission.case;
      if (
        !dispute ||
        dispute.phase !== 'CLOSED' ||
        dispute.held ||
        !dispute.finalClosedAt ||
        dispute.finalClosedAt.getTime() + 30 * DAY_MS > now.getTime()
      ) {
        continue;
      }
      if (
        (await this.hasActiveHold({ caseId: dispute.id })) ||
        (await this.hasActiveHold({ swapId: dispute.swapId }))
      ) {
        continue;
      }
      if (
        submission.purgeAfter &&
        submission.purgeAfter.getTime() > now.getTime()
      ) {
        continue;
      }
      if (submission.returnObligationId) {
        const obligation = await this.prisma.exchangeObligation.findUnique({
          where: { id: submission.returnObligationId },
        });
        if (!obligation || obligation.status !== 'SATISFIED') continue;
      }
      await this.prisma.caseSubmission.update({
        where: { id: submission.id },
        data: {
          protectedBody: null,
          encryptionKeyRef: null,
          purgedAt: now,
        },
      });
      count += 1;
    }
    return count;
  }

  async purgeDecisionHistory(
    caseId: string,
    actorId: string,
    expectedVersion: number,
  ): Promise<DecisionHistoryPurgeRow[]> {
    // The SECURITY DEFINER function is owned by the retention executor and
    // PUBLIC EXECUTE is revoked. The application's database role needs EXECUTE:
    // granted at provisioning for a superuser installation, or by migration
    // 20261102154930 itself when a non-superuser (managed Postgres) installs.
    // The application never grants privileges to itself at runtime.
    return this.prisma.$queryRaw<DecisionHistoryPurgeRow[]>`
      SELECT * FROM public.w02_purge_decision_history(
        ${caseId}::text,
        ${actorId}::text,
        ${expectedVersion}::integer
      )
    `;
  }

  async hasActiveHold(params: {
    caseId?: string;
    swapId?: string;
    storedObjectId?: string;
  }): Promise<boolean> {
    const now = this.clock.now();
    const scopes: Prisma.RetentionHoldWhereInput[] = [];
    if (params.caseId) scopes.push({ caseId: params.caseId });
    if (params.swapId) scopes.push({ swapId: params.swapId });
    if (params.storedObjectId) {
      scopes.push({ storedObjectId: params.storedObjectId });
    }
    if (scopes.length === 0) return false;
    const count = await this.prisma.retentionHold.count({
      where: {
        expiresAt: { gt: now },
        OR: [{ releasedAt: null }, { releasedAt: { gt: now } }],
        AND: [{ OR: scopes }],
      },
    });
    return count > 0;
  }
}
