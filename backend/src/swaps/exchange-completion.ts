import {
  ConfirmationPhase,
  Prisma,
  RequestAvailability,
  SwapStatus,
} from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

type Tx = Prisma.TransactionClient;

export interface HandoverProgress {
  status: SwapStatus;
  version: number;
}

/**
 * Closes an ACTIVE exchange and its request. The database accepts this only
 * with both participants' completion records on the accepted terms.
 */
export async function closeAsCompleted(
  tx: Tx,
  swap: {
    id: string;
    postId: string | null;
    borrowerId: string;
    version: number;
  },
  now: Date,
  verificationReference: 'handover' | 'fulfillment',
): Promise<void> {
  await tx.swapItem.update({
    where: { id: swap.id },
    data: {
      status: SwapStatus.COMPLETED,
      terminalReason: 'FULFILLED',
      terminalAt: now,
      verifiedCompletedAt: new Date(),
      completionRecordedById: swap.borrowerId,
      completionVerificationReference: verificationReference,
      version: swap.version + 1,
    },
  });
  if (!swap.postId) return;
  const post = await tx.post.findUnique({
    where: { id: swap.postId },
    select: { version: true },
  });
  await tx.post.update({
    where: { id: swap.postId },
    data: {
      availability: RequestAvailability.FULFILLED,
      version: (post?.version ?? 0) + 1,
    },
  });
}

/**
 * Applies what a two-sided handover means (A45). Donations and services are
 * done once both sides confirmed the handover, so they become COMPLETED; a
 * loan becomes ACTIVE and waits for the confirmed return.
 *
 * Does nothing while a confirmation is missing or a case holds the exchange.
 * The caller holds the request and exchange row locks.
 */
export async function advanceAfterHandover(
  tx: Tx,
  swapId: string,
  now: Date,
): Promise<HandoverProgress> {
  const swap = await tx.swapItem.findUniqueOrThrow({
    where: { id: swapId },
    include: {
      currentAcceptedTerms: true,
      confirmations: { where: { phase: ConfirmationPhase.HANDOVER } },
      obligations: { where: { status: 'OPEN' }, select: { id: true } },
    },
  });
  let version = swap.version ?? 1;
  let status = swap.status;
  const terms = swap.currentAcceptedTerms;
  if (
    !terms ||
    swap.caseHeld ||
    (status !== SwapStatus.ACCEPTED && status !== SwapStatus.ACTIVE)
  ) {
    return { status, version };
  }
  // An exchange that already started keeps its handover when terms are amended.
  const statements = swap.confirmations
    .filter(
      (row) =>
        status === SwapStatus.ACTIVE || row.termsVersion === terms.version,
    )
    .sort((a, b) => b.termsVersion - a.termsVersion);
  const requester = statements.find((r) => r.participantId === swap.borrowerId);
  const helper = statements.find((r) => r.participantId === swap.lenderId);
  if (!requester || !helper) return { status, version };

  if (status === SwapStatus.ACCEPTED) {
    version += 1;
    status = SwapStatus.ACTIVE;
    await tx.swapItem.update({
      where: { id: swapId },
      data: { status, version },
    });
  }
  if (terms.returnRequired || swap.obligations.length > 0) {
    return { status, version };
  }

  // Each completion record repeats that participant's own handover statement:
  // same speaker, source and time. Nothing is stated on anyone's behalf.
  for (const row of [requester, helper]) {
    await tx.exchangeConfirmation.upsert({
      where: {
        swapId_phase_participantId_termsVersion: {
          swapId,
          phase: ConfirmationPhase.FULFILLMENT,
          participantId: row.participantId,
          termsVersion: terms.version,
        },
      },
      update: {},
      create: {
        swapId,
        phase: ConfirmationPhase.FULFILLMENT,
        termsVersion: terms.version,
        participantId: row.participantId,
        speakerId: row.speakerId,
        recordedById: row.recordedById,
        source: row.source,
        statementReference: 'handover',
        verificationReference: row.verificationReference,
        recordingAssignmentId: row.recordingAssignmentId,
        statedAt: row.statedAt,
      },
    });
  }
  await closeAsCompleted(tx, { ...swap, version }, now, 'handover');
  return { status: SwapStatus.COMPLETED, version: version + 1 };
}

/**
 * Finishes exchanges whose handover both sides confirmed before A45, which
 * would otherwise wait for a step the apps no longer show. Safe to repeat.
 */
export async function completePendingHandovers(
  prisma: PrismaService,
  now: Date,
): Promise<{ completed: number; failed: number }> {
  const candidates = await prisma.swapItem.findMany({
    where: {
      recordContract: 'PILOT',
      legacyFrozen: false,
      caseHeld: false,
      confirmations: { some: { phase: ConfirmationPhase.HANDOVER } },
      OR: [
        { status: SwapStatus.ACCEPTED },
        {
          status: SwapStatus.ACTIVE,
          currentAcceptedTerms: { returnRequired: false },
        },
      ],
    },
    select: { id: true, postId: true },
  });
  let completed = 0;
  let failed = 0;
  for (const { id, postId } of candidates) {
    try {
      const progress = await prisma.$transaction(async (tx) => {
        if (postId) {
          await tx.$queryRaw`SELECT id FROM posts WHERE id = ${postId} FOR UPDATE`;
        }
        await tx.$queryRaw`SELECT id FROM swap_items WHERE id = ${id} FOR UPDATE`;
        return advanceAfterHandover(tx, id, now);
      });
      if (progress.status === SwapStatus.COMPLETED) completed += 1;
    } catch {
      // One bad record must not keep the others waiting.
      failed += 1;
    }
  }
  return { completed, failed };
}
