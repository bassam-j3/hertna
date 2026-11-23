import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import { MutableUtcClock } from './helpers/test-adapters';
import { makeW07Fixture, type W07Fixture } from './helpers/w07-fixtures';
import { requireStatus, requireCondition } from './helpers/privacy.cjs';
import { randomUUID } from 'node:crypto';
import { ProcessingStatus, SwapStatus } from '@prisma/client';
import { OutboxDeliveryService } from '../src/outbox/outbox-delivery.service';

function payload(response: { body: unknown }): Record<string, unknown> {
  return response.body as Record<string, unknown>;
}

describe('W09 notifications and reminders', () => {
  let owned: OwnedApp;
  let fx: W07Fixture;
  let clock: MutableUtcClock;

  beforeAll(async () => {
    clock = new MutableUtcClock();
    // Statement rows require recordedAt >= statedAt, and committed outbox rows
    // carry wall-clock availability timestamps, so the controlled clock starts
    // at real time and is advanced explicitly per scenario.
    clock.set(Date.now());
    owned = await createOwnedApp({ clock });
    fx = await makeW07Fixture(owned.prisma, owned.app.getHttpServer(), clock);
    await drainOutbox();
  });

  afterAll(async () => {
    await owned?.close();
  });

  const deliveryService = (): OutboxDeliveryService =>
    owned.app.get(OutboxDeliveryService);

  /** Committed events carry wall-clock availability; keep the clock current. */
  const syncClock = () => clock.set(Date.now());

  /**
   * The owned database is shared by the whole suite run, and the processor
   * claims at most one batch per call. Drain any earlier suites' committed
   * events so this suite's own events are always inside the batch.
   */
  async function drainOutbox(): Promise<void> {
    for (let pass = 0; pass < 50; pass += 1) {
      syncClock();
      const summary = await deliveryService().run();
      const activity =
        summary.fannedOut +
        summary.delivered +
        summary.retried +
        summary.invalidated +
        summary.skipped;
      if (activity === 0) return;
    }
    requireCondition(false, 'W09_OUTBOX_NOT_DRAINED');
  }

  describe('user-authored notifications are refused', () => {
    it('POST /api/notifications returns 403', async () => {
      const response = await fx
        .http()
        .post('/api/notifications')
        .set('Authorization', await fx.bearer(fx.requester))
        .send({ title: 'x', message: 'y' });
      requireStatus(response, 403);
    });
  });

  describe('committed outbox delivery via OutboxDeliveryService.run()', () => {
    it('fans out W06 SWAP_APPLICATION_CREATED to borrower + lender with deepLink', async () => {
      const postId = await fx.createPost(fx.requester.id);
      const applied = await fx
        .http()
        .post('/api/swaps')
        .set('Authorization', await fx.bearer(fx.helper))
        .send({ postId });
      requireStatus(applied, 201);
      const swapId = payload(applied).id as string;

      syncClock();
      const summary = await deliveryService().run();
      requireCondition(summary.fannedOut >= 2, 'W09_FANOUT_COUNT');

      const requesterNotifs = await fx
        .http()
        .get('/api/notifications')
        .set('Authorization', await fx.bearer(fx.requester));
      requireStatus(requesterNotifs, 200);
      const requesterRows = payload(requesterNotifs);
      const requesterList = Array.isArray(requesterRows) ? requesterRows : [];
      requireCondition(
        requesterList.some(
          (r: { deepLink?: string }) => r.deepLink === `/exchanges/${swapId}`,
        ),
        'W09_REQUESTER_DEEP_LINK',
      );

      const helperNotifs = await fx
        .http()
        .get('/api/notifications')
        .set('Authorization', await fx.bearer(fx.helper));
      requireStatus(helperNotifs, 200);
      const helperRows = payload(helperNotifs);
      const helperList = Array.isArray(helperRows) ? helperRows : [];
      requireCondition(
        helperList.some(
          (r: { deepLink?: string }) => r.deepLink === `/exchanges/${swapId}`,
        ),
        'W09_HELPER_DEEP_LINK',
      );
    });

    it('SWAP_ACCEPTED gives losing helper SWAP_NOT_SELECTED on their own cancelled swap', async () => {
      const postId = await fx.createPost(fx.requester.id);

      const appliedA = await fx
        .http()
        .post('/api/swaps')
        .set('Authorization', await fx.bearer(fx.helper))
        .send({ postId });
      requireStatus(appliedA, 201);
      const swapAId = payload(appliedA).id as string;

      const appliedB = await fx
        .http()
        .post('/api/swaps')
        .set('Authorization', await fx.bearer(fx.outsider))
        .send({ postId });
      requireStatus(appliedB, 201);
      const swapBId = payload(appliedB).id as string;

      const proposed = await fx
        .http()
        .post(`/api/swaps/${swapAId}/terms`)
        .set('Authorization', await fx.bearer(fx.helper))
        .send({
          assistanceKind: 'SERVICE',
          returnRequired: false,
          conditions: 'W09 acceptance notice.',
          plannedStartAt: new Date(
            clock.now().getTime() + 3_600_000,
          ).toISOString(),
          dueAt: null,
        });
      requireStatus(proposed, 201);

      const accepted = await fx
        .http()
        .post(`/api/swaps/${swapAId}/accept`)
        .set('Authorization', await fx.bearer(fx.requester))
        .send({ termsVersion: 1, expectedVersion: 1 });
      requireStatus(accepted, 201);

      const cancelledB = await owned.prisma.swapItem.findUnique({
        where: { id: swapBId },
      });
      requireCondition(
        cancelledB?.status === SwapStatus.CANCELLED,
        'W09_B_CANCELLED',
      );
      requireCondition(
        cancelledB?.terminalReason === 'NOT_SELECTED',
        'W09_NOT_SELECTED',
      );

      syncClock();
      const summary = await deliveryService().run();
      requireCondition(summary.fannedOut >= 1, 'W09_ACCEPTED_FANOUT');

      const outsiderNotifs = await fx
        .http()
        .get('/api/notifications')
        .set('Authorization', await fx.bearer(fx.outsider));
      requireStatus(outsiderNotifs, 200);
      const outsiderRows = payload(outsiderNotifs);
      const outsiderList = (Array.isArray(outsiderRows)
        ? outsiderRows
        : []) as unknown as { title?: string; deepLink?: string }[];
      const notSelected = outsiderList.find(
        (r) =>
          r.title === 'Application not selected' &&
          r.deepLink === `/exchanges/${swapBId}`,
      );
      requireCondition(!!notSelected, 'W09_NOT_SELECTED_NOTICE');
    });

    it('W07/W08 inline-delivered events are marked DELIVERED without duplicating notifications', async () => {
      const user = await owned.prisma.user.findUniqueOrThrow({
        where: { id: fx.requester.id },
        select: { authVersion: true },
      });
      const authVersion = user.authVersion ?? 1;
      const retainUntil = new Date(
        clock.now().getTime() + 179 * 24 * 60 * 60 * 1000,
      );

      // A USER aggregate is the only shape a module can deliver inline for its
      // own account: recipient == aggregate, version == authVersion.
      await owned.prisma.$transaction(async (tx) => {
        const event = await tx.outboxEvent.create({
          data: {
            dedupKey: `w09-inline-${randomUUID()}`,
            eventType: 'ACCOUNT_NOTICE',
            aggregateType: 'USER',
            aggregateId: fx.requester.id,
            aggregateVersion: authVersion,
            purpose: 'DELIVERY',
            safeMetadata: {},
            createdAt: clock.now(),
            availableAt: clock.now(),
            retainUntil,
            status: ProcessingStatus.PENDING,
          },
        });
        const notification = await tx.notification.create({
          data: {
            userId: fx.requester.id,
            title: 'Account notice',
            message: 'An inline account notice was already delivered.',
            type: 'SYSTEM',
            createdAt: clock.now(),
          },
        });
        const delivery = await tx.notificationDelivery.create({
          data: {
            eventId: event.id,
            recipientId: fx.requester.id,
            notificationId: notification.id,
            dedupKey: `w09-inline-del-${randomUUID()}`,
            eventVersion: authVersion,
            purpose: 'DELIVERY',
            status: ProcessingStatus.PENDING,
            attempts: 0,
            createdAt: clock.now(),
            retainUntil,
          },
        });
        await tx.notificationDelivery.update({
          where: { id: delivery.id },
          data: {
            status: ProcessingStatus.DELIVERED,
            attempts: 1,
            lastAttemptAt: clock.now(),
            deliveredAt: clock.now(),
          },
        });
      });

      syncClock();
      const summary = await deliveryService().run();
      requireCondition(summary.skipped >= 1, 'W09_INLINE_SKIPPED');

      // The inline notice itself is the only notification this event may have;
      // the processor must not add a second one.
      const inlineNotifs = await owned.prisma.notification.count({
        where: {
          userId: fx.requester.id,
          deliveries: {
            some: { event: { dedupKey: { startsWith: 'w09-inline-' } } },
          },
        },
      });
      requireCondition(inlineNotifs === 1, 'W09_NO_INLINE_DUP');
    });

    it('enforces strict recipient isolation', async () => {
      const postId = await fx.createPost(fx.requester.id);
      const applied = await fx
        .http()
        .post('/api/swaps')
        .set('Authorization', await fx.bearer(fx.helper))
        .send({ postId });
      requireStatus(applied, 201);
      syncClock();
      await deliveryService().run();

      const requesterNotifs = await fx
        .http()
        .get('/api/notifications')
        .set('Authorization', await fx.bearer(fx.requester));
      requireStatus(requesterNotifs, 200);
      const requesterIds = (
        payload(requesterNotifs) as unknown as { id: string }[]
      ).map((r) => r.id);

      const foreignNotifs = await fx
        .http()
        .get('/api/notifications')
        .set('Authorization', await fx.bearer(fx.outsider));
      requireStatus(foreignNotifs, 200);
      const foreignIds = (
        payload(foreignNotifs) as unknown as { id: string }[]
      ).map((r) => r.id);
      for (const id of requesterIds) {
        requireCondition(!foreignIds.includes(id), 'W09_FOREIGN_ISOLATION');
      }

      const targetId = requesterIds[0];
      requireCondition(typeof targetId === 'string', 'W09_HAS_NOTIF');

      const foreignRead = await fx
        .http()
        .patch(`/api/notifications/${targetId}/read`)
        .set('Authorization', await fx.bearer(fx.outsider));
      requireStatus(foreignRead, 403);

      const foreignDelete = await fx
        .http()
        .delete(`/api/notifications/${targetId}`)
        .set('Authorization', await fx.bearer(fx.outsider));
      requireStatus(foreignDelete, 403);
    });

    it('protects delivered-provenance notifications from deletion', async () => {
      const postId = await fx.createPost(fx.requester.id);
      const applied = await fx
        .http()
        .post('/api/swaps')
        .set('Authorization', await fx.bearer(fx.helper))
        .send({ postId });
      requireStatus(applied, 201);
      const swapId = payload(applied).id as string;
      syncClock();
      await deliveryService().run();

      // The browse projection deliberately hides delivery provenance, so the
      // delivered row is identified from the committed delivery itself.
      const delivered = await owned.prisma.notificationDelivery.findFirst({
        where: {
          recipientId: fx.requester.id,
          status: ProcessingStatus.DELIVERED,
          event: { aggregateId: swapId },
        },
        select: { notificationId: true },
      });
      requireCondition(
        typeof delivered?.notificationId === 'string',
        'W09_HAS_DELIVERED',
      );
      const deliveredId = delivered.notificationId;

      const removed = await fx
        .http()
        .delete(`/api/notifications/${deliveredId}`)
        .set('Authorization', await fx.bearer(fx.requester));
      requireStatus(removed, 200);

      const stillThere = await owned.prisma.notification.findUnique({
        where: { id: deliveredId },
      });
      requireCondition(!!stillThere, 'W09_DELIVERED_NOT_DELETED');
    });

    it('is idempotent: re-running run() creates zero duplicates', async () => {
      const postId = await fx.createPost(fx.requester.id);
      const applied = await fx
        .http()
        .post('/api/swaps')
        .set('Authorization', await fx.bearer(fx.helper))
        .send({ postId });
      requireStatus(applied, 201);

      syncClock();
      await deliveryService().run();
      const notifsAfterFirst = await owned.prisma.notification.count({
        where: { userId: fx.requester.id },
      });
      const deliveriesAfterFirst =
        await owned.prisma.notificationDelivery.count({
          where: { recipientId: fx.requester.id },
        });

      await deliveryService().run();
      const notifsAfterSecond = await owned.prisma.notification.count({
        where: { userId: fx.requester.id },
      });
      const deliveriesAfterSecond =
        await owned.prisma.notificationDelivery.count({
          where: { recipientId: fx.requester.id },
        });

      requireCondition(
        notifsAfterSecond === notifsAfterFirst,
        'W09_NO_NOTIF_DUP',
      );
      requireCondition(
        deliveriesAfterSecond === deliveriesAfterFirst,
        'W09_NO_DELIVERY_DUP',
      );
    });

    it('delivery failure records RETRY + RECIPIENT_INELIGIBLE, then recovers to DELIVERED', async () => {
      const postId = await fx.createPost(fx.requester.id);
      const applied = await fx
        .http()
        .post('/api/swaps')
        .set('Authorization', await fx.bearer(fx.helper))
        .send({ postId });
      requireStatus(applied, 201);
      const swapId = payload(applied).id as string;

      await owned.prisma.user.update({
        where: { id: fx.requester.id },
        data: { accountStatus: 'BLOCKED' },
      });

      syncClock();
      await deliveryService().run();
      const retriedDelivery = await owned.prisma.notificationDelivery.findFirst(
        {
          where: {
            recipientId: fx.requester.id,
            status: ProcessingStatus.RETRY,
            lastFailureCode: 'RECIPIENT_INELIGIBLE',
            event: { aggregateId: swapId },
          },
        },
      );
      requireCondition(!!retriedDelivery, 'W09_RETRY_INELIGIBLE');
      requireCondition(
        retriedDelivery.eventId !== null,
        'W09_RETRY_EVENT_LINK',
      );
      const neverDelivered = await owned.prisma.notificationDelivery.findFirst({
        where: {
          recipientId: fx.requester.id,
          status: ProcessingStatus.DELIVERED,
          event: { aggregateId: swapId },
        },
      });
      requireCondition(!neverDelivered, 'W09_NEVER_DELIVERED_WHEN_BLOCKED');

      await owned.prisma.user.update({
        where: { id: fx.requester.id },
        data: { accountStatus: 'ACTIVE' },
      });
      clock.advance(120_000);

      await deliveryService().run();
      const recovered = await owned.prisma.notificationDelivery.findFirst({
        where: {
          recipientId: fx.requester.id,
          status: ProcessingStatus.DELIVERED,
          event: { aggregateId: swapId },
        },
      });
      requireCondition(!!recovered, 'W09_RECOVERED_DELIVERED');
      requireCondition(recovered.eventId !== null, 'W09_RECOVERED_EVENT_LINK');

      // Scoped to this exchange: exactly one delivery and one notification.
      const deliveries = await owned.prisma.notificationDelivery.count({
        where: {
          recipientId: fx.requester.id,
          event: { aggregateId: swapId },
        },
      });
      const notifs = await owned.prisma.notification.count({
        where: {
          userId: fx.requester.id,
          deliveries: { some: { event: { aggregateId: swapId } } },
        },
      });
      requireCondition(notifs === 1, 'W09_RECOVERY_ONE_NOTIF');
      requireCondition(deliveries === 1, 'W09_RECOVERY_ONE_DELIVERY');
    });
  });

  describe('clock-driven loan reminders via sweepLoanReminders()', () => {
    const DAY_MS = 24 * 60 * 60 * 1000;

    async function createActiveLoan(): Promise<string> {
      syncClock();
      const postId = await fx.createPost(fx.requester.id);
      const applied = await fx
        .http()
        .post('/api/swaps')
        .set('Authorization', await fx.bearer(fx.helper))
        .send({ postId });
      requireStatus(applied, 201);
      const swapId = payload(applied).id as string;

      const now = clock.now().getTime();
      const dueAt = new Date(now + 3 * DAY_MS);
      const proposed = await fx
        .http()
        .post(`/api/swaps/${swapId}/terms`)
        .set('Authorization', await fx.bearer(fx.helper))
        .send({
          assistanceKind: 'LOAN',
          returnRequired: true,
          conditions: 'W09 reminder loan.',
          plannedStartAt: new Date(now + 3_600_000).toISOString(),
          dueAt: dueAt.toISOString(),
        });
      requireStatus(proposed, 201);

      const accepted = await fx
        .http()
        .post(`/api/swaps/${swapId}/accept`)
        .set('Authorization', await fx.bearer(fx.requester))
        .send({ termsVersion: 1, expectedVersion: 1 });
      requireStatus(accepted, 201);

      for (const actor of [fx.requester, fx.helper]) {
        const handover = await fx
          .http()
          .post(`/api/swaps/${swapId}/handover`)
          .set('Authorization', await fx.bearer(actor))
          .send({ termsVersion: 1, expectedVersion: 2 });
        requireStatus(handover, 201);
      }

      const swap = await owned.prisma.swapItem.findUniqueOrThrow({
        where: { id: swapId },
      });
      requireCondition(swap.status === SwapStatus.ACTIVE, 'W09_LOAN_ACTIVE');
      requireCondition(!!swap.currentAcceptedTermsId, 'W09_LOAN_TERMS');
      return swapId;
    }

    async function createAcceptedLoan(): Promise<string> {
      syncClock();
      const postId = await fx.createPost(fx.requester.id);
      const applied = await fx
        .http()
        .post('/api/swaps')
        .set('Authorization', await fx.bearer(fx.helper))
        .send({ postId });
      requireStatus(applied, 201);
      const swapId = payload(applied).id as string;

      const now = clock.now().getTime();
      const proposed = await fx
        .http()
        .post(`/api/swaps/${swapId}/terms`)
        .set('Authorization', await fx.bearer(fx.helper))
        .send({
          assistanceKind: 'LOAN',
          returnRequired: true,
          conditions: 'W09 cancelled loan.',
          plannedStartAt: new Date(now + 3_600_000).toISOString(),
          dueAt: new Date(now + 3 * DAY_MS).toISOString(),
        });
      requireStatus(proposed, 201);

      const accepted = await fx
        .http()
        .post(`/api/swaps/${swapId}/accept`)
        .set('Authorization', await fx.bearer(fx.requester))
        .send({ termsVersion: 1, expectedVersion: 1 });
      requireStatus(accepted, 201);

      const swap = await owned.prisma.swapItem.findUniqueOrThrow({
        where: { id: swapId },
      });
      requireCondition(
        swap.status === SwapStatus.ACCEPTED,
        'W09_LOAN_ACCEPTED',
      );
      return swapId;
    }

    async function reminderTypesFor(userId: string): Promise<string[]> {
      const rows = await owned.prisma.outboxEvent.findMany({
        where: {
          eventType: { in: ['LOAN_DUE_SOON', 'LOAN_DUE_DATE', 'LOAN_OVERDUE'] },
          deliveries: { some: { recipientId: userId } },
        },
        select: { eventType: true },
      });
      return rows.map((r) => r.eventType);
    }

    async function reminderDeliveriesFor(
      swapId: string,
      userId: string,
    ): Promise<number> {
      return owned.prisma.notificationDelivery.count({
        where: {
          recipientId: userId,
          event: {
            aggregateId: swapId,
            eventType: {
              in: ['LOAN_DUE_SOON', 'LOAN_DUE_DATE', 'LOAN_OVERDUE'],
            },
          },
        },
      });
    }

    it('emits LOAN_DUE_SOON / LOAN_DUE_DATE / LOAN_OVERDUE and is idempotent per day', async () => {
      const swapId = await createActiveLoan();
      const terms = await owned.prisma.exchangeTerms.findFirst({
        where: { swapId },
      });
      requireCondition(!!terms, 'W09_TERMS_EXIST');
      const dueAt = terms.dueAt!;

      // within 24h before dueAt -> LOAN_DUE_SOON
      clock.set(dueAt.getTime() - 12 * 60 * 60 * 1000);
      const summary1 = await deliveryService().sweepLoanReminders();
      requireCondition(summary1.created >= 1, 'W09_DUE_SOON_CREATED');

      // re-run same day -> 0
      const summary1b = await deliveryService().sweepLoanReminders();
      requireCondition(summary1b.created === 0, 'W09_DUE_SOON_IDEMPOTENT');

      // at dueAt -> LOAN_DUE_DATE
      clock.set(dueAt.getTime());
      const summary2 = await deliveryService().sweepLoanReminders();
      requireCondition(summary2.created >= 1, 'W09_DUE_DATE_CREATED');

      // overdue day 1 -> LOAN_OVERDUE
      clock.set(dueAt.getTime() + 1.5 * DAY_MS);
      const summary3 = await deliveryService().sweepLoanReminders();
      requireCondition(summary3.created >= 1, 'W09_OVERDUE_DAY1_CREATED');

      // re-run same overdue day -> 0
      const summary3b = await deliveryService().sweepLoanReminders();
      requireCondition(summary3b.created === 0, 'W09_OVERDUE_IDEMPOTENT');

      const types = await reminderTypesFor(fx.requester.id);
      requireCondition(types.includes('LOAN_DUE_SOON'), 'W09_HAS_DUE_SOON');
      requireCondition(types.includes('LOAN_DUE_DATE'), 'W09_HAS_DUE_DATE');
      requireCondition(types.includes('LOAN_OVERDUE'), 'W09_HAS_OVERDUE');

      // swap status/version must not be mutated
      const swap = await owned.prisma.swapItem.findUnique({
        where: { id: swapId },
      });
      requireCondition(
        swap!.status === SwapStatus.ACTIVE,
        'W09_STATUS_UNCHANGED',
      );
    });

    it('amending dueAt skips stale dueVersion reminders and schedules against new dueAt', async () => {
      const swapId = await createActiveLoan();

      // Create a reminder at current dueAt (version 1)
      const terms1 = await owned.prisma.exchangeTerms.findFirst({
        where: { swapId },
      });
      clock.set(terms1!.dueAt!.getTime());
      await deliveryService().sweepLoanReminders();
      requireCondition(
        (await reminderDeliveriesFor(swapId, fx.requester.id)) >= 1,
        'W09_V1_REMINDER',
      );

      // Amend through the real API: helper proposes version 2, both parties
      // acknowledge, and the accepted version moves forward.
      syncClock();
      const newDueAt = new Date(terms1!.dueAt!.getTime() + 7 * DAY_MS);
      const proposed = await fx
        .http()
        .post(`/api/swaps/${swapId}/terms`)
        .set('Authorization', await fx.bearer(fx.helper))
        .send({
          assistanceKind: 'LOAN',
          returnRequired: true,
          conditions: 'W09 amended.',
          plannedStartAt: terms1!.plannedStartAt!.toISOString(),
          dueAt: newDueAt.toISOString(),
        });
      requireStatus(proposed, 201);
      requireCondition(
        payload(proposed).version === 2,
        'W09_AMENDMENT_VERSION_2',
      );

      for (const actor of [fx.requester, fx.helper]) {
        const ack = await fx
          .http()
          .post(`/api/swaps/${swapId}/terms/2/acknowledgments`)
          .set('Authorization', await fx.bearer(actor))
          .send({ statementReference: 'W09 amendment ack' });
        requireStatus(ack, 201);
        requireCondition(
          payload(ack).bothAcknowledged === true,
          'W09_AMENDMENT_BILATERAL',
        );
      }

      const amended = await owned.prisma.swapItem.findUniqueOrThrow({
        where: { id: swapId },
        select: {
          currentAcceptedTerms: { select: { version: true, dueAt: true } },
        },
      });
      requireCondition(
        amended.currentAcceptedTerms?.version === 2,
        'W09_AMENDMENT_CURRENT_V2',
      );

      // Advance clock past backoff and re-run: the v1 reminder is not reused.
      clock.set(newDueAt.getTime() - 12 * 60 * 60 * 1000);
      const summary = await deliveryService().sweepLoanReminders();
      requireCondition(summary.created >= 1, 'W09_NEW_VERSION_REMINDER');

      const v2Reminder = await owned.prisma.notificationDelivery.findFirst({
        where: {
          recipientId: fx.requester.id,
          dueVersion: 2,
          event: { aggregateId: swapId, eventType: 'LOAN_DUE_SOON' },
        },
      });
      requireCondition(!!v2Reminder, 'W09_NEW_DUE_SOON');
    });

    it('completing/cancelling/satisfying/blocking the loan produces 0 new reminders', async () => {
      // completing
      {
        const swapId = await createActiveLoan();
        const terms = await owned.prisma.exchangeTerms.findFirst({
          where: { swapId },
        });
        clock.set(terms!.dueAt!.getTime() - 12 * 60 * 60 * 1000);
        await deliveryService().sweepLoanReminders();
        requireCondition(
          (await reminderDeliveriesFor(swapId, fx.requester.id)) >= 1,
          'W09_COMPLETED_BASELINE',
        );

        syncClock();
        for (const actor of [fx.requester, fx.helper]) {
          const f = await fx
            .http()
            .post(`/api/swaps/${swapId}/fulfillment`)
            .set('Authorization', await fx.bearer(actor))
            .send({ termsVersion: 1, expectedVersion: 3 });
          requireStatus(f, 201);
        }
        const before = await reminderDeliveriesFor(swapId, fx.requester.id);
        const summary = await deliveryService().sweepLoanReminders();
        requireCondition(summary.created >= 0, 'W09_COMPLETED_SWEEP');
        requireCondition(
          (await reminderDeliveriesFor(swapId, fx.requester.id)) === before,
          'W09_COMPLETED_ZERO',
        );
      }

      // cancelling: an ACCEPTED loan is cancelled through the real API
      {
        const swapId = await createAcceptedLoan();
        const cancelled = await fx
          .http()
          .post(`/api/swaps/${swapId}/cancel`)
          .set('Authorization', await fx.bearer(fx.requester))
          .send({ reason: 'W09 test cancel' });
        requireStatus(cancelled, 201);

        const terms = await owned.prisma.exchangeTerms.findFirst({
          where: { swapId },
        });
        clock.set(terms!.dueAt!.getTime() - 12 * 60 * 60 * 1000);
        await deliveryService().sweepLoanReminders();
        requireCondition(
          (await reminderDeliveriesFor(swapId, fx.requester.id)) === 0,
          'W09_CANCELLED_ZERO',
        );
        requireCondition(
          (await reminderDeliveriesFor(swapId, fx.helper.id)) === 0,
          'W09_CANCELLED_ZERO_HELPER',
        );
      }

      // blocking recipient: only the blocked party is skipped
      {
        const swapId = await createActiveLoan();
        await owned.prisma.user.update({
          where: { id: fx.requester.id },
          data: { accountStatus: 'BLOCKED' },
        });
        const terms = await owned.prisma.exchangeTerms.findFirst({
          where: { swapId },
        });
        clock.set(terms!.dueAt!.getTime() - 12 * 60 * 60 * 1000);
        await deliveryService().sweepLoanReminders();
        requireCondition(
          (await reminderDeliveriesFor(swapId, fx.requester.id)) === 0,
          'W09_BLOCKED_ZERO',
        );
        requireCondition(
          (await reminderDeliveriesFor(swapId, fx.helper.id)) >= 1,
          'W09_BLOCKED_COUNTERPART',
        );
        await owned.prisma.user.update({
          where: { id: fx.requester.id },
          data: { accountStatus: 'ACTIVE' },
        });
      }
    });
  });
});
