import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import {
  makeW06Fixture,
  type W06Actor,
  type W06Fixture,
} from './helpers/w06-fixtures';

function payload(response: { body: unknown }): Record<string, unknown> {
  return response.body as Record<string, unknown>;
}

/**
 * The exact sequence the mobile exchange screen sends for 'مشاركة لقطة' /
 * 'مشاركة نقطة لقاء' / 'سحب الإذن' (publish snapshot -> grant that snapshot
 * -> owner reads own state, counterpart reads -> revoke), per scope, plus the
 * owner-side state endpoint the screen uses for the 'تمت المشاركة ✓' badge.
 */
describe('mobile disclosure flow: grant, view and revoke per scope', () => {
  let owned: OwnedApp;
  let fx: W06Fixture;
  beforeAll(async () => {
    owned = await createOwnedApp();
    fx = await makeW06Fixture(owned.prisma, owned.app.getHttpServer());
    await Promise.all([
      fx.login(fx.requester),
      fx.login(fx.helper),
      fx.login(fx.outsider),
    ]);
  });
  afterAll(async () => {
    await owned?.close();
  });

  const bearer = (actor: W06Actor) => `Bearer ${actor.token}`;
  const acceptedSwap = async (title: string) => {
    const postId = await fx.createPost(fx.requester.id, title);
    const application = await fx
      .http()
      .post('/api/swaps')
      .set('Authorization', bearer(fx.helper))
      .send({ postId });
    expect(application.status).toBe(201);
    const swapId = payload(application).id as string;
    expect(
      (
        await fx
          .http()
          .post(`/api/swaps/${swapId}/terms`)
          .set('Authorization', bearer(fx.helper))
          .send({
            assistanceKind: 'DONATION',
            returnRequired: false,
            conditions: 'mobile disclosure flow',
          })
      ).status,
    ).toBe(201);
    expect(
      (
        await fx
          .http()
          .post(`/api/swaps/${swapId}/accept`)
          .set('Authorization', bearer(fx.requester))
          .send({ termsVersion: 1, expectedVersion: 1 })
      ).status,
    ).toBe(201);
    return swapId;
  };
  const own = (swapId: string, actor: W06Actor) =>
    fx
      .http()
      .get(`/api/swaps/${swapId}/my-disclosures`)
      .set('Authorization', bearer(actor));
  const counterpart = (swapId: string, actor: W06Actor) =>
    fx
      .http()
      .get(`/api/swaps/${swapId}/counterpart-disclosures`)
      .set('Authorization', bearer(actor));

  const cases: Array<{
    scope: 'IDENTITY' | 'PHONE' | 'MEETING_POINT';
    body: Record<string, unknown>;
    expected: () => unknown;
  }> = [
    {
      scope: 'IDENTITY',
      body: {},
      expected: () => ({ name: 'W06 synthetic requester', avatar: null }),
    },
    {
      scope: 'PHONE',
      body: {},
      expected: () => ({ phone: fx.requester.phone }),
    },
    {
      scope: 'MEETING_POINT',
      body: { snapshot: 'مدخل البناء الرئيسي قرب البقالة' },
      expected: () => ({ meetingPoint: 'مدخل البناء الرئيسي قرب البقالة' }),
    },
  ];

  it.each(cases)('$scope: share -> visible both sides -> revoke', async (c) => {
    const swapId = await acceptedSwap(`mobile flow ${c.scope}`);

    // Nothing is shared implicitly by acceptance.
    const ownBefore = await own(swapId, fx.requester);
    expect(ownBefore.status).toBe(200);
    expect(ownBefore.headers['cache-control']).toContain('no-store');
    expect(payload(ownBefore)).toEqual({});
    expect(payload(await counterpart(swapId, fx.helper))).toEqual({});

    const published = await fx
      .http()
      .put(`/api/swaps/${swapId}/disclosures/${c.scope}`)
      .set('Authorization', bearer(fx.requester))
      .send(c.body);
    expect(published.status).toBe(200);
    const snapshotId = payload(published).id;
    expect(typeof snapshotId).toBe('string');
    expect(typeof payload(published).version).toBe('number');

    // Publishing alone is not consent.
    expect(payload(await counterpart(swapId, fx.helper))).toEqual({});
    expect(payload(await own(swapId, fx.requester))).toEqual({});

    const granted = await fx
      .http()
      .put(`/api/swaps/${swapId}/consents/${c.scope}`)
      .set('Authorization', bearer(fx.requester))
      .send({ snapshotId });
    expect(granted.status).toBe(200);

    const ownAfter = payload(await own(swapId, fx.requester));
    expect(Object.keys(ownAfter)).toEqual([c.scope]);
    expect(ownAfter[c.scope]).toMatchObject({ value: c.expected() });
    expect(payload(await counterpart(swapId, fx.helper))).toEqual({
      [c.scope]: c.expected(),
    });
    // Directional: the helper shared nothing back.
    expect(payload(await counterpart(swapId, fx.requester))).toEqual({});
    expect(payload(await own(swapId, fx.helper))).toEqual({});
    // Outsiders cannot read either side.
    expect((await own(swapId, fx.outsider)).status).toBe(403);

    const revoked = await fx
      .http()
      .delete(`/api/swaps/${swapId}/consents/${c.scope}`)
      .set('Authorization', bearer(fx.requester))
      .send({ reason: 'USER_REVOKED' });
    expect(revoked.status).toBe(200);
    expect(payload(await own(swapId, fx.requester))).toEqual({});
    expect(payload(await counterpart(swapId, fx.helper))).toEqual({});

    // Sharing again after a revoke works with a fresh snapshot.
    const again = await fx
      .http()
      .put(`/api/swaps/${swapId}/disclosures/${c.scope}`)
      .set('Authorization', bearer(fx.requester))
      .send(c.body);
    expect(again.status).toBe(200);
    expect(
      (
        await fx
          .http()
          .put(`/api/swaps/${swapId}/consents/${c.scope}`)
          .set('Authorization', bearer(fx.requester))
          .send({ snapshotId: payload(again).id })
      ).status,
    ).toBe(200);
    expect(payload(await counterpart(swapId, fx.helper))).toEqual({
      [c.scope]: c.expected(),
    });
  });
});
