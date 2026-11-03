const assert = require('node:assert/strict');

// Called only inside the W00-owned client's existing transaction, with the same
// ctx as runSpecContracts. There is no connection or standalone execution path.
async function runRetentionContracts({ client, h, now, pilotPost, pilotSwap, statement, terms, id, hash }) {
  const day = 86400000;
  const minute = 60000;
  const ago = (days) => new Date(now().getTime() - days * day);
  const name = (value) => `retention-${value}`;
  const key = (value) => id(name(value));
  const neighborhoodId = key('neighborhood');
  const actors = Object.fromEntries(['requester', 'helper', 'moderator', 'checker', 'reviewer', 'cleaner'].map((actor) => [actor, key(actor)]));
  const privateMarker = 'W02_SYNTHETIC_ONLY_PRIVATE_HISTORY_PERSON_5550100';
  const receiptSubject = 'CASE_DECISION_HISTORY';
  const receiptResult = 'W02_DECISION_HISTORY_PURGED';
  const receiptHash = (caseId) => hash(`W02_DECISION_HISTORY:${caseId}`);
  const expected = (signal) => ({ codes: ['23514'], signal });
  const authorization = { codes: ['42501'], signal: 'W02_RETENTION_AUTHORIZATION_REQUIRED' };

  // These actors and their consumed admission proofs really precede the old
  // exchange. Reusing at() would start only 90 days ago and cannot test day 181.
  const seedActors = async () => {
    const createdAt = ago(500);
    const proofAt = (minutes) => new Date(ago(499).getTime() + minutes * minute);
    await h.insert('neighborhoods', { id: neighborhoodId, city: 'W02 retention synthetic city', name: 'W02 retention synthetic neighborhood', slug: 'w02-retention-synthetic', pilotEnabled: true, createdAt, updatedAt: createdAt });
    for (const [index, actor] of Object.keys(actors).entries()) {
      await h.insert('users', {
        id: actors[actor], name: 'W02 retention synthetic actor', passwordHash: 'W02_SYNTHETIC_NON_LOGIN_HASH',
        createdAt, updatedAt: createdAt, joinedDate: createdAt, recordContract: 'PILOT',
        normalizedPhone: `+1555288${String(index + 1).padStart(4, '0')}`, neighborhoodId,
        role: ['cleaner', 'reviewer'].includes(actor) ? 'super_admin' : ['moderator', 'checker'].includes(actor) ? 'committee' : 'user',
        accountStatus: 'ACTIVE', admission: 'UNADMITTED', authVersion: 1, identityVersion: 1, phoneVersion: 1,
      });
    }
    for (const actor of ['moderator', 'checker']) {
      await h.insert('committee_assignments', { id: key(`${actor}-jurisdiction`), userId: actors[actor], neighborhoodId, grantedById: actors.cleaner, grantPurpose: 'W02_SYNTHETIC_RETENTION_FIXTURE', grantedAt: ago(500) });
    }
    for (const [index, actor] of Object.keys(actors).entries()) {
      const authorizedById = actor === 'cleaner' ? actors.reviewer : actors.cleaner;
      const verifiedById = actor === 'moderator' ? actors.checker : actors.moderator;
      const normalizedPhone = `+1555288${String(index + 1).padStart(4, '0')}`;
      const invitationId = key(`${actor}-invitation`);
      const challengeId = key(`${actor}-challenge`);
      const setupId = key(`${actor}-setup`);
      await h.insert('invitations', { id: invitationId, secretHash: hash(name(`${actor}-invitation`)), purpose: 'ADMISSION', subjectUserId: actors[actor], normalizedPhone, neighborhoodId, authorizedById, authorizedAt: proofAt(0), createdAt: proofAt(0), expiresAt: new Date(proofAt(0).getTime() + 7 * day) });
      await h.insert('phone_challenges', { id: challengeId, secretHash: hash(name(`${actor}-challenge`)), purpose: 'ADMISSION', subjectUserId: actors[actor], subjectAuthVersion: 1, normalizedPhone, neighborhoodId, invitationId, authorizedById, authorizedAt: proofAt(0), createdAt: proofAt(0), expiresAt: proofAt(10), deliveredAt: proofAt(1), deliveryReference: 'W02_SYNTHETIC_SUPERVISED_DELIVERY', outcome: 'VERIFIED', verifiedAt: proofAt(2), verifiedById, verificationReference: 'W02_SYNTHETIC_PHONE_PROOF' });
      await h.insert('credential_setups', { id: setupId, secretHash: hash(name(`${actor}-setup`)), purpose: 'ADMISSION', subjectUserId: actors[actor], subjectAuthVersion: 1, normalizedPhone, neighborhoodId, invitationId, phoneChallengeId: challengeId, verificationReference: 'W02_SYNTHETIC_SETUP_PROOF', authorizedById, authorizedAt: proofAt(3), createdAt: proofAt(3), expiresAt: proofAt(18) });
      await h.update('phone_challenges', challengeId, { consumedAt: proofAt(4) });
      await h.update('invitations', invitationId, { consumedAt: proofAt(4), consumedById: actors[actor] });
      await h.update('credential_setups', setupId, { consumedAt: proofAt(4), consumedById: actors[actor] });
      await h.update('users', actors[actor], { admission: 'ADMITTED', admissionInvitationId: invitationId, admittedAt: proofAt(4), phoneVerifiedAt: proofAt(2) });
    }
  };

  const makeCase = async (label, { closedAt = ago(181), terminalAt = closedAt, kind = 'SERVICE', phase = 'CLOSED', objects = false, resume = false, exchange = null } = {}) => {
    const at = (days, minutes = 0) => new Date(closedAt.getTime() - 20 * day + days * day + minutes * minute);
    const local = (value) => name(`${label}-${value}`);
    const outcome = resume ? 'RESUME' : 'CLOSE_UNFULFILLED';
    const f = {
      caseId: id(local('case')), postId: exchange?.postId ?? id(local('post')), swapId: exchange?.swapId ?? id(local('swap')), decisionId: id(local('decision')),
      reviewId: id(local('review')), noticeIds: ['requester', 'helper'].map((party) => id(local(`${party}-notice`))),
      appealIds: ['requester', 'helper'].map((party) => id(local(`${party}-appeal`))),
      adjudicatorId: id(local('adjudicator')), supervisorId: id(local('supervisor')), reviewerId: id(local('reviewer')),
      eventId: id(local('event')), deliveryId: id(local('delivery')), notificationId: id(local('notification')),
      submissionId: id(local('submission')), obligationId: kind === 'LOAN' ? id(local('obligation')) : null,
      returnSubmissionId: id(local('return-submission')), returnAssignmentId: id(local('return-assignment')),
      objectId: id(local('object')), derivedObjectId: id(local('derived-object')), closedAt, at,
    };
    if (!exchange) {
      await h.insert('posts', pilotPost(local('post'), { userId: actors.requester, neighborhoodId, createdAt: at(0), updatedAt: at(0) }));
      await h.insert('swap_items', pilotSwap(local('swap'), f.postId, { borrowerId: actors.requester, lenderId: actors.helper, neighborhoodId, createdAt: at(0), updatedAt: at(0) }));
      await h.insert('exchange_terms', terms(local('terms'), f.swapId, kind, 1, { proposerId: actors.helper, proposedAt: at(1), plannedStartAt: at(2), dueAt: kind === 'LOAN' ? at(18) : null }));
      for (const party of ['requester', 'helper']) await h.insert('terms_acknowledgments', statement(local(`${party}-terms`), f.swapId, actors[party], { statedAt: at(1, 1), recordedAt: at(1, 2) }));
      await h.update('swap_items', f.swapId, { status: 'ACCEPTED', currentAcceptedTermsId: id(local('terms')), version: 2 });
      await h.update('posts', f.postId, { availability: 'MATCHED', matchedSwapId: f.swapId, version: 2 });
      if (f.obligationId) await h.insert('exchange_obligations', { id: f.obligationId, swapId: f.swapId, termsVersion: 1, obligorId: actors.requester, recipientId: actors.helper, dueAt: at(18), openedAt: at(2) });
      for (const party of ['requester', 'helper']) await h.insert('exchange_confirmations', statement(local(`${party}-handover`), f.swapId, actors[party], { phase: 'HANDOVER', statedAt: at(2), recordedAt: at(2, 1) }));
      await h.update('swap_items', f.swapId, { status: 'ACTIVE', version: 3 });
    }
    const version = (await client.query('SELECT version FROM swap_items WHERE id=$1', [f.swapId])).rows[0].version;
    await h.update('swap_items', f.swapId, { caseHeld: true, version: version + 1 });
    await h.insert('dispute_cases', { id: f.caseId, swapId: f.swapId, neighborhoodId, openedById: actors.requester, purpose: 'ADJUDICATION', openedAt: at(3) });
    for (const [assignmentId, userId, purpose] of [[f.adjudicatorId, actors.moderator, 'ADJUDICATION'], [f.supervisorId, actors.moderator, 'SUPERVISED_STATEMENT'], [f.reviewerId, actors.reviewer, 'APPEAL_REVIEW']]) {
      await h.insert('case_assignments', { id: assignmentId, caseId: f.caseId, userId, purpose, grantedById: actors.cleaner, grantedAt: at(3, 2), conflictCheckedById: actors.checker, conflictCheckedAt: at(3, 1), conflictReference: 'W02_SYNTHETIC_INDEPENDENT_CONFLICT_CHECK' });
    }
    await h.insert('case_submissions', { id: f.submissionId, caseId: f.caseId, authorId: actors.requester, recordedById: actors.moderator, assignmentId: f.supervisorId, source: 'SUPERVISED', purpose: 'ADJUDICATION', visibility: 'RESTRICTED', protectedBody: Buffer.from('W02_SYNTHETIC_SEPARATELY_RETAINED_CASE_MATERIAL'), encryptionKeyRef: 'W02_SYNTHETIC_KEY', redactedSummary: 'W02 synthetic separate case submission', statementReference: 'W02_SYNTHETIC_CASE_STATEMENT', verificationReference: 'W02_SYNTHETIC_CASE_VERIFICATION', submittedAt: at(4), recordedAt: at(4, 1) });
    if (objects) {
      const object = { id: f.objectId, provider: 'LOCAL', bucket: 'w02-retention-private', key: `evidence/${hash(local('object-key'))}`, visibility: 'PRIVATE', size: '100', mediaType: 'image/png', checksum: hash(local('object-content')), createdById: actors.requester, purpose: 'CASE_EVIDENCE', createdAt: at(4), durableWrittenAt: at(4), retainUntil: at(50), purgeAfter: at(50) };
      await h.insert('stored_objects', object);
      await h.insert('case_evidence', { id: id(local('evidence')), caseId: f.caseId, submissionId: f.submissionId, storedObjectId: f.objectId, variant: 'ORIGINAL', visibility: 'RESTRICTED', submittedById: actors.requester, purpose: 'EVIDENCE_REVIEW', readPurpose: 'EVIDENCE_REVIEW', submittedAt: at(4, 1) });
      // An unlinked derived object is still part of this evidence's file family.
      await h.insert('stored_objects', { ...object, id: f.derivedObjectId, key: `evidence/${hash(local('derived-key'))}`, checksum: hash(local('derived-content')), variant: 'DERIVED', originalId: f.objectId });
    }
    if (phase === 'OPEN') return f;
    await h.update('dispute_cases', f.caseId, { phase: 'UNDER_REVIEW', version: 2 });
    await h.insert('dispute_decisions', { id: f.decisionId, caseId: f.caseId, version: 1, assignmentId: f.adjudicatorId, decidedById: actors.moderator, reason: `${privateMarker}: decision`, outcome, decidedAt: at(5) });
    await h.update('dispute_cases', f.caseId, { phase: 'DECISION_PROVISIONAL', version: 3 });
    await h.insert('decision_notices', { id: f.noticeIds[0], decisionId: f.decisionId, partyId: actors.requester, transport: 'SUPERVISED', recordedById: actors.moderator, assignmentId: f.supervisorId, verificationReference: `${privateMarker}: supervised notice`, notifiedAt: at(6), deadlineAt: at(13), recordedAt: at(6, 1) });
    await h.insert('outbox_events', { id: f.eventId, dedupKey: local('event'), eventType: 'DECISION_NOTICE', aggregateType: 'DECISION', aggregateId: f.decisionId, aggregateVersion: 1, purpose: 'CASE_REVIEW', createdAt: at(5), availableAt: at(5), retainUntil: at(185) });
    await h.insert('notifications', { id: f.notificationId, userId: actors.helper, title: `${privateMarker}: notice title`, message: `${privateMarker}: notice copy`, createdAt: at(7) });
    await h.insert('notification_deliveries', { id: f.deliveryId, eventId: f.eventId, recipientId: actors.helper, dedupKey: local('delivery'), eventVersion: 1, purpose: 'CASE_REVIEW', createdAt: at(5), retainUntil: at(185) });
    await h.update('notification_deliveries', f.deliveryId, { notificationId: f.notificationId, status: 'DELIVERED', attempts: 1, lastAttemptAt: at(7), deliveredAt: at(7) });
    await h.update('outbox_events', f.eventId, { status: 'DELIVERED', attempts: 1, processedAt: at(7) });
    await h.insert('decision_notices', { id: f.noticeIds[1], decisionId: f.decisionId, partyId: actors.helper, transport: 'APP', recordedById: actors.moderator, deliveryId: f.deliveryId, verificationReference: `${privateMarker}: app notice`, notifiedAt: at(7), deadlineAt: at(14), recordedAt: at(7, 1) });
    for (const [index, party] of ['requester', 'helper'].entries()) {
      await h.insert('appeal_submissions', { id: f.appealIds[index], decisionId: f.decisionId, partyId: actors[party], noticeId: f.noticeIds[index], recordedById: actors[party], source: 'SELF', reason: `${privateMarker}: ${party} appeal`, statementReference: `${privateMarker}: ${party} statement`, submittedAt: at(10 + index), recordedAt: at(10 + index, 1) });
    }
    await h.update('dispute_cases', f.caseId, { phase: 'APPEAL_REVIEW', version: 4 });
    if (phase === 'APPEAL_REVIEW') return f;
    await h.insert('appeal_reviews', { id: f.reviewId, decisionId: f.decisionId, assignmentId: f.reviewerId, reviewerId: actors.reviewer, findings: `${privateMarker}: consolidated findings`, outcome, windowClosedAt: at(14), finalizedAt: at(15), verificationReference: `${privateMarker}: review proof` });
    await h.update('dispute_cases', f.caseId, { phase: 'CLOSED', held: false, finalClosedAt: closedAt, finalOutcome: outcome, version: 5 });
    if (exchange) {
      const version = (await client.query('SELECT version FROM swap_items WHERE id=$1', [f.swapId])).rows[0].version;
      await h.update('swap_items', f.swapId, { caseHeld: false, version: version + 1 });
    } else if (resume) await h.update('swap_items', f.swapId, { caseHeld: false, version: 5 });
    else {
      await h.update('swap_items', f.swapId, { caseHeld: false, status: 'CANCELLED', terminalAt, terminalReason: 'CASE_CLOSED_UNFULFILLED', version: 5 });
      await h.update('posts', f.postId, { availability: 'CLOSED_UNFULFILLED', version: 3 });
    }
    return f;
  };

  const insertReturnProof = async (f) => {
    await h.insert('case_assignments', { id: f.returnAssignmentId, caseId: f.caseId, userId: actors.moderator, purpose: 'RETURN_HANDLING', grantedById: actors.cleaner, grantedAt: f.at(3, 2), conflictCheckedById: actors.checker, conflictCheckedAt: f.at(3, 1), conflictReference: 'W02_SYNTHETIC_INDEPENDENT_RETURN_CONFLICT_CHECK' });
    return h.insert('case_submissions', { id: f.returnSubmissionId, caseId: f.caseId, returnObligationId: f.obligationId, authorId: actors.requester, recordedById: actors.moderator, assignmentId: f.supervisorId, source: 'SUPERVISED', purpose: 'RETURN_HANDLING', visibility: 'RESTRICTED', statementReference: 'W02_SYNTHETIC_ACTUAL_RETURN_STATEMENT', verificationReference: 'W02_SYNTHETIC_ACTUAL_RETURN', submittedAt: f.at(16), recordedAt: f.at(16, 1) });
  };
  const cleanup = async (f, actorId = actors.cleaner, version = 5) => {
    const result = await client.query('SELECT * FROM public.w02_purge_decision_history($1,$2,$3)', [f.caseId, actorId, version]);
    assert.equal(result.rows.length, 1);
    return result.rows[0];
  };
  const spine = async (f) => (await client.query(`SELECT
    (SELECT to_jsonb(c) FROM dispute_cases c WHERE id=$1) AS c,
    (SELECT to_jsonb(s) FROM swap_items s WHERE id=$2) AS s,
    (SELECT to_jsonb(p) FROM posts p WHERE id=$3) AS p,
    (SELECT to_jsonb(sub) FROM case_submissions sub WHERE id=$4) AS submission,
    (SELECT jsonb_agg(to_jsonb(a) ORDER BY id) FROM case_assignments a WHERE "caseId"=$1) AS assignments,
    (SELECT to_jsonb(o) FROM exchange_obligations o WHERE id=$5) AS obligation,
    (SELECT to_jsonb(sub) FROM case_submissions sub WHERE id=$6) AS "returnSubmission",
    (SELECT jsonb_agg(to_jsonb(o) ORDER BY id) FROM stored_objects o WHERE id=ANY($7::text[])) AS objects,
    (SELECT jsonb_agg(to_jsonb(e) ORDER BY id) FROM case_evidence e WHERE "caseId"=$1) AS evidence,
    (SELECT jsonb_agg(to_jsonb(f) ORDER BY id) FROM exchange_confirmations f WHERE "swapId"=$2) AS confirmations`, [f.caseId, f.swapId, f.postId, f.submissionId, f.obligationId, f.returnSubmissionId, [f.objectId, f.derivedObjectId]])).rows[0];
  const assertPurged = async (f, receipt) => {
    for (const [table, ids] of [
      ['dispute_decisions', [f.decisionId]], ['decision_notices', f.noticeIds], ['appeal_submissions', f.appealIds], ['appeal_reviews', [f.reviewId]],
      ['outbox_events', [f.eventId]], ['notification_deliveries', [f.deliveryId]], ['notifications', [f.notificationId]],
    ]) {
      const result = await client.query(`SELECT count(*)::int AS n FROM "${table}" WHERE id=ANY($1::text[])`, [ids]);
      assert.equal(result.rows[0].n, 0, `${table} must retain neither the private content nor the identity links`);
    }
    const audit = (await client.query('SELECT * FROM audit_events WHERE id=$1', [receipt.receiptId])).rows[0];
    assert.ok(audit);
    assert.equal(audit.actorId, null);
    assert.equal(audit.actorReferenceHash, hash(actors.cleaner));
    assert.equal(audit.subjectReferenceHash, receiptHash(f.caseId));
    assert.equal(audit.subjectType, receiptSubject);
    assert.equal(audit.purpose, 'RETENTION');
    assert.equal(audit.resultCode, receiptResult);
    assert.deepEqual(audit.safeMetadata, { version: 1, count: 6, redacted: true });
    assert.equal(audit.retainUntil.getTime() - audit.occurredAt.getTime(), 180 * day);
    const serialized = JSON.stringify(audit);
    for (const privateValue of [privateMarker, f.caseId, f.decisionId, actors.requester, actors.helper, actors.moderator, actors.reviewer, actors.cleaner]) assert.equal(serialized.includes(privateValue), false);
    assert.ok(Math.abs(receipt.purgedAt.getTime() - now().getTime()) <= 1);
  };

  let expired;
  await h.good('RETENTION fixture: independent 181-day-old final case has verified notices, both appeals, independent review and terminal request/exchange', async () => {
    await seedActors();
    expired = await makeCase('expired', { objects: true });
    const proof = (await client.query(`SELECT c.phase, c.held, c."finalClosedAt", s.status, p.availability,
      (SELECT count(*)::int FROM decision_notices n WHERE n."decisionId"=$2 AND public.w02_verified_decision_notice(n)) AS notices,
      (SELECT count(*)::int FROM appeal_submissions WHERE "decisionId"=$2) AS appeals,
      (SELECT count(*)::int FROM appeal_reviews WHERE "decisionId"=$2) AS reviews
      FROM dispute_cases c JOIN swap_items s ON s.id=c."swapId" JOIN posts p ON p.id=s."postId" WHERE c.id=$1`, [expired.caseId, expired.decisionId])).rows[0];
    assert.equal(proof.phase, 'CLOSED');
    assert.equal(proof.held, false);
    assert.equal(proof.status, 'CANCELLED');
    assert.equal(proof.availability, 'CLOSED_UNFULFILLED');
    assert.equal(now().getTime() - proof.finalClosedAt.getTime(), 181 * day);
    assert.equal(proof.notices, 2);
    assert.equal(proof.appeals, 2);
    assert.equal(proof.reviews, 1);
  }, true);

  const available = (await client.query("SELECT to_regprocedure('public.w02_purge_decision_history(text,text,integer)') IS NOT NULL AS available")).rows[0].available;
  await h.probe('SPEC P2.3 retention: an eligible final history can actually remove its private findings and identity-linked rows', async () => {
    if (!available) {
      // Real old-schema RED: reach the existing append-only blocker using a
      // genuinely eligible leaf. Missing-function discovery never supplies RED.
      const deleted = await client.query('DELETE FROM appeal_reviews WHERE id=$1 RETURNING id', [expired.reviewId]);
      assert.equal(deleted.rowCount, 1);
      return;
    }
    const before = await spine(expired);
    const receipt = await cleanup(expired);
    assert.equal(receipt.replayed, false);
    await assertPurged(expired, receipt);
    assert.deepEqual(await spine(expired), before);
  });

  for (const [table, rowId, changes] of [
    ['dispute_decisions', expired.decisionId, { reason: 'W02_SYNTHETIC_REWRITE' }],
    ['decision_notices', expired.noticeIds[0], { verificationReference: 'W02_SYNTHETIC_REWRITE' }],
    ['appeal_submissions', expired.appealIds[0], { reason: 'W02_SYNTHETIC_REWRITE' }],
    ['appeal_reviews', expired.reviewId, { findings: 'W02_SYNTHETIC_REWRITE' }],
  ]) {
    await h.bad(`RETENTION: ordinary ${table} edits remain append-only even after day 180`, () => h.update(table, rowId, changes), expected('W02_APPEND_ONLY_HISTORY'));
    await h.bad(`RETENTION: ordinary ${table} DELETE remains forbidden even after day 180`, () => client.query(`DELETE FROM "${table}" WHERE id=$1`, [rowId]), expected('W02_APPEND_ONLY_HISTORY'));
  }
  await h.bad('RETENTION: a caller-set retention flag and actor ID cannot authorize DELETE', async () => {
    await client.query("SELECT set_config('w02.retention_authorized','true',true), set_config('w02.retention_case_id',$1,true), set_config('w02.retention_actor_id',$2,true)", [expired.caseId, actors.cleaner]);
    await client.query('DELETE FROM appeal_reviews WHERE id=$1', [expired.reviewId]);
  }, expected('W02_APPEND_ONLY_HISTORY'));

  // The lead first runs the actual append-only regression on the deployed W02
  // migrations. Extended new-interface checks start only after its discovery.
  if (!available) return;

  let early; let boundary; let open; let appealed; let returning; let resumed; let laterTerminal;
  await h.good('RETENTION fixtures: distinct age, finality, ongoing-exchange and outstanding-return boundaries', async () => {
    early = await makeCase('early', { closedAt: new Date(ago(180).getTime() + 1) });
    boundary = await makeCase('boundary', { closedAt: ago(180) });
    open = await makeCase('open', { phase: 'OPEN' });
    appealed = await makeCase('appealed', { phase: 'APPEAL_REVIEW' });
    returning = await makeCase('returning', { kind: 'LOAN' });
    resumed = await makeCase('resumed', { resume: true });
    laterTerminal = await makeCase('later-terminal', { terminalAt: ago(1) });
  }, true);
  await h.bad('RETENTION: final closure one millisecond short of 180 days is too early', () => cleanup(early), expected('W02_RETENTION_180_DAY_CLOCK'));
  await h.probe('RETENTION: exact 180-day final-closure boundary is eligible', async () => assertPurged(boundary, await cleanup(boundary)));
  await h.bad('RETENTION: old OPEN case is not final closure', () => cleanup(open, actors.cleaner, 1), expected('W02_RETENTION_NOT_FINAL'));
  await h.bad('RETENTION: old provisional decision with unreviewed consolidated appeals is not final closure', () => cleanup(appealed, actors.cleaner, 4), expected('W02_RETENTION_NOT_FINAL'));
  await h.bad('RETENTION: final RESUME case cannot purge while its exchange remains ACTIVE', () => cleanup(resumed), expected('W02_RETENTION_ONGOING_EXCHANGE'));
  await h.probe('RETENTION: 180-day clock uses immutable final case closure once the exchange is also terminal', async () => assertPurged(laterTerminal, await cleanup(laterTerminal)));
  await h.bad('RETENTION: outstanding actual return blocks purge even on an old CANCELLED exchange', () => cleanup(returning), expected('W02_RETENTION_OUTSTANDING_RETURN'));
  for (const [label, f] of [['ongoing', open], ['closed', boundary]]) await h.bad(`RETENTION: direct deletion of ${label} case submissions cannot erase the retained spine`, () => client.query('DELETE FROM case_submissions WHERE id=$1', [f.submissionId]), expected('W02_APPEND_ONLY_HISTORY'));
  await h.bad('RETENTION: a typed proof of an OPEN return obligation cannot be directly deleted', async () => {
    await insertReturnProof(returning);
    await client.query('DELETE FROM case_submissions WHERE id=$1', [returning.returnSubmissionId]);
  }, expected('W02_APPEND_ONLY_HISTORY'));
  await h.bad('RETENTION: setting purgedAt on a bodyless typed return proof cannot invalidate it', async () => {
    await insertReturnProof(returning);
    await h.update('case_submissions', returning.returnSubmissionId, { purgedAt: now() });
  }, expected('W02_RETENTION_RETURN_PROOF_PRESERVED'));
  await h.probe('RETENTION: decision cleanup preserves independent verified return and survives later recorder revocation', async () => {
    const proof = await insertReturnProof(returning);
    await h.update('exchange_obligations', returning.obligationId, { status: 'SATISFIED', returnedAt: proof.submittedAt, verifiedById: proof.recordedById, verificationReference: proof.verificationReference });
    for (const assignmentId of [returning.supervisorId, returning.returnAssignmentId]) await h.update('case_assignments', assignmentId, { revokedAt: ago(1), revokedById: actors.cleaner, revocationReason: 'W02_SYNTHETIC_HISTORICAL_RETURN_REVOKED' });
    await h.update('users', actors.moderator, { role: 'user', accountStatus: 'BLOCKED' });
    const before = await spine(returning);
    assert.equal(before.obligation.status, 'SATISFIED');
    assert.equal(before.obligation.returnConfirmationId, null);
    assert.equal(before.returnSubmission.returnObligationId, returning.obligationId);
    assert.equal(before.returnSubmission.purgedAt, null);
    assert.equal(before.confirmations.some((f) => f.phase === 'FULFILLMENT'), false);
    await assertPurged(returning, await cleanup(returning));
    assert.deepEqual(await spine(returning), before);
  });
  await h.bad('RETENTION: immutable closure cannot be backdated to qualify a recent case', () => h.update('dispute_cases', early.caseId, { finalClosedAt: ago(181), version: 6 }), expected('W02_CASE_FINALITY_VERSION_IMMUTABLE'));
  await h.bad('RETENTION: stale case version is rejected', () => cleanup(expired, actors.cleaner, 4), expected('W02_RETENTION_CASE_VERSION'));
  await h.bad('RETENTION: invalidated notice proof cannot authorize destruction of final history', async () => {
    await h.update('notification_deliveries', expired.deliveryId, { status: 'INVALIDATED', invalidatedAt: now() });
    await cleanup(expired);
  }, expected('W02_RETENTION_FINAL_PROOF'));
  await h.bad('RETENTION: a new held case on the same exchange protects the old history', async () => {
    await h.update('swap_items', expired.swapId, { caseHeld: true, version: 6 });
    await h.insert('dispute_cases', { id: key('later-case'), swapId: expired.swapId, neighborhoodId, openedById: actors.helper, purpose: 'RETURN_HANDLING', openedAt: now() });
    await cleanup(expired);
  }, expected('W02_RETENTION_ONGOING_CASE'), true);
  await h.bad('RETENTION: an explicit return-handling reservation protects history without trusting a missing OPEN row', async () => {
    await h.update('swap_items', expired.swapId, { obligationHeld: true, version: 6 });
    await cleanup(expired);
  }, expected('W02_RETENTION_OUTSTANDING_RETURN'), true);

  const hold = (label, scope = {}, overrides = {}) => ({ id: key(`${label}-hold`), purpose: 'LEGAL', ownerId: actors.cleaner, authorizedById: actors.cleaner, reasonCode: 'W02_SYNTHETIC_BOUNDED_LEGAL', createdAt: ago(5), reviewAt: ago(3), expiresAt: new Date(now().getTime() + 2 * day), ...scope, ...overrides });
  await h.bad('SPEC final P1 minimized: a case legal hold prevents receipt-backed purge of its unlinked derived evidence', async () => {
    const receiptHash = hash('W02_SYNTHETIC_DERIVED_PROVIDER_RECEIPT');
    const taskId = key('held-derived-purge-task');
    await h.insert('purge_tasks', { id: taskId, storedObjectId: expired.derivedObjectId, objectReferenceHash: hash(expired.derivedObjectId), dedupKey: name('held-derived-purge-task'), purpose: 'CASE_EVIDENCE', eligibleAt: expired.at(50), createdAt: expired.at(50), retentionLedgerVersion: 1 });
    await h.insert('retention_holds', hold('held-derived-case', { caseId: expired.caseId }));
    await h.update('stored_objects', expired.derivedObjectId, { key: null, deletionPendingAt: now(), deletedAt: now(), deletionReceiptHash: receiptHash });
    await h.update('purge_tasks', taskId, { status: 'SUCCEEDED', attempts: 1, lastAttemptAt: now(), completedAt: now(), holdCheckedAt: now(), receiptHash, storedObjectId: null });
  }, expected('W02_COMMITTED_HOLD_PREVENTS_PURGE'), true);

  const siblingObject = async (f, label) => {
    const original = (await client.query('SELECT * FROM stored_objects WHERE id=$1', [f.objectId])).rows[0];
    return h.insert('stored_objects', { ...original, id: key(`${label}-sibling`), key: `evidence/${hash(name(`${label}-sibling-key`))}`, checksum: hash(name(`${label}-sibling-content`)), variant: 'REDACTED', originalId: f.objectId });
  };
  const purgeObject = async (f, label, objectId = f.derivedObjectId) => {
    const receiptHash = hash(name(`${label}-provider-receipt`));
    const taskId = key(`${label}-purge-task`);
    // Independently elapsed object clocks expose inherited family eligibility;
    // a recent case must not be masked by a future object-level purgeAfter.
    await h.update('stored_objects', objectId, { retainUntil: ago(1), purgeAfter: ago(1) });
    await h.insert('purge_tasks', { id: taskId, storedObjectId: objectId, objectReferenceHash: hash(objectId), dedupKey: name(`${label}-purge-task`), purpose: 'CASE_EVIDENCE', eligibleAt: ago(1), createdAt: ago(1), retentionLedgerVersion: 1 });
    const object = await h.update('stored_objects', objectId, { key: null, deletionPendingAt: now(), deletedAt: now(), deletionReceiptHash: receiptHash });
    const task = await h.update('purge_tasks', taskId, { status: 'SUCCEEDED', attempts: 1, lastAttemptAt: now(), completedAt: now(), holdCheckedAt: now(), receiptHash, storedObjectId: null });
    assert.equal(object.key, null);
    assert.equal(object.deletedAt.getTime(), now().getTime());
    assert.equal(task.status, 'SUCCEEDED');
    assert.equal(task.storedObjectId, null);
  };
  for (const [label, scope] of [
    ['original', { storedObjectId: expired.objectId }], ['exchange', { swapId: expired.swapId }],
    ['target', { storedObjectId: expired.derivedObjectId }],
  ]) await h.bad(`SPEC final P1: active ${label} hold protects unlinked derived evidence`, async () => {
    await h.insert('retention_holds', hold(`family-${label}`, scope));
    await purgeObject(expired, `family-${label}`);
  }, expected('W02_COMMITTED_HOLD_PREVENTS_PURGE'), true);
  await h.bad('SPEC final P1: a redacted sibling hold protects unlinked derived evidence', async () => {
    const sibling = await siblingObject(expired, 'family-sibling-held');
    await h.insert('retention_holds', hold('family-sibling', { storedObjectId: sibling.id }));
    await purgeObject(expired, 'family-sibling');
  }, expected('W02_COMMITTED_HOLD_PREVENTS_PURGE'), true);
  await h.bad('SPEC final P1: a sibling hold also protects the original', async () => {
    const sibling = await siblingObject(expired, 'family-original-held');
    await h.insert('retention_holds', hold('family-original', { storedObjectId: sibling.id }));
    await purgeObject(expired, 'family-original', expired.objectId);
  }, expected('W02_COMMITTED_HOLD_PREVENTS_PURGE'), true);
  await h.bad('SPEC final P1: a closed related case with no direct evidence link still protects the family under legal hold', async () => {
    const related = await makeCase('family-related-held', { exchange: expired, closedAt: ago(31) });
    await h.insert('retention_holds', hold('family-related', { caseId: related.caseId }));
    await purgeObject(expired, 'family-related');
  }, expected('W02_COMMITTED_HOLD_PREVENTS_PURGE'), true);
  await h.bad('SPEC final P1: an open related case protects the family without a direct evidence link', async () => {
    await makeCase('family-related-open', { exchange: expired, phase: 'OPEN' });
    await purgeObject(expired, 'family-related-open');
  }, expected('W02_FINAL_CLOSURE_ATTACHMENT_CLOCK'), true);
  for (const phase of ['OPEN', 'APPEAL_REVIEW']) await h.bad(`SPEC final P1: inherited ${phase} eligibility blocks an elapsed derived-object clock`, async () => {
    const f = await makeCase(`family-${phase.toLowerCase()}`, { phase, objects: true });
    await purgeObject(f, `family-${phase.toLowerCase()}`);
  }, expected('W02_FINAL_CLOSURE_ATTACHMENT_CLOCK'), true);
  await h.bad('SPEC final P1: final closure one millisecond short of 30 days blocks derived evidence', async () => {
    const f = await makeCase('family-early', { closedAt: new Date(ago(30).getTime() + 1), objects: true });
    await purgeObject(f, 'family-early');
  }, expected('W02_FINAL_CLOSURE_ATTACHMENT_CLOCK'), true);
  await h.probe('SPEC final P1: exact 30-day final closure permits receipt-backed derived purge', async () => {
    const f = await makeCase('family-boundary', { closedAt: ago(30), objects: true });
    await purgeObject(f, 'family-boundary');
  });
  await h.bad('SPEC final P1: an OPEN return obligation protects derived evidence after final cancellation', async () => {
    const f = await makeCase('family-open-return', { kind: 'LOAN', objects: true });
    await purgeObject(f, 'family-open-return');
  }, expected('W02_OBJECT_FAMILY_OUTSTANDING_WORK'), true);
  await h.bad('SPEC final P1: an obligation reservation protects derived evidence without trusting a missing OPEN row', async () => {
    await h.update('swap_items', expired.swapId, { obligationHeld: true, version: 6 });
    await purgeObject(expired, 'family-return-reservation');
  }, expected('W02_OBJECT_FAMILY_OUTSTANDING_WORK'), true);
  await h.bad('SPEC final P1: a future hold release cannot permit derived purge today', async () => {
    await h.insert('retention_holds', hold('family-future-release', { caseId: expired.caseId }, { releasedAt: new Date(now().getTime() + day), releasedById: actors.cleaner, releaseReason: 'W02_SYNTHETIC_FUTURE_RELEASE' }));
    await purgeObject(expired, 'family-future-release');
  }, expected('W02_COMMITTED_HOLD_PREVENTS_PURGE'), true);
  for (const [label, overrides] of [
    ['expired', { expiresAt: ago(1) }], ['exact-expiry', { expiresAt: now() }],
    ['released', { releasedAt: ago(1), releasedById: actors.cleaner, releaseReason: 'W02_SYNTHETIC_EXPLICIT_RELEASE' }],
    ['exact-release', { releasedAt: now(), releasedById: actors.cleaner, releaseReason: 'W02_SYNTHETIC_EXPLICIT_RELEASE' }],
  ]) await h.probe(`SPEC final P1: ${label} related-case hold permits current derived purge`, async () => {
    const related = await makeCase(`family-related-${label}`, { exchange: expired, closedAt: ago(31) });
    await h.insert('retention_holds', hold(`family-${label}`, { caseId: related.caseId }, overrides));
    await purgeObject(expired, `family-${label}`);
  });
  await h.probe('SPEC final P1: an unrelated open-case legal hold does not retain this expired family forever', async () => {
    await h.insert('retention_holds', hold('family-unrelated', { caseId: open.caseId }));
    await purgeObject(expired, 'family-unrelated');
  });
  await h.probe('SPEC final P1: no-hold cleanup purges derived and redacted siblings before the original with exact receipts', async () => {
    const sibling = await siblingObject(expired, 'family-all');
    await purgeObject(expired, 'family-all-derived');
    await purgeObject(expired, 'family-all-redacted', sibling.id);
    await purgeObject(expired, 'family-all-original', expired.objectId);
  });
  // SPEC final P2.3: expired content minimization must not depend on the
  // historical recorder's assignment remaining current, and a satisfied typed
  // return proof may clear its protected body after the retention gates.
  let minimized;
  await h.good('SPEC final P2.3 fixture: satisfied typed return proof with a protected body on an expired closed loan', async () => {
    minimized = await makeCase('minimized', { kind: 'LOAN' });
    await h.insert('case_assignments', { id: minimized.returnAssignmentId, caseId: minimized.caseId, userId: actors.moderator, purpose: 'RETURN_HANDLING', grantedById: actors.cleaner, grantedAt: minimized.at(3, 2), conflictCheckedById: actors.checker, conflictCheckedAt: minimized.at(3, 1), conflictReference: 'W02_SYNTHETIC_INDEPENDENT_RETURN_CONFLICT_CHECK' });
    const proof = await h.insert('case_submissions', { id: minimized.returnSubmissionId, caseId: minimized.caseId, returnObligationId: minimized.obligationId, authorId: actors.requester, recordedById: actors.moderator, assignmentId: minimized.supervisorId, source: 'SUPERVISED', purpose: 'RETURN_HANDLING', visibility: 'RESTRICTED', protectedBody: Buffer.from('W02_SYNTHETIC_RETURN_PROOF_BODY'), encryptionKeyRef: 'W02_SYNTHETIC_KEY', statementReference: 'W02_SYNTHETIC_ACTUAL_RETURN_STATEMENT', verificationReference: 'W02_SYNTHETIC_ACTUAL_RETURN', submittedAt: minimized.at(16), recordedAt: minimized.at(16, 1) });
    await h.update('exchange_obligations', minimized.obligationId, { status: 'SATISFIED', returnedAt: proof.submittedAt, verifiedById: proof.recordedById, verificationReference: proof.verificationReference });
  });
  const assertMinimizedProof = async () => {
    const row = (await client.query('SELECT "returnObligationId","verificationReference","protectedBody","encryptionKeyRef","purgedAt" FROM case_submissions WHERE id=$1', [minimized.returnSubmissionId])).rows[0];
    assert.equal(row.returnObligationId, minimized.obligationId);
    assert.equal(row.verificationReference, 'W02_SYNTHETIC_ACTUAL_RETURN');
    assert.equal(row.protectedBody, null);
    assert.equal(row.encryptionKeyRef, null);
    assert.ok(row.purgedAt);
    const obligation = (await client.query('SELECT status FROM exchange_obligations WHERE id=$1', [minimized.obligationId])).rows[0];
    assert.equal(obligation.status, 'SATISFIED');
  };
  const minimizeProof = () => h.update('case_submissions', minimized.returnSubmissionId, { protectedBody: null, encryptionKeyRef: null, purgeAfter: now(), purgedAt: now() });
  await h.probe('SPEC final P2.3: a satisfied proof body minimizes while its live assignments are still current', async () => {
    await minimizeProof();
    await assertMinimizedProof();
  });
  await h.probe('SPEC final P2.3: a satisfied proof body minimizes after both recorder assignments are revoked', async () => {
    for (const assignmentId of [minimized.supervisorId, minimized.returnAssignmentId]) await h.update('case_assignments', assignmentId, { revokedAt: ago(1), revokedById: actors.cleaner, revocationReason: 'W02_SYNTHETIC_HISTORICAL_RETURN_REVOKED' });
    await minimizeProof();
    await assertMinimizedProof();
  });
  await h.probe('SPEC final P2.3: an expired ordinary submission body minimizes after recorder revocation', async () => {
    await h.update('case_assignments', minimized.supervisorId, { revokedAt: ago(1), revokedById: actors.cleaner, revocationReason: 'W02_SYNTHETIC_HISTORICAL_ASSIGNMENT_REVOKED' });
    const row = await h.update('case_submissions', minimized.submissionId, { protectedBody: null, encryptionKeyRef: null, purgeAfter: now(), purgedAt: now() });
    assert.equal(row.protectedBody, null);
    assert.equal(row.encryptionKeyRef, null);
    assert.ok(row.purgedAt);
  });
  await h.bad('SPEC final P2.3: an active hold keeps the satisfied proof body unminimized', async () => {
    await h.insert('retention_holds', hold('minimized-proof', { caseId: minimized.caseId }));
    await minimizeProof();
  }, expected('W02_RETENTION_RETURN_PROOF_PRESERVED'));
  await h.bad('SPEC final P2.3: body minimization is denied while the 30-day attachment clock is still running', async () => {
    const f = await makeCase('minimized-early', { kind: 'LOAN', closedAt: ago(10) });
    await h.insert('case_assignments', { id: f.returnAssignmentId, caseId: f.caseId, userId: actors.moderator, purpose: 'RETURN_HANDLING', grantedById: actors.cleaner, grantedAt: f.at(3, 2), conflictCheckedById: actors.checker, conflictCheckedAt: f.at(3, 1), conflictReference: 'W02_SYNTHETIC_INDEPENDENT_RETURN_CONFLICT_CHECK' });
    const proof = await h.insert('case_submissions', { id: f.returnSubmissionId, caseId: f.caseId, returnObligationId: f.obligationId, authorId: actors.requester, recordedById: actors.moderator, assignmentId: f.supervisorId, source: 'SUPERVISED', purpose: 'RETURN_HANDLING', visibility: 'RESTRICTED', protectedBody: Buffer.from('W02_SYNTHETIC_RETURN_PROOF_BODY'), encryptionKeyRef: 'W02_SYNTHETIC_KEY', statementReference: 'W02_SYNTHETIC_ACTUAL_RETURN_STATEMENT', verificationReference: 'W02_SYNTHETIC_ACTUAL_RETURN', submittedAt: f.at(16), recordedAt: f.at(16, 1) });
    await h.update('exchange_obligations', f.obligationId, { status: 'SATISFIED', returnedAt: proof.submittedAt, verifiedById: proof.recordedById, verificationReference: proof.verificationReference });
    await h.update('case_submissions', f.returnSubmissionId, { protectedBody: null, encryptionKeyRef: null, purgeAfter: now(), purgedAt: now() });
  }, expected('W02_RETENTION_RETURN_PROOF_PRESERVED'));
  for (const [label, scope] of [
    ['case', { caseId: expired.caseId }], ['exchange', { swapId: expired.swapId }],
    ['evidence-object', { storedObjectId: expired.objectId }], ['unlinked-derived-object', { storedObjectId: expired.derivedObjectId }],
  ]) await h.bad(`RETENTION: active ${label} legal hold prevents purge`, async () => {
    await h.insert('retention_holds', hold(label, scope));
    await cleanup(expired);
  }, expected('W02_RETENTION_ACTIVE_HOLD'), true);
  await h.bad('RETENTION: a future-dated release cannot make a currently applicable hold disappear', async () => {
    await h.insert('retention_holds', hold('future-release', { caseId: expired.caseId }, { releasedAt: new Date(now().getTime() + day), releasedById: actors.cleaner, releaseReason: 'W02_SYNTHETIC_FUTURE_RELEASE' }));
    await cleanup(expired);
  }, expected('W02_RETENTION_ACTIVE_HOLD'), true);
  for (const [label, overrides] of [
    ['expired', { expiresAt: ago(1) }],
    ['explicitly released', { releasedAt: ago(1), releasedById: actors.cleaner, releaseReason: 'W02_SYNTHETIC_EXPLICIT_RELEASE' }],
  ]) await h.probe(`RETENTION: ${label} hold permits current valid cleanup`, async () => {
    await h.insert('retention_holds', hold(label.replaceAll(' ', '-'), { caseId: expired.caseId }, overrides));
    await assertPurged(expired, await cleanup(expired));
  });

  for (const actor of ['requester', 'moderator']) await h.bad(`RETENTION: ${actor} cannot authorize cleanup`, () => cleanup(expired, actors[actor]), authorization);
  for (const [label, changes] of [['blocked', { accountStatus: 'BLOCKED' }], ['archived', { archivedAt: now() }], ['revoked admission', { admission: 'REVOKED' }], ['demoted', { role: 'committee' }]]) {
    await h.bad(`RETENTION: ${label} current cleanup actor is rejected`, async () => {
      await h.update('users', actors.cleaner, changes);
      await cleanup(expired);
    }, authorization);
  }
  await h.bad('RETENTION: Super Admin role does not authorize purging the actor own case', async () => {
    await h.update('users', actors.requester, { role: 'super_admin' });
    await cleanup(expired, actors.requester);
  }, authorization);
  await h.probe('RETENTION: revoked assignments and blocked/demoted historical actors do not veto authorized cleanup', async () => {
    for (const assignmentId of [expired.adjudicatorId, expired.supervisorId, expired.reviewerId]) await h.update('case_assignments', assignmentId, { revokedAt: ago(1), revokedById: actors.cleaner, revocationReason: 'W02_SYNTHETIC_HISTORICAL_ASSIGNMENT_REVOKED' });
    await h.update('committee_assignments', key('moderator-jurisdiction'), { revokedAt: ago(1), revokedById: actors.cleaner, revocationReason: 'W02_SYNTHETIC_JURISDICTION_REVOKED' });
    for (const actor of ['moderator', 'reviewer']) await h.update('users', actors[actor], { role: 'user', accountStatus: 'BLOCKED' });
    const before = await spine(expired);
    await assertPurged(expired, await cleanup(expired));
    assert.deepEqual(await spine(expired), before);
  });
  await h.probe('RETENTION: retry returns one original non-content receipt and performs no second purge', async () => {
    const first = await cleanup(expired);
    const second = await cleanup(expired);
    assert.equal(first.replayed, false);
    assert.equal(second.replayed, true);
    assert.equal(second.receiptId, first.receiptId);
    assert.equal(second.purgedAt.getTime(), first.purgedAt.getTime());
    await assertPurged(expired, second);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM audit_events WHERE "subjectType"=$1 AND "subjectReferenceHash"=$2 AND "resultCode"=$3', [receiptSubject, receiptHash(expired.caseId), receiptResult])).rows[0].n, 1);
  });
  await h.bad('RETENTION: replay rechecks current authorization', async () => {
    await cleanup(expired);
    await h.update('users', actors.cleaner, { accountStatus: 'BLOCKED' });
    await cleanup(expired);
  }, authorization, true);
  await h.bad('RETENTION: successful cleanup cannot be followed by re-inserting private decision history', async () => {
    await cleanup(expired);
    await h.insert('dispute_decisions', { id: key('resurrected-decision'), caseId: expired.caseId, version: 2, assignmentId: expired.adjudicatorId, decidedById: actors.moderator, reason: privateMarker, outcome: 'CLOSE_UNFULFILLED', decidedAt: expired.at(5) });
  }, expected('W02_RETENTION_HISTORY_ALREADY_PURGED'), true);
  await h.bad('RETENTION: late backdated appeal cannot change an already final history', () => h.insert('appeal_submissions', { id: key('late-backdated-appeal'), decisionId: expired.decisionId, partyId: actors.requester, noticeId: expired.noticeIds[0], recordedById: actors.requester, source: 'SELF', reason: privateMarker, statementReference: 'W02_SYNTHETIC_LATE_BACKDATED_APPEAL', submittedAt: expired.at(10), recordedAt: expired.at(10, 1) }), expected('W02_RETENTION_CLOSED_HISTORY'));
  await h.bad('RETENTION: a stale outbox replay cannot recreate notification copies after decision purge', async () => {
    await cleanup(expired);
    await h.insert('outbox_events', { id: key('resurrected-event'), dedupKey: name('resurrected-event'), eventType: 'DECISION_NOTICE', aggregateType: 'DECISION', aggregateId: expired.decisionId, aggregateVersion: 1, purpose: 'CASE_REVIEW', createdAt: now(), availableAt: now(), retainUntil: new Date(now().getTime() + 180 * day) });
  }, expected('W02_RETENTION_DECISION_REQUIRED'), true);
  await h.probe('RETENTION: a notification shared with unrelated history blocks atomically without a success receipt', async () => {
    const eventId = key('shared-account-event');
    const deliveryId = key('shared-account-delivery');
    await h.insert('outbox_events', { id: eventId, dedupKey: name('shared-account-event'), eventType: 'ACCOUNT_ACTION', aggregateType: 'USER', aggregateId: actors.helper, aggregateVersion: 1, purpose: 'ADMINISTRATION', createdAt: now(), availableAt: now(), retainUntil: new Date(now().getTime() + 180 * day) });
    await h.insert('notification_deliveries', { id: deliveryId, eventId, recipientId: actors.helper, notificationId: expired.notificationId, dedupKey: name('shared-account-delivery'), eventVersion: 1, purpose: 'ADMINISTRATION', createdAt: now(), retainUntil: new Date(now().getTime() + 180 * day) });
    await client.query('SAVEPOINT w02_retention_shared_copy');
    await assert.rejects(() => cleanup(expired), (error) => error.code === '23514' && error.message === 'W02_RETENTION_SHARED_NOTIFICATION');
    await client.query('ROLLBACK TO SAVEPOINT w02_retention_shared_copy');
    await client.query('RELEASE SAVEPOINT w02_retention_shared_copy');
    assert.equal((await client.query('SELECT count(*)::int AS n FROM audit_events WHERE "subjectType"=$1 AND "subjectReferenceHash"=$2', [receiptSubject, receiptHash(expired.caseId)])).rows[0].n, 0);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM appeal_reviews WHERE id=$1', [expired.reviewId])).rows[0].n, 1);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM notification_deliveries WHERE id=ANY($1::text[])', [[expired.deliveryId, deliveryId]])).rows[0].n, 2);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM notifications WHERE id=$1', [expired.notificationId])).rows[0].n, 1);
  });

  await h.bad('RETENTION: an ordinary audit INSERT cannot forge a purge receipt', () => h.insert('audit_events', { id: key('forged-receipt'), actorReferenceHash: hash(actors.cleaner), purpose: 'RETENTION', subjectType: receiptSubject, subjectReferenceHash: receiptHash(expired.caseId), resultCode: receiptResult, safeMetadata: { version: 1, count: 6, redacted: true }, occurredAt: now(), retainUntil: new Date(now().getTime() + 180 * day) }), { codes: ['42501'], signal: 'W02_RETENTION_RECEIPT_PROTECTED' });
  for (const operation of ['UPDATE', 'DELETE']) await h.bad(`RETENTION: the non-content ${operation === 'UPDATE' ? 'receipt cannot be rewritten' : 'receipt cannot be removed to reopen history'}`, async () => {
    const receipt = await cleanup(expired);
    await client.query(operation === 'UPDATE' ? 'UPDATE audit_events SET "subjectType"=$2 WHERE id=$1' : 'DELETE FROM audit_events WHERE id=$1', operation === 'UPDATE' ? [receipt.receiptId, 'OTHER_HISTORY'] : [receipt.receiptId]);
  }, { codes: ['42501'], signal: 'W02_RETENTION_RECEIPT_PROTECTED' }, true);
  for (const table of ['case_submissions', 'audit_events']) await h.bad(`RETENTION: TRUNCATE ${table} cannot bypass proof or receipt protection`, () => client.query(`TRUNCATE "${table}" CASCADE`), expected('W02_APPEND_ONLY_HISTORY'));

  // A separate database principal tests EXECUTE and SET ROLE behavior rather
  // than confusing a valid application actor ID with SQL execution authority.
  // SET ROLE alone retains W00's superuser session_user and is not sufficient.
  const untrustedRole = 'w02_retention_contract_untrusted';
  const callerRole = 'w02_retention_contract_caller';
  await h.good('RETENTION privilege fixture: rollback-scoped untrusted and EXECUTE-only SQL roles', async () => {
    for (const role of [untrustedRole, callerRole]) {
      await client.query(`CREATE ROLE ${role} NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`);
      await client.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
    }
    await client.query(`GRANT EXECUTE ON FUNCTION public.w02_purge_decision_history(text,text,integer) TO ${callerRole}`);
    await client.query('SAVEPOINT w02_retention_role_prerequisite');
    await client.query(`SET LOCAL SESSION AUTHORIZATION ${untrustedRole}`);
    const identity = (await client.query("SELECT current_user AS actor, session_user AS session, has_function_privilege(current_user, 'public.w02_purge_decision_history(text,text,integer)', 'EXECUTE') AS allowed")).rows[0];
    assert.equal(identity.actor, untrustedRole);
    assert.equal(identity.session, untrustedRole);
    assert.equal(identity.allowed, false);
    await client.query('ROLLBACK TO SAVEPOINT w02_retention_role_prerequisite');
    await client.query('RELEASE SAVEPOINT w02_retention_role_prerequisite');
  });
  await h.bad('RETENTION: an untrusted SQL caller cannot invoke cleanup by supplying an authorized actor ID', async () => {
    await client.query(`SET LOCAL SESSION AUTHORIZATION ${untrustedRole}`);
    await cleanup(expired);
  }, { codes: ['42501'] });
  for (const role of [untrustedRole, callerRole]) await h.bad(`RETENTION: ${role} cannot assume the isolated retention executor`, async () => {
    await client.query(`SET LOCAL SESSION AUTHORIZATION ${role}`);
    await client.query('SET LOCAL ROLE w02_retention_executor');
  }, { codes: ['42501'] });
  await h.bad('RETENTION: EXECUTE privilege alone cannot issue arbitrary history DELETE', async () => {
    await client.query(`SET LOCAL SESSION AUTHORIZATION ${callerRole}`);
    await client.query('DELETE FROM appeal_reviews WHERE id=$1', [expired.reviewId]);
  }, { codes: ['42501'] });
  await h.probe('RETENTION: an EXECUTE-only caller can use the guarded definer with a valid application actor', async () => {
    await client.query(`SET LOCAL SESSION AUTHORIZATION ${callerRole}`);
    const receipt = await cleanup(expired);
    assert.equal(receipt.replayed, false);
    await client.query('SET LOCAL SESSION AUTHORIZATION DEFAULT');
    await assertPurged(expired, receipt);
  });
}

module.exports = { runRetentionContracts };
