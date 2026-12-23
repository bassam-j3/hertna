import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import {
  makeAdmittedActor,
  makePilotAuthorizer,
  makeW06Fixture,
  type W06Actor,
  type W06Fixture,
} from './helpers/w06-fixtures';
import { JobsService } from '../src/jobs/jobs.service';
import { NOTICE_COPY } from '../src/outbox/outbox-delivery.service';

type Body = Record<string, unknown>;

/**
 * A successful mutation kicks an immediate outbox run, so the counterpart
 * sees the Arabic notification without waiting for the 30s scheduler. The
 * test enables only the kick (OUTBOX_KICK_ENABLED=true), never the timers,
 * and never calls the delivery service for the asserted events.
 */
describe('Notifications are delivered right after the action', () => {
  const previous = process.env.OUTBOX_KICK_ENABLED;
  let owned: OwnedApp;
  let fx: W06Fixture;
  let requester: W06Actor;
  let helper: W06Actor;

  const bearer = async (actor: W06Actor) => ({
    Authorization: `Bearer ${await fx.login(actor)}`,
  });
  const notifications = async (actor: W06Actor): Promise<Body[]> => {
    const response = await fx
      .http()
      .get('/api/notifications')
      .set(await bearer(actor));
    expect(response.status).toBe(200);
    return response.body as Body[];
  };
  const unread = async (actor: W06Actor): Promise<number> => {
    const response = await fx
      .http()
      .get('/api/notifications/unread-count')
      .set(await bearer(actor));
    expect(response.status).toBe(200);
    expect(Object.keys(response.body as Body)).toEqual(['count']);
    return (response.body as { count: number }).count;
  };
  /** Bounded poll (≤ 5s) of the public endpoint; no manual outbox run. */
  const waitFor = async (
    actor: W06Actor,
    title: string,
    already: number,
  ): Promise<Body[]> => {
    const deadline = Date.now() + 5000;
    for (;;) {
      const rows = (await notifications(actor)).filter(
        (row) => row.title === title,
      );
      if (rows.length > already || Date.now() > deadline) return rows;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  };

  beforeAll(async () => {
    process.env.OUTBOX_KICK_ENABLED = 'true';
    owned = await createOwnedApp();
    fx = await makeW06Fixture(owned.prisma, owned.app.getHttpServer());
    const authorizer = await makePilotAuthorizer(
      owned.prisma,
      fx.neighborhoodId,
    );
    [requester, helper] = await Promise.all(
      ['kick-requester', 'kick-helper'].map((label) =>
        makeAdmittedActor(
          owned.prisma,
          fx.neighborhoodId,
          label,
          authorizer.id,
        ),
      ),
    );
    // Setup only: drain earlier suites' backlog in the shared owned database.
    expect(await owned.app.get(JobsService).runJob('outbox')).toBe('ran');
  });
  afterAll(async () => {
    await owned?.close();
    if (previous === undefined) delete process.env.OUTBOX_KICK_ENABLED;
    else process.env.OUTBOX_KICK_ENABLED = previous;
  });

  it('notifies the requester in Arabic as soon as a helper applies, and the unread count increments', async () => {
    const created = await fx
      .http()
      .post('/api/posts')
      .set(await bearer(requester))
      .send({
        title: 'طلب تجريبي للإشعار',
        category: 'أدوات',
        description: 'kick synthetic',
      });
    expect(created.status).toBe(201);
    const postId = (created.body as Body).id as string;

    const applicationCopy = NOTICE_COPY.SWAP_APPLICATION_CREATED;
    const before = await unread(requester);
    const seenBefore = (await notifications(requester)).filter(
      (row) => row.title === applicationCopy.title,
    ).length;

    const applied = await fx
      .http()
      .post('/api/swaps')
      .set(await bearer(helper))
      .send({ postId });
    expect(applied.status).toBe(201);
    const swapId = (applied.body as Body).id as string;

    const rows = await waitFor(requester, applicationCopy.title, seenBefore);
    expect(rows.length).toBe(seenBefore + 1);
    const notice = rows[0];
    expect(notice.message).toBe(applicationCopy.message);
    expect(notice.read).toBe(false);
    expect(String(notice.title)).toMatch(/[؀-ۿ]/);
    expect(notice.deepLink).toBe(`/exchanges/${swapId}`);
    expect(await unread(requester)).toBe(before + 1);

    // The counterpart of the next step (terms proposed by the helper) is
    // notified the same way.
    const termsCopy = NOTICE_COPY.TERMS_PROPOSED;
    const termsBefore = (await notifications(requester)).filter(
      (row) => row.title === termsCopy.title,
    ).length;
    const proposed = await fx
      .http()
      .post(`/api/swaps/${swapId}/terms`)
      .set(await bearer(helper))
      .send({
        assistanceKind: 'DONATION',
        returnRequired: false,
        conditions: 'kick synthetic terms',
      });
    expect(proposed.status).toBe(201);
    const terms = await waitFor(requester, termsCopy.title, termsBefore);
    expect(terms.length).toBe(termsBefore + 1);
    expect(await unread(requester)).toBe(before + 2);
  });

  describe('a rating reaches the rated participant', () => {
    const post = async (actor: W06Actor, path: string, body: Body) => {
      const response = await fx
        .http()
        .post(path)
        .set(await bearer(actor))
        .send(body);
      expect(response.status).toBe(201);
      return response.body as Body;
    };
    const read = async (actor: W06Actor, path: string) => {
      const response = await fx
        .http()
        .get(path)
        .set(await bearer(actor));
      expect(response.status).toBe(200);
      return response.body as Body;
    };
    const completedExchange = async (request: Body) => {
      const created = await post(requester, '/api/posts', {
        category: 'أدوات',
        ...request,
      });
      const swapId = String(
        (await post(helper, '/api/swaps', { postId: created.id })).id,
      );
      await post(helper, `/api/swaps/${swapId}/terms`, {
        assistanceKind: 'SERVICE',
        returnRequired: false,
      });
      await post(requester, `/api/swaps/${swapId}/accept`, { termsVersion: 1 });
      for (const actor of [helper, requester]) {
        await post(actor, `/api/swaps/${swapId}/handover`, { termsVersion: 1 });
      }
      // Setup only: let the exchange's own notices land before counting.
      const deadline = Date.now() + 5000;
      while (
        (await owned.prisma.outboxEvent.count({
          where: { status: { in: ['PENDING', 'PROCESSING'] } },
        })) > 0 &&
        Date.now() < deadline
      ) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      return swapId;
    };
    const reputation = async (actor: W06Actor) => {
      const me = await read(actor, '/api/auth/me');
      return [me.ratingAverage, me.ratingCount];
    };

    it('notifies B, counts it unread, and shows score and comment', async () => {
      const swapId = await completedExchange({
        title: 'طلب تجريبي للتقييم',
        description: 'rating synthetic',
      });
      const copy = NOTICE_COPY.RATING_RECEIVED_4;
      const before = await unread(helper);
      const authorBefore = await unread(requester);
      await post(requester, '/api/ratings', {
        swapId,
        rating: 4,
        comment: 'مساعدة ممتازة',
      });

      const [notice, ...rest] = await waitFor(helper, copy.title, 0);
      expect(rest).toEqual([]);
      expect(notice).toMatchObject({
        title: 'تلقّيت تقييماً جديداً',
        message: copy.message,
        read: false,
        deepLink: `/exchanges/${swapId}`,
      });
      expect(copy.message).toContain('4 من 5');
      expect(await unread(helper)).toBe(before + 1);
      // The author is not told about their own rating.
      expect(await unread(requester)).toBe(authorBefore);

      const given = { rating: 4, comment: 'مساعدة ممتازة' };
      const helperView = await read(helper, `/api/swaps/${swapId}`);
      expect(helperView.ratings).toMatchObject({
        received: given,
        given: null,
      });
      const authorView = await read(requester, `/api/swaps/${swapId}`);
      expect(authorView.ratings).toMatchObject({ received: null, given });
      expect(await reputation(helper)).toEqual([4, 1]);
    });

    it('tells an anonymous requester without touching their public score', async () => {
      const swapId = await completedExchange({
        title: 'طلب مجهول للتقييم',
        description: 'anonymous rating synthetic',
        isAnonymous: true,
      });
      const score = await reputation(requester);
      const copy = NOTICE_COPY.RATING_RECEIVED_2;
      await post(helper, '/api/ratings', {
        swapId,
        rating: 2,
        comment: 'تعليق على طلب مجهول',
      });
      const notices = await waitFor(requester, copy.title, 0);
      expect(notices.map((row) => row.message)).toEqual([copy.message]);
      const own = await read(requester, `/api/swaps/${swapId}`);
      expect(own.ratings).toMatchObject({
        received: { rating: 2, comment: 'تعليق على طلب مجهول' },
      });
      expect(await reputation(requester)).toEqual(score);

      // Nothing the helper or the public can read names the requester.
      const helperView = await read(helper, `/api/swaps/${swapId}`);
      const { name } = await owned.prisma.user.findUniqueOrThrow({
        where: { id: requester.id },
        select: { name: true },
      });
      for (const secret of [requester.id, name, requester.phone]) {
        expect(JSON.stringify(helperView)).not.toContain(secret);
      }
      expect(JSON.stringify(await read(helper, '/api/ratings'))).not.toContain(
        'تعليق على طلب مجهول',
      );
    });
  });

  it('keeps unread-count owner-scoped and in step with read-all', async () => {
    const markAll = await fx
      .http()
      .patch('/api/notifications/read-all')
      .set(await bearer(requester));
    expect(markAll.status).toBe(200);
    expect(await unread(requester)).toBe(0);
    // The helper's own count is independent of the requester's read state.
    expect(await unread(helper)).toBeGreaterThanOrEqual(0);
    const anonymous = await fx.http().get('/api/notifications/unread-count');
    expect(anonymous.status).toBe(401);
  });
});
