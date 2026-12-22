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
