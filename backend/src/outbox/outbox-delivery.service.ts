import { Injectable } from '@nestjs/common';
import {
  AuditPurpose,
  NotificationType,
  Prisma,
  ProcessingStatus,
  SwapStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ClockService } from '../common/clock.service';

const DAY_MS = 24 * 60 * 60 * 1000;
const RETENTION_MS = 179 * DAY_MS;
const LEASE_MS = 5 * 60 * 1000;
const MAX_DELIVERY_ATTEMPTS = 5;
const BATCH_SIZE = 100;

// The immutable W02 delivery trigger only accepts these aggregate types.
const SUPPORTED_AGGREGATES = [
  'EXCHANGE',
  'CASE',
  'DECISION',
  'INITIATIVE',
  'USER',
] as const;

type DeliveryAggregate = (typeof SUPPORTED_AGGREGATES)[number];

export interface DeliveryRunSummary {
  fannedOut: number;
  delivered: number;
  retried: number;
  invalidated: number;
  skipped: number;
}

export interface ReminderSweepSummary {
  created: number;
  skipped: number;
}

export interface NoticeCopy {
  title: string;
  message: string;
  type: NotificationType;
}

// Recipient-facing copy is Modern Standard Arabic; only this human text lives
// here, while event and notification types stay machine codes. Exchange
// events reach both participants, so the wording stays role-neutral. Rows
// written before this change keep their original English text.
const RATING_COPY = Object.fromEntries(
  [1, 2, 3, 4, 5].map((score): [string, NoticeCopy] => [
    `RATING_RECEIVED_${score}`,
    {
      title: 'تلقّيت تقييماً جديداً',
      message: `قيّمك الطرف الآخر بدرجة ${score} من 5 في مبادلة مكتملة، والتفاصيل في صفحة المبادلة.`,
      type: 'SYSTEM',
    },
  ]),
);

export const NOTICE_COPY: Record<string, NoticeCopy> = {
  // The score is part of the event type so that a retried delivery, which
  // knows only that type, writes the same text.
  ...RATING_COPY,
  REGISTRATION_APPROVED: {
    title: 'تم توثيق حسابك',
    message:
      'تم توثيق حسابك من قِبل لجنة الحي، يمكنك الآن نشر الطلبات ومساعدة الجيران.',
    type: 'APPROVAL',
  },
  REGISTRATION_REJECTED: {
    title: 'لم يُعتمد طلب تسجيلك',
    message:
      'لم تعتمد لجنة الحي طلب تسجيلك، ويمكنك متابعة التصفح ومراجعة لجنة حيك للاستفسار.',
    type: 'SYSTEM',
  },
  SWAP_APPLICATION_CREATED: {
    title: 'عرض مساعدة جديد',
    message: 'قُدّم عرض مساعدة جديد في مبادلة تشارك فيها.',
    type: 'REQUEST',
  },
  TERMS_PROPOSED: {
    title: 'اقتراح شروط المبادلة',
    message: 'اقتُرحت شروط جديدة لمبادلة تشارك فيها.',
    type: 'SYSTEM',
  },
  SWAP_ACCEPTED: {
    title: 'قبول عرض المساعدة',
    message: 'قُبل عرض المساعدة في مبادلة تشارك فيها.',
    type: 'APPROVAL',
  },
  TERMS_ACKNOWLEDGED: {
    title: 'تأكيد شروط المبادلة',
    message: 'أكّد أحد الطرفين شروط مبادلة تشارك فيها.',
    type: 'SYSTEM',
  },
  HANDOVER_REPORTED: {
    title: 'الإبلاغ عن التسليم',
    message: 'سُجّل بلاغ تسليم في مبادلة تشارك فيها.',
    type: 'SYSTEM',
  },
  FULFILLMENT_REPORTED: {
    title: 'تأكيد الإرجاع',
    message: 'سُجّل تأكيد إرجاع في مبادلة تشارك فيها.',
    type: 'SYSTEM',
  },
  SWAP_WITHDRAWN: {
    title: 'سحب عرض المساعدة',
    message: 'سحب المساعد عرضه في مبادلة تشارك فيها.',
    type: 'SYSTEM',
  },
  SWAP_DECLINED: {
    title: 'الاعتذار عن عرض المساعدة',
    message: 'اعتذر صاحب الطلب عن قبول عرض المساعدة في مبادلة تشارك فيها.',
    type: 'SYSTEM',
  },
  SWAP_CANCELLED: {
    title: 'إلغاء المبادلة',
    message: 'أُلغيت مبادلة تشارك فيها.',
    type: 'SYSTEM',
  },
  SWAP_NOT_SELECTED: {
    title: 'اختيار مساعد آخر',
    message:
      'اختير مساعد آخر لهذا الطلب، دون أي عقوبة ودون احتساب مساعدة مكتملة.',
    type: 'SYSTEM',
  },
  CONSENT_GRANTED: {
    title: 'مشاركة معلومات التواصل',
    message: 'شارك الطرف الآخر معك معلومات خاصة بهذه المبادلة.',
    type: 'SYSTEM',
  },
  CONSENT_REVOKED: {
    title: 'سحب معلومات التواصل',
    message: 'سحب الطرف الآخر المعلومات التي شاركها معك في هذه المبادلة.',
    type: 'SYSTEM',
  },
  LOAN_DUE_SOON: {
    title: 'اقتراب موعد إرجاع الإعارة',
    message: 'يحين موعد إرجاع الإعارة خلال أقل من يوم.',
    type: 'URGENT',
  },
  LOAN_DUE_DATE: {
    title: 'موعد إرجاع الإعارة اليوم',
    message: 'حلّ اليوم موعد إرجاع الإعارة.',
    type: 'URGENT',
  },
  LOAN_OVERDUE: {
    title: 'تأخّر إرجاع الإعارة',
    message:
      'تجاوزت الإعارة موعد إرجاعها، ولم تُطبَّق أي عقوبة أو إلغاء أو إتمام تلقائيًا.',
    type: 'URGENT',
  },
};

