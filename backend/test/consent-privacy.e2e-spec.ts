import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import {
  makeW06Fixture,
  type W06Actor,
  type W06Fixture,
} from './helpers/w06-fixtures';

function payload(response: { body: unknown }): Record<string, unknown> {
  return response.body as Record<string, unknown>;
}

describe('W06 directional consent and disclosure privacy', () => {
  let owned: OwnedApp;
  let fx: W06Fixture;
  beforeAll(async () => {
    owned = await createOwnedApp();
    fx = await makeW06Fixture(owned.prisma, owned.app.getHttpServer());
  });
  afterAll(async () => {
    await owned?.close();
  });

  const auth = async (actor: W06Actor) => ({
    Authorization: `Bearer ${await fx.login(actor)}`,
  });
  const acceptedSwap = async (title: string) => {
    const postId = await fx.createPost(fx.requester.id, title);
    const application = await fx
      .http()
      .post('/api/swaps')
      .set(await auth(fx.helper))
      .send({ postId });
    expect(application.status).toBe(201);
    const swapId = payload(application).id as string;
    const terms = await fx
      .http()
      .post(`/api/swaps/${swapId}/terms`)
      .set(await auth(fx.helper))
      .send({
        assistanceKind: 'DONATION',
        returnRequired: false,
        conditions: 'W06 consent terms',
      });
    expect(terms.status).toBe(201);
    const accepted = await fx
      .http()
      .post(`/api/swaps/${swapId}/accept`)
      .set(await auth(fx.requester))
      .send({ termsVersion: 1, expectedVersion: 1 });
    expect(accepted.status).toBe(201);
    return swapId;
  };
  const disclose = (
    swapId: string,
    actor: W06Actor,
    scope: string,
    body = {},
  ) =>
    fx
      .http()
      .put(`/api/swaps/${swapId}/disclosures/${scope}`)
      .set('Authorization', `Bearer ${actor.token}`)
      .send(body);
  const grant = (swapId: string, actor: W06Actor, scope: string, body = {}) =>
    fx
      .http()
      .put(`/api/swaps/${swapId}/consents/${scope}`)
      .set('Authorization', `Bearer ${actor.token}`)
      .send(body);
  const revoke = (
    swapId: string,
    actor: W06Actor,
    scope: string,
    reason: string,
  ) =>
    fx
      .http()
      .delete(`/api/swaps/${swapId}/consents/${scope}`)
      .set('Authorization', `Bearer ${actor.token}`)
      .send({ reason });
  const read = (swapId: string, actor: W06Actor) =>
    fx
      .http()
      .get(`/api/swaps/${swapId}/counterpart-disclosures`)
      .set('Authorization', `Bearer ${actor.token}`);

  beforeAll(async () => {
    await Promise.all([
      fx.login(fx.requester),
      fx.login(fx.helper),
      fx.login(fx.outsider),
    ]);
  });

  it('grants identity directionally, never infers it, marks no-store and revokes', async () => {
    const swapId = await acceptedSwap('W06 consent direction');
    const disclosure = await disclose(swapId, fx.requester, 'IDENTITY');
    expect(disclosure.status).toBe(200);
    expect(payload(disclosure)).toMatchObject({
      scope: 'IDENTITY',
      version: 1,
      dataVersion: 1,
    });
    const snapshotId = payload(disclosure).id as string;

    const before = await read(swapId, fx.helper);
    expect(before.status).toBe(200);
    expect(before.headers['cache-control']).toContain('no-store');
    expect(payload(before)).toEqual({});

    expect((await disclose(swapId, fx.helper, 'IDENTITY')).status).toBe(200);
    const helperGrant = await grant(swapId, fx.helper, 'IDENTITY');
    expect(helperGrant.status).toBe(200);
    expect(payload(await read(swapId, fx.helper))).toEqual({});
    expect(payload(await read(swapId, fx.requester))).toEqual({
      IDENTITY: { name: 'W06 synthetic helper', avatar: null },
    });

    const requesterGrant = await grant(swapId, fx.requester, 'IDENTITY');
    expect(requesterGrant.status).toBe(200);
    expect(payload(await read(swapId, fx.helper))).toEqual({
      IDENTITY: { name: 'W06 synthetic requester', avatar: null },
    });
    const active = await owned.prisma.consentGrant.findFirstOrThrow({
      where: {
        swapId,
        ownerId: fx.requester.id,
        recipientId: fx.helper.id,
        scope: 'IDENTITY',
        revokedAt: null,
      },
    });
    expect(active).toMatchObject({ dataVersion: 1, snapshotId });

    expect(
      (await revoke(swapId, fx.requester, 'IDENTITY', 'W06 revoke')).status,
    ).toBe(200);
    expect(payload(await read(swapId, fx.helper))).toEqual({});
    const revoked = await owned.prisma.consentGrant.findUniqueOrThrow({
      where: { id: active.id },
    });
    expect(revoked.revokedAt).not.toBeNull();
    expect(revoked.revocationReason).toBe('W06 revoke');
    expect(
      await owned.prisma.outboxEvent.findFirst({
        where: { aggregateId: active.id, eventType: 'CONSENT_GRANTED' },
      }),
    ).not.toBeNull();
    expect(
      await owned.prisma.outboxEvent.findFirst({
        where: { aggregateId: active.id, eventType: 'CONSENT_REVOKED' },
      }),
    ).not.toBeNull();
  });

  it('invalidates an old grant on data change and rejects a stale explicit snapshot', async () => {
    const swapId = await acceptedSwap('W06 consent stale');
    const first = await disclose(swapId, fx.requester, 'IDENTITY');
    expect(first.status).toBe(200);
    const firstSnapshotId = payload(first).id as string;
    expect((await grant(swapId, fx.requester, 'IDENTITY')).status).toBe(200);
    expect(payload(await read(swapId, fx.helper))).toHaveProperty('IDENTITY');

    const second = await disclose(swapId, fx.requester, 'IDENTITY');
    expect(second.status).toBe(200);
    const secondSnapshotId = payload(second).id as string;
    expect(secondSnapshotId).not.toBe(firstSnapshotId);
    expect(payload(await read(swapId, fx.helper))).toEqual({});
    const firstGrant = await owned.prisma.consentGrant.findFirstOrThrow({
      where: { swapId, ownerId: fx.requester.id, snapshotId: firstSnapshotId },
    });
    expect(firstGrant.revokedAt).not.toBeNull();
    expect(firstGrant.revocationReason).toBe('DATA_VERSION_CHANGED');

    const stale = await grant(swapId, fx.requester, 'IDENTITY', {
      snapshotId: firstSnapshotId,
    });
    expect(stale.status).toBe(409);
    const fresh = await grant(swapId, fx.requester, 'IDENTITY');
    expect(fresh.status).toBe(200);
    expect(payload(fresh).dataVersion).toBe(2);
    expect(payload(await read(swapId, fx.helper))).toHaveProperty('IDENTITY');
    const freshGrant = await owned.prisma.consentGrant.findFirstOrThrow({
      where: {
        swapId,
        ownerId: fx.requester.id,
        snapshotId: secondSnapshotId,
        revokedAt: null,
      },
    });
    expect(freshGrant.dataVersion).toBe(2);
  });

  it('keeps phone and meeting-point scopes independent and revision-bound', async () => {
    const swapId = await acceptedSwap('W06 consent scopes');
    expect((await disclose(swapId, fx.requester, 'PHONE')).status).toBe(200);
    expect((await grant(swapId, fx.requester, 'PHONE')).status).toBe(200);
    expect(payload(await read(swapId, fx.helper))).toEqual({
      PHONE: { phone: fx.requester.phone },
    });

    const firstMeeting = await disclose(swapId, fx.requester, 'MEETING_POINT', {
      snapshot: { label: 'W06 cafe' },
    });
    expect(firstMeeting.status).toBe(200);
    expect((await grant(swapId, fx.requester, 'MEETING_POINT')).status).toBe(
      200,
    );
    expect(payload(await read(swapId, fx.helper))).toEqual({
      PHONE: { phone: fx.requester.phone },
      MEETING_POINT: { meetingPoint: { label: 'W06 cafe' } },
    });

    const secondMeeting = await disclose(
      swapId,
      fx.requester,
      'MEETING_POINT',
      { snapshot: { label: 'W06 library' } },
    );
    expect(secondMeeting.status).toBe(200);
    expect(payload(secondMeeting).dataVersion).toBe(2);
    expect(payload(await read(swapId, fx.helper))).toEqual({
      PHONE: { phone: fx.requester.phone },
    });
    expect((await grant(swapId, fx.requester, 'MEETING_POINT')).status).toBe(
      200,
    );
    expect(payload(await read(swapId, fx.helper))).toEqual({
      PHONE: { phone: fx.requester.phone },
      MEETING_POINT: { meetingPoint: { label: 'W06 library' } },
    });
    expect(
      await owned.prisma.consentGrant.count({
        where: {
          swapId,
          ownerId: fx.requester.id,
          scope: 'MEETING_POINT',
          revokedAt: null,
        },
      }),
    ).toBe(1);
    expect(
      await owned.prisma.consentGrant.count({
        where: {
          swapId,
          ownerId: fx.requester.id,
          scope: 'PHONE',
          revokedAt: null,
        },
      }),
    ).toBe(1);
  });

  it('denies non-participants, pending exchanges and terminal exchanges', async () => {
    const pendingPost = await fx.createPost(
      fx.requester.id,
      'W06 consent pending',
    );
    const pendingApplication = await fx
      .http()
      .post('/api/swaps')
      .set(await auth(fx.helper))
      .send({ postId: pendingPost });
    const pendingSwap = payload(pendingApplication).id as string;
    expect((await disclose(pendingSwap, fx.requester, 'IDENTITY')).status).toBe(
      409,
    );

    const activeSwap = await acceptedSwap('W06 consent outsider');
    expect((await read(activeSwap, fx.outsider)).status).toBe(403);
    expect((await disclose(activeSwap, fx.outsider, 'IDENTITY')).status).toBe(
      403,
    );
    expect((await grant(activeSwap, fx.outsider, 'IDENTITY')).status).toBe(403);

    for (const actor of [fx.helper, fx.requester]) {
      expect(
        (
          await fx
            .http()
            .post(`/api/swaps/${activeSwap}/handover`)
            .set(await auth(actor))
            .send({ termsVersion: 1, expectedVersion: 2 })
        ).status,
      ).toBe(201);
    }
    for (const actor of [fx.helper, fx.requester]) {
      expect(
        (
          await fx
            .http()
            .post(`/api/swaps/${activeSwap}/fulfillment`)
            .set(await auth(actor))
            .send({ termsVersion: 1, expectedVersion: 3 })
        ).status,
      ).toBe(201);
    }
    expect((await read(activeSwap, fx.requester)).status).toBe(409);
    expect((await disclose(activeSwap, fx.requester, 'IDENTITY')).status).toBe(
      409,
    );
    expect((await grant(activeSwap, fx.requester, 'IDENTITY')).status).toBe(
      409,
    );
    expect(
      (await revoke(activeSwap, fx.requester, 'IDENTITY', 'W06 terminal'))
        .status,
    ).toBe(409);

    const cancelledSwap = await acceptedSwap('W06 consent cancelled');
    expect(
      (
        await fx
          .http()
          .post(`/api/swaps/${cancelledSwap}/cancel`)
          .set(await auth(fx.requester))
          .send({ reason: 'W06 consent cancel' })
      ).status,
    ).toBe(201);
    expect((await read(cancelledSwap, fx.helper)).status).toBe(409);
  });

  it('re-grants consent after revocation using a fresh disclosure version', async () => {
    const swapId = await acceptedSwap('W06 consent regrant');
    await disclose(swapId, fx.requester, 'IDENTITY');
    expect((await grant(swapId, fx.requester, 'IDENTITY')).status).toBe(200);
    expect(
      (await revoke(swapId, fx.requester, 'IDENTITY', 'W06 revoke')).status,
    ).toBe(200);
    expect(payload(await read(swapId, fx.helper))).toEqual({});

    const regrant = await grant(swapId, fx.requester, 'IDENTITY');
    expect(regrant.status).toBe(200);
    expect(payload(regrant).dataVersion).toBe(2);
    expect(payload(await read(swapId, fx.helper))).toEqual({
      IDENTITY: { name: 'W06 synthetic requester', avatar: null },
    });
  });

  it('invalidates a disclosure when the owner is blocked', async () => {
    const swapId = await acceptedSwap('W06 consent block');
    await disclose(swapId, fx.requester, 'IDENTITY');
    expect((await grant(swapId, fx.requester, 'IDENTITY')).status).toBe(200);
    expect(payload(await read(swapId, fx.helper))).toHaveProperty('IDENTITY');

    await owned.prisma.user.update({
      where: { id: fx.requester.id },
      data: { accountStatus: 'BLOCKED' },
    });
    expect(payload(await read(swapId, fx.helper))).toEqual({});
    expect((await disclose(swapId, fx.requester, 'IDENTITY')).status).toBe(403);
    expect((await grant(swapId, fx.requester, 'IDENTITY')).status).toBe(403);

    await owned.prisma.user.update({
      where: { id: fx.requester.id },
      data: { accountStatus: null },
    });
  });

  it('never exposes identity through a phone-only grant', async () => {
    const swapId = await acceptedSwap('W06 consent phone only');
    await disclose(swapId, fx.requester, 'PHONE');
    expect((await grant(swapId, fx.requester, 'PHONE')).status).toBe(200);
    expect(payload(await read(swapId, fx.helper))).toEqual({
      PHONE: { phone: fx.requester.phone },
    });
    expect(payload(await read(swapId, fx.helper))).not.toHaveProperty(
      'IDENTITY',
    );
  });
});
