import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import { MutableUtcClock } from './helpers/test-adapters';
import { makeAdmittedActor, makePilotAuthorizer } from './helpers/w06-fixtures';
import { makeW07Fixture, type W07Fixture } from './helpers/w07-fixtures';
import {
  assertNoPrivateData,
  requireStatus,
  requireCondition,
} from './helpers/privacy.cjs';
import { RecordContract, SwapStatus } from '@prisma/client';

function payload(response: { body: unknown }): Record<string, unknown> {
  return response.body as Record<string, unknown>;
}

describe('W09 verified reputation and ratings', () => {
  let owned: OwnedApp;
  let fx: W07Fixture;
  let clock: MutableUtcClock;
  let requesterToken: string;
  let helperToken: string;
  let outsiderToken: string;

  beforeAll(async () => {
    clock = new MutableUtcClock();
    owned = await createOwnedApp();
    fx = await makeW07Fixture(owned.prisma, owned.app.getHttpServer(), clock);
    requesterToken = (await fx.bearer(fx.requester)).replace(/^Bearer\s/i, '');
    helperToken = (await fx.bearer(fx.helper)).replace(/^Bearer\s/i, '');
    outsiderToken = (await fx.bearer(fx.outsider)).replace(/^Bearer\s/i, '');
  });

  afterAll(async () => {
    await owned?.close();
  });

  async function completeLoanExchange(
    postId: string,
    borrowerToken: string,
    lenderToken: string,
  ): Promise<string> {
    const applied = await fx
      .http()
      .post('/api/swaps')
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({ postId });
    if (applied.status !== 201)
      throw new Error(
        `SWAP_CREATE_FAILED ${applied.status} ${JSON.stringify(applied.body)}`,
      );
    const swapId = payload(applied).id as string;

    const now = Date.now();
    const proposed = await fx
      .http()
      .post(`/api/swaps/${swapId}/terms`)
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({
        assistanceKind: 'LOAN',
        returnRequired: true,
        conditions: 'W09 loan: return by due date.',
        plannedStartAt: new Date(now + 3_600_000).toISOString(),
        dueAt: new Date(now + 7_200_000).toISOString(),
      });
    if (proposed.status !== 201)
      throw new Error(
        `TERMS_PROPOSE_FAILED ${proposed.status} ${JSON.stringify(proposed.body)}`,
      );

    const accepted = await fx
      .http()
      .post(`/api/swaps/${swapId}/accept`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({ termsVersion: 1, expectedVersion: 1 });
    if (accepted.status !== 201)
      throw new Error(
        `ACCEPT_FAILED ${accepted.status} ${JSON.stringify(accepted.body)}`,
      );

    for (const token of [borrowerToken, lenderToken]) {
      const handover = await fx
        .http()
        .post(`/api/swaps/${swapId}/handover`)
        .set('Authorization', `Bearer ${token}`)
        .send({ termsVersion: 1, expectedVersion: 2 });
      if (handover.status !== 201)
        throw new Error(
          `HANDOVER_FAILED ${handover.status} ${JSON.stringify(handover.body)}`,
        );
    }

    for (const token of [borrowerToken, lenderToken]) {
      const fulfillment = await fx
        .http()
        .post(`/api/swaps/${swapId}/fulfillment`)
        .set('Authorization', `Bearer ${token}`)
        .send({ termsVersion: 1, expectedVersion: 3 });
      if (fulfillment.status !== 201)
        throw new Error(
          `FULFILLMENT_FAILED ${fulfillment.status} ${JSON.stringify(fulfillment.body)}`,
        );
    }

    const completed = await owned.prisma.swapItem.findUniqueOrThrow({
      where: { id: swapId },
    });
    requireCondition(
      completed.status === SwapStatus.COMPLETED,
      'W09_NOT_COMPLETED',
    );
    requireCondition(
      completed.verifiedCompletedAt !== null,
      'W09_NOT_VERIFIED',
    );

    return swapId;
  }

  async function completeServiceExchange(
    postId: string,
    borrowerToken: string,
    lenderToken: string,
  ): Promise<string> {
    const applied = await fx
      .http()
      .post('/api/swaps')
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({ postId });
    if (applied.status !== 201)
      throw new Error(
        `SWAP_CREATE_FAILED ${applied.status} ${JSON.stringify(applied.body)}`,
      );
    const swapId = payload(applied).id as string;

    const now = Date.now();
    const proposed = await fx
      .http()
      .post(`/api/swaps/${swapId}/terms`)
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({
        assistanceKind: 'SERVICE',
        returnRequired: false,
        conditions: 'W09 service exchange.',
        plannedStartAt: new Date(now + 3_600_000).toISOString(),
        dueAt: null,
      });
    if (proposed.status !== 201)
      throw new Error(
        `TERMS_PROPOSE_FAILED ${proposed.status} ${JSON.stringify(proposed.body)}`,
      );

    const accepted = await fx
      .http()
      .post(`/api/swaps/${swapId}/accept`)
      .set('Authorization', `Bearer ${borrowerToken}`)
      .send({ termsVersion: 1, expectedVersion: 1 });
    if (accepted.status !== 201)
      throw new Error(
        `ACCEPT_FAILED ${accepted.status} ${JSON.stringify(accepted.body)}`,
      );

    for (const token of [borrowerToken, lenderToken]) {
      const handover = await fx
        .http()
        .post(`/api/swaps/${swapId}/handover`)
        .set('Authorization', `Bearer ${token}`)
        .send({ termsVersion: 1, expectedVersion: 2 });
      if (handover.status !== 201)
        throw new Error(
          `HANDOVER_FAILED ${handover.status} ${JSON.stringify(handover.body)}`,
        );
    }

    for (const token of [borrowerToken, lenderToken]) {
      const fulfillment = await fx
        .http()
        .post(`/api/swaps/${swapId}/fulfillment`)
        .set('Authorization', `Bearer ${token}`)
        .send({ termsVersion: 1, expectedVersion: 3 });
      if (fulfillment.status !== 201)
        throw new Error(
          `FULFILLMENT_FAILED ${fulfillment.status} ${JSON.stringify(fulfillment.body)}`,
        );
    }

    return swapId;
  }

  describe('validation and legacy refusal', () => {
    it('rejects missing rating (400)', async () => {
      const response = await fx
        .http()
        .post('/api/ratings')
        .auth(requesterToken, { type: 'bearer' })
        .send({});
      requireStatus(response, 400);
    });

    it('rejects missing swapId (400)', async () => {
      const response = await fx
        .http()
        .post('/api/ratings')
        .auth(requesterToken, { type: 'bearer' })
        .send({ rating: 5 });
      requireStatus(response, 400);
    });

    it.each([0, 6, 4.5])(
      'rejects out-of-range rating %p (400)',
      async (rating) => {
        const postId = await fx.createPost(fx.requester.id);
        const swapId = await completeLoanExchange(
          postId,
          requesterToken,
          helperToken,
        );
        const response = await fx
          .http()
          .post('/api/ratings')
          .auth(requesterToken, { type: 'bearer' })
          .send({ swapId, rating });
        requireStatus(response, 400);
      },
    );

    it('refuses legacy targetUserId (404)', async () => {
      const postId = await fx.createPost(fx.requester.id);
      const swapId = await completeLoanExchange(
        postId,
        requesterToken,
        helperToken,
      );
      const response = await fx
        .http()
        .post('/api/ratings')
        .auth(requesterToken, { type: 'bearer' })
        .send({ swapId, rating: 5, targetUserId: fx.helper.id });
      requireStatus(response, 404);
    });

    it('refuses legacy swapItemId (404)', async () => {
      const postId = await fx.createPost(fx.requester.id);
      const swapId = await completeLoanExchange(
        postId,
        requesterToken,
        helperToken,
      );
      const response = await fx
        .http()
        .post('/api/ratings')
        .auth(requesterToken, { type: 'bearer' })
        .send({ swapId, rating: 5, swapItemId: swapId });
      requireStatus(response, 404);
    });

    it('refuses legacy authorId (404)', async () => {
      const postId = await fx.createPost(fx.requester.id);
      const swapId = await completeLoanExchange(
        postId,
        requesterToken,
        helperToken,
      );
      const response = await fx
        .http()
        .post('/api/ratings')
        .auth(requesterToken, { type: 'bearer' })
        .send({ swapId, rating: 5, authorId: fx.requester.id });
      requireStatus(response, 404);
    });
  });

  describe('authorization and provenance', () => {
    it('refuses unrelated user (403)', async () => {
      const postId = await fx.createPost(fx.requester.id);
      const swapId = await completeLoanExchange(
        postId,
        requesterToken,
        helperToken,
      );
      const response = await fx
        .http()
        .post('/api/ratings')
        .auth(outsiderToken, { type: 'bearer' })
        .send({ swapId, rating: 5 });
      requireStatus(response, 403);
    });

    it('rejects non-completed swaps (409)', async () => {
      const postId = await fx.createPost(fx.requester.id);
      // PENDING: just applied, not accepted
      const applied = await fx
        .http()
        .post('/api/swaps')
        .auth(helperToken, { type: 'bearer' })
        .send({ postId });
      requireStatus(applied, 201);
      const pendingSwapId = payload(applied).id as string;
      let response = await fx
        .http()
        .post('/api/ratings')
        .auth(requesterToken, { type: 'bearer' })
        .send({ swapId: pendingSwapId, rating: 5 });
      requireStatus(response, 409);

      // ACCEPTED: terms proposed and accepted
      const now = Date.now();
      await fx
        .http()
        .post(`/api/swaps/${pendingSwapId}/terms`)
        .auth(helperToken, { type: 'bearer' })
        .send({
          assistanceKind: 'LOAN',
          returnRequired: true,
          conditions: 'c',
          plannedStartAt: new Date(now + 3_600_000).toISOString(),
          dueAt: new Date(now + 7_200_000).toISOString(),
        });
      await fx
        .http()
        .post(`/api/swaps/${pendingSwapId}/accept`)
        .auth(requesterToken, { type: 'bearer' })
        .send({ termsVersion: 1, expectedVersion: 1 });
      response = await fx
        .http()
        .post('/api/ratings')
        .auth(requesterToken, { type: 'bearer' })
        .send({ swapId: pendingSwapId, rating: 5 });
      requireStatus(response, 409);
    });

    it('rejects legacy COMPLETED without bilateral fulfillment proof (409/404)', async () => {
      // PILOT cannot even hold an unproven COMPLETED row (the W02 contract
      // forbids it), so the only truthful shape is imported legacy history:
      // a QUARANTINED request and a QUARANTINED COMPLETED exchange with no
      // verified completion provenance. Such history is never rateable.
      const legacyPost = await owned.prisma.post.create({
        data: {
          title: 'W09 legacy completed request',
          description: 'Imported legacy request; no live participant data.',
          category: 'W09_LEGACY',
          type: 'REQUEST',
          location: 'W09 legacy location',
          userId: fx.requester.id,
          recordContract: RecordContract.QUARANTINED,
          availability: 'FULFILLED',
          version: 1,
          isAnonymous: false,
        },
      });
      const swap = await owned.prisma.swapItem.create({
        data: {
          title: 'W09 legacy completed',
          postId: legacyPost.id,
          borrowerId: fx.requester.id,
          lenderId: fx.helper.id,
          recordContract: RecordContract.QUARANTINED,
          status: SwapStatus.COMPLETED,
          version: 1,
        },
      });
      const response = await fx
        .http()
        .post('/api/ratings')
        .auth(requesterToken, { type: 'bearer' })
        .send({ swapId: swap.id, rating: 5 });
      requireStatus(response, [409, 404]);
    });
  });

  describe('verified bilateral completed exchange', () => {
    it('lets requester and helper each rate the derived counterpart once', async () => {
      const postId = await fx.createPost(fx.requester.id);
      const swapId = await completeLoanExchange(
        postId,
        requesterToken,
        helperToken,
      );

      const fromRequester = await fx
        .http()
        .post('/api/ratings')
        .auth(requesterToken, { type: 'bearer' })
        .send({ swapId, rating: 5, comment: 'Great helper.' });
      requireStatus(fromRequester, 201);

      const fromHelper = await fx
        .http()
        .post('/api/ratings')
        .auth(helperToken, { type: 'bearer' })
        .send({ swapId, rating: 4, comment: 'Good requester.' });
      requireStatus(fromHelper, 201);
    });

    it('rejects duplicate sequential submit (409)', async () => {
      const postId = await fx.createPost(fx.requester.id);
      const swapId = await completeLoanExchange(
        postId,
        requesterToken,
        helperToken,
      );
      await fx
        .http()
        .post('/api/ratings')
        .auth(requesterToken, { type: 'bearer' })
        .send({ swapId, rating: 5 });
      const duplicate = await fx
        .http()
        .post('/api/ratings')
        .auth(requesterToken, { type: 'bearer' })
        .send({ swapId, rating: 3 });
      requireStatus(duplicate, 409);
    });

    it('concurrent duplicate submits produce exactly one 201 and no 500', async () => {
      const postId = await fx.createPost(fx.requester.id);
      const swapId = await completeLoanExchange(
        postId,
        requesterToken,
        helperToken,
      );

      const results = await Promise.all([
        fx
          .http()
          .post('/api/ratings')
          .auth(requesterToken, { type: 'bearer' })
          .send({ swapId, rating: 5 }),
        fx
          .http()
          .post('/api/ratings')
          .auth(requesterToken, { type: 'bearer' })
          .send({ swapId, rating: 3 }),
        fx
          .http()
          .post('/api/ratings')
          .auth(requesterToken, { type: 'bearer' })
          .send({ swapId, rating: 4 }),
      ]);

      const codes = results.map((r) => r.status);
      requireCondition(
        codes.filter((c) => c === 201).length === 1,
        'W09_CONCURRENCY_ONE_201',
      );
      requireCondition(
        codes.filter((c) => c === 500).length === 0,
        'W09_NO_500',
      );
      for (const r of results) {
        requireCondition(
          r.status === 201 || r.status === 409,
          'W09_CONCURRENCY_201_OR_409',
        );
      }
    });

    it('supports donation/service exchange ratings', async () => {
      const postId = await fx.createPost(fx.requester.id);
      const swapId = await completeServiceExchange(
        postId,
        requesterToken,
        helperToken,
      );
      const fromRequester = await fx
        .http()
        .post('/api/ratings')
        .auth(requesterToken, { type: 'bearer' })
        .send({ swapId, rating: 5 });
      requireStatus(fromRequester, 201);
      const fromHelper = await fx
        .http()
        .post('/api/ratings')
        .auth(helperToken, { type: 'bearer' })
        .send({ swapId, rating: 4 });
      requireStatus(fromHelper, 201);
    });
  });

  describe('real reputation', () => {
    it('zero activity yields null mean and zero counts', async () => {
      const authorizer = await makePilotAuthorizer(
        owned.prisma,
        fx.neighborhoodId,
      );
      const fresh = await makeAdmittedActor(
        owned.prisma,
        fx.neighborhoodId,
        'fresh',
        authorizer.id,
      );
      await fx.login({
        ...fresh,
        role: 'user',
        neighborhoodId: fx.neighborhoodId,
      });
      const rep = await fx
        .http()
        .get(`/api/ratings/users/${fresh.id}/reputation`)
        .auth(requesterToken, { type: 'bearer' });
      requireStatus(rep, 200);
      const body = payload(rep);
      requireCondition(body.ratingAverage === null, 'W09_NULL_AVERAGE');
      requireCondition(body.ratingCount === 0, 'W09_ZERO_RATING_COUNT');
      requireCondition(body.completedHelpCount === 0, 'W09_ZERO_HELP_COUNT');
      requireCondition(body.phoneVerified === true, 'W09_PHONE_VERIFIED');
      // No synthetic trustPoints / helpsGiven leakage.
      requireCondition(!('trustPoints' in body), 'W09_NO_TRUST_POINTS');
      requireCondition(!('helpsGiven' in body), 'W09_NO_HELPS_GIVEN');
    });

    it('reflects exact ratings and completed-help counts after verified completions', async () => {
      // Fresh actors to avoid cross-test reputation accumulation.
      const authorizer = await makePilotAuthorizer(
        owned.prisma,
        fx.neighborhoodId,
      );
      const borrower = await makeAdmittedActor(
        owned.prisma,
        fx.neighborhoodId,
        'rep-borrower',
        authorizer.id,
      );
      const lender = await makeAdmittedActor(
        owned.prisma,
        fx.neighborhoodId,
        'rep-lender',
        authorizer.id,
      );
      const borrowerToken = await fx.login({
        ...borrower,
        role: 'user',
        neighborhoodId: fx.neighborhoodId,
      });
      const lenderToken = await fx.login({
        ...lender,
        role: 'user',
        neighborhoodId: fx.neighborhoodId,
      });

      const postId = await fx.createPost(borrower.id);
      const swapId = await completeLoanExchange(
        postId,
        borrowerToken,
        lenderToken,
      );

      // lender rates borrower 5; borrower rates lender 4
      await fx
        .http()
        .post('/api/ratings')
        .auth(lenderToken, { type: 'bearer' })
        .send({ swapId, rating: 5 });
      await fx
        .http()
        .post('/api/ratings')
        .auth(borrowerToken, { type: 'bearer' })
        .send({ swapId, rating: 4 });

      // lender's reputation: received rating 4, completedHelpCount 1 (as lender)
      const lenderRep = await fx
        .http()
        .get(`/api/ratings/users/${lender.id}/reputation`)
        .auth(borrowerToken, { type: 'bearer' });
      requireStatus(lenderRep, 200);
      const lb = payload(lenderRep);
      requireCondition(lb.ratingAverage === 4, 'W09_LENDER_AVG');
      requireCondition(lb.ratingCount === 1, 'W09_LENDER_COUNT');
      requireCondition(lb.completedHelpCount === 1, 'W09_LENDER_HELP_COUNT');

      // borrower's reputation: received rating 5, completedHelpCount 0 (not lender)
      const borrowerRep = await fx
        .http()
        .get(`/api/ratings/users/${borrower.id}/reputation`)
        .auth(lenderToken, { type: 'bearer' });
      requireStatus(borrowerRep, 200);
      const bb = payload(borrowerRep);
      requireCondition(bb.ratingAverage === 5, 'W09_BORROWER_AVG');
      requireCondition(bb.ratingCount === 1, 'W09_BORROWER_COUNT');
      requireCondition(bb.completedHelpCount === 0, 'W09_BORROWER_HELP_COUNT');

      // cancelled exchange adds 0
      const cancelPost = await fx.createPost(borrower.id);
      const applied = await fx
        .http()
        .post('/api/swaps')
        .set('Authorization', `Bearer ${lenderToken}`)
        .send({ postId: cancelPost });
      requireStatus(applied, 201);
      const cancelledSwapId = payload(applied).id as string;
      const withdrawn = await fx
        .http()
        .post(`/api/swaps/${cancelledSwapId}/withdraw`)
        .set('Authorization', `Bearer ${lenderToken}`)
        .send({ expectedVersion: 1, reason: 'W09 test withdraw' });
      requireStatus(withdrawn, 201);
      const afterCancel = await fx
        .http()
        .get(`/api/ratings/users/${lender.id}/reputation`)
        .set('Authorization', `Bearer ${borrowerToken}`);
      requireStatus(afterCancel, 200);
      requireCondition(
        payload(afterCancel).completedHelpCount === 1,
        'W09_CANCELLED_NO_HELP',
      );
    });

    it('exposes real metrics on /api/auth/me and /api/users/me without trustPoints/helpsGiven', async () => {
      const postId = await fx.createPost(fx.requester.id);
      const swapId = await completeLoanExchange(
        postId,
        requesterToken,
        helperToken,
      );
      await fx
        .http()
        .post('/api/ratings')
        .auth(helperToken, { type: 'bearer' })
        .send({ swapId, rating: 5 });

      const me = await fx
        .http()
        .get('/api/auth/me')
        .auth(requesterToken, { type: 'bearer' });
      requireStatus(me, 200);
      const meBody = payload(me);
      requireCondition(
        typeof meBody.ratingCount === 'number',
        'W09_ME_RATING_COUNT',
      );
      requireCondition(!('trustPoints' in meBody), 'W09_ME_NO_TRUST');
      requireCondition(!('helpsGiven' in meBody), 'W09_ME_NO_HELPS');
    });
  });

  describe('privacy and anonymity', () => {
    it('returns eligible verified non-anonymous ratings with no forbidden keys', async () => {
      const postId = await fx.createPost(fx.requester.id);
      const swapId = await completeLoanExchange(
        postId,
        requesterToken,
        helperToken,
      );
      await fx
        .http()
        .post('/api/ratings')
        .auth(helperToken, { type: 'bearer' })
        .send({ swapId, rating: 5, comment: 'Nice.' });

      const list = await fx
        .http()
        .get('/api/ratings')
        .auth(outsiderToken, { type: 'bearer' });
      requireStatus(list, 200);
      assertNoPrivateData(list.body, {
        forbiddenKeys: [
          'passwordHash',
          'phone',
          'authorId',
          'targetUserId',
          'swapItemId',
        ],
      });
    });

    it('suppresses ratings linked to anonymous requests', async () => {
      const postId = await fx.createPost(fx.requester.id);
      const swapId = await completeLoanExchange(
        postId,
        requesterToken,
        helperToken,
      );
      await fx
        .http()
        .post('/api/ratings')
        .auth(helperToken, { type: 'bearer' })
        .send({ swapId, rating: 5 });

      // Make the post anonymous after the rating exists.
      await owned.prisma.post.update({
        where: { id: postId },
        data: {
          isAnonymous: true,
          anonymousCategoryCode: 'ANON_CAT',
          anonymousNeedCode: 'ANON_NEED',
          anonymousQuantity: 1,
          title: '',
          description: '',
          location: '',
          image: null,
          tags: [],
          lat: null,
          lng: null,
          version: { increment: 1 },
        },
      });

      const list = await fx
        .http()
        .get('/api/ratings')
        .auth(outsiderToken, { type: 'bearer' });
      requireStatus(list, 200);
      const bodies = payload(list) as unknown as { id?: string }[];
      requireCondition(
        !bodies.some((b) => b.id === swapId),
        'W09_ANON_SUPPRESSED',
      );
    });
  });
});
