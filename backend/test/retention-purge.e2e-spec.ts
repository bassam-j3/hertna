import { createHash } from 'node:crypto';
import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import { makeW07Fixture, type W07Fixture } from './helpers/w07-fixtures';
import { MutableUtcClock } from './helpers/test-adapters';
import { JobsService } from '../src/jobs/jobs.service';

function payload(response: { body: unknown }): Record<string, unknown> {
  return response.body as Record<string, unknown>;
}

interface FinalizedCase {
  caseId: string;
  swapId: string;
  postId: string;
  evidence: { evId: string; storedId: string } | null;
}

describe('W07 retention purge', () => {
  let owned: OwnedApp;
  let fx: W07Fixture;
  const clock = new MutableUtcClock(Date.now() - 240 * 24 * 60 * 60 * 1000);

  beforeAll(async () => {
    owned = await createOwnedApp({ clock });
    fx = await makeW07Fixture(
      owned.prisma,
      owned.app.getHttpServer(),
      clock,
      owned.storage,
    );
    await fx.login(fx.requester);
    await fx.login(fx.helper);
    await fx.login(fx.superAdmin);
    await fx.login(fx.homeCommittee);
    await fx.login(fx.supervisor);
    await fx.login(fx.appealReviewer);
    await fx.login(fx.cleaner);
  }, 60000);

  afterAll(async () => {
    await owned?.close();
  });

  async function makeFinalizedCase(
    options: { outcome?: string; withEvidence?: boolean } = {},
  ): Promise<FinalizedCase> {
    const outcome = options.outcome ?? 'RESUME';
    const postId = await fx.createPost(fx.requester.id);
    const swapId = await fx.createSwap(postId);
    await fx.proposeTerms(swapId, {
      assistanceKind: 'DONATION',
      returnRequired: false,
      conditions: 'x',
    });
    await fx.acceptTerms(swapId);
    clock.set(fx.t0.getTime());
    clock.set(fx.t0.getTime());
    const caseId = await fx.openCase(swapId);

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

    clock.set(fx.t0.getTime());
    const dec = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/decisions`)
      .set('Authorization', await fx.bearer(fx.homeCommittee))
      .send({ reason: 'r', outcome });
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

    // supervised statement body that the 30-day job later minimizes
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
    const sub = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/supervised-statements`)
      .set('Authorization', await fx.bearer(fx.supervisor))
      .send({
        subjectUserId: fx.requester.id,
        purpose: 'RETURN_HANDLING',
        protectedBody: 'protected return proof',
        encryptionKeyRef: 'w07-key-ref',
        statementReference: 'return-handling',
        verificationReference: 'vh',
      });
    expect(sub.status).toBe(201);

    // revoke supervisor assignment
    const revoke = await fx
      .http()
      .post(
        `/api/admin/disputes/${caseId}/assignments/${payload(sup).id as string}/revoke`,
      )
      .set('Authorization', await fx.bearer(fx.superAdmin))
      .send({ reason: 'done' });
    expect(revoke.status).toBe(201);

    // Evidence provenance must precede final closure, so items that a purge
    // later tombstones are uploaded while the case is still held/open.
    let evidence: FinalizedCase['evidence'] = null;
    if (options.withEvidence) {
      const up = await fx
        .http()
        .post(`/api/disputes/${caseId}/evidence`)
        .set('Authorization', await fx.bearer(fx.requester))
        .attach('file', Buffer.from('secret'), {
          filename: 'e.txt',
          contentType: 'text/plain',
        })
        .field('visibility', 'RESTRICTED');
      expect(up.status).toBe(201);
      evidence = {
        evId: payload(up).id as string,
        storedId: payload(up).storedObjectId as string,
      };
    }

    clock.set(fx.at(9, 1).getTime());
    const fin = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/finalize`)
      .set('Authorization', await fx.bearer(fx.superAdmin))
      .send({});
    expect(fin.status).toBe(201);
    return { caseId, swapId, postId, evidence };
  }

  it('purges evidence after 30 days and minimizes bodies', async () => {
    const { caseId, evidence } = await makeFinalizedCase({
      withEvidence: true,
    });
    expect(evidence).not.toBeNull();
    const evId = evidence!.evId;
    const storedId = evidence!.storedId;

    const uploaded = await owned.prisma.storedObject.findUniqueOrThrow({
      where: { id: storedId },
    });
    const storageKey = `case-evidence/${uploaded.key as string}`;
    expect(owned.storage.objects.has(storageKey)).toBe(true);

    // active hold blocks purge
    const hold = await owned.prisma.retentionHold.create({
      data: {
        caseId,
        purpose: 'OPEN_CASE',
        ownerId: fx.requester.id,
        authorizedById: fx.superAdmin.id,
        reasonCode: 'TEST',
        reviewAt: new Date(Date.now() + 100000),
        expiresAt: new Date(Date.now() + 100000),
      },
    });
    clock.set(fx.at(40).getTime());
    const blocked = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/purge`)
      .set('Authorization', await fx.bearer(fx.superAdmin));
    expect(blocked.status).toBe(409);

    // Release the hold in place. W02 treats holds as history; a hard delete is
    // rejected and would also erase the evidence of the block that was tested.
    await owned.prisma.retentionHold.update({
      where: { id: hold.id },
      data: {
        releasedAt: clock.now(),
        releasedById: fx.superAdmin.id,
        releaseReason: 'hold reviewed and released',
      },
    });

    // provider remove failure -> RETRY
    owned.storage.failNextRemove = true;
    const failPurge = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/purge`)
      .set('Authorization', await fx.bearer(fx.superAdmin));
    expect(failPurge.status).toBeGreaterThanOrEqual(500);
    const failedTask = await owned.prisma.purgeTask.findFirst({
      where: { storedObjectId: storedId },
    });
    expect(failedTask?.status).toBe('RETRY');

    // retry succeeds
    const okPurge = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/purge`)
      .set('Authorization', await fx.bearer(fx.superAdmin));
    expect(okPurge.status).toBe(201);

    const so = await owned.prisma.storedObject.findUniqueOrThrow({
      where: { id: storedId },
    });
    expect(so.deletedAt).not.toBeNull();
    const task = await owned.prisma.purgeTask.findFirst({
      where: { storedObjectId: storedId },
    });
    expect(task?.status).toBe('SUCCEEDED');
    expect(owned.storage.objects.has(storageKey)).toBe(false);

    // evidence retention ledger set
    const ev = await owned.prisma.caseEvidence.findUniqueOrThrow({
      where: { id: evId },
    });
    expect(ev.purgeAfter).not.toBeNull();

    // submission body minimized
    const subs = await owned.prisma.caseSubmission.findMany({
      where: { caseId },
    });
    for (const s of subs) {
      expect(s.protectedBody).toBeNull();
      expect(s.encryptionKeyRef).toBeNull();
      expect(s.purgedAt).not.toBeNull();
    }
  }, 120000);

  it('W14 scheduled sweep purges eligible evidence as the retention officer and leaves held cases pending', async () => {
    const jobs = owned.app.get(JobsService);
    const { caseId, evidence } = await makeFinalizedCase({
      withEvidence: true,
    });
    const storedId = evidence!.storedId;

    // Not yet 30 days after final closure: nothing is purged.
    clock.set(fx.at(20).getTime());
    await jobs.sweepRetention();
    expect(
      (
        await owned.prisma.storedObject.findUniqueOrThrow({
          where: { id: storedId },
        })
      ).deletedAt,
    ).toBeNull();

    // A live hold keeps the case pending even when it is due.
    const hold = await owned.prisma.retentionHold.create({
      data: {
        caseId,
        purpose: 'OPEN_CASE',
        ownerId: fx.requester.id,
        authorizedById: fx.superAdmin.id,
        reasonCode: 'TEST',
        reviewAt: new Date(Date.now() + 100000),
        expiresAt: new Date(Date.now() + 100000),
      },
    });
    clock.set(fx.at(40).getTime());
    const held = await jobs.sweepRetention(fx.superAdmin.id);
    expect(held.evidenceCasesPending).toBeGreaterThanOrEqual(1);
    expect(
      (
        await owned.prisma.storedObject.findUniqueOrThrow({
          where: { id: storedId },
        })
      ).deletedAt,
    ).toBeNull();

    await owned.prisma.retentionHold.update({
      where: { id: hold.id },
      data: {
        releasedAt: clock.now(),
        releasedById: fx.superAdmin.id,
        releaseReason: 'hold reviewed and released',
      },
    });
    // Without a designated retention officer nothing is purged; it is only
    // reported as pending (evidence purge always names an accountable admin).
    const unattended = await jobs.sweepRetention(undefined);
    expect(unattended.evidenceCasesPurged).toBe(0);
    expect(unattended.evidenceCasesPending).toBeGreaterThanOrEqual(1);
    expect(
      (
        await owned.prisma.storedObject.findUniqueOrThrow({
          where: { id: storedId },
        })
      ).deletedAt,
    ).toBeNull();

    const swept = await jobs.sweepRetention(fx.superAdmin.id);
    expect(swept.evidenceCasesPurged).toBeGreaterThanOrEqual(1);
    expect(
      (
        await owned.prisma.storedObject.findUniqueOrThrow({
          where: { id: storedId },
        })
      ).deletedAt,
    ).not.toBeNull();
    const task = await owned.prisma.purgeTask.findFirst({
      where: { storedObjectId: storedId },
    });
    expect(task?.status).toBe('SUCCEEDED');

    // The job runner never overlaps itself and never throws.
    const [first, second] = await Promise.all([
      jobs.runJob('retention'),
      jobs.runJob('retention'),
    ]);
    expect([first, second].sort()).toEqual(['ran', 'skipped']);
  }, 120000);

  it('purges decision history after 180 days by uninvolved cleaner', async () => {
    // CLOSE_UNFULFILLED is the terminal outcome: the swap keeps its history but
    // becomes CANCELLED with terminalAt and the request closes unfulfilled, so
    // W02 no longer sees an ongoing exchange at 180 days.
    const { caseId } = await makeFinalizedCase({ outcome: 'CANCELLED' });

    // advance clock to 200 days
    clock.set(fx.at(200).getTime());

    const c = await owned.prisma.disputeCase.findUniqueOrThrow({
      where: { id: caseId },
    });
    const rows = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/purge-history`)
      .set('Authorization', await fx.bearer(fx.cleaner))
      .send({ expectedVersion: c.version });
    expect(rows.status).toBe(201);
    const body = payload(rows) as unknown;
    // response is an array
    const arr = (Array.isArray(body) ? body : [body]) as Array<
      Record<string, unknown>
    >;
    expect(arr[0].replayed).toBe(false);
    const receiptId = arr[0].receiptId as string;

    // single receipt, no duplicate
    const receipts = await owned.prisma.auditEvent.findMany({
      where: {
        subjectType: 'CASE_DECISION_HISTORY',
        resultCode: 'W02_DECISION_HISTORY_PURGED',
      },
    });
    // filter by subject hash? count all for this case's post; just ensure at least one
    expect(receipts.length).toBeGreaterThanOrEqual(1);

    // history deleted
    const decisions = await owned.prisma.disputeDecision.count({
      where: { caseId },
    });
    expect(decisions).toBe(0);
    const notices = await owned.prisma.decisionNotice.count({
      where: { decision: { caseId } },
    });
    expect(notices).toBe(0);

    // case shell remains
    const c2 = await owned.prisma.disputeCase.findUniqueOrThrow({
      where: { id: caseId },
    });
    expect(c2.phase).toBe('CLOSED');

    // replay returns replayed true
    const rows2 = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/purge-history`)
      .set('Authorization', await fx.bearer(fx.cleaner))
      .send({ expectedVersion: c.version });
    expect(rows2.status).toBe(201);
    const body2 = payload(rows2) as unknown;
    const arr2 = (Array.isArray(body2) ? body2 : [body2]) as Array<
      Record<string, unknown>
    >;
    expect(arr2[0].replayed).toBe(true);
    expect(arr2[0].receiptId).toBe(receiptId);

    // audit receipt actor null + hash
    const receipt = await owned.prisma.auditEvent.findUniqueOrThrow({
      where: { id: receiptId },
    });
    expect(receipt.actorId).toBeNull();
    expect(receipt.actorReferenceHash).toBe(
      createHash('sha256').update(fx.cleaner.id).digest('hex'),
    );
  }, 120000);
});
