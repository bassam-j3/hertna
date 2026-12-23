import { completePendingHandovers } from '../src/swaps/exchange-completion';
import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import {
  makeAdmittedActor,
  makePilotAuthorizer,
  makeW06Fixture,
  type W06Actor,
  type W06Fixture,
} from './helpers/w06-fixtures';

function payload(response: { body: unknown }): Record<string, unknown> {
  return response.body as Record<string, unknown>;
}

describe('W06 exchange lifecycle against real W02 triggers', () => {
  let owned: OwnedApp;
  let fx: W06Fixture;
  let amendRequester: W06Actor;
  let amendHelper: W06Actor;
  beforeAll(async () => {
    owned = await createOwnedApp();
    fx = await makeW06Fixture(owned.prisma, owned.app.getHttpServer());
    const authorizer = await makePilotAuthorizer(
      owned.prisma,
      fx.neighborhoodId,
    );
    amendRequester = await makeAdmittedActor(
      owned.prisma,
      fx.neighborhoodId,
      'amend-requester',
      authorizer.id,
    );
    amendHelper = await makeAdmittedActor(
      owned.prisma,
      fx.neighborhoodId,
      'amend-helper',
      authorizer.id,
    );
    await Promise.all([fx.login(amendRequester), fx.login(amendHelper)]);
  });
  afterAll(async () => {
    await owned?.close();
  });

  const bearer = async (actor: W06Actor) => ({
    Authorization: `Bearer ${await fx.login(actor)}`,
  });
  const apply = async (postId: string, actor = fx.helper) => {
    const response = await fx
      .http()
      .post('/api/swaps')
      .set(await bearer(actor))
      .send({ postId });
    expect(response.status).toBe(201);
    expect(payload(response).status).toBe('PENDING');
    return payload(response).id as string;
  };
  const propose = async (
    swapId: string,
    body: Record<string, unknown> = {
      assistanceKind: 'DONATION',
      returnRequired: false,
      conditions: 'W06 synthetic terms',
    },
  ) => {
    const response = await fx
      .http()
      .post(`/api/swaps/${swapId}/terms`)
      .set(await bearer(fx.helper))
      .send(body);
    expect(response.status).toBe(201);
    return payload(response).version as number;
  };
  const accept = async (
    swapId: string,
    termsVersion = 1,
    expectedVersion = 1,
  ) => {
    const response = await fx
      .http()
      .post(`/api/swaps/${swapId}/accept`)
      .set(await bearer(fx.requester))
      .send({ termsVersion, expectedVersion });
    return response;
  };
  const handover = async (
    swapId: string,
    actor: W06Actor,
    expected = 2,
    termsVersion = 1,
  ) => {
    const response = await fx
      .http()
      .post(`/api/swaps/${swapId}/handover`)
      .set(await bearer(actor))
      .send({ termsVersion, expectedVersion: expected });
    return response;
  };
  const fulfill = async (
    swapId: string,
    actor: W06Actor,
    expected: number,
    termsVersion = 1,
  ) => {
    const response = await fx
      .http()
      .post(`/api/swaps/${swapId}/fulfillment`)
      .set(await bearer(actor))
      .send({ termsVersion, expectedVersion: expected });
    return response;
  };

  it('accepts one exact terms version, closes every loser and records bilateral proof', async () => {
    const postId = await fx.createPost(fx.requester.id, 'W06 accept race');
    const winner = await apply(postId);
    const loser = await apply(postId, fx.outsider);
    expect(await propose(winner)).toBe(1);

    const response = await accept(winner, 1, 1);
    expect(response.status).toBe(201);
    expect(payload(response).status).toBe('ACCEPTED');

    const swap = await owned.prisma.swapItem.findUniqueOrThrow({
      where: { id: winner },
    });
    const losing = await owned.prisma.swapItem.findUniqueOrThrow({
      where: { id: loser },
    });
    const post = await owned.prisma.post.findUniqueOrThrow({
      where: { id: postId },
    });
    expect(swap).toMatchObject({ status: 'ACCEPTED', version: 2 });
    expect(swap.currentAcceptedTermsId).not.toBeNull();
    expect(losing).toMatchObject({
      status: 'CANCELLED',
      version: 2,
      terminalReason: 'NOT_SELECTED',
    });
    expect(losing.terminalAt).not.toBeNull();
    expect(post).toMatchObject({
      availability: 'MATCHED',
      version: 2,
      matchedSwapId: winner,
    });
    expect(
      await owned.prisma.termsAcknowledgment.count({
        where: { swapId: winner, termsVersion: 1 },
      }),
    ).toBe(2);
    const events = await owned.prisma.outboxEvent.findMany({
      where: {
        OR: [
          { aggregateId: winner },
          { aggregateId: swap.currentAcceptedTermsId! },
        ],
      },
      select: { eventType: true },
    });
    expect(events.map((event) => event.eventType)).toEqual(
      expect.arrayContaining([
        'SWAP_APPLICATION_CREATED',
        'TERMS_PROPOSED',
        'SWAP_ACCEPTED',
      ]),
    );
  });

  it('completes a donation as soon as both sides confirm the handover', async () => {
    const postId = await fx.createPost(fx.requester.id, 'W06 donation flow');
    const swapId = await apply(postId);
    await propose(swapId);
    expect((await accept(swapId, 1, 1)).status).toBe(201);

    expect((await handover(swapId, fx.helper, 2)).status).toBe(201);
    expect(
      (await owned.prisma.swapItem.findUniqueOrThrow({ where: { id: swapId } }))
        .status,
    ).toBe('ACCEPTED');
    const secondHandover = await handover(swapId, fx.requester, 2);
    expect(secondHandover.status).toBe(201);
    expect(payload(secondHandover).bothConfirmed).toBe(true);

    expect(payload(secondHandover).completed).toBe(true);

    const completed = await owned.prisma.swapItem.findUniqueOrThrow({
      where: { id: swapId },
    });
    expect(completed).toMatchObject({
      status: 'COMPLETED',
      version: 4,
      terminalReason: 'FULFILLED',
    });
    expect(completed.verifiedCompletedAt).not.toBeNull();
    expect(completed.completionRecordedById).toBe(fx.requester.id);
    expect(completed.completionVerificationReference).toBe('handover');
    // Each completion record is that participant's own handover statement.
    const statements = await owned.prisma.exchangeConfirmation.findMany({
      where: { swapId },
    });
    expect(statements).toHaveLength(4);
    for (const actor of [fx.helper, fx.requester]) {
      const [first, second] = statements.filter(
        (row) => row.participantId === actor.id,
      );
      expect(first.statedAt).toEqual(second.statedAt);
      for (const row of [first, second]) {
        expect(row.source).toBe('SELF');
        expect(row.speakerId).toBe(actor.id);
        expect(row.recordedById).toBe(actor.id);
      }
    }
    expect(
      await owned.prisma.exchangeObligation.count({
        where: { swapId, status: 'OPEN' },
      }),
    ).toBe(0);
    expect(
      (await owned.prisma.post.findUniqueOrThrow({ where: { id: postId } }))
        .availability,
    ).toBe('FULFILLED');

    const cancel = await fx
      .http()
      .post(`/api/swaps/${swapId}/cancel`)
      .set(await bearer(fx.requester))
      .send({ reason: 'W06 terminal denial' });
    expect(cancel.status).toBe(409);
    // Older apps still send the removed step: it succeeds and changes nothing.
    const removedStep = await fulfill(swapId, fx.requester, 3);
    expect(removedStep.status).toBe(201);
    expect(payload(removedStep).completed).toBe(true);
    expect((await handover(swapId, fx.requester, 4)).status).toBe(409);
    expect((await fulfill(swapId, fx.outsider, 4)).status).toBe(404);
    expect(
      await owned.prisma.swapItem.findUniqueOrThrow({ where: { id: swapId } }),
    ).toEqual(completed);
  });

  it('creates a loan obligation, blocks post-handover cancel, and reopens only an eligible cancellation', async () => {
    const loanPost = await fx.createPost(fx.requester.id, 'W06 loan barrier');
    const loanSwap = await apply(loanPost);
    const dueAt = new Date(Date.now() + 86_400_000).toISOString();
    await propose(loanSwap, {
      assistanceKind: 'LOAN',
      returnRequired: true,
      dueAt,
      conditions: 'W06 synthetic loan',
    });
    expect((await accept(loanSwap, 1, 1)).status).toBe(201);
    const obligation = await owned.prisma.exchangeObligation.findFirstOrThrow({
      where: { swapId: loanSwap },
    });
    expect(obligation).toMatchObject({
      status: 'OPEN',
      obligorId: fx.requester.id,
      recipientId: fx.helper.id,
      termsVersion: 1,
    });
    expect((await handover(loanSwap, fx.helper, 2)).status).toBe(201);
    const blocked = await fx
      .http()
      .post(`/api/swaps/${loanSwap}/cancel`)
      .set(await bearer(fx.requester))
      .send({ reason: 'W06 must be blocked' });
    expect(blocked.status).toBe(409);

    const reopenPost = await fx.createPost(fx.requester.id, 'W06 reopen flow');
    const reopenSwap = await apply(reopenPost);
    await propose(reopenSwap, {
      assistanceKind: 'SERVICE',
      returnRequired: false,
      conditions: 'W06 synthetic service',
    });
    expect((await accept(reopenSwap, 1, 1)).status).toBe(201);
    const cancelled = await fx
      .http()
      .post(`/api/swaps/${reopenSwap}/cancel`)
      .set(await bearer(fx.requester))
      .send({ reason: 'W06 pre-handover cancel' });
    expect(cancelled.status).toBe(201);
    const closed = await owned.prisma.post.findUniqueOrThrow({
      where: { id: reopenPost },
    });
    expect(closed).toMatchObject({
      availability: 'CLOSED_UNFULFILLED',
      version: 3,
      matchedSwapId: reopenSwap,
    });

    const reopened = await fx
      .http()
      .post(`/api/posts/${reopenPost}/reopen`)
      .set(await bearer(fx.requester))
      .send({ cancelledSwapId: reopenSwap, expectedVersion: 3 });
    expect(reopened.status).toBe(201);
    expect(payload(reopened)).toMatchObject({
      availability: 'OPEN',
      version: 4,
    });
    const reopening = await owned.prisma.requestReopening.findFirstOrThrow({
      where: { postId: reopenPost },
    });
    expect(reopening).toMatchObject({
      cancelledSwapId: reopenSwap,
      actorId: fx.requester.id,
      fromVersion: 3,
      toVersion: 4,
    });
    const reapplication = await apply(reopenPost);
    expect(reapplication).not.toBe(reopenSwap);
    const repeated = await fx
      .http()
      .post(`/api/posts/${reopenPost}/reopen`)
      .set(await bearer(fx.requester))
      .send({ cancelledSwapId: reopenSwap, expectedVersion: 4 });
    expect(repeated.status).toBe(409);
  });

  it('rejects self-help, wrong roles, stale versions and non-participants', async () => {
    const postId = await fx.createPost(fx.requester.id, 'W06 negative paths');
    const selfHelp = await fx
      .http()
      .post('/api/swaps')
      .set(await bearer(fx.requester))
      .send({ postId });
    expect(selfHelp.status).toBe(403);

    const swapId = await apply(postId);
    expect((await accept(swapId, 1, 99)).status).toBe(409);
    const helperAccept = await fx
      .http()
      .post(`/api/swaps/${swapId}/accept`)
      .set(await bearer(fx.helper))
      .send({ termsVersion: 1, expectedVersion: 1 });
    expect(helperAccept.status).toBe(403);
    const requesterTerms = await fx
      .http()
      .post(`/api/swaps/${swapId}/terms`)
      .set(await bearer(fx.requester))
      .send({ assistanceKind: 'DONATION', returnRequired: false });
    expect(requesterTerms.status).toBe(403);
    await propose(swapId);
    expect((await accept(swapId, 99, 1)).status).toBe(404);
    expect((await accept(swapId, 1, 1)).status).toBe(201);
    const outsiderCancel = await fx
      .http()
      .post(`/api/swaps/${swapId}/cancel`)
      .set(await bearer(fx.outsider))
      .send({ reason: 'W06 outsider' });
    expect(outsiderCancel.status).toBe(404);
    expect((await handover(swapId, fx.helper, 1)).status).toBe(409);
    expect((await handover(swapId, fx.helper, 2)).status).toBe(201);

    const withdrawPost = await fx.createPost(
      fx.requester.id,
      'W06 withdraw/decline',
    );
    const withdrawSwap = await apply(withdrawPost);
    const withdraw = await fx
      .http()
      .post(`/api/swaps/${withdrawSwap}/withdraw`)
      .set(await bearer(fx.helper))
      .send({ reason: 'W06 withdraw' });
    expect(withdraw.status).toBe(201);
    expect(
      await owned.prisma.post.findUniqueOrThrow({
        where: { id: withdrawPost },
        select: { availability: true, version: true, matchedSwapId: true },
      }),
    ).toEqual({ availability: 'OPEN', version: 1, matchedSwapId: null });

    const declineSwap = await apply(withdrawPost);
    const decline = await fx
      .http()
      .post(`/api/swaps/${declineSwap}/decline`)
      .set(await bearer(fx.requester))
      .send({ reason: 'W06 decline' });
    expect(decline.status).toBe(201);
    expect(
      await owned.prisma.requestReopening.count({
        where: { postId: withdrawPost },
      }),
    ).toBe(0);
  });

  it('completes a service as soon as both sides confirm the handover', async () => {
    const postId = await fx.createPost(fx.requester.id, 'W06 service flow');
    const swapId = await apply(postId);
    await propose(swapId, {
      assistanceKind: 'SERVICE',
      returnRequired: false,
      conditions: 'W06 synthetic service',
    });
    expect((await accept(swapId, 1, 1)).status).toBe(201);

    expect((await handover(swapId, fx.helper, 2)).status).toBe(201);
    const secondHandover = await handover(swapId, fx.requester, 2);
    expect(secondHandover.status).toBe(201);
    expect(payload(secondHandover).bothConfirmed).toBe(true);

    const completed = await owned.prisma.swapItem.findUniqueOrThrow({
      where: { id: swapId },
    });
    expect(completed).toMatchObject({
      status: 'COMPLETED',
      terminalReason: 'FULFILLED',
    });
    expect(
      await owned.prisma.exchangeObligation.count({
        where: { swapId, status: 'OPEN' },
      }),
    ).toBe(0);
  });
  it('amends loan terms and satisfies both original and amended obligations', async () => {
    const postId = await fx.createPost(amendRequester.id, 'W06 amendment');
    const applied = await fx
      .http()
      .post('/api/swaps')
      .set('Authorization', `Bearer ${amendHelper.token}`)
      .send({ postId });
    expect(applied.status).toBe(201);
    const swapId = payload(applied).id as string;

    const now = Date.now();
    const dueAt = new Date(now + 7_200_000).toISOString();
    const proposed = await fx
      .http()
      .post(`/api/swaps/${swapId}/terms`)
      .set('Authorization', `Bearer ${amendHelper.token}`)
      .send({
        assistanceKind: 'LOAN',
        returnRequired: true,
        conditions: 'W06 loan v1',
        plannedStartAt: new Date(now + 3_600_000).toISOString(),
        dueAt,
      });
    expect(proposed.status).toBe(201);
    expect(payload(proposed).version).toBe(1);

    const accepted = await fx
      .http()
      .post(`/api/swaps/${swapId}/accept`)
      .set('Authorization', `Bearer ${amendRequester.token}`)
      .send({ termsVersion: 1, expectedVersion: 1 });
    expect(accepted.status).toBe(201);

    const amendResponse = await fx
      .http()
      .post(`/api/swaps/${swapId}/terms`)
      .set('Authorization', `Bearer ${amendHelper.token}`)
      .send({
        assistanceKind: 'LOAN',
        returnRequired: true,
        conditions: 'W06 loan v2',
        plannedStartAt: new Date(now + 3_600_000).toISOString(),
        dueAt,
        expectedVersion: 2,
      });
    expect(amendResponse.status).toBe(201);
    expect(payload(amendResponse).version).toBe(2);

    const ackResponse = await fx
      .http()
      .post(`/api/swaps/${swapId}/terms/2/acknowledgments`)
      .set('Authorization', `Bearer ${amendRequester.token}`)
      .send({ expectedVersion: 2 });
    expect(ackResponse.status).toBe(201);
    expect(payload(ackResponse).bothAcknowledged).toBe(true);

    const obligations = await owned.prisma.exchangeObligation.findMany({
      where: { swapId },
    });
    expect(obligations).toHaveLength(2);

    for (const actor of [amendHelper, amendRequester]) {
      const response = await fx
        .http()
        .post(`/api/swaps/${swapId}/handover`)
        .set('Authorization', `Bearer ${actor.token}`)
        .send({ termsVersion: 2, expectedVersion: 3 });
      expect(response.status).toBe(201);
    }
    expect(
      (await owned.prisma.swapItem.findUniqueOrThrow({ where: { id: swapId } }))
        .status,
    ).toBe('ACTIVE');

    for (const actor of [amendHelper, amendRequester]) {
      const response = await fx
        .http()
        .post(`/api/swaps/${swapId}/fulfillment`)
        .set('Authorization', `Bearer ${actor.token}`)
        .send({ termsVersion: 2, expectedVersion: 4 });
      expect(response.status).toBe(201);
    }
    const completed = await owned.prisma.swapItem.findUniqueOrThrow({
      where: { id: swapId },
    });
    expect(completed.status).toBe('COMPLETED');
    const satisfied = await owned.prisma.exchangeObligation.findMany({
      where: { swapId, status: 'SATISFIED' },
    });
    expect(satisfied).toHaveLength(2);
  });

  it('freezes every step while a dispute is open', async () => {
    const postId = await fx.createPost(fx.requester.id, 'W06 case held');
    const swapId = await apply(postId);
    await propose(swapId, {
      assistanceKind: 'DONATION',
      returnRequired: false,
      conditions: 'W06 held donation',
    });
    expect((await accept(swapId, 1, 1)).status).toBe(201);

    expect((await handover(swapId, fx.helper, 2)).status).toBe(201);

    const opened = await fx
      .http()
      .post(`/api/swaps/${swapId}/disputes`)
      .set(await bearer(fx.requester))
      .send({ purpose: 'ADJUDICATION' });
    expect(opened.status).toBe(201);

    // The dispute is the reason given, even to an app holding old data.
    for (const expected of [2, 3]) {
      const second = await handover(swapId, fx.requester, expected);
      expect(second.status).toBe(409);
      expect(payload(second).detail).toBe('CASE_OPEN');
    }
    const refused = async (
      actor: W06Actor,
      action: string,
      body: Record<string, unknown>,
    ) => {
      const response = await fx
        .http()
        .post(`/api/swaps/${swapId}/${action}`)
        .set(await bearer(actor))
        .send(body);
      expect(response.status).toBe(409);
      expect(payload(response).detail).toBe('CASE_OPEN');
    };
    await refused(fx.requester, 'cancel', {});
    await refused(fx.helper, 'terms', {
      assistanceKind: 'DONATION',
      returnRequired: false,
    });
    const viewOf = async (actor: W06Actor) =>
      payload(
        await fx
          .http()
          .get(`/api/swaps/${swapId}`)
          .set(await bearer(actor)),
      );
    for (const actor of [fx.requester, fx.helper]) {
      const view = await viewOf(actor);
      expect(view.caseHold).toBe(true);
      expect(view.openCaseId).toBe(payload(opened).id);
      for (const action of [
        'handover',
        'fulfillment',
        'proposeTerms',
        'acknowledgeTerms',
        'cancel',
      ]) {
        expect(view.allowedActions).not.toContain(action);
      }
    }
    expect(
      await owned.prisma.exchangeConfirmation.count({ where: { swapId } }),
    ).toBe(1);
    const held = await owned.prisma.swapItem.findUniqueOrThrow({
      where: { id: swapId },
    });
    expect(held.status).toBe('ACCEPTED');
    expect(held.caseHeld).toBe(true);
    await completePendingHandovers(owned.prisma, new Date());
    expect(
      (await owned.prisma.swapItem.findUniqueOrThrow({ where: { id: swapId } }))
        .status,
    ).toBe('ACCEPTED');
  });

  it('freezes the return of a loan while a dispute is open', async () => {
    const postId = await fx.createPost(fx.requester.id, 'W06 held loan');
    const swapId = await apply(postId);
    await propose(swapId, {
      assistanceKind: 'LOAN',
      returnRequired: true,
      dueAt: new Date(Date.now() + 86_400_000).toISOString(),
      conditions: 'W06 held loan',
    });
    expect((await accept(swapId, 1, 1)).status).toBe(201);
    for (const actor of [fx.helper, fx.requester]) {
      expect((await handover(swapId, actor, 2)).status).toBe(201);
    }
    const opened = await fx
      .http()
      .post(`/api/swaps/${swapId}/disputes`)
      .set(await bearer(fx.helper))
      .send({ purpose: 'ADJUDICATION' });
    expect(opened.status).toBe(201);
    const returned = await fx
      .http()
      .post(`/api/swaps/${swapId}/fulfillment`)
      .set(await bearer(fx.requester))
      .send({ termsVersion: 1 });
    expect(returned.status).toBe(409);
    expect(payload(returned).detail).toBe('CASE_OPEN');
    const view = await fx
      .http()
      .get(`/api/swaps/${swapId}`)
      .set(await bearer(fx.requester));
    expect(payload(view)).toMatchObject({ status: 'ACTIVE', caseHold: true });
    expect(payload(view).allowedActions).not.toContain('fulfillment');
  });

  it('finishes exchanges left waiting for the removed step, but not loans', async () => {
    // The state an older server left behind: both handovers, status ACTIVE.
    const stuckAt = async (terms: Record<string, unknown>) => {
      const postId = await fx.createPost(fx.requester.id, 'W06 stuck');
      const swapId = await apply(postId);
      await propose(swapId, { conditions: 'W06 stuck terms', ...terms });
      expect((await accept(swapId, 1, 1)).status).toBe(201);
      for (const actor of [fx.helper, fx.requester]) {
        await owned.prisma.exchangeConfirmation.create({
          data: {
            swapId,
            phase: 'HANDOVER',
            termsVersion: 1,
            participantId: actor.id,
            speakerId: actor.id,
            recordedById: actor.id,
            source: 'SELF',
            statementReference: 'handover',
            statedAt: new Date(),
          },
        });
      }
      await owned.prisma.swapItem.update({
        where: { id: swapId },
        data: { status: 'ACTIVE', version: { increment: 1 } },
      });
      return swapId;
    };
    const donation = await stuckAt({
      assistanceKind: 'DONATION',
      returnRequired: false,
    });
    const loan = await stuckAt({
      assistanceKind: 'LOAN',
      returnRequired: true,
      dueAt: new Date(Date.now() + 86_400_000).toISOString(),
    });
    // One side had already sent the old second confirmation.
    await owned.prisma.exchangeConfirmation.create({
      data: {
        swapId: donation,
        phase: 'FULFILLMENT',
        termsVersion: 1,
        participantId: fx.helper.id,
        speakerId: fx.helper.id,
        recordedById: fx.helper.id,
        source: 'SELF',
        statementReference: 'fulfillment',
        statedAt: new Date(),
      },
    });

    const first = await completePendingHandovers(owned.prisma, new Date());
    expect(first.completed).toBeGreaterThanOrEqual(1);
    expect(first.failed).toBe(0);
    const status = async (id: string) =>
      (await owned.prisma.swapItem.findUniqueOrThrow({ where: { id } })).status;
    expect(await status(donation)).toBe('COMPLETED');
    expect(await status(loan)).toBe('ACTIVE');
    expect(
      (await completePendingHandovers(owned.prisma, new Date())).completed,
    ).toBe(0);

    const view = await fx
      .http()
      .get(`/api/swaps/${loan}`)
      .set(await bearer(fx.helper));
    expect(payload(view).allowedActions).toContain('fulfillment');
  });

  it('denies reopen to a non-requester', async () => {
    const reopenPost = await fx.createPost(fx.requester.id, 'W06 reopen owner');
    const reopenSwap = await apply(reopenPost);
    await propose(reopenSwap, {
      assistanceKind: 'SERVICE',
      returnRequired: false,
      conditions: 'W06 synthetic service',
    });
    expect((await accept(reopenSwap, 1, 1)).status).toBe(201);
    const cancelled = await fx
      .http()
      .post(`/api/swaps/${reopenSwap}/cancel`)
      .set(await bearer(fx.requester))
      .send({ reason: 'W06 pre-handover cancel' });
    expect(cancelled.status).toBe(201);

    const denied = await fx
      .http()
      .post(`/api/posts/${reopenPost}/reopen`)
      .set(await bearer(fx.helper))
      .send({ cancelledSwapId: reopenSwap, expectedVersion: 3 });
    expect(denied.status).toBe(404);
  });

  it('denies a stale expectedVersion on accept', async () => {
    const postId = await fx.createPost(fx.requester.id, 'W06 stale accept');
    const swapId = await apply(postId);
    await propose(swapId);
    expect((await accept(swapId, 1, 99)).status).toBe(409);
  });
});
