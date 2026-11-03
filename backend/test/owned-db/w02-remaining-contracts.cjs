const assert = require('node:assert/strict');

// Runs only inside the W00-owned transaction; no connection or environment access.
async function runRemainingContracts({ client, h, users, nb, at, now, pilotPost, pilotSwap, statement, terms, id }) {
  const loan = id('remaining-loan');
  const obligation = id('remaining-obligation');
  const caseId = id('remaining-case');
  const assignment = (purpose) => ({ id: id(`remaining-${purpose}`), caseId, userId: users.committee, purpose, grantedById: users.superAdmin, grantedAt: at(2), conflictCheckedById: users.reviewer, conflictCheckedAt: at(2), conflictReference: 'W02_SYNTHETIC_CONFLICT_CHECK' });
  await h.good('Remaining return fixture: one handover, held ACCEPTED loan and assigned recorder', async () => {
    await h.insert('posts', pilotPost('remaining-post'));
    await h.insert('swap_items', pilotSwap('remaining-loan', id('remaining-post')));
    await h.insert('exchange_terms', terms('remaining-terms', loan));
    for (const actor of ['requester', 'helper']) await h.insert('terms_acknowledgments', statement(`remaining-${actor}-terms`, loan, users[actor]));
    await h.update('swap_items', loan, { status: 'ACCEPTED', currentAcceptedTermsId: id('remaining-terms'), version: 2 });
    await h.update('posts', id('remaining-post'), { availability: 'MATCHED', matchedSwapId: loan, version: 2 });
    await h.insert('exchange_obligations', { id: obligation, swapId: loan, termsVersion: 1, obligorId: users.requester, recipientId: users.helper, dueAt: at(7), openedAt: at(1) });
    await h.insert('exchange_confirmations', statement('remaining-one-start', loan, users.requester, { phase: 'HANDOVER', statedAt: at(1), recordedAt: at(1, 1) }));
    await h.update('swap_items', loan, { caseHeld: true, version: 3 });
    await h.insert('dispute_cases', { id: caseId, swapId: loan, neighborhoodId: nb, openedById: users.requester, purpose: 'RETURN_HANDLING', openedAt: at(2) });
    await h.insert('case_assignments', assignment('SUPERVISED_STATEMENT'));
    await h.insert('case_assignments', assignment('RETURN_HANDLING'));
  });
  const proof = { id: id('remaining-return-proof'), caseId, returnObligationId: obligation, authorId: users.requester, recordedById: users.committee, assignmentId: id('remaining-SUPERVISED_STATEMENT'), source: 'SUPERVISED', purpose: 'RETURN_HANDLING', visibility: 'RESTRICTED', statementReference: 'W02_SYNTHETIC_ACTUAL_RETURN_STATEMENT', verificationReference: 'W02_SYNTHETIC_ACTUAL_RETURN', submittedAt: at(3), recordedAt: at(3, 1) };
  const satisfied = { status: 'SATISFIED', returnedAt: proof.submittedAt, verifiedById: users.committee, verificationReference: proof.verificationReference };
  const returnItem = async () => {
    await h.insert('case_submissions', proof);
    return h.update('exchange_obligations', obligation, satisfied);
  };
  const purposes = ['SUPERVISED_STATEMENT', 'RETURN_HANDLING'];
  const assignmentGroups = [...purposes.map((purpose) => [purpose]), purposes];
  const revokeAssignments = async (group, revokedAt) => {
    for (const purpose of group) await h.update('case_assignments', id(`remaining-${purpose}`), { revokedAt, revokedById: users.superAdmin, revocationReason: 'W02_SYNTHETIC_AUTHORITY_REVOCATION' });
  };
  const assertRecordedReturn = async (returned) => {
    assert.equal(returned.status, 'SATISFIED');
    assert.equal(returned.returnConfirmationId, null);
    assert.equal(returned.returnedAt.getTime(), proof.submittedAt.getTime());
    assert.equal(returned.verifiedById, proof.recordedById);
    assert.equal(returned.verificationReference, proof.verificationReference);
    const storedProof = (await client.query('SELECT id,"authorId","recordedById","assignmentId","submittedAt","recordedAt","verificationReference" FROM case_submissions WHERE "returnObligationId"=$1', [obligation])).rows;
    assert.equal(storedProof.length, 1);
    assert.deepEqual(storedProof[0], Object.fromEntries(['id', 'authorId', 'recordedById', 'assignmentId', 'submittedAt', 'recordedAt', 'verificationReference'].map((key) => [key, proof[key]])));
    const row = (await client.query('SELECT status,version,"caseHeld","verifiedCompletedAt" FROM swap_items WHERE id=$1', [loan])).rows[0];
    assert.deepEqual(row, { status: 'ACCEPTED', version: 3, caseHeld: true, verifiedCompletedAt: null });
    assert.deepEqual((await client.query('SELECT phase FROM exchange_confirmations WHERE "swapId"=$1', [loan])).rows.map((entry) => entry.phase), ['HANDOVER']);
    assert.equal((await client.query('SELECT availability FROM posts WHERE id=$1', [id('remaining-post')])).rows[0].availability, 'MATCHED');
  };
  const authorityRevocations = [
    ['jurisdiction', () => h.update('committee_assignments', id('committee-grant'), { revokedAt: at(4), revokedById: users.superAdmin, revocationReason: 'W02_SYNTHETIC_LATER_JURISDICTION_REVOCATION' })],
    ['blocked recorder', () => h.update('users', users.committee, { accountStatus: 'BLOCKED' })],
    ['demoted recorder', () => h.update('users', users.committee, { role: 'user' })],
  ];
  await h.probe('Remaining P1 minimized: independently verified return does not need a second handover', async () => {
    const returned = await returnItem();
    assert.equal(returned.status, 'SATISFIED');
    assert.equal(returned.returnConfirmationId, null);
    const row = (await client.query('SELECT status,"caseHeld","verifiedCompletedAt" FROM swap_items WHERE id=$1', [loan])).rows[0];
    assert.equal(row.status, 'ACCEPTED');
    assert.equal(row.caseHeld, true);
    assert.equal(row.verifiedCompletedAt, null);
    const confirmations = (await client.query('SELECT phase FROM exchange_confirmations WHERE "swapId"=$1', [loan])).rows;
    assert.deepEqual(confirmations.map((row) => row.phase), ['HANDOVER']);
  });
  for (const group of assignmentGroups) await h.probe(`Remaining P2: recorded return survives later ${group.join('+')} revocation`, async () => {
    await h.insert('case_submissions', proof);
    await revokeAssignments(group, at(4));
    await assertRecordedReturn(await h.update('exchange_obligations', obligation, satisfied));
  });
  for (const [label, revokeAuthority] of authorityRevocations) await h.probe(`Remaining P2: recorded return survives later ${label}`, async () => {
    await h.insert('case_submissions', proof);
    await revokeAuthority();
    await assertRecordedReturn(await h.update('exchange_obligations', obligation, satisfied));
  });
  for (const group of assignmentGroups) for (const [boundary, revokedAt] of [['before recording', at(3)], ['at recording', proof.recordedAt]]) {
    await h.bad(`Remaining return: ${group.join('+')} revocation ${boundary} invalidates historical proof`, async () => {
      await h.insert('case_submissions', proof);
      await revokeAssignments(group, revokedAt);
      await h.update('exchange_obligations', obligation, satisfied);
    }, { codes: ['23514'], signal: 'W02_INDEPENDENT_RETURN_PROOF_REQUIRED' });
  }
  await h.bad('Remaining return: the old FULFILLMENT path still cannot skip bilateral start', () => h.insert('exchange_confirmations', statement('remaining-actual-return', loan, users.requester, { phase: 'FULFILLMENT', source: 'SUPERVISED', recordedById: users.committee, recordingAssignmentId: id('remaining-SUPERVISED_STATEMENT'), verificationReference: proof.verificationReference, statedAt: at(3), recordedAt: at(3, 1) })), { codes: ['23514'], signal: 'W02_FULFILLMENT_AFTER_BILATERAL_START' });
  await h.probe('Remaining return: delayed supervised recording may truthfully predate case intake', async () => {
    const submittedAt = at(1, 2);
    await h.insert('case_submissions', { ...proof, submittedAt });
    await h.update('exchange_obligations', obligation, { ...satisfied, returnedAt: submittedAt });
  });
  await h.probe('Remaining return: blocked counterpart does not prevent assigned supervised return handling', async () => {
    await h.update('users', users.helper, { accountStatus: 'BLOCKED' });
    await returnItem();
  });
  await h.probe('Remaining return: verified return after final unfulfilled cancellation does not revive the exchange', async () => {
    await h.insert('case_assignments', assignment('ADJUDICATION'));
    await h.update('dispute_cases', caseId, { phase: 'UNDER_REVIEW', version: 2 });
    const decisionId = id('remaining-close-decision');
    await h.insert('dispute_decisions', { id: decisionId, caseId, version: 1, assignmentId: id('remaining-ADJUDICATION'), decidedById: users.committee, reason: 'W02_SYNTHETIC_UNFULFILLED_WITH_RETURN_OUTSTANDING', outcome: 'CLOSE_UNFULFILLED', decidedAt: at(3) });
    await h.update('dispute_cases', caseId, { phase: 'DECISION_PROVISIONAL', version: 3 });
    for (const actor of ['requester', 'helper']) await h.insert('decision_notices', { id: id(`remaining-close-notice-${actor}`), decisionId, partyId: users[actor], transport: 'SUPERVISED', recordedById: users.committee, assignmentId: id('remaining-SUPERVISED_STATEMENT'), verificationReference: 'W02_SYNTHETIC_ACTUAL_NOTICE', notifiedAt: at(3, 1), deadlineAt: at(10, 1), recordedAt: at(3, 2) });
    await h.update('dispute_cases', caseId, { phase: 'CLOSED', held: false, finalClosedAt: at(11), finalOutcome: 'CLOSE_UNFULFILLED', version: 4 });
    await h.update('swap_items', loan, { status: 'CANCELLED', caseHeld: false, obligationHeld: true, terminalAt: at(11), terminalReason: 'W02_SYNTHETIC_FINAL_UNFULFILLED', version: 4 });
    await h.update('posts', id('remaining-post'), { availability: 'CLOSED_UNFULFILLED', version: 3 });
    await h.insert('case_submissions', { ...proof, submittedAt: at(12), recordedAt: at(12, 1) });
    await h.update('exchange_obligations', obligation, { ...satisfied, returnedAt: at(12) });
    const row = await h.update('swap_items', loan, { obligationHeld: false, version: 5 });
    assert.equal(row.status, 'CANCELLED');
    assert.equal(row.verifiedCompletedAt, null);
    assert.equal((await client.query('SELECT availability FROM posts WHERE id=$1', [id('remaining-post')])).rows[0].availability, 'CLOSED_UNFULFILLED');
  });
  await h.bad('Remaining return: metadata alone cannot satisfy without a typed proof', () => h.update('exchange_obligations', obligation, satisfied), { codes: ['23514'], signal: 'W02_INDEPENDENT_RETURN_PROOF_REQUIRED' });
  for (const [label, changes] of [
    ['self report', { source: 'SELF', recordedById: users.requester, assignmentId: null }],
    ['wrong author', { authorId: users.helper }],
    ['wrong case', { caseId: id('case'), assignmentId: id('supervised') }],
    ['wrong purpose', { purpose: 'ADJUDICATION' }],
    ['before handover', { submittedAt: at(0) }],
    ['future proof', { recordedAt: new Date(now().getTime() + 60000) }],
    ['unbound obligation', { returnObligationId: id('missing-obligation') }],
  ]) await h.bad(`Remaining return: reject ${label}`, () => h.insert('case_submissions', { ...proof, ...changes }), { codes: ['23514'], signal: 'W02_INDEPENDENT_RETURN_PROOF_REQUIRED' });
  for (const group of assignmentGroups) for (const [boundary, revokedAt] of [['before recording', at(3)], ['at recording', proof.recordedAt], ['after recording', at(4)]]) {
    await h.bad(`Remaining return: already revoked ${group.join('+')} ${boundary} denies new proof`, async () => {
      await revokeAssignments(group, revokedAt);
      await h.insert('case_submissions', proof);
    }, { codes: ['23514'], signal: group.includes('SUPERVISED_STATEMENT') ? 'W02_CURRENT_PURPOSE_ASSIGNMENT_REQUIRED' : 'W02_INDEPENDENT_RETURN_PROOF_REQUIRED' });
  }
  for (const [label, revokeAuthority] of authorityRevocations) await h.bad(`Remaining return: current ${label} denies new proof`, async () => {
    await revokeAuthority();
    await h.insert('case_submissions', proof);
  }, { codes: ['23514'], signal: 'W02_INDEPENDENT_RETURN_PROOF_REQUIRED' });
  for (const purpose of purposes) {
    const replacementId = id(`remaining-replacement-${purpose}`);
    const replaceAssignment = async (grantedAt) => {
      await revokeAssignments([purpose], at(2));
      await h.insert('case_assignments', { ...assignment(purpose), id: replacementId, grantedAt });
      return purpose === 'SUPERVISED_STATEMENT' ? { ...proof, assignmentId: replacementId } : proof;
    };
    await h.bad(`Remaining return: ${purpose} grant after recording denies new proof`, async () => {
      await h.insert('case_submissions', await replaceAssignment(at(4)));
    }, { codes: ['23514'], signal: 'W02_INDEPENDENT_RETURN_PROOF_REQUIRED' });
    await h.probe(`Remaining return: ${purpose} grant exactly at recording is historically valid`, async () => {
      await h.insert('case_submissions', await replaceAssignment(proof.recordedAt));
      assert.equal((await h.update('exchange_obligations', obligation, satisfied)).status, 'SATISFIED');
    });
  }
  for (const [label, changes] of [
    ['time', { returnedAt: at(4) }], ['verifier', { verifiedById: users.superAdmin }], ['reference', { verificationReference: 'W02_SYNTHETIC_UNRELATED_RETURN' }],
  ]) await h.bad(`Remaining return: satisfaction must match exact proof ${label}`, async () => {
    await h.insert('case_submissions', proof);
    await h.update('exchange_obligations', obligation, { ...satisfied, ...changes });
  }, { codes: ['23514'], signal: 'W02_INDEPENDENT_RETURN_PROOF_REQUIRED' });
  await h.bad('Remaining return: verified return cannot release the hold or assert ACTIVE', async () => {
    await returnItem();
    await h.update('swap_items', loan, { status: 'ACTIVE', version: 4 });
  });
  await h.bad('Remaining return: satisfied history cannot be reopened', async () => {
    await returnItem();
    await h.update('exchange_obligations', obligation, { status: 'OPEN', returnedAt: null, verifiedById: null, verificationReference: null });
  }, { codes: ['23514'], signal: 'W02_RETURN_HISTORY_IMMUTABLE' });
  await h.bad('Remaining return: immutable typed proof cannot be rebound', async () => {
    await h.insert('case_submissions', proof);
    await h.update('case_submissions', proof.id, { returnObligationId: id('loan-obligation') });
  }, { codes: ['23514'], signal: 'W02_SUBMISSION_PROVENANCE_IMMUTABLE' });

  const initiative = { ...(await client.query('SELECT * FROM community_initiatives WHERE id=$1', [id('cancel-initiative')])).rows[0], id: id('remaining-initiative'), status: 'UPCOMING', cancelledAt: null, cancelledById: null, cancellationReason: null, version: 1 };
  await h.good('Remaining cancellation fixture: separate approved UPCOMING event', () => h.insert('community_initiatives', initiative));
  for (const mode of ['revoked', 'blocked', 'reviewer-revoked']) {
    await h.probe(`Remaining P2 minimized: Super Admin cancels with ${mode} historical authority`, async () => {
      if (mode === 'blocked') await h.update('users', users.committee, { accountStatus: 'BLOCKED' });
      else await h.update('committee_assignments', id(mode === 'reviewer-revoked' ? 'reviewer-grant' : 'committee-grant'), { revokedAt: at(20), revokedById: users.superAdmin, revocationReason: 'W02_SYNTHETIC_AUTHORITY_REVOKED' });
      const row = await h.update('community_initiatives', initiative.id, { status: 'CANCELLED', version: 2, cancelledAt: at(21), cancelledById: users.superAdmin, cancellationReason: 'W02_SYNTHETIC_REASONED_CANCELLATION' });
      assert.equal(row.status, 'CANCELLED');
      assert.equal(row.organizerId, users.committee);
      assert.equal(row.reviewerId, users.reviewer);
      assert.equal(row.completedAt, null);
    });
  }
  const cancellation = { status: 'CANCELLED', version: 2, cancelledAt: at(21), cancelledById: users.superAdmin, cancellationReason: 'W02_SYNTHETIC_REASONED_CANCELLATION' };
  await h.probe('Remaining cancellation: another currently assigned curator may cancel', () => h.update('community_initiatives', initiative.id, { ...cancellation, cancelledById: users.reviewer }));
  await h.probe('Remaining cancellation: ACTIVE event remains cancellable after organizer revocation', async () => {
    await h.update('community_initiatives', initiative.id, { status: 'ACTIVE', startedAt: at(20), version: 2 });
    await h.update('committee_assignments', id('committee-grant'), { revokedAt: at(20, 1), revokedById: users.superAdmin, revocationReason: 'W02_SYNTHETIC_REVOKED' });
    const row = await h.update('community_initiatives', initiative.id, { ...cancellation, version: 3 });
    assert.equal(row.status, 'CANCELLED');
    assert.equal(row.startedAt.getTime(), at(20).getTime());
  });
  for (const [label, changes] of [
    ['material', { title: 'W02_SYNTHETIC_CHANGED_MATERIAL' }],
    ['organizer', { organizerId: users.superAdmin }],
    ['approval', { reviewerId: users.appealAdmin }],
    ['capacity', { capacity: 10 }],
  ]) await h.bad(`Remaining cancellation: cancellation cannot rewrite ${label}`, () => h.update('community_initiatives', initiative.id, { ...cancellation, ...changes }), { codes: ['23514'], signal: 'W02_CANCELLATION_ONLY_UPDATE_REQUIRED' });
  await h.bad('Remaining cancellation: revoked organizer cannot authorize their own cancellation', async () => {
    await h.update('committee_assignments', id('committee-grant'), { revokedAt: at(20), revokedById: users.superAdmin, revocationReason: 'W02_SYNTHETIC_REVOKED' });
    await h.update('community_initiatives', initiative.id, { ...cancellation, cancelledById: users.committee });
  }, { codes: ['23514'], signal: 'W02_INITIATIVE_AUTHORIZED_CANCELLER' });
  await h.bad('Remaining cancellation: blocked Super Admin cannot cancel', async () => {
    await h.update('users', users.superAdmin, { accountStatus: 'BLOCKED' });
    await h.update('community_initiatives', initiative.id, cancellation);
  }, { codes: ['23514'], signal: 'W02_INITIATIVE_AUTHORIZED_CANCELLER' });
  await h.bad('Remaining cancellation: stale version cannot cancel', () => h.update('community_initiatives', initiative.id, { ...cancellation, version: 1 }), { codes: ['23514'], signal: 'W02_CANCELLATION_NEXT_VERSION_REQUIRED' });
  await h.bad('Remaining cancellation: missing reason cannot cancel', () => h.update('community_initiatives', initiative.id, { ...cancellation, cancellationReason: '' }));
  await h.bad('Remaining cancellation: future cancellation cannot be asserted', () => h.update('community_initiatives', initiative.id, { ...cancellation, cancelledAt: new Date(now().getTime() + 60000) }), { codes: ['23514'], signal: 'W02_CANCELLATION_ACTUAL_TIME_REQUIRED' });
}

module.exports = { runRemainingContracts };
