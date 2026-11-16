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

describe('W06 loan completion with admitted pilot participants', () => {
  let owned: OwnedApp;
  let fx: W06Fixture;
  let requester: W06Actor;
  let helper: W06Actor;

  beforeAll(async () => {
    owned = await createOwnedApp();
    fx = await makeW06Fixture(owned.prisma, owned.app.getHttpServer());
    const authorizer = await makePilotAuthorizer(
      owned.prisma,
      fx.neighborhoodId,
    );
    requester = await makeAdmittedActor(
      owned.prisma,
      fx.neighborhoodId,
      'loan-requester',
      authorizer.id,
    );
    helper = await makeAdmittedActor(
      owned.prisma,
      fx.neighborhoodId,
      'loan-helper',
      authorizer.id,
    );
    await Promise.all([fx.login(requester), fx.login(helper)]);
  });

  afterAll(async () => {
    await owned?.close();
  });

  it('satisfies the return obligation when the helper confirms first', async () => {
    const postId = await fx.createPost(requester.id, 'W06 loan completion');
    const applied = await fx
      .http()
      .post('/api/swaps')
      .set('Authorization', `Bearer ${helper.token}`)
      .send({ postId });
    expect(applied.status).toBe(201);
    const swapId = payload(applied).id as string;

    const now = Date.now();
    const proposed = await fx
      .http()
      .post(`/api/swaps/${swapId}/terms`)
      .set('Authorization', `Bearer ${helper.token}`)
      .send({
        assistanceKind: 'LOAN',
        returnRequired: true,
        conditions: 'W06 loan: return the synthetic item by the due date.',
        plannedStartAt: new Date(now + 3_600_000).toISOString(),
        dueAt: new Date(now + 7_200_000).toISOString(),
      });
    expect(proposed.status).toBe(201);
    expect(payload(proposed).version).toBe(1);

    const accepted = await fx
      .http()
      .post(`/api/swaps/${swapId}/accept`)
      .set('Authorization', `Bearer ${requester.token}`)
      .send({ termsVersion: 1, expectedVersion: 1 });
    expect(accepted.status).toBe(201);
    expect(payload(accepted).status).toBe('ACCEPTED');

    const obligation = await owned.prisma.exchangeObligation.findFirstOrThrow({
      where: { swapId },
    });
    expect(obligation).toMatchObject({
      status: 'OPEN',
      obligorId: requester.id,
      recipientId: helper.id,
      termsVersion: 1,
    });

    for (const actor of [helper, requester]) {
      const response = await fx
        .http()
        .post(`/api/swaps/${swapId}/handover`)
        .set('Authorization', `Bearer ${actor.token}`)
        .send({ termsVersion: 1, expectedVersion: 2 });
      expect(response.status).toBe(201);
    }
    expect(
      (await owned.prisma.swapItem.findUniqueOrThrow({ where: { id: swapId } }))
        .status,
    ).toBe('ACTIVE');

    const helperFulfillment = await fx
      .http()
      .post(`/api/swaps/${swapId}/fulfillment`)
      .set('Authorization', `Bearer ${helper.token}`)
      .send({ termsVersion: 1, expectedVersion: 3 });
    expect(helperFulfillment.status).toBe(201);
    expect(payload(helperFulfillment).bothConfirmed).toBe(false);

    const requesterFulfillment = await fx
      .http()
      .post(`/api/swaps/${swapId}/fulfillment`)
      .set('Authorization', `Bearer ${requester.token}`)
      .send({ termsVersion: 1, expectedVersion: 3 });
    expect(requesterFulfillment.status).toBe(201);
    expect(payload(requesterFulfillment).bothConfirmed).toBe(true);

    const completed = await owned.prisma.swapItem.findUniqueOrThrow({
      where: { id: swapId },
    });
    expect(completed).toMatchObject({
      status: 'COMPLETED',
      terminalReason: 'FULFILLED',
      version: 4,
    });
    expect(completed.verifiedCompletedAt).not.toBeNull();

    const satisfied = await owned.prisma.exchangeObligation.findUniqueOrThrow({
      where: { id: obligation.id },
    });
    const fulfillments = await owned.prisma.exchangeConfirmation.findMany({
      where: { swapId, phase: 'FULFILLMENT' },
      orderBy: { statedAt: 'asc' },
    });
    expect(fulfillments).toHaveLength(2);
    expect(satisfied.status).toBe('SATISFIED');
    expect(satisfied.returnedAt?.getTime()).toBe(
      fulfillments[0].statedAt.getTime(),
    );
    expect(satisfied.returnConfirmationId).toBe(
      fulfillments.find((row) => row.participantId === requester.id)?.id,
    );
    expect(satisfied.verifiedById).toBe(helper.id);
    expect(satisfied.verificationReference).toBe(
      fulfillments.find((row) => row.participantId === helper.id)
        ?.statementReference,
    );

    const post = await owned.prisma.post.findUniqueOrThrow({
      where: { id: postId },
    });
    expect(post.availability).toBe('FULFILLED');
    expect(
      await owned.prisma.outboxEvent.count({
        where: { aggregateId: swapId, eventType: 'FULFILLMENT_REPORTED' },
      }),
    ).toBe(2);
  });
});
