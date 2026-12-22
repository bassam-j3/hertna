import { randomUUID } from 'node:crypto';
import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import {
  makeAdmittedActor,
  makePilotAuthorizer,
  makeW06Fixture,
  type W06Actor,
  type W06Fixture,
} from './helpers/w06-fixtures';

type Body = Record<string, unknown>;

function payload(response: { body: unknown }): Body {
  return response.body as Body;
}

/**
 * W14 Stage 1: a request created by an admitted PILOT user through the public
 * API (not a DB fixture) must be able to complete the whole exchange and earn
 * a rating.
 */
describe('W14 API-created request through a full exchange', () => {
  let owned: OwnedApp;
  let fx: W06Fixture;
  let requester: W06Actor;
  let helper: W06Actor;
  let displaced: W06Actor;

  beforeAll(async () => {
    owned = await createOwnedApp();
    fx = await makeW06Fixture(owned.prisma, owned.app.getHttpServer());
    const authorizer = await makePilotAuthorizer(
      owned.prisma,
      fx.neighborhoodId,
    );
    [requester, helper, displaced] = await Promise.all(
      ['w14-requester', 'w14-helper', 'w14-displaced'].map((label) =>
        makeAdmittedActor(
          owned.prisma,
          fx.neighborhoodId,
          label,
          authorizer.id,
        ),
      ),
    );
    await Promise.all([requester, helper, displaced].map((a) => fx.login(a)));
  });
  afterAll(async () => {
    await owned?.close();
  });

  const bearer = async (actor: W06Actor) => ({
    Authorization: `Bearer ${await fx.login(actor)}`,
  });
  const browseIds = async (actor: W06Actor): Promise<string[]> => {
    const response = await fx
      .http()
      .get('/api/posts?limit=50')
      .set(await bearer(actor));
    expect(response.status).toBe(200);
    return (response.body as Body[]).map((row) => row.id as string);
  };
  const createRequest = async (title: string): Promise<string> => {
    const response = await fx
      .http()
      .post('/api/posts')
      .set(await bearer(requester))
      .send({ title, category: 'tools', description: 'W14 synthetic' });
    expect(response.status).toBe(201);
    return payload(response).id as string;
  };

  it('persists API-created requests under the PILOT contract in the author neighborhood', async () => {
    const postId = await createRequest('W14 contract');
    const row = await owned.prisma.post.findUniqueOrThrow({
      where: { id: postId },
      select: {
        recordContract: true,
        availability: true,
        version: true,
        neighborhoodId: true,
      },
    });
    expect(row).toEqual({
      recordContract: 'PILOT',
      availability: 'OPEN',
      version: 1,
      neighborhoodId: fx.neighborhoodId,
    });
  });

  it('runs create -> apply -> terms -> accept -> handover -> fulfillment -> rate over HTTP only', async () => {
    const postId = await createRequest('W14 full exchange');
    expect(await browseIds(helper)).toContain(postId);

    const applied = await fx
      .http()
      .post('/api/swaps')
      .set(await bearer(helper))
      .send({ postId });
    expect(applied.status).toBe(201);
    const swapId = payload(applied).id as string;
    expect(payload(applied)).not.toHaveProperty('postId');

    const proposed = await fx
      .http()
      .post(`/api/swaps/${swapId}/terms`)
      .set(await bearer(helper))
      .send({
        assistanceKind: 'DONATION',
        returnRequired: false,
        conditions: 'W14 synthetic terms',
      });
    expect(proposed.status).toBe(201);

    // The requester (owner) sees the request ID; the helper does not.
    const requesterView = await fx
      .http()
      .get(`/api/swaps/${swapId}`)
      .set(await bearer(requester));
    expect(requesterView.status).toBe(200);
    expect(payload(requesterView).postId).toBe(postId);
    const helperView = await fx
      .http()
      .get(`/api/swaps/${swapId}`)
      .set(await bearer(helper));
    expect(helperView.status).toBe(200);
    expect(payload(helperView)).not.toHaveProperty('postId');
    expect(JSON.stringify(helperView.body)).not.toContain(postId);

    const accepted = await fx
      .http()
      .post(`/api/swaps/${swapId}/accept`)
      .set(await bearer(requester))
      .send({ termsVersion: 1, expectedVersion: 1 });
    expect(accepted.status).toBe(201);
    expect(payload(accepted).status).toBe('ACCEPTED');

    // Matched requests leave the default feed for everyone, the owner
    // included; the owner finds them under scope=mine.
    expect(await browseIds(helper)).not.toContain(postId);
    expect(await browseIds(requester)).not.toContain(postId);
    const mine = await fx
      .http()
      .get('/api/posts?scope=mine&limit=50')
      .set(await bearer(requester));
    expect(mine.status).toBe(200);
    const mineRow = (mine.body as Body[]).find((row) => row.id === postId);
    expect(mineRow?.availability).toBe('MATCHED');
    expect(mineRow?.viewerIsOwner).toBe(true);

    // A matched request is no longer owner-editable or deletable.
    const edit = await fx
      .http()
      .patch(`/api/posts/${postId}`)
      .set(await bearer(requester))
      .send({ title: 'W14 edited after match' });
    expect(edit.status).toBe(409);
    const removal = await fx
      .http()
      .delete(`/api/posts/${postId}`)
      .set(await bearer(requester));
    expect(removal.status).toBe(409);

    for (const [phase, expected] of [
      ['handover', 2],
      ['fulfillment', 3],
    ] as const) {
      for (const actor of [helper, requester]) {
        const response = await fx
          .http()
          .post(`/api/swaps/${swapId}/${phase}`)
          .set(await bearer(actor))
          .send({ termsVersion: 1, expectedVersion: expected });
        expect(response.status).toBe(201);
      }
    }

    const done = await fx
      .http()
      .get(`/api/swaps/${swapId}`)
      .set(await bearer(requester));
    expect(payload(done).status).toBe('COMPLETED');
    const post = await owned.prisma.post.findUniqueOrThrow({
      where: { id: postId },
      select: { availability: true },
    });
    expect(post.availability).toBe('FULFILLED');

    const rating = await fx
      .http()
      .post('/api/ratings')
      .set(await bearer(requester))
      .send({ swapId, rating: 5 });
    expect(rating.status).toBe(201);
  });

  it('lets the owner edit and archive (delete) a PILOT request while it is OPEN', async () => {
    const postId = await createRequest('W14 editable');
    const edit = await fx
      .http()
      .patch(`/api/posts/${postId}`)
      .set(await bearer(requester))
      .send({ title: 'W14 edited while open' });
    expect(edit.status).toBe(200);
    expect(payload(edit).title).toBe('W14 edited while open');
    const row = await owned.prisma.post.findUniqueOrThrow({
      where: { id: postId },
      select: { version: true, recordContract: true },
    });
    expect(row).toEqual({ version: 2, recordContract: 'PILOT' });

    const removal = await fx
      .http()
      .delete(`/api/posts/${postId}`)
      .set(await bearer(requester));
    expect(removal.status).toBe(200);
    const archived = await owned.prisma.post.findUniqueOrThrow({
      where: { id: postId },
      select: { availability: true, version: true, archivedAt: true },
    });
    expect(archived.availability).toBe('ARCHIVED');
    expect(archived.version).toBe(3);
    expect(archived.archivedAt).not.toBeNull();
    expect(await browseIds(requester)).not.toContain(postId);
  });

  it('refuses to archive while an application is still pending', async () => {
    const postId = await createRequest('W14 pending archive');
    const applied = await fx
      .http()
      .post('/api/swaps')
      .set(await bearer(helper))
      .send({ postId });
    expect(applied.status).toBe(201);
    const removal = await fx
      .http()
      .delete(`/api/posts/${postId}`)
      .set(await bearer(requester));
    expect(removal.status).toBe(409);
  });

  it('refuses a PILOT request when the author neighborhood is not pilot-enabled', async () => {
    const disabled = await owned.prisma.neighborhood.create({
      data: {
        city: 'W14 synthetic city',
        name: 'W14 disabled neighborhood',
        slug: `w14-disabled-${randomUUID()}`,
        pilotEnabled: false,
      },
      select: { id: true },
    });
    await owned.prisma.user.update({
      where: { id: displaced.id },
      data: { neighborhoodId: disabled.id },
      select: { id: true },
    });
    const response = await fx
      .http()
      .post('/api/posts')
      .set(await bearer(displaced))
      .send({ title: 'W14 nowhere', category: 'tools' });
    expect(response.status).toBe(400);
    const count = await owned.prisma.post.count({
      where: { title: 'W14 nowhere' },
    });
    expect(count).toBe(0);
  });
});
