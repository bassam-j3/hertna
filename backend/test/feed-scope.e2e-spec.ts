import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import {
  makeAdmittedActor,
  makePilotAuthorizer,
  makeW06Fixture,
  type W06Actor,
  type W06Fixture,
} from './helpers/w06-fixtures';

type Body = Record<string, unknown>;

/**
 * The default request feed is identical for every viewer: only requests that
 * can still take applications. A viewer's own matched/closed requests live
 * under `scope=mine`, never in the shared feed.
 */
describe('Request feed is viewer-independent; own requests under scope=mine', () => {
  let owned: OwnedApp;
  let fx: W06Fixture;
  let owner: W06Actor;
  let helper: W06Actor;
  let neighbour: W06Actor;
  let openId: string;
  let matchedId: string;
  let closedId: string;

  const bearer = async (actor: W06Actor) => ({
    Authorization: `Bearer ${await fx.login(actor)}`,
  });
  const list = async (actor: W06Actor, query: string): Promise<Body[]> => {
    const response = await fx
      .http()
      .get(`/api/posts?${query}`)
      .set(await bearer(actor));
    expect(response.status).toBe(200);
    return response.body as Body[];
  };
  const createRequest = async (title: string, category: string) => {
    const response = await fx
      .http()
      .post('/api/posts')
      .set(await bearer(owner))
      .send({ title, category, description: 'feed scope synthetic' });
    expect(response.status).toBe(201);
    return (response.body as Body).id as string;
  };
  const acceptedExchange = async (postId: string): Promise<string> => {
    const applied = await fx
      .http()
      .post('/api/swaps')
      .set(await bearer(helper))
      .send({ postId });
    expect(applied.status).toBe(201);
    const swapId = (applied.body as Body).id as string;
    const proposed = await fx
      .http()
      .post(`/api/swaps/${swapId}/terms`)
      .set(await bearer(helper))
      .send({
        assistanceKind: 'DONATION',
        returnRequired: false,
        conditions: 'feed scope terms',
      });
    expect(proposed.status).toBe(201);
    const accepted = await fx
      .http()
      .post(`/api/swaps/${swapId}/accept`)
      .set(await bearer(owner))
      .send({ termsVersion: 1, expectedVersion: 1 });
    expect(accepted.status).toBe(201);
    return swapId;
  };

  beforeAll(async () => {
    owned = await createOwnedApp();
    fx = await makeW06Fixture(owned.prisma, owned.app.getHttpServer());
    const authorizer = await makePilotAuthorizer(
      owned.prisma,
      fx.neighborhoodId,
    );
    [owner, helper, neighbour] = await Promise.all(
      ['feed-owner', 'feed-helper', 'feed-neighbour'].map((label) =>
        makeAdmittedActor(
          owned.prisma,
          fx.neighborhoodId,
          label,
          authorizer.id,
        ),
      ),
    );

    openId = await createRequest('Feed scope open', 'أدوات');
    matchedId = await createRequest('Feed scope matched', 'أدوات');
    closedId = await createRequest('Feed scope closed', 'أثاث');
    await acceptedExchange(matchedId);
    const cancelSwap = await acceptedExchange(closedId);
    const cancelled = await fx
      .http()
      .post(`/api/swaps/${cancelSwap}/cancel`)
      .set(await bearer(owner))
      .send({ reason: 'feed scope cancel' });
    expect(cancelled.status).toBe(201);
  });
  afterAll(async () => {
    await owned?.close();
  });

  it('gives two different users in the same neighborhood the same ordered feed', async () => {
    const helperFeed = await list(helper, 'limit=50');
    const neighbourFeed = await list(neighbour, 'limit=50');
    const ownerFeed = await list(owner, 'limit=50');
    const ids = (rows: Body[]) => rows.map((row) => row.id);
    expect(ids(helperFeed)).toEqual(ids(neighbourFeed));
    expect(ids(ownerFeed)).toEqual(ids(helperFeed));
    expect(ids(helperFeed)).toContain(openId);

    // Every feed row is browsable; only viewerIsOwner differs per viewer.
    for (const row of helperFeed) {
      expect([null, 'OPEN']).toContain(row.availability);
    }
    const ownRow = ownerFeed.find((row) => row.id === openId);
    const othersRow = helperFeed.find((row) => row.id === openId);
    expect(ownRow?.viewerIsOwner).toBe(true);
    expect(othersRow?.viewerIsOwner).toBe(false);
    expect(ownRow?.availability).toBe('OPEN');
  });

  it("keeps the owner's own matched and closed requests out of the default feed", async () => {
    for (const actor of [owner, helper, neighbour]) {
      const ids = (await list(actor, 'limit=50')).map((row) => row.id);
      expect(ids).not.toContain(matchedId);
      expect(ids).not.toContain(closedId);
    }
  });

  it('lists the caller own requests in every non-archived state under scope=mine', async () => {
    const rows = await owned.prisma.post.findMany({
      where: { id: { in: [openId, matchedId, closedId] } },
      select: { id: true, availability: true },
    });
    const stored = new Map(rows.map((row) => [row.id, row.availability]));
    expect(stored.get(matchedId)).toBe('MATCHED');
    expect(stored.get(closedId)).not.toBe('OPEN');

    const mine = await list(owner, 'scope=mine&limit=50');
    // Newest first.
    expect(mine.map((row) => row.id)).toEqual([closedId, matchedId, openId]);
    for (const row of mine) {
      expect(row.viewerIsOwner).toBe(true);
      expect(row.availability).toBe(stored.get(row.id as string));
    }

    // Category filters apply to scope=mine too.
    const furniture = await list(
      owner,
      `scope=mine&category=${encodeURIComponent('أثاث')}`,
    );
    expect(furniture.map((row) => row.id)).toEqual([closedId]);

    // Archived requests leave scope=mine.
    const extra = await createRequest('Feed scope archived', 'أدوات');
    const removal = await fx
      .http()
      .delete(`/api/posts/${extra}`)
      .set(await bearer(owner));
    expect(removal.status).toBe(200);
    const afterArchive = await list(owner, 'scope=mine&limit=50');
    expect(afterArchive.map((row) => row.id)).not.toContain(extra);
  });

  it("never shows another user's requests under scope=mine", async () => {
    for (const actor of [helper, neighbour]) {
      const mine = await list(actor, 'scope=mine&limit=50');
      const ids = mine.map((row) => row.id);
      for (const id of [openId, matchedId, closedId]) {
        expect(ids).not.toContain(id);
      }
      for (const row of mine) expect(row.viewerIsOwner).toBe(true);
      if (ids.length > 0) {
        const authors = await owned.prisma.post.findMany({
          where: { id: { in: ids as string[] } },
          select: { userId: true },
        });
        expect(authors.every((row) => row.userId === actor.id)).toBe(true);
      }
    }
  });

  it('refuses an unknown scope with POST_FILTER_UNAVAILABLE', async () => {
    for (const scope of ['all', 'MINE', 'others', '']) {
      const response = await fx
        .http()
        .get(`/api/posts?scope=${scope}`)
        .set(await bearer(helper));
      expect(response.status).toBe(400);
      expect((response.body as Body).code).toBe('POST_FILTER_UNAVAILABLE');
    }
  });
});
