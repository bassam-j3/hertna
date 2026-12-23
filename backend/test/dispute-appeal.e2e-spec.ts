import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import {
  makeW07Fixture,
  type W07Actor,
  type W07Fixture,
} from './helpers/w07-fixtures';
import { MutableUtcClock } from './helpers/test-adapters';

function payload(response: { body: unknown }): Record<string, unknown> {
  return response.body as Record<string, unknown>;
}

describe('W07 dispute appeal', () => {
  let owned: OwnedApp;
  let fx: W07Fixture;
  const clock = new MutableUtcClock(Date.now() - 240 * 24 * 60 * 60 * 1000);

  beforeAll(async () => {
    owned = await createOwnedApp({ clock });
    fx = await makeW07Fixture(owned.prisma, owned.app.getHttpServer(), clock);
    await fx.login(fx.requester);
    await fx.login(fx.helper);
    await fx.login(fx.superAdmin);
    await fx.login(fx.homeCommittee);
    await fx.login(fx.appealReviewer);
    await fx.login(fx.supervisor);
    await fx.login(fx.cleaner);
  }, 60000);

  afterAll(async () => {
    await owned?.close();
  });

  async function confirmHandover(swapId: string, actor: W07Actor) {
    const response = await fx
      .http()
      .post(`/api/swaps/${swapId}/handover`)
      .set('Authorization', await fx.bearer(actor))
      .send({ termsVersion: 1 });
    expect(response.status).toBe(201);
    return payload(response);
  }

  async function makeDonationCase(confirmedBefore: W07Actor[] = []) {
    const postId = await fx.createPost(fx.requester.id);
    const swapId = await fx.createSwap(postId);
    await fx.proposeTerms(swapId, {
      assistanceKind: 'DONATION',
      returnRequired: false,
      conditions: 'w07 donation',
    });
    await fx.acceptTerms(swapId);
    for (const actor of confirmedBefore) await confirmHandover(swapId, actor);
    const caseId = await fx.openCase(swapId);
    return { postId, swapId, caseId };
  }

  it('opens a case and sets caseHeld', async () => {
    const { swapId, caseId } = await makeDonationCase();
    const swap = await owned.prisma.swapItem.findUniqueOrThrow({
      where: { id: swapId },
    });
    expect(swap.caseHeld).toBe(true);
    const c = await owned.prisma.disputeCase.findUniqueOrThrow({
      where: { id: caseId },
    });
    expect(c.phase).toBe('OPEN');
    expect(c.held).toBe(true);
  }, 60000);

  it('denies foreign-neighborhood committee assignment', async () => {
    const { caseId } = await makeDonationCase();
    await fx.login(fx.foreignCommittee);
    const res = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/assignments`)
      .set('Authorization', await fx.bearer(fx.foreignCommittee))
      .send({
        userId: fx.foreignCommittee.id,
        purpose: 'ADJUDICATION',
        conflictCheckedById: fx.superAdmin.id,
        conflictReference: 'ref-foreign',
      });
    expect(res.status).toBe(403);
  }, 60000);

  it('denies participant assignment', async () => {
    const { caseId } = await makeDonationCase();
    const res = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/assignments`)
      .set('Authorization', await fx.bearer(fx.superAdmin))
      .send({
        userId: fx.requester.id,
        purpose: 'ADJUDICATION',
        conflictCheckedById: fx.superAdmin.id,
        conflictReference: 'ref-participant',
      });
    expect(res.status).toBe(403);
  }, 60000);

  it('records decision, APP+SUPERVISED notices, appeal, review, finalize RESUME', async () => {
    const { swapId, caseId } = await makeDonationCase();
    // The open case refuses new statements (A48). Statements an older server
    // recorded during a case still take effect when it ends.
    for (const actor of [fx.helper, fx.requester]) {
      const response = await fx
        .http()
        .post(`/api/swaps/${swapId}/handover`)
        .set('Authorization', await fx.bearer(actor))
        .send({});
      expect(response.status).toBe(409);
      expect(payload(response).detail).toBe('CASE_OPEN');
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
          statedAt: clock.now(),
        },
      });
    }
    // assign adjudicator
    const assign = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/assignments`)
      .set('Authorization', await fx.bearer(fx.superAdmin))
      .send({
        userId: fx.homeCommittee.id,
        purpose: 'ADJUDICATION',
        conflictCheckedById: fx.superAdmin.id,
        conflictReference: 'ref-adj',
      });
    expect(assign.status).toBe(201);
    // assign supervised statement
    const sup = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/assignments`)
      .set('Authorization', await fx.bearer(fx.superAdmin))
      .send({
        userId: fx.supervisor.id,
        purpose: 'SUPERVISED_STATEMENT',
        conflictCheckedById: fx.superAdmin.id,
        conflictReference: 'ref-sup',
      });
    expect(sup.status).toBe(201);

    // decision
    const dec = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/decisions`)
      .set('Authorization', await fx.bearer(fx.homeCommittee))
      .send({ reason: 'r', outcome: 'RESUME' });
    expect(dec.status).toBe(201);
    const decisionId = payload(dec).id as string;

    // APP notice for requester
    const n1 = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/notices`)
      .set('Authorization', await fx.bearer(fx.homeCommittee))
      .send({
        decisionId,
        partyId: fx.requester.id,
        transport: 'APP',
        verificationReference: 'v1',
      });
    expect(n1.status).toBe(201);

    // SUPERVISED notice for helper
    const n2 = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/notices`)
      .set('Authorization', await fx.bearer(fx.supervisor))
      .send({
        decisionId,
        partyId: fx.helper.id,
        transport: 'SUPERVISED',
        verificationReference: 'v2',
      });
    expect(n2.status).toBe(201);

    // verify notices are verified
    const verified = await owned.prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT count(*)::bigint AS count FROM decision_notices n
      WHERE n."decisionId" = ${decisionId} AND public.w02_verified_decision_notice(n)
    `;
    expect(Number(verified[0].count)).toBe(2);

    // appeal by requester within 7 days
    clock.set(fx.at(1, 1).getTime());
    const ap = await fx
      .http()
      .post(`/api/disputes/${caseId}/appeal`)
      .set('Authorization', await fx.bearer(fx.requester))
      .send({ reason: 'appeal', statementReference: 'a' });
    expect(ap.status).toBe(201);

    // counterpart also appeals inside the same 7-day window, so both parties
    // are consolidated into a single round before the review is recorded.
    const ap2 = await fx
      .http()
      .post(`/api/disputes/${caseId}/appeal`)
      .set('Authorization', await fx.bearer(fx.helper))
      .send({ reason: 'counter-appeal', statementReference: 'b' });
    expect(ap2.status).toBe(201);
    const consolidated = await owned.prisma.appealSubmission.count({
      where: { decisionId },
    });
    expect(consolidated).toBe(2);

    // premature finalize (appeal exists, no review) -> 409
    const prem = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/finalize`)
      .set('Authorization', await fx.bearer(fx.superAdmin))
      .send({});
    expect(prem.status).toBe(409);

    // assign appeal reviewer
    const ar = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/assignments`)
      .set('Authorization', await fx.bearer(fx.superAdmin))
      .send({
        userId: fx.appealReviewer.id,
        purpose: 'APPEAL_REVIEW',
        conflictCheckedById: fx.superAdmin.id,
        conflictReference: 'ref-ar',
      });
    expect(ar.status).toBe(201);

    // original adjudicator cannot review
    const badReview = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/appeal-review`)
      .set('Authorization', await fx.bearer(fx.homeCommittee))
      .send({ findings: 'x', outcome: 'RESUME', verificationReference: 'rv' });
    expect(badReview.status).toBe(403);

    // appeal review by uninvolved super_admin
    clock.set(fx.at(8, 1).getTime());
    const rev = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/appeal-review`)
      .set('Authorization', await fx.bearer(fx.appealReviewer))
      .send({
        findings: 'reviewed',
        outcome: 'RESUME',
        verificationReference: 'rv',
      });
    expect(rev.status).toBe(201);

    // finalize with conflicting override ignored -> RESUME
    clock.set(fx.at(9, 1).getTime());
    const fin = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/finalize`)
      .set('Authorization', await fx.bearer(fx.superAdmin))
      .send({ finalOutcome: 'ESCALATE' });
    expect(fin.status).toBe(201);
    expect(payload(fin).outcome).toBe('RESUME');

    const c = await owned.prisma.disputeCase.findUniqueOrThrow({
      where: { id: caseId },
    });
    expect(c.phase).toBe('CLOSED');
    expect(c.finalOutcome).toBe('RESUME');
    expect(c.held).toBe(false);

    // The hold is lifted, and the handover both sides confirmed completes it.
    const swap = await owned.prisma.swapItem.findUniqueOrThrow({
      where: { id: swapId },
    });
    expect(swap.caseHeld).toBe(false);
    expect(swap.status).toBe('COMPLETED');
  }, 120000);

  it('gives the handover back to both sides once the case ends in RESUME', async () => {
    clock.set(fx.t0.getTime());
    const { swapId, caseId } = await makeDonationCase([fx.helper]);
    const staff = async (path: string, by: W07Actor, body: object) => {
      const response = await fx
        .http()
        .post(`/api/admin/disputes/${caseId}/${path}`)
        .set('Authorization', await fx.bearer(by))
        .send(body);
      expect(response.status).toBe(201);
      return payload(response);
    };
    const requesterView = async () =>
      payload(
        await fx
          .http()
          .get(`/api/swaps/${swapId}`)
          .set('Authorization', await fx.bearer(fx.requester)),
      );
    await staff('assignments', fx.superAdmin, {
      userId: fx.homeCommittee.id,
      purpose: 'ADJUDICATION',
      conflictCheckedById: fx.superAdmin.id,
      conflictReference: 'ref-resume',
    });
    const decision = await staff('decisions', fx.homeCommittee, {
      reason: 'r',
      outcome: 'RESUME',
    });
    for (const party of [fx.requester, fx.helper]) {
      await staff('notices', fx.homeCommittee, {
        decisionId: decision.id,
        partyId: party.id,
        transport: 'APP',
        verificationReference: 'v',
      });
    }
    // A provisional decision does not lift the freeze.
    expect((await requesterView()).allowedActions).not.toContain('handover');

    clock.set(fx.at(9, 1).getTime());
    await staff('finalize', fx.superAdmin, {});
    const resumed = await requesterView();
    expect(resumed).toMatchObject({ caseHold: false, openCaseId: null });
    expect(resumed.allowedActions).toContain('handover');
    const done = await confirmHandover(swapId, fx.requester);
    expect(done.completed).toBe(true);
  }, 120000);

  it('finalizes CLOSE_UNFULFILLED and cancels swap+post', async () => {
    const { swapId, caseId } = await makeDonationCase();
    const assign = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/assignments`)
      .set('Authorization', await fx.bearer(fx.superAdmin))
      .send({
        userId: fx.homeCommittee.id,
        purpose: 'ADJUDICATION',
        conflictCheckedById: fx.superAdmin.id,
        conflictReference: 'ref-adj2',
      });
    expect(assign.status).toBe(201);

    clock.set(fx.t0.getTime());
    const dec = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/decisions`)
      .set('Authorization', await fx.bearer(fx.homeCommittee))
      .send({ reason: 'r', outcome: 'CANCELLED' });
    expect(dec.status).toBe(201);
    const decisionId = payload(dec).id as string;

    const n1 = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/notices`)
      .set('Authorization', await fx.bearer(fx.homeCommittee))
      .send({
        decisionId,
        partyId: fx.requester.id,
        transport: 'APP',
        verificationReference: 'v1',
      });
    expect(n1.status).toBe(201);
    const n2 = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/notices`)
      .set('Authorization', await fx.bearer(fx.homeCommittee))
      .send({
        decisionId,
        partyId: fx.helper.id,
        transport: 'APP',
        verificationReference: 'v2',
      });
    expect(n2.status).toBe(201);

    clock.set(fx.at(9, 1).getTime());
    const fin = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/finalize`)
      .set('Authorization', await fx.bearer(fx.superAdmin))
      .send({});
    expect(fin.status).toBe(201);
    expect(payload(fin).outcome).toBe('CLOSE_UNFULFILLED');

    const swap = await owned.prisma.swapItem.findUniqueOrThrow({
      where: { id: swapId },
    });
    expect(swap.status).toBe('CANCELLED');
    expect(swap.terminalAt).not.toBeNull();
    const post = await owned.prisma.post.findUniqueOrThrow({
      where: {
        id: (
          await owned.prisma.swapItem.findUniqueOrThrow({
            where: { id: swapId },
          })
        ).postId as string,
      },
    });
    expect(post.availability).toBe('CLOSED_UNFULFILLED');
  }, 120000);

  it('supervised RETURN_HANDLING satisfies an open loan obligation without completing the swap', async () => {
    // build a loan swap and complete only the bilateral handover
    const postId = await fx.createPost(fx.requester.id);
    const swapId = await fx.createSwap(postId);
    await fx.proposeTerms(swapId, {
      assistanceKind: 'LOAN',
      returnRequired: true,
      conditions: 'loan',
      plannedStartAt: new Date(Date.now() + 3_600_000).toISOString(),
      dueAt: new Date(Date.now() + 7_200_000).toISOString(),
    });
    await fx.acceptTerms(swapId);
    for (const actor of [fx.helper, fx.requester]) {
      const r = await fx
        .http()
        .post(`/api/swaps/${swapId}/handover`)
        .set('Authorization', await fx.bearer(actor))
        .send({ termsVersion: 1, expectedVersion: 2 });
      expect(r.status).toBe(201);
    }

    // The loan is live but never completed bilaterally: the return obligation
    // is still OPEN and no FULFILLMENT confirmation exists.
    const obl = await owned.prisma.exchangeObligation.findFirstOrThrow({
      where: { swapId },
    });
    expect(obl.status).toBe('OPEN');
    expect(obl.returnConfirmationId).toBeNull();
    expect(
      await owned.prisma.exchangeConfirmation.count({
        where: { swapId, phase: 'FULFILLMENT' },
      }),
    ).toBe(0);

    // opening the dispute holds the exchange while the obligation stays open
    const caseId = await fx.openCase(swapId);
    const heldCase = await owned.prisma.disputeCase.findUniqueOrThrow({
      where: { id: caseId },
    });
    expect(heldCase.held).toBe(true);
    const heldSwap = await owned.prisma.swapItem.findUniqueOrThrow({
      where: { id: swapId },
    });
    expect(heldSwap.status).toBe('ACTIVE');
    expect(heldSwap.caseHeld).toBe(true);

    // W02's independent supervised return path needs both purpose assignments
    for (const purpose of ['SUPERVISED_STATEMENT', 'RETURN_HANDLING']) {
      const assigned = await fx
        .http()
        .post(`/api/admin/disputes/${caseId}/assignments`)
        .set('Authorization', await fx.bearer(fx.superAdmin))
        .send({
          userId: fx.supervisor.id,
          purpose,
          conflictCheckedById: fx.superAdmin.id,
          conflictReference: `ref-${purpose}`,
        });
      expect(assigned.status).toBe(201);
    }

    const sub = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/supervised-statements`)
      .set('Authorization', await fx.bearer(fx.supervisor))
      .send({
        subjectUserId: obl.obligorId,
        purpose: 'RETURN_HANDLING',
        returnObligationId: obl.id,
        protectedBody: 'protected return proof',
        encryptionKeyRef: 'w07-key-ref',
        statementReference: 'return-handling',
        verificationReference: 'vh',
      });
    expect(sub.status).toBe(201);
    const subRow = await owned.prisma.caseSubmission.findUniqueOrThrow({
      where: { id: payload(sub).id as string },
    });
    expect(subRow.returnObligationId).toBe(obl.id);

    // the obligation is satisfied by the independent proof, not by a bilateral
    // fulfillment confirmation, and the exchange itself is not completed.
    const satisfied = await owned.prisma.exchangeObligation.findUniqueOrThrow({
      where: { id: obl.id },
    });
    expect(satisfied.status).toBe('SATISFIED');
    expect(satisfied.returnConfirmationId).toBeNull();
    expect(satisfied.verifiedById).toBe(fx.supervisor.id);
    expect(satisfied.verificationReference).toBe('vh');

    const swap = await owned.prisma.swapItem.findUniqueOrThrow({
      where: { id: swapId },
    });
    expect(swap.status).toBe('ACTIVE');
    expect(swap.status).not.toBe('COMPLETED');
    expect(swap.caseHeld).toBe(true);
    expect(
      await owned.prisma.exchangeConfirmation.count({
        where: { swapId, phase: 'FULFILLMENT' },
      }),
    ).toBe(0);
  }, 120000);
});
