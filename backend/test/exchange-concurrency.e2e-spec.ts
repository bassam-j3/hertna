import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import {
  makeW06Fixture,
  type W06Actor,
  type W06Fixture,
} from './helpers/w06-fixtures';

function payload(response: { body: unknown }): Record<string, unknown> {
  return response.body as Record<string, unknown>;
}

describe('W06 exchange concurrency on real PostgreSQL', () => {
  let owned: OwnedApp;
  let fx: W06Fixture;
  beforeAll(async () => {
    owned = await createOwnedApp();
    fx = await makeW06Fixture(owned.prisma, owned.app.getHttpServer());
  });
  afterAll(async () => {
    await owned?.close();
  });

  const bearer = async (actor: W06Actor) => ({
    Authorization: `Bearer ${await fx.login(actor)}`,
  });
  const apply = (postId: string, actor: W06Actor) =>
    fx
      .http()
      .post('/api/swaps')
      .set('Authorization', `Bearer ${actor.token}`)
      .send({ postId });
  const propose = async (swapId: string, actor: W06Actor) => {
    const response = await fx
      .http()
      .post(`/api/swaps/${swapId}/terms`)
      .set(await bearer(actor))
      .send({
        assistanceKind: 'DONATION',
        returnRequired: false,
        conditions: 'W06 concurrent terms',
      });
    expect(response.status).toBe(201);
  };
  const accept = (swapId: string) =>
    fx
      .http()
      .post(`/api/swaps/${swapId}/accept`)
      .set('Authorization', `Bearer ${fx.requester.token}`)
      .send({ termsVersion: 1, expectedVersion: 1 });

  beforeAll(async () => {
    await Promise.all([
      fx.login(fx.requester),
      fx.login(fx.helper),
      fx.login(fx.outsider),
    ]);
  });

  it('keeps multiple pending applications while rejecting a duplicate live one', async () => {
    const postId = await fx.createPost(
      fx.requester.id,
      'W06 concurrent create',
    );
    const first = await apply(postId, fx.helper);
    const second = await apply(postId, fx.outsider);
    const duplicate = await apply(postId, fx.helper);
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(payload(first).id).not.toBe(payload(second).id);
    expect(duplicate.status).toBe(409);
    expect(
      await owned.prisma.swapItem.count({
        where: { postId, status: 'PENDING' },
      }),
    ).toBe(2);
  });

  it('serializes concurrent accepts so exactly one application wins', async () => {
    const postId = await fx.createPost(
      fx.requester.id,
      'W06 concurrent accept',
    );
    const helperSwap = payload(await apply(postId, fx.helper)).id as string;
    const outsiderSwap = payload(await apply(postId, fx.outsider)).id as string;
    await propose(helperSwap, fx.helper);
    await propose(outsiderSwap, fx.outsider);

    const responses = await Promise.all([
      accept(helperSwap),
      accept(outsiderSwap),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([
      201, 409,
    ]);
    const swaps = await owned.prisma.swapItem.findMany({
      where: { postId },
      select: { id: true, status: true, version: true, terminalReason: true },
    });
    const winners = swaps.filter((swap) =>
      ['ACCEPTED', 'ACTIVE'].includes(swap.status),
    );
    expect(winners).toHaveLength(1);
    expect(winners[0].version).toBe(2);
    const losers = swaps.filter((swap) => swap.status === 'CANCELLED');
    expect(losers).toHaveLength(1);
    expect(losers[0]).toMatchObject({
      version: 2,
      terminalReason: 'NOT_SELECTED',
    });
    expect(
      await owned.prisma.post.findUniqueOrThrow({ where: { id: postId } }),
    ).toMatchObject({
      availability: 'MATCHED',
      version: 2,
      matchedSwapId: winners[0].id,
    });
  });

  it('serializes concurrent handover claims into one ACTIVE transition and two proofs', async () => {
    const postId = await fx.createPost(
      fx.requester.id,
      'W06 concurrent handover',
    );
    const swapId = payload(await apply(postId, fx.helper)).id as string;
    await propose(swapId, fx.helper);
    expect((await accept(swapId)).status).toBe(201);

    const responses = await Promise.all([
      fx
        .http()
        .post(`/api/swaps/${swapId}/handover`)
        .set(await bearer(fx.helper))
        .send({ termsVersion: 1, expectedVersion: 2 }),
      fx
        .http()
        .post(`/api/swaps/${swapId}/handover`)
        .set(await bearer(fx.requester))
        .send({ termsVersion: 1, expectedVersion: 2 }),
    ]);
    expect(responses.map((response) => response.status)).toEqual([201, 201]);
    expect(
      await owned.prisma.swapItem.findUniqueOrThrow({ where: { id: swapId } }),
    ).toMatchObject({ status: 'ACTIVE', version: 3 });
    expect(
      await owned.prisma.exchangeConfirmation.count({
        where: { swapId, phase: 'HANDOVER' },
      }),
    ).toBe(2);

    const stale = await fx
      .http()
      .post(`/api/swaps/${swapId}/handover`)
      .set(await bearer(fx.requester))
      .send({ termsVersion: 1, expectedVersion: 2 });
    expect(stale.status).toBe(409);
  });

  it('replays handover and fulfillment idempotently without duplicating proofs', async () => {
    const postId = await fx.createPost(
      fx.requester.id,
      'W06 idempotent replay',
    );
    const swapId = payload(await apply(postId, fx.helper)).id as string;
    await propose(swapId, fx.helper);
    expect((await accept(swapId)).status).toBe(201);

    const firstHandover = await fx
      .http()
      .post(`/api/swaps/${swapId}/handover`)
      .set(await bearer(fx.helper))
      .send({ termsVersion: 1, expectedVersion: 2 });
    expect(firstHandover.status).toBe(201);
    const replayHandover = await fx
      .http()
      .post(`/api/swaps/${swapId}/handover`)
      .set(await bearer(fx.helper))
      .send({ termsVersion: 1, expectedVersion: 2 });
    expect(replayHandover.status).toBe(201);
    expect(
      await owned.prisma.exchangeConfirmation.count({
        where: { swapId, phase: 'HANDOVER', participantId: fx.helper.id },
      }),
    ).toBe(1);

    await fx
      .http()
      .post(`/api/swaps/${swapId}/handover`)
      .set(await bearer(fx.requester))
      .send({ termsVersion: 1, expectedVersion: 2 });

    const firstFulfillment = await fx
      .http()
      .post(`/api/swaps/${swapId}/fulfillment`)
      .set(await bearer(fx.helper))
      .send({ termsVersion: 1, expectedVersion: 3 });
    expect(firstFulfillment.status).toBe(201);
    const replayFulfillment = await fx
      .http()
      .post(`/api/swaps/${swapId}/fulfillment`)
      .set(await bearer(fx.helper))
      .send({ termsVersion: 1, expectedVersion: 3 });
    expect(replayFulfillment.status).toBe(201);
    expect(
      await owned.prisma.exchangeConfirmation.count({
        where: { swapId, phase: 'FULFILLMENT', participantId: fx.helper.id },
      }),
    ).toBe(1);
  });
});
