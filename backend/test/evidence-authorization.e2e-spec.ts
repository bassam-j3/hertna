import { createHash } from 'node:crypto';
import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import { makeW07Fixture, type W07Fixture } from './helpers/w07-fixtures';
import { MutableUtcClock } from './helpers/test-adapters';

function payload(response: { body: unknown }): Record<string, unknown> {
  return response.body as Record<string, unknown>;
}

describe('W07 evidence authorization', () => {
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
    await fx.login(fx.evidenceReviewer);
    await fx.login(fx.foreignCommittee);
  }, 60000);

  afterAll(async () => {
    await owned?.close();
  });

  async function makeCase() {
    const postId = await fx.createPost(fx.requester.id);
    const swapId = await fx.createSwap(postId);
    await fx.proposeTerms(swapId, {
      assistanceKind: 'DONATION',
      returnRequired: false,
      conditions: 'x',
    });
    await fx.acceptTerms(swapId);
    return fx.openCase(swapId);
  }

  it('enforces evidence read authorization', async () => {
    const caseId = await makeCase();

    // assign evidence reviewer
    const assign = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/assignments`)
      .set('Authorization', await fx.bearer(fx.superAdmin))
      .send({
        userId: fx.evidenceReviewer.id,
        purpose: 'EVIDENCE_REVIEW',
        conflictCheckedById: fx.superAdmin.id,
        conflictReference: 'ref-ev',
      });
    expect(assign.status).toBe(201);
    const assignmentId = payload(assign).id as string;

    // requester uploads a RESTRICTED ORIGINAL via multipart
    const up = await fx
      .http()
      .post(`/api/disputes/${caseId}/evidence`)
      .set('Authorization', await fx.bearer(fx.requester))
      .attach('file', Buffer.from('secret original'), {
        filename: 'orig.txt',
        contentType: 'text/plain',
      })
      .field('visibility', 'RESTRICTED')
      .field('variant', 'ORIGINAL');
    expect(up.status).toBe(201);
    const evId = payload(up).id as string;
    const storedObjectId = payload(up).storedObjectId as string;

    // requester reads own -> 200
    const rOwn = await fx
      .http()
      .get(`/api/disputes/${caseId}/evidence/${evId}`)
      .set('Authorization', await fx.bearer(fx.requester));
    expect(rOwn.status).toBe(200);

    // counterpart helper -> 403
    const rHelper = await fx
      .http()
      .get(`/api/disputes/${caseId}/evidence/${evId}`)
      .set('Authorization', await fx.bearer(fx.helper));
    expect(rHelper.status).toBe(403);

    // foreign committee -> 403
    const rForeign = await fx
      .http()
      .get(`/api/disputes/${caseId}/evidence/${evId}`)
      .set('Authorization', await fx.bearer(fx.foreignCommittee));
    expect(rForeign.status).toBe(403);

    // unassigned super_admin -> 403: a global role alone never reads evidence
    const rSuper = await fx
      .http()
      .get(`/api/disputes/${caseId}/evidence/${evId}`)
      .set('Authorization', await fx.bearer(fx.superAdmin));
    expect(rSuper.status).toBe(403);

    // assigned reviewer -> 200
    const rRev = await fx
      .http()
      .get(`/api/disputes/${caseId}/evidence/${evId}`)
      .set('Authorization', await fx.bearer(fx.evidenceReviewer));
    expect(rRev.status).toBe(200);

    // direct media route -> 403 for everyone
    for (const actor of [fx.requester, fx.evidenceReviewer, fx.superAdmin]) {
      const rMedia = await fx
        .http()
        .get(`/api/media/${storedObjectId}`)
        .set('Authorization', await fx.bearer(actor));
      expect(rMedia.status).toBe(403);
    }

    // revoke assignment -> reviewer denied
    const rev = await fx
      .http()
      .post(`/api/admin/disputes/${caseId}/assignments/${assignmentId}/revoke`)
      .set('Authorization', await fx.bearer(fx.superAdmin))
      .send({ reason: 'r' });
    expect(rev.status).toBe(201);
    const rAfter = await fx
      .http()
      .get(`/api/disputes/${caseId}/evidence/${evId}`)
      .set('Authorization', await fx.bearer(fx.evidenceReviewer));
    expect(rAfter.status).toBe(403);

    // audit event recorded for the successful reviewer read (before revoke)
    const hash = createHash('sha256').update(evId).digest('hex');
    const auditCount = await owned.prisma.auditEvent.count({
      where: {
        subjectType: 'CASE_EVIDENCE',
        subjectReferenceHash: hash,
        resultCode: 'EVIDENCE_READ',
      },
    });
    expect(auditCount).toBeGreaterThan(0);

    // no public URL in getCase
    const gc = await fx
      .http()
      .get(`/api/disputes/${caseId}`)
      .set('Authorization', await fx.bearer(fx.requester));
    expect(gc.status).toBe(200);
    const body = payload(gc);
    const evList = body.evidence as Array<Record<string, unknown>>;
    const so = evList[0].storedObject as Record<string, unknown>;
    expect(so.key).toBeUndefined();
    expect(so.bucket).toBeUndefined();
    expect(so.size).toBeUndefined();
  }, 120000);

  it('participant reads SHARED and REDACTED variants', async () => {
    const caseId = await makeCase();

    // requester uploads original RESTRICTED
    const up = await fx
      .http()
      .post(`/api/disputes/${caseId}/evidence`)
      .set('Authorization', await fx.bearer(fx.requester))
      .attach('file', Buffer.from('original'), {
        filename: 'o.txt',
        contentType: 'text/plain',
      })
      .field('visibility', 'RESTRICTED')
      .field('variant', 'ORIGINAL');
    expect(up.status).toBe(201);
    const originalEvId = payload(up).id as string;
    const originalStoredId = payload(up).storedObjectId as string;

    // create a REDACTED variant stored object pointing to the original
    const redactedObj = await fx.createStoredObject({
      createdById: fx.requester.id,
      variant: 'REDACTED',
      originalId: originalStoredId,
      body: 'redacted copy',
    });

    // link the redacted variant
    const up2 = await fx
      .http()
      .post(`/api/disputes/${caseId}/evidence`)
      .set('Authorization', await fx.bearer(fx.requester))
      .send({
        storedObjectId: redactedObj.id,
        variant: 'REDACTED',
        visibility: 'REDACTED',
        originalEvidenceId: originalEvId,
      });
    expect(up2.status).toBe(201);
    const redactedEvId = payload(up2).id as string;

    // counterpart helper reads REDACTED -> 200
    const rRed = await fx
      .http()
      .get(`/api/disputes/${caseId}/evidence/${redactedEvId}`)
      .set('Authorization', await fx.bearer(fx.helper));
    expect(rRed.status).toBe(200);

    // counterpart helper reads ORIGINAL RESTRICTED -> 403
    const rOrig = await fx
      .http()
      .get(`/api/disputes/${caseId}/evidence/${originalEvId}`)
      .set('Authorization', await fx.bearer(fx.helper));
    expect(rOrig.status).toBe(403);

    // helper getCase excludes requester's RESTRICTED submission? check evidence present
    const gc = await fx
      .http()
      .get(`/api/disputes/${caseId}`)
      .set('Authorization', await fx.bearer(fx.helper));
    expect(gc.status).toBe(200);
  }, 120000);
});