export const FALLBACK_COPY: NoticeCopy = {
  title: 'تحديث على المبادلة',
  message: 'طرأ تحديث على مبادلة تشارك فيها.',
  type: 'SYSTEM',
};

function copyFor(eventType: string): NoticeCopy {
  return NOTICE_COPY[eventType] ?? FALLBACK_COPY;
}

function isSupportedAggregate(value: string): value is DeliveryAggregate {
  return (SUPPORTED_AGGREGATES as readonly string[]).includes(value);
}

class UnsupportedAggregateError extends Error {}

interface DeliveryPlan {
  recipientId: string;
  aggregateType: DeliveryAggregate;
  aggregateId: string;
  aggregateVersion: number;
  eventType: string;
  dueVersion: number | null;
  deadlineAt: Date | null;
}

interface ReminderKind {
  suffix: string;
  eventType: 'LOAN_DUE_SOON' | 'LOAN_DUE_DATE' | 'LOAN_OVERDUE';
}

/**
 * Deterministic, retry-safe delivery of committed outbox events. Every
 * notification is bound to one recipient and one dedup key, so re-running the
 * processor can never duplicate a notification or a delivery.
 */
@Injectable()
export class OutboxDeliveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
  ) {}

  async run(): Promise<DeliveryRunSummary> {
    const now = this.clock.now();
    const summary: DeliveryRunSummary = {
      fannedOut: 0,
      delivered: 0,
      retried: 0,
      invalidated: 0,
      skipped: 0,
    };
    await this.releaseExpiredLeases(now);

    const pending = await this.prisma.outboxEvent.findMany({
      where: {
        status: { in: [ProcessingStatus.PENDING, ProcessingStatus.RETRY] },
        availableAt: { lte: now },
        OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: BATCH_SIZE,
      select: { id: true },
    });
    for (const candidate of pending) {
      const outcome = await this.processOne(candidate.id, now);
      summary.fannedOut += outcome.fannedOut;
      summary.delivered += outcome.delivered;
      summary.retried += outcome.retried;
      summary.invalidated += outcome.invalidated;
      summary.skipped += outcome.skipped;
    }

    const retried = await this.retryDeliveries(now);
    summary.delivered += retried.delivered;
    summary.retried += retried.retried;
    summary.invalidated += retried.invalidated;
    return summary;
  }

  /**
   * Clock-driven loan reminders: due-minus-one-day, due date, then at most one
   * per overdue day. Rechecks the live exchange, the open obligation and the
   * current accepted due version. Never mutates exchange status or version.
   */
  async sweepLoanReminders(): Promise<ReminderSweepSummary> {
    const now = this.clock.now();
    const loans = await this.prisma.swapItem.findMany({
      where: {
        recordContract: 'PILOT',
        legacyFrozen: false,
        status: { in: [SwapStatus.ACCEPTED, SwapStatus.ACTIVE] },
        currentAcceptedTerms: {
          assistanceKind: 'LOAN',
          returnRequired: true,
          dueAt: { not: null },
        },
        obligations: { some: { status: 'OPEN' } },
      },
      select: {
        id: true,
        version: true,
        currentAcceptedTerms: { select: { version: true, dueAt: true } },
        obligations: {
          where: { status: 'OPEN' },
          select: {
            obligorId: true,
            recipientId: true,
            dueAt: true,
            termsVersion: true,
          },
        },
      },
    });

    let created = 0;
    let skipped = 0;
    for (const loan of loans) {
      const terms = loan.currentAcceptedTerms;
      if (!terms?.dueAt || !loan.version) {
        skipped += 1;
        continue;
      }
      const dueAt = terms.dueAt.getTime();
      // The obligation must still match the current accepted due version.
      const obligation = loan.obligations.find(
        (row) =>
          row.termsVersion === terms.version && row.dueAt.getTime() === dueAt,
      );
      if (!obligation) {
        skipped += 1;
        continue;
      }
      const kind = reminderKind(now.getTime(), dueAt);
      if (!kind) {
        skipped += 1;
        continue;
      }
      const recipients = Array.from(
        new Set([obligation.obligorId, obligation.recipientId]),
      );
      for (const recipientId of recipients) {
        const written = await this.writeReminder({
          swapId: loan.id,
          swapVersion: loan.version,
          termsVersion: terms.version,
          dueAt: terms.dueAt,
          kind,
          recipientId,
          now,
        });
        if (written) created += 1;
        else skipped += 1;
      }
    }
    return { created, skipped };
  }

  private async processOne(
    eventId: string,
    now: Date,
  ): Promise<DeliveryRunSummary> {
    const claim = await this.prisma.outboxEvent.updateMany({
      where: {
        id: eventId,
        status: { in: [ProcessingStatus.PENDING, ProcessingStatus.RETRY] },
      },
      data: {
        status: ProcessingStatus.PROCESSING,
        attempts: { increment: 1 },
        nextAttemptAt: new Date(now.getTime() + LEASE_MS),
      },
    });
    if (claim.count !== 1) return emptySummary();

    try {
      return await this.prisma.$transaction((tx) =>
        this.dispatchInTransaction(tx, eventId, now),
      );
    } catch (error) {
      if (error instanceof UnsupportedAggregateError) {
        await this.markEvent(
          eventId,
          ProcessingStatus.INVALIDATED,
          now,
          'UNSUPPORTED_AGGREGATE',
        );
        return { ...emptySummary(), invalidated: 1 };
      }
      await this.failEvent(eventId, now);
      return { ...emptySummary(), retried: 1 };
    }
  }

  private async dispatchInTransaction(
    tx: Prisma.TransactionClient,
    eventId: string,
    now: Date,
  ): Promise<DeliveryRunSummary> {
    const event = await tx.outboxEvent.findUnique({ where: { id: eventId } });
    if (!event) return emptySummary();

    if (isSupportedAggregate(event.aggregateType)) {
      // An owning module may already have delivered its own notices inline.
      const existing = await tx.notificationDelivery.count({
        where: { eventId },
      });
      if (existing > 0) {
        await this.markEventIn(tx, eventId, ProcessingStatus.DELIVERED, now);
        return { ...emptySummary(), skipped: 1 };
      }
      const currentVersion = await this.aggregateVersion(
        tx,
        event.aggregateType,
        event.aggregateId,
      );
      if (
        currentVersion === null ||
        currentVersion !== event.aggregateVersion
      ) {
        await this.markEventIn(
          tx,
          eventId,
          ProcessingStatus.INVALIDATED,
          now,
          'STALE_AGGREGATE_VERSION',
        );
        return { ...emptySummary(), invalidated: 1 };
      }
      const recipients = await this.aggregateRecipients(
        tx,
        event.aggregateType,
        event.aggregateId,
      );
      if (recipients.length === 0) {
        await this.markEventIn(
          tx,
          eventId,
          ProcessingStatus.INVALIDATED,
          now,
          'NO_ELIGIBLE_RECIPIENT',
        );
        return { ...emptySummary(), invalidated: 1 };
      }
      let delivered = 0;
      let retried = 0;
      for (const recipientId of recipients) {
        const state = await this.writeDelivery(tx, {
          eventId,
          recipientId,
          eventType: event.eventType,
          purpose: event.purpose,
          aggregateVersion: event.aggregateVersion,
          dueVersion: null,
          deadlineAt: null,
          retainUntil: event.retainUntil,
          dedupKey: `notify-delivery:${eventId}:${recipientId}`,
          now,
        });
        if (state === 'DELIVERED') delivered += 1;
        else retried += 1;
      }
      await this.markEventIn(tx, eventId, ProcessingStatus.DELIVERED, now);
      return { ...emptySummary(), delivered, retried };
    }

    const plans = await this.fanOutPlans(tx, event);
    if (plans.length === 0) {
      await this.markEventIn(
        tx,
        eventId,
        ProcessingStatus.INVALIDATED,
        now,
        'NO_ELIGIBLE_RECIPIENT',
      );
      return { ...emptySummary(), invalidated: 1 };
    }

    let delivered = 0;
    let retried = 0;
    let fannedOut = 0;
    let skipped = 0;
    for (const plan of plans) {
      const derivedKey = `notify-event:${eventId}:${plan.recipientId}`;
      const derived = await tx.outboxEvent.findUnique({
        where: { dedupKey: derivedKey },
        select: { id: true, retainUntil: true },
      });
      if (derived) {
        skipped += 1;
        continue;
      }
      const retainUntil = this.derivedRetention(now, event.retainUntil);
      const created = await tx.outboxEvent.create({
        data: {
          dedupKey: derivedKey,
          eventType: plan.eventType,
          aggregateType: plan.aggregateType,
          aggregateId: plan.aggregateId,
          aggregateVersion: plan.aggregateVersion,
          purpose: event.purpose,
          safeMetadata: { redacted: true },
          createdAt: now,
          availableAt: now,
          retainUntil,
        },
        select: { id: true },
      });
      fannedOut += 1;
      const state = await this.writeDelivery(tx, {
        eventId: created.id,
        recipientId: plan.recipientId,
        eventType: plan.eventType,
        purpose: event.purpose,
        aggregateVersion: plan.aggregateVersion,
        dueVersion: plan.dueVersion,
        deadlineAt: plan.deadlineAt,
        retainUntil,
        dedupKey: `notify-delivery:${created.id}:${plan.recipientId}`,
        now,
      });
      if (state === 'DELIVERED') {
        delivered += 1;
        await this.markEventIn(tx, created.id, ProcessingStatus.DELIVERED, now);
      } else {
        retried += 1;
        await this.markEventIn(tx, created.id, ProcessingStatus.RETRY, now);
      }
    }
    await this.markEventIn(tx, eventId, ProcessingStatus.DELIVERED, now);
    return { ...emptySummary(), fannedOut, delivered, retried, skipped };
  }

  private async fanOutPlans(
    tx: Prisma.TransactionClient,
    event: {
      eventType: string;
      aggregateType: string;
      aggregateId: string;
    },
  ): Promise<DeliveryPlan[]> {
    if (
      event.aggregateType === 'SWAP_ITEM' ||
      event.aggregateType === 'EXCHANGE_TERMS'
    ) {
      // An EXCHANGE_TERMS event is keyed by the terms row; its exchange is
      // that row's swap (previously looked up as a swap ID, so every terms
      // notice was invalidated and never reached the counterpart).
      const swapId =
        event.aggregateType === 'EXCHANGE_TERMS'
          ? (
              await tx.exchangeTerms.findUnique({
                where: { id: event.aggregateId },
                select: { swapId: true },
              })
            )?.swapId
          : event.aggregateId;
      const swap = swapId
        ? await tx.swapItem.findUnique({
            where: { id: swapId },
            select: {
              id: true,
              version: true,
              borrowerId: true,
              lenderId: true,
              postId: true,
              recordContract: true,
            },
          })
        : null;
      if (!swap || swap.recordContract !== 'PILOT' || !swap.version) {
        throw new UnsupportedAggregateError();
      }
      const plans: DeliveryPlan[] = [swap.borrowerId, swap.lenderId].map(
        (recipientId) => ({
          recipientId,
          aggregateType: 'EXCHANGE' as const,
          aggregateId: swap.id,
          aggregateVersion: swap.version as number,
          eventType: event.eventType,
          dueVersion: null,
          deadlineAt: null,
        }),
      );
      // Losing helpers receive a real, non-punitive notice on their own
      // cancelled application, never on the winning exchange.
      if (event.eventType === 'SWAP_ACCEPTED' && swap.postId) {
        const losers = await tx.swapItem.findMany({
          where: {
            postId: swap.postId,
            id: { not: swap.id },
            status: SwapStatus.CANCELLED,
            terminalReason: 'NOT_SELECTED',
            recordContract: 'PILOT',
            legacyFrozen: false,
          },
          select: { id: true, version: true, lenderId: true },
        });
        for (const loser of losers) {
          if (!loser.version) continue;
          plans.push({
            recipientId: loser.lenderId,
            aggregateType: 'EXCHANGE',
            aggregateId: loser.id,
            aggregateVersion: loser.version,
            eventType: 'SWAP_NOT_SELECTED',
            dueVersion: null,
            deadlineAt: null,
          });
        }
      }
      return plans;
    }

    // A rating is news for the rated participant only, never for its author.
    if (event.aggregateType === 'RATING') {
      const rating = await tx.rating.findUnique({
        where: { id: event.aggregateId },
        select: {
          rating: true,
          targetUserId: true,
          swapItem: {
            select: { id: true, version: true, recordContract: true },
          },
        },
      });
      const swap = rating?.swapItem;
      if (!rating || swap?.recordContract !== 'PILOT' || !swap.version) {
        throw new UnsupportedAggregateError();
      }
      return [
        {
          recipientId: rating.targetUserId,
          aggregateType: 'EXCHANGE',
          aggregateId: swap.id,
          aggregateVersion: swap.version,
          eventType: `RATING_RECEIVED_${rating.rating}`,
          dueVersion: null,
          deadlineAt: null,
        },
      ];
    }

    if (event.aggregateType === 'CONSENT_GRANT') {
      const grant = await tx.consentGrant.findUnique({
        where: { id: event.aggregateId },
        select: { swapId: true, recipientId: true },
      });
      if (!grant) throw new UnsupportedAggregateError();
      const swap = await tx.swapItem.findUnique({
        where: { id: grant.swapId },
        select: { id: true, version: true, recordContract: true },
      });
      if (!swap || swap.recordContract !== 'PILOT' || !swap.version) {
        throw new UnsupportedAggregateError();
      }
      return [
        {
          recipientId: grant.recipientId,
          aggregateType: 'EXCHANGE',
          aggregateId: swap.id,
          aggregateVersion: swap.version,
          eventType: event.eventType,
          dueVersion: null,
          deadlineAt: null,
        },
      ];
    }

    throw new UnsupportedAggregateError();
  }

  private async aggregateRecipients(
    tx: Prisma.TransactionClient,
    aggregateType: DeliveryAggregate,
    aggregateId: string,
  ): Promise<string[]> {
    switch (aggregateType) {
      case 'EXCHANGE': {
        const swap = await tx.swapItem.findUnique({
          where: { id: aggregateId },
          select: { borrowerId: true, lenderId: true },
        });
        return swap ? [swap.borrowerId, swap.lenderId] : [];
      }
      case 'CASE': {
        const dispute = await tx.disputeCase.findUnique({
          where: { id: aggregateId },
          select: { swap: { select: { borrowerId: true, lenderId: true } } },
        });
        return dispute ? [dispute.swap.borrowerId, dispute.swap.lenderId] : [];
      }
      case 'DECISION': {
        const decision = await tx.disputeDecision.findUnique({
          where: { id: aggregateId },
          select: {
            case: {
              select: {
                swap: { select: { borrowerId: true, lenderId: true } },
              },
            },
          },
        });
        return decision
          ? [decision.case.swap.borrowerId, decision.case.swap.lenderId]
          : [];
      }
      case 'INITIATIVE': {
        const participants = await tx.initiativeParticipant.findMany({
          where: { initiativeId: aggregateId, leftAt: null },
          select: { userId: true },
        });
        return participants.map((row) => row.userId);
      }
      case 'USER':
        return [aggregateId];
      default:
        return [];
    }
  }

  private async aggregateVersion(
    tx: Prisma.TransactionClient,
    aggregateType: string,
    aggregateId: string,
  ): Promise<number | null> {
    switch (aggregateType) {
      case 'EXCHANGE': {
        const row = await tx.swapItem.findUnique({
          where: { id: aggregateId },
          select: { version: true },
        });
        return row?.version ?? null;
      }
      case 'CASE': {
        const row = await tx.disputeCase.findUnique({
          where: { id: aggregateId },
          select: { version: true },
        });
        return row?.version ?? null;
      }
      case 'DECISION': {
        const row = await tx.disputeDecision.findUnique({
          where: { id: aggregateId },
          select: { version: true },
        });
        return row?.version ?? null;
      }
      case 'INITIATIVE': {
        const row = await tx.communityInitiative.findUnique({
          where: { id: aggregateId },
          select: { version: true },
        });
        return row?.version ?? null;
      }
      case 'USER': {
        const row = await tx.user.findUnique({
          where: { id: aggregateId },
          select: { authVersion: true },
        });
        return row?.authVersion ?? null;
      }
      default:
        return null;
    }
  }

  private async writeDelivery(
    tx: Prisma.TransactionClient,
    input: {
      eventId: string;
      recipientId: string;
      eventType: string;
      purpose: AuditPurpose;
      aggregateVersion: number;
      dueVersion: number | null;
      deadlineAt: Date | null;
      retainUntil: Date;
      dedupKey: string;
      now: Date;
    },
  ): Promise<'DELIVERED' | 'RETRY'> {
    const delivery = await tx.notificationDelivery.create({
      data: {
        eventId: input.eventId,
        recipientId: input.recipientId,
        dedupKey: input.dedupKey,
        eventVersion: input.aggregateVersion,
        dueVersion: input.dueVersion,
        deadlineAt: input.deadlineAt,
        purpose: input.purpose,
        status: ProcessingStatus.PENDING,
        attempts: 0,
        createdAt: input.now,
        retainUntil: input.retainUntil,
      },
      select: { id: true },
    });

    if (!(await this.recipientEligible(tx, input.recipientId))) {
      await tx.notificationDelivery.update({
        where: { id: delivery.id },
        data: {
          status: ProcessingStatus.RETRY,
          attempts: 1,
          lastAttemptAt: input.now,
          lastFailureCode: 'RECIPIENT_INELIGIBLE',
          nextAttemptAt: new Date(input.now.getTime() + this.backoff(1)),
        },
      });
      return 'RETRY';
    }

    const notification = await tx.notification.create({
      data: {
        userId: input.recipientId,
        ...copyFor(input.eventType),
        createdAt: input.now,
      },
      select: { id: true },
    });
    await tx.notificationDelivery.update({
      where: { id: delivery.id },
      data: {
        notificationId: notification.id,
        status: ProcessingStatus.DELIVERED,
        attempts: 1,
        lastAttemptAt: input.now,
        deliveredAt: input.now,
      },
    });
    return 'DELIVERED';
  }

  private async retryDeliveries(now: Date) {
    const rows = await this.prisma.notificationDelivery.findMany({
      where: {
        status: { in: [ProcessingStatus.PENDING, ProcessingStatus.RETRY] },
        nextAttemptAt: { not: null, lte: now },
        attempts: { lt: MAX_DELIVERY_ATTEMPTS },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: BATCH_SIZE,
      select: {
        id: true,
        eventId: true,
        recipientId: true,
        notificationId: true,
        dueVersion: true,
        attempts: true,
      },
    });

    let delivered = 0;
    let retried = 0;
    let invalidated = 0;
    for (const row of rows) {
      const state = await this.retryOne(row, now);
      if (state === 'DELIVERED') delivered += 1;
      else if (state === 'RETRY') retried += 1;
      else if (state === 'INVALIDATED') invalidated += 1;
    }
    return { delivered, retried, invalidated };
  }

  private async retryOne(
    row: {
      id: string;
      eventId: string;
      recipientId: string;
      notificationId: string | null;
      dueVersion: number | null;
      attempts: number;
    },
    now: Date,
  ): Promise<'DELIVERED' | 'RETRY' | 'INVALIDATED' | 'SKIPPED'> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const event = await tx.outboxEvent.findUnique({
          where: { id: row.eventId },
          select: {
            id: true,
            eventType: true,
            aggregateType: true,
            aggregateId: true,
            aggregateVersion: true,
          },
        });
        if (!event) return 'SKIPPED' as const;

        if (row.dueVersion !== null) {
          const swap = await tx.swapItem.findUnique({
            where: { id: event.aggregateId },
            select: {
              status: true,
              currentAcceptedTerms: { select: { version: true } },
            },
          });
          // An amended due version makes this reminder un-updatable by design:
          // the immutable trigger refuses a stale due version, so it is skipped.
          if (!swap || swap.currentAcceptedTerms?.version !== row.dueVersion) {
            return 'SKIPPED' as const;
          }
          if (
            swap.status !== SwapStatus.ACCEPTED &&
            swap.status !== SwapStatus.ACTIVE
          ) {
            await tx.notificationDelivery.update({
              where: { id: row.id },
              data: {
                status: ProcessingStatus.INVALIDATED,
                invalidatedAt: now,
                attempts: { increment: 1 },
                lastAttemptAt: now,
                lastFailureCode: 'EXCHANGE_NOT_LIVE',
              },
            });
            return 'INVALIDATED' as const;
          }
        }

        const currentVersion = await this.aggregateVersion(
          tx,
          event.aggregateType,
          event.aggregateId,
        );
        if (currentVersion !== event.aggregateVersion) {
          await tx.notificationDelivery.update({
            where: { id: row.id },
            data: {
              status: ProcessingStatus.INVALIDATED,
              invalidatedAt: now,
              attempts: { increment: 1 },
              lastAttemptAt: now,
              lastFailureCode: 'STALE_AGGREGATE_VERSION',
            },
          });
          return 'INVALIDATED' as const;
        }

        if (!(await this.recipientEligible(tx, row.recipientId))) {
          await tx.notificationDelivery.update({
            where: { id: row.id },
            data: {
              status: ProcessingStatus.RETRY,
              attempts: { increment: 1 },
              lastAttemptAt: now,
              lastFailureCode: 'RECIPIENT_INELIGIBLE',
              nextAttemptAt: new Date(
                now.getTime() + this.backoff(row.attempts + 1),
              ),
            },
          });
          return 'RETRY' as const;
        }

        let notificationId = row.notificationId;
        if (!notificationId) {
          const notification = await tx.notification.create({
            data: {
              userId: row.recipientId,
              ...copyFor(event.eventType),
              createdAt: now,
            },
            select: { id: true },
          });
          notificationId = notification.id;
        }
        await tx.notificationDelivery.update({
          where: { id: row.id },
          data: {
            notificationId,
            status: ProcessingStatus.DELIVERED,
            attempts: { increment: 1 },
            lastAttemptAt: now,
            deliveredAt: now,
            lastFailureCode: null,
          },
        });
        const derived = await tx.outboxEvent.findUnique({
          where: { id: event.id },
          select: { status: true },
        });
        if (derived && derived.status !== ProcessingStatus.DELIVERED) {
          await tx.outboxEvent.update({
            where: { id: event.id },
            data: { status: ProcessingStatus.DELIVERED, processedAt: now },
          });
        }
        return 'DELIVERED' as const;
      });
    } catch {
      return 'SKIPPED' as const;
    }
  }

  private async writeReminder(input: {
    swapId: string;
    swapVersion: number;
    termsVersion: number;
    dueAt: Date;
    kind: ReminderKind;
    recipientId: string;
    now: Date;
  }): Promise<boolean> {
    const dedupKey = `loan-reminder:${input.swapId}:${input.recipientId}:${input.termsVersion}:${input.kind.suffix}`;
    const existing = await this.prisma.outboxEvent.findUnique({
      where: { dedupKey },
      select: { id: true },
    });
    if (existing) return false;

    const retainUntil = new Date(input.now.getTime() + RETENTION_MS);
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (!(await this.recipientEligible(tx, input.recipientId)))
          return false;
        const event = await tx.outboxEvent.create({
          data: {
            dedupKey,
            eventType: input.kind.eventType,
            aggregateType: 'EXCHANGE',
            aggregateId: input.swapId,
            aggregateVersion: input.swapVersion,
            purpose: AuditPurpose.DELIVERY,
            safeMetadata: {
              version: input.termsVersion,
              overdue: input.kind.eventType === 'LOAN_OVERDUE',
            },
            createdAt: input.now,
            availableAt: input.now,
            retainUntil,
          },
          select: { id: true },
        });
        const notification = await tx.notification.create({
          data: {
            userId: input.recipientId,
            ...copyFor(input.kind.eventType),
            createdAt: input.now,
          },
          select: { id: true },
        });
        const delivery = await tx.notificationDelivery.create({
          data: {
            eventId: event.id,
            recipientId: input.recipientId,
            notificationId: notification.id,
            dedupKey: `loan-reminder-delivery:${input.swapId}:${input.recipientId}:${input.termsVersion}:${input.kind.suffix}`,
            eventVersion: input.swapVersion,
            dueVersion: input.termsVersion,
            deadlineAt: input.dueAt,
            purpose: AuditPurpose.DELIVERY,
            status: ProcessingStatus.PENDING,
            attempts: 0,
            createdAt: input.now,
            retainUntil,
          },
          select: { id: true },
        });
        await tx.notificationDelivery.update({
          where: { id: delivery.id },
          data: {
            status: ProcessingStatus.DELIVERED,
            attempts: 1,
            lastAttemptAt: input.now,
            deliveredAt: input.now,
          },
        });
        await tx.outboxEvent.update({
          where: { id: event.id },
          data: {
            status: ProcessingStatus.DELIVERED,
            attempts: 1,
            processedAt: input.now,
          },
        });
        return true;
      });
    } catch {
      // A concurrent sweep may have written the same dedup key first.
      return false;
    }
  }

  private async recipientEligible(
    tx: Prisma.TransactionClient,
    userId: string,
  ): Promise<boolean> {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { status: true, accountStatus: true, archivedAt: true },
    });
    if (!user) return false;
    if (user.status !== 'active') return false;
    if (user.archivedAt !== null) return false;
    if (user.accountStatus === 'BLOCKED') return false;
    return true;
  }

  private derivedRetention(now: Date, sourceRetainUntil: Date): Date {
    const ceiling = now.getTime() + RETENTION_MS;
    const floor = now.getTime() + DAY_MS;
    return new Date(
      Math.max(floor, Math.min(sourceRetainUntil.getTime(), ceiling)),
    );
  }

  private backoff(attempt: number): number {
    return Math.min(DAY_MS, 60 * 1000 * Math.pow(2, Math.max(0, attempt - 1)));
  }

  private async releaseExpiredLeases(now: Date) {
    await this.prisma.outboxEvent.updateMany({
      where: {
        status: ProcessingStatus.PROCESSING,
        nextAttemptAt: { not: null, lte: now },
      },
      data: {
        status: ProcessingStatus.RETRY,
        lastFailureCode: 'LEASE_EXPIRED',
      },
    });
  }

  private async markEvent(
    eventId: string,
    status: ProcessingStatus,
    now: Date,
    failureCode?: string,
  ) {
    try {
      await this.markEventIn(this.prisma, eventId, status, now, failureCode);
    } catch {
      // The lease reclaims the row; a marker failure is not a delivery claim.
    }
  }

  private async markEventIn(
    client: Pick<PrismaService, 'outboxEvent'>,
    eventId: string,
    status: ProcessingStatus,
    now: Date,
    failureCode?: string,
  ) {
    await client.outboxEvent.update({
      where: { id: eventId },
      data: {
        status,
        processedAt: now,
        ...(failureCode ? { lastFailureCode: failureCode } : {}),
      },
    });
  }

  private async failEvent(eventId: string, now: Date) {
    try {
      const current = await this.prisma.outboxEvent.findUnique({
        where: { id: eventId },
        select: { attempts: true },
      });
      await this.prisma.outboxEvent.update({
        where: { id: eventId },
        data: {
          status: ProcessingStatus.RETRY,
          lastFailureCode: 'DELIVERY_FAILED',
          nextAttemptAt: new Date(
            now.getTime() + this.backoff(current?.attempts ?? 1),
          ),
        },
      });
    } catch {
      // Leave the row to lease expiry rather than masking the original failure.
    }
  }
}

function emptySummary(): DeliveryRunSummary {
  return {
    fannedOut: 0,
    delivered: 0,
    retried: 0,
    invalidated: 0,
    skipped: 0,
  };
}

function reminderKind(nowMs: number, dueAtMs: number): ReminderKind | null {
  if (nowMs < dueAtMs - DAY_MS) return null;
  if (nowMs < dueAtMs)
    return { suffix: 'due-soon', eventType: 'LOAN_DUE_SOON' };
  if (nowMs < dueAtMs + DAY_MS) {
    return { suffix: 'due-date', eventType: 'LOAN_DUE_DATE' };
  }
  const overdueDay = Math.floor((nowMs - dueAtMs) / DAY_MS);
  return { suffix: `overdue-${overdueDay}`, eventType: 'LOAN_OVERDUE' };
}
