const assert = require('node:assert/strict');

// Only called with the W00-owned client's existing transaction. No connection,
// environment, driver, external data, or standalone database entry point.
async function runSpecContracts({ client, h, users, nb, otherNb, at, now, pilotPost, pilotSwap, statement, terms, id, hash }) {
  const readUser = async (userId) => (await client.query('SELECT * FROM users WHERE id=$1', [userId])).rows[0];
  const admit = async (name, activation = {}) => {
    const actor = await readUser(users[name]);
    const invitation = { id: id(`spec-${name}-invitation`), secretHash: hash(`spec-${name}-invite`), purpose: 'ADMISSION', subjectUserId: actor.id, normalizedPhone: actor.normalizedPhone, neighborhoodId: nb, authorizedById: users.superAdmin, authorizedAt: at(), createdAt: at(), expiresAt: at(7) };
    const challenge = { id: id(`spec-${name}-admission-proof`), secretHash: hash(`spec-${name}-admission-proof`), purpose: 'ADMISSION', subjectUserId: actor.id, subjectAuthVersion: actor.authVersion, normalizedPhone: actor.normalizedPhone, neighborhoodId: nb, invitationId: invitation.id, authorizedById: users.superAdmin, authorizedAt: at(), createdAt: at(), expiresAt: at(0, 10), deliveredAt: at(0, 1), deliveryReference: 'W02_SYNTHETIC_SUPERVISED_DELIVERY', outcome: 'VERIFIED', verifiedAt: at(0, 2), verifiedById: users.committee, verificationReference: 'W02_SYNTHETIC_PHONE_PROOF' };
    const setup = { id: id(`spec-${name}-admission-setup`), secretHash: hash(`spec-${name}-admission-setup`), purpose: 'ADMISSION', subjectUserId: actor.id, subjectAuthVersion: actor.authVersion, normalizedPhone: actor.normalizedPhone, neighborhoodId: nb, invitationId: invitation.id, phoneChallengeId: challenge.id, verificationReference: 'W02_SYNTHETIC_SETUP_PROOF', authorizedById: users.superAdmin, authorizedAt: at(0, 3), createdAt: at(0, 3), expiresAt: at(0, 18) };
    await h.insert('invitations', invitation);
    await h.insert('phone_challenges', challenge);
    await h.insert('credential_setups', setup);
    await h.update('phone_challenges', challenge.id, { consumedAt: at(0, 4) });
    await h.update('invitations', invitation.id, { consumedAt: at(0, 4), consumedById: actor.id });
    await h.update('credential_setups', setup.id, { consumedAt: at(0, 4), consumedById: actor.id });
    return h.update('users', actor.id, { admission: 'ADMITTED', admissionInvitationId: invitation.id, admittedAt: at(0, 4), phoneVerifiedAt: challenge.verifiedAt, ...activation });
  };
  await h.good('SPEC fixtures: ordinary helper and independent witness have real consumed admission proofs', async () => {
    await h.update('neighborhoods', nb, { pilotEnabled: true });
    await admit('helper');
    await admit('outsider');
  });
  await h.probe('SPEC admission: claimant chooses the password during first verified activation', async () => {
    const chosen = 'W02_SYNTHETIC_FIRST_CLAIMANT_CHOSEN_NON_LOGIN_HASH';
    const activated = await admit('helperTwo', { passwordHash: chosen, authVersion: 2 });
    assert.equal(activated.admission, 'ADMITTED');
    assert.equal(activated.passwordHash, chosen);
    assert.equal(activated.authVersion, 2);
  });
  await h.bad('SPEC admission: an unadmitted password write still requires consumed activation proof', () => h.update('users', users.helperTwo, { passwordHash: 'W02_SYNTHETIC_UNPROVEN_NON_LOGIN_HASH', authVersion: 2 }));
  await h.bad('SPEC admission: choosing the first password cannot retain the prior credential version', () => admit('helperTwo', { passwordHash: 'W02_SYNTHETIC_FIRST_CLAIMANT_CHOSEN_NON_LOGIN_HASH' }), { codes: ['23514'], signal: 'W02_ADMISSION_CREDENTIAL_ACTIVATION_REQUIRED' });

  // P1.1: exact exploit plus a single-row minimization, both expected to reject.
  const caseId = id('second-case');
  const decision = { id: id('spec-new-decision'), caseId, version: 1, assignmentId: id('spec-adjudicator'), decidedById: users.committee, reason: 'W02 synthetic new reasoned decision', outcome: 'RESUME', decidedAt: now() };
  const unrelated = [];
  await h.good('SPEC notice fixture: new decision and two unused eight-day-old account deliveries', async () => {
    await h.insert('case_assignments', { id: decision.assignmentId, caseId, userId: users.committee, purpose: 'ADJUDICATION', grantedById: users.superAdmin, grantedAt: at(80), conflictCheckedById: users.reviewer, conflictCheckedAt: at(80), conflictReference: 'W02_SYNTHETIC_INDEPENDENT_CONFLICT_CHECK' });
    await h.update('dispute_cases', caseId, { phase: 'UNDER_REVIEW', version: 2 });
    await h.insert('dispute_decisions', decision);
    await h.update('dispute_cases', caseId, { phase: 'DECISION_PROVISIONAL', version: 3 });
    for (const name of ['requester', 'helper']) {
      const actor = await readUser(users[name]);
      const eventId = id(`spec-old-account-${name}`);
      const deliveryId = id(`spec-old-delivery-${name}`);
      const notificationId = id(`spec-old-notification-${name}`);
      await h.insert('outbox_events', { id: eventId, dedupKey: `W02_SPEC_OLD_ACCOUNT_${name}`, eventType: 'ACCOUNT_ACTION', aggregateType: 'USER', aggregateId: actor.id, aggregateVersion: actor.authVersion, purpose: 'ADMINISTRATION', createdAt: at(82), availableAt: at(82), retainUntil: at(172) });
      await h.insert('notifications', { id: notificationId, userId: actor.id, title: 'W02 synthetic account alert', message: 'Safe synthetic account notification.', createdAt: at(82) });
      await h.insert('notification_deliveries', { id: deliveryId, eventId, recipientId: actor.id, dedupKey: `W02_SPEC_OLD_DELIVERY_${name}`, eventVersion: actor.authVersion, purpose: 'ADMINISTRATION', createdAt: at(82), retainUntil: at(172) });
      await h.update('notification_deliveries', deliveryId, { notificationId, status: 'DELIVERED', attempts: 1, lastAttemptAt: at(82), deliveredAt: at(82) });
      unrelated.push({ id: id(`spec-unrelated-notice-${name}`), decisionId: decision.id, partyId: actor.id, transport: 'APP', deliveryId, recordedById: users.committee, verificationReference: 'W02_SYNTHETIC_UNRELATED_DELIVERY', notifiedAt: at(82), deadlineAt: at(89), recordedAt: now() });
    }
  });
  await h.bad('SPEC P1.1 minimized: an account delivery cannot prove notification of a decision', () => h.insert('decision_notices', unrelated[0]));
  await h.bad('SPEC P1.1: two old account deliveries cannot immediately close a new decision', async () => {
    for (const notice of unrelated) await h.insert('decision_notices', notice);
    const closed = await h.update('dispute_cases', caseId, { phase: 'CLOSED', held: false, finalClosedAt: now(), finalOutcome: 'RESUME', version: 4 });
    await h.update('swap_items', id('service-swap'), { caseHeld: false, version: 4 });
    assert.equal(closed.phase, 'CLOSED');
  }, { codes: ['23514'] }, true);

  const deliveredNotice = async (label, overrides = {}) => {
    const event = { id: id(`${label}-event`), dedupKey: `${label}_EVENT`, eventType: 'DECISION_NOTICE', aggregateType: 'DECISION', aggregateId: decision.id, aggregateVersion: decision.version, purpose: 'CASE_REVIEW', createdAt: now(), availableAt: now(), retainUntil: at(170), ...overrides.event };
    const delivery = { id: id(`${label}-delivery`), eventId: event.id, recipientId: users.requester, dedupKey: `${label}_DELIVERY`, eventVersion: event.aggregateVersion, purpose: event.purpose, createdAt: event.createdAt, retainUntil: event.retainUntil, ...overrides.delivery };
    const notifiedAt = overrides.notifiedAt ?? now();
    const notificationId = id(`${label}-notification`);
    await h.insert('outbox_events', event);
    await h.insert('notifications', { id: notificationId, userId: delivery.recipientId, title: 'W02 synthetic decision', message: 'Safe synthetic reasoned-decision notification.', createdAt: notifiedAt });
    await h.insert('notification_deliveries', delivery);
    await h.update('notification_deliveries', delivery.id, { status: 'DELIVERED', notificationId, attempts: 1, lastAttemptAt: notifiedAt, deliveredAt: notifiedAt });
    return { id: id(`${label}-notice`), decisionId: decision.id, partyId: delivery.recipientId, transport: 'APP', deliveryId: delivery.id, recordedById: users.committee, verificationReference: 'W02_SYNTHETIC_DECISION_DELIVERY', notifiedAt, deadlineAt: new Date(notifiedAt.getTime() + 7 * 86400000), recordedAt: now() };
  };
  await h.probe('SPEC P1.1: exact decision, case-derived parties, purpose and version support a real APP notice', async () => {
    const notice = await deliveredNotice('W02_SPEC_BOUND');
    const row = await h.insert('decision_notices', notice);
    assert.equal(row.deadlineAt.getTime() - row.notifiedAt.getTime(), 7 * 86400000);
  });
  for (const [label, event] of [
    ['FRESH_ACCOUNT', { eventType: 'ACCOUNT_ACTION', aggregateType: 'USER', aggregateId: users.requester, aggregateVersion: 2, purpose: 'ADMINISTRATION' }],
    ['WRONG_TYPE', { eventType: 'CASE_STATUS' }],
    ['WRONG_PURPOSE', { purpose: 'ADMINISTRATION' }],
    ['CASE_ONLY', { aggregateType: 'CASE', aggregateId: caseId, aggregateVersion: 3 }],
    ['OTHER_DECISION', { aggregateId: id('decision') }],
    ['WRONG_VERSION', { aggregateVersion: 2 }],
  ]) {
    await h.bad(`SPEC P1.1: ${label} delivery is not this decision notification`, async () => {
      await h.insert('decision_notices', await deliveredNotice(`W02_SPEC_${label}`, { event }));
    });
  }
  await h.bad('SPEC P1.1: a correctly named event delivered before the decision cannot start its clock', async () => {
    await h.insert('decision_notices', await deliveredNotice('W02_SPEC_EARLY', { event: { createdAt: at(82), availableAt: at(82) }, notifiedAt: at(82) }));
  });
  await h.bad('SPEC P1.1: supervised notification cannot predate the decision either', async () => {
    await h.insert('case_assignments', { id: id('spec-notice-supervision'), caseId, userId: users.committee, purpose: 'SUPERVISED_STATEMENT', grantedById: users.superAdmin, grantedAt: at(80), conflictCheckedById: users.reviewer, conflictCheckedAt: at(80), conflictReference: 'W02_SYNTHETIC_INDEPENDENT_CONFLICT_CHECK' });
    await h.insert('decision_notices', { ...unrelated[0], transport: 'SUPERVISED', deliveryId: null, assignmentId: id('spec-notice-supervision') });
  });
  await h.bad('SPEC P1.1: delivered proof cannot be reused for a second decision version', async () => {
    const notice = await deliveredNotice('W02_SPEC_REUSED');
    await h.insert('decision_notices', notice);
    await h.insert('dispute_decisions', { ...decision, id: id('spec-next-decision'), version: 2 });
    await h.insert('decision_notices', { ...notice, id: id('spec-reused-notice'), decisionId: id('spec-next-decision') });
  }, { codes: ['23514', '23505'] });
  await h.bad('SPEC P1.1: genuine current notices do not permit immediate closure', async () => {
    for (const name of ['requester', 'helper']) await h.insert('decision_notices', await deliveredNotice(`W02_SPEC_WINDOW_${name}`, { delivery: { recipientId: users[name] } }));
    await h.update('dispute_cases', caseId, { phase: 'CLOSED', held: false, finalClosedAt: now(), finalOutcome: 'RESUME', version: 4 });
  });

  // P1.2: a separate ordinary loan, with no case/staff statement at any stage.
  const ordinary = { postId: id('spec-ordinary-post'), swapId: id('spec-ordinary-loan'), obligationId: id('spec-ordinary-obligation') };
  const returnReference = 'W02_SYNTHETIC_HELPER_ACTUAL_RETURN';
  await h.good('SPEC return fixture: admitted participants record both starts and actual returns', async () => {
    await h.insert('posts', pilotPost('spec-ordinary-post'));
    await h.insert('swap_items', pilotSwap('spec-ordinary-loan', ordinary.postId));
    await h.insert('exchange_terms', terms('spec-ordinary-terms', ordinary.swapId));
    for (const name of ['requester', 'helper']) await h.insert('terms_acknowledgments', statement(`spec-ordinary-${name}-terms`, ordinary.swapId, users[name]));
    await h.update('swap_items', ordinary.swapId, { status: 'ACCEPTED', currentAcceptedTermsId: id('spec-ordinary-terms'), version: 2 });
    await h.update('posts', ordinary.postId, { availability: 'MATCHED', matchedSwapId: ordinary.swapId, version: 2 });
    await h.insert('exchange_obligations', { id: ordinary.obligationId, swapId: ordinary.swapId, termsVersion: 1, obligorId: users.requester, recipientId: users.helper, dueAt: at(7), openedAt: at(1) });
    for (const name of ['requester', 'helper']) await h.insert('exchange_confirmations', statement(`spec-ordinary-${name}-start`, ordinary.swapId, users[name], { phase: 'HANDOVER', statedAt: at(1), recordedAt: at(1, 1) }));
    await h.update('swap_items', ordinary.swapId, { status: 'ACTIVE', version: 3 });
    for (const name of ['requester', 'helper']) await h.insert('exchange_confirmations', statement(`spec-ordinary-${name}-return`, ordinary.swapId, users[name], { phase: 'FULFILLMENT', statementReference: name === 'helper' ? returnReference : 'W02_SYNTHETIC_REQUESTER_ACTUAL_RETURN', statedAt: at(7), recordedAt: at(7, 1) }));
  });
  const selfReturn = { status: 'SATISFIED', returnedAt: at(7), returnConfirmationId: id('spec-ordinary-requester-return'), verifiedById: users.helper, verificationReference: returnReference };
  await h.probe('SPEC P1.2 minimized: bilateral SELF return evidence satisfies the ordinary obligation', () => h.update('exchange_obligations', ordinary.obligationId, selfReturn));
  await h.probe('SPEC P1.2: ordinary bilateral loan return reaches COMPLETED without a staff verifier', async () => {
    await h.update('exchange_obligations', ordinary.obligationId, selfReturn);
    const completed = await h.update('swap_items', ordinary.swapId, { status: 'COMPLETED', version: 4, terminalAt: at(7, 2), terminalReason: 'VERIFIED_FULFILLMENT', verifiedCompletedAt: at(7, 2), completionRecordedById: users.helper, completionVerificationReference: returnReference });
    await h.update('posts', ordinary.postId, { availability: 'FULFILLED', version: 3 });
    assert.equal(completed.status, 'COMPLETED');
    assert.equal(completed.caseHeld, false);
  });

  const amended = { postId: id('spec-amended-post'), swapId: id('spec-amended-loan'), obligationId: id('spec-amended-v1-obligation') };
  await h.good('SPEC final amendment fixture: an ACTIVE ordinary v1 loan keeps its OPEN original return obligation', async () => {
    await h.insert('posts', pilotPost('spec-amended-post'));
    await h.insert('swap_items', pilotSwap('spec-amended-loan', amended.postId));
    await h.insert('exchange_terms', terms('spec-amended-v1-terms', amended.swapId));
    for (const actor of ['requester', 'helper']) await h.insert('terms_acknowledgments', statement(`spec-amended-v1-${actor}-terms`, amended.swapId, users[actor]));
    await h.update('swap_items', amended.swapId, { status: 'ACCEPTED', currentAcceptedTermsId: id('spec-amended-v1-terms'), version: 2 });
    await h.update('posts', amended.postId, { availability: 'MATCHED', matchedSwapId: amended.swapId, version: 2 });
    await h.insert('exchange_obligations', { id: amended.obligationId, swapId: amended.swapId, termsVersion: 1, obligorId: users.requester, recipientId: users.helper, dueAt: at(7), openedAt: at(1) });
    for (const actor of ['requester', 'helper']) await h.insert('exchange_confirmations', statement(`spec-amended-v1-${actor}-start`, amended.swapId, users[actor], { phase: 'HANDOVER', statedAt: at(1), recordedAt: at(1, 1) }));
    await h.update('swap_items', amended.swapId, { status: 'ACTIVE', version: 3 });
  });
  const proposeAmendment = (version = 2, overrides = {}) => h.insert('exchange_terms', terms(`spec-amended-v${version}-terms`, amended.swapId, 'LOAN', version, { proposedAt: at(version), dueAt: at(7 * version), ...overrides }));
  const agreeAmendment = async (version = 2, actors = ['requester', 'helper']) => {
    for (const actor of actors) await h.insert('terms_acknowledgments', statement(`spec-amended-v${version}-${actor}-terms`, amended.swapId, users[actor], { termsVersion: version, statedAt: at(version, 1), recordedAt: at(version, 2) }));
  };
  const acceptAmendment = (version = 2, swapVersion = version + 2) => h.update('swap_items', amended.swapId, { currentAcceptedTermsId: id(`spec-amended-v${version}-terms`), version: swapVersion });
  const amendmentReturnReference = 'W02_SYNTHETIC_AMENDED_HELPER_ACTUAL_RETURN';
  const reportAmendedReturn = async (version = 2) => {
    for (const actor of ['requester', 'helper']) await h.insert('exchange_confirmations', statement(`spec-amended-v${version}-${actor}-return`, amended.swapId, users[actor], { phase: 'FULFILLMENT', termsVersion: version, statementReference: actor === 'helper' ? amendmentReturnReference : 'W02_SYNTHETIC_AMENDED_REQUESTER_ACTUAL_RETURN', statedAt: at(7 * version), recordedAt: at(7 * version, 1) }));
  };
  const amendedReturn = (version = 2) => ({ status: 'SATISFIED', returnedAt: at(7 * version), returnConfirmationId: id(`spec-amended-v${version}-requester-return`), verifiedById: users.helper, verificationReference: amendmentReturnReference });
  await h.probe('SPEC final P2 minimized: actual bilateral SELF return under accepted v2 satisfies the unchanged v1 loan obligation', async () => {
    await proposeAmendment();
    await agreeAmendment();
    await acceptAmendment();
    await reportAmendedReturn();
    const returned = await h.update('exchange_obligations', amended.obligationId, amendedReturn());
    assert.equal(returned.status, 'SATISFIED');
    assert.equal(returned.termsVersion, 1);
    assert.equal(returned.dueAt.getTime(), at(7).getTime());
  });

  const subject = await readUser(users.requester);
  const recoveryBase = (name, day, mode, purpose = 'RECOVERY') => ({ id: id(name), purpose, mode, subjectUserId: subject.id, subjectAuthVersion: subject.authVersion, normalizedPhone: subject.normalizedPhone, neighborhoodId: nb, createdAt: at(day), expiresAt: at(day + 7) });
  const proof = (name, recovery, purpose, phone) => ({ id: id(name), secretHash: hash(name), purpose, subjectUserId: subject.id, subjectAuthVersion: subject.authVersion, normalizedPhone: phone, neighborhoodId: nb, recoveryCaseId: recovery.id, authorizedById: users.superAdmin, authorizedAt: recovery.createdAt, createdAt: recovery.createdAt, expiresAt: new Date(recovery.createdAt.getTime() + 600000), deliveredAt: new Date(recovery.createdAt.getTime() + 60000), deliveryReference: 'W02_SYNTHETIC_SUPERVISED_DELIVERY', outcome: 'VERIFIED', verifiedAt: new Date(recovery.createdAt.getTime() + 120000), verifiedById: users.committee, verificationReference: 'W02_SYNTHETIC_PHONE_OWNERSHIP' });
  const setupFor = (name, recovery, day, extra = {}) => ({ id: id(name), secretHash: hash(name), purpose: recovery.purpose, subjectUserId: subject.id, subjectAuthVersion: subject.authVersion, normalizedPhone: recovery.newNormalizedPhone ?? recovery.normalizedPhone, neighborhoodId: nb, recoveryCaseId: recovery.id, authorizedById: users.superAdmin, authorizedAt: at(day, 3), createdAt: at(day, 3), expiresAt: at(day, 18), verificationReference: 'W02_SYNTHETIC_RECOVERY_PROOF', ...extra });
  const revoke = async (when) => {
    await client.query('UPDATE auth_sessions SET "revokedAt"=$1,"revocationReason"=$2 WHERE "userId"=$3 AND "revokedAt" IS NULL', [when, 'W02_SYNTHETIC_CREDENTIAL_CHANGE', subject.id]);
  };

  // P1.3: preserve the original consumed invitation, change only current identity.
  const phoneChange = { ...recoveryBase('spec-phone-change', 65, 'PHONE_CHANGE', 'PHONE_CHANGE_NEW'), newNormalizedPhone: '+15552990001' };
  const oldProof = proof('spec-old-phone-proof', phoneChange, 'PHONE_CHANGE_EXISTING', subject.normalizedPhone);
  const newProof = proof('spec-new-phone-proof', phoneChange, 'PHONE_CHANGE_NEW', phoneChange.newNormalizedPhone);
  const phoneSetup = setupFor('spec-phone-setup', phoneChange, 65, { phoneChallengeId: newProof.id });
  await h.good('SPEC phone-change fixture: exact authorized old/new phone proofs and hashed setup', async () => {
    await h.insert('recovery_cases', phoneChange);
    await h.insert('phone_challenges', oldProof);
    await h.insert('phone_challenges', newProof);
    await h.update('recovery_cases', phoneChange.id, { status: 'AUTHORIZED', existingPhoneProofId: oldProof.id, newPhoneProofId: newProof.id, authorizedById: users.superAdmin, authorizedAt: at(65, 3), verifiedById: users.committee, verifiedAt: at(65, 2), verificationReference: 'W02_SYNTHETIC_RECOVERY_PROOF' });
    await h.insert('credential_setups', phoneSetup);
    await h.insert('auth_sessions', { id: id('spec-current-session'), familyId: id('spec-current-family'), userId: subject.id, transport: 'MOBILE_BEARER', clientClass: 'MOBILE', authVersion: subject.authVersion, authenticatedAt: at(64), absoluteExpiresAt: at(94) });
  });
  const completePhone = async ({ oldConsumed = true, newConsumed = true, caseConsumed = true, setupConsumed = true, revokeSessions = true, changes = {} } = {}) => {
    if (oldConsumed) await h.update('phone_challenges', oldProof.id, { consumedAt: at(65, 4) });
    if (newConsumed) await h.update('phone_challenges', newProof.id, { consumedAt: at(65, 4) });
    if (caseConsumed) await h.update('recovery_cases', phoneChange.id, { status: 'CONSUMED', consumedAt: at(65, 4) });
    if (setupConsumed) await h.update('credential_setups', phoneSetup.id, { consumedAt: at(65, 4), consumedById: subject.id });
    if (revokeSessions) await revoke(at(65, 4));
    return h.update('users', subject.id, { normalizedPhone: phoneChange.newNormalizedPhone, phoneVerifiedAt: newProof.verifiedAt, phoneVersion: subject.phoneVersion + 1, authVersion: subject.authVersion + 1, ...changes });
  };
  await h.probe('SPEC P1.3: authorized phone change preserves admission origin, advances versions and revokes old sessions', async () => {
    const changed = await completePhone();
    assert.equal(changed.normalizedPhone, phoneChange.newNormalizedPhone);
    assert.equal(changed.admissionInvitationId, subject.admissionInvitationId);
    assert.equal(changed.admittedAt.getTime(), subject.admittedAt.getTime());
    assert.equal(changed.phoneVersion, subject.phoneVersion + 1);
    assert.equal(changed.authVersion, subject.authVersion + 1);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM auth_sessions WHERE "userId"=$1 AND "revokedAt" IS NULL', [subject.id])).rows[0].n, 0);
    assert.equal((await client.query('SELECT "normalizedPhone" FROM invitations WHERE id=$1', [subject.admissionInvitationId])).rows[0].normalizedPhone, subject.normalizedPhone);
  });

  // P1.4: approved lost-phone reset has no registered-number challenge to offer.
  const lost = recoveryBase('spec-lost-phone', 66, 'LOST_PHONE');
  const lostSetup = setupFor('spec-lost-setup', lost, 66);
  await h.good('SPEC lost-phone fixture: actual in-person verifier, pre-existing verified witness and Super Admin authorization', async () => {
    const witness = await readUser(users.outsider);
    await h.insert('recovery_cases', lost);
    await h.update('recovery_cases', lost.id, { status: 'AUTHORIZED', authorizedById: users.superAdmin, authorizedAt: at(66, 3), verifiedById: users.committee, verifiedAt: at(66, 2), verificationReference: lostSetup.verificationReference, inPersonVerifierId: users.committee, inPersonVerifiedAt: at(66, 1), attestorId: witness.id, attestedAt: at(66, 2), attestationReference: 'W02_SYNTHETIC_INDEPENDENT_RELATIONSHIP', relationshipEstablishedAt: at(10), attestorPhoneVerifiedAt: witness.phoneVerifiedAt });
  });
  const completeLost = async (consumedAt = at(66, 4), setupChanges = {}) => {
    await h.insert('credential_setups', { ...lostSetup, ...setupChanges });
    await h.update('recovery_cases', lost.id, { status: 'CONSUMED', consumedAt });
    await h.update('credential_setups', lostSetup.id, { consumedAt, consumedById: subject.id });
    await revoke(consumedAt);
    return h.update('users', subject.id, { passwordHash: 'W02_SYNTHETIC_CLAIMANT_CHOSEN_NON_LOGIN_HASH', authVersion: subject.authVersion + 1 });
  };
  await h.probe('SPEC P1.4 minimized: approved LOST_PHONE can issue a reset setup without an old-phone challenge', () => h.insert('credential_setups', lostSetup));
  await h.probe('SPEC P1.4: lost-phone setup consumption allows claimant password reset and session revocation', async () => {
    const changed = await completeLost();
    assert.equal(changed.authVersion, subject.authVersion + 1);
    assert.equal(changed.admissionInvitationId, subject.admissionInvitationId);
    assert.equal(changed.normalizedPhone, subject.normalizedPhone);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM auth_sessions WHERE "userId"=$1 AND "revokedAt" IS NULL', [subject.id])).rows[0].n, 0);
  });

  for (const [label, changes] of [
    ['unrelated verifier', { verifiedById: users.outsider }],
    ['unbound verifier reference', { verificationReference: 'W02_SYNTHETIC_FABRICATED_RETURN' }],
    ['other exchange confirmation', { returnConfirmationId: id('first-fulfillment') }],
    ['handover instead of return', { returnConfirmationId: id('spec-ordinary-requester-start') }],
    ['return before obligation/start', { returnedAt: at() }],
    ['return after its actual statements', { returnedAt: at(8) }],
  ]) await h.bad(`SPEC P1.2: ordinary return rejects ${label}`, () => h.update('exchange_obligations', ordinary.obligationId, { ...selfReturn, ...changes }));
  await h.bad('SPEC P1.2: blocked participant cannot use the ordinary SELF return branch', async () => {
    await h.update('users', users.helper, { accountStatus: 'BLOCKED' });
    await h.update('exchange_obligations', ordinary.obligationId, selfReturn);
  });
  await h.bad('SPEC P1.2: an open case prevents SELF return from bypassing supervised handling', async () => {
    await h.update('swap_items', ordinary.swapId, { caseHeld: true, version: 4 });
    await h.insert('dispute_cases', { id: id('spec-held-ordinary-case'), swapId: ordinary.swapId, neighborhoodId: nb, openedById: users.requester, purpose: 'ADJUDICATION', openedAt: at(6) });
    await h.update('exchange_obligations', ordinary.obligationId, selfReturn);
  }, { codes: ['23514'], signal: 'W02_RETURN_EXPLICIT_VERIFIER' }, true);
  await h.probe('SPEC P1.2: assigned staff records a blocked obligor actual return under hold without manufacturing completion', async () => {
    const swapId = id('spec-supervised-loan');
    const caseId = id('spec-supervised-return-case');
    const assignmentId = id('spec-supervised-return-assignment');
    const confirmationId = id('spec-supervised-return-confirmation');
    const verificationReference = 'W02_SYNTHETIC_ACTUAL_SUPERVISED_RETURN';
    await h.insert('posts', pilotPost('spec-supervised-post'));
    await h.insert('swap_items', pilotSwap('spec-supervised-loan', id('spec-supervised-post')));
    await h.insert('exchange_terms', terms('spec-supervised-terms', swapId, 'LOAN', 1, { proposedAt: at(70), plannedStartAt: at(71), dueAt: at(73) }));
    for (const name of ['requester', 'helper']) await h.insert('terms_acknowledgments', statement(`spec-supervised-${name}-terms`, swapId, users[name], { statedAt: at(70, 20), recordedAt: at(70, 21) }));
    await h.update('swap_items', swapId, { status: 'ACCEPTED', currentAcceptedTermsId: id('spec-supervised-terms'), version: 2 });
    await h.update('posts', id('spec-supervised-post'), { availability: 'MATCHED', matchedSwapId: swapId, version: 2 });
    await h.insert('exchange_obligations', { id: id('spec-supervised-obligation'), swapId, termsVersion: 1, obligorId: users.requester, recipientId: users.helper, dueAt: at(73), openedAt: at(71) });
    for (const name of ['requester', 'helper']) await h.insert('exchange_confirmations', statement(`spec-supervised-${name}-start`, swapId, users[name], { phase: 'HANDOVER', statedAt: at(71), recordedAt: at(71, 1) }));
    await h.update('swap_items', swapId, { status: 'ACTIVE', version: 3 });
    await h.update('swap_items', swapId, { caseHeld: true, version: 4 });
    await h.insert('dispute_cases', { id: caseId, swapId, neighborhoodId: nb, openedById: users.requester, purpose: 'ADJUDICATION', openedAt: at(72) });
    await h.insert('case_assignments', { id: assignmentId, caseId, userId: users.committee, purpose: 'SUPERVISED_STATEMENT', grantedById: users.superAdmin, grantedAt: at(72, 2), conflictCheckedById: users.reviewer, conflictCheckedAt: at(72, 1), conflictReference: 'W02_SYNTHETIC_INDEPENDENT_CONFLICT_CHECK' });
    await revoke(at(72));
    await h.update('users', users.requester, { accountStatus: 'BLOCKED' });
    const actual = await h.insert('exchange_confirmations', statement('spec-supervised-return-confirmation', swapId, users.requester, { phase: 'FULFILLMENT', source: 'SUPERVISED', recordedById: users.committee, recordingAssignmentId: assignmentId, verificationReference, statedAt: at(73), recordedAt: at(73, 1) }));
    const returned = await h.update('exchange_obligations', id('spec-supervised-obligation'), { status: 'SATISFIED', returnedAt: at(73), returnConfirmationId: confirmationId, verifiedById: users.committee, verificationReference });
    const exchange = (await client.query('SELECT status,"caseHeld","verifiedCompletedAt" FROM swap_items WHERE id=$1', [swapId])).rows[0];
    assert.equal(actual.speakerId, users.requester);
    assert.equal(actual.recordedById, users.committee);
    assert.equal(returned.status, 'SATISFIED');
    assert.equal(exchange.status, 'ACTIVE');
    assert.equal(exchange.caseHeld, true);
    assert.equal(exchange.verifiedCompletedAt, null);
  });
  const unilateralReturn = async (staffParticipant = false) => {
    const swapId = id('spec-unilateral-loan');
    await h.insert('posts', pilotPost('spec-unilateral-post'));
    await h.insert('swap_items', pilotSwap('spec-unilateral-loan', id('spec-unilateral-post')));
    await h.insert('exchange_terms', terms('spec-unilateral-terms', swapId));
    for (const name of ['requester', 'helper']) await h.insert('terms_acknowledgments', statement(`spec-unilateral-${name}-terms`, swapId, users[name]));
    await h.update('swap_items', swapId, { status: 'ACCEPTED', currentAcceptedTermsId: id('spec-unilateral-terms'), version: 2 });
    await h.update('posts', id('spec-unilateral-post'), { availability: 'MATCHED', matchedSwapId: swapId, version: 2 });
    for (const name of ['requester', 'helper']) await h.insert('exchange_confirmations', statement(`spec-unilateral-${name}-start`, swapId, users[name], { phase: 'HANDOVER', statedAt: at(1), recordedAt: at(1, 1) }));
    await h.update('swap_items', swapId, { status: 'ACTIVE', version: 3 });
    await h.insert('exchange_obligations', { id: id('spec-unilateral-obligation'), swapId, termsVersion: 1, obligorId: users.requester, recipientId: users.helper, dueAt: at(7), openedAt: at(1) });
    await h.insert('exchange_confirmations', statement('spec-unilateral-return', swapId, users.requester, { phase: 'FULFILLMENT', statedAt: at(7), recordedAt: at(7, 1) }));
    if (staffParticipant) await h.update('users', users.requester, { role: 'super_admin' });
    await h.update('exchange_obligations', id('spec-unilateral-obligation'), { ...selfReturn, returnConfirmationId: id('spec-unilateral-return'), ...(staffParticipant ? { verifiedById: users.requester } : {}) });
  };
  await h.bad('SPEC P1.2: unilateral SELF return cannot satisfy an obligation', () => unilateralReturn());
  await h.bad('SPEC P1.2: a staff participant cannot use staff authority to verify their own unilateral return', () => unilateralReturn(true));

  await h.bad('SPEC P1.3: current phone cannot be patched without consumed change authority', () => h.update('users', subject.id, { normalizedPhone: phoneChange.newNormalizedPhone }));
  await h.bad('SPEC P1.3: staging an unadmitted origin cannot bypass initial invited-phone binding', async () => {
    const target = id('spec-staged-origin-user');
    const invitedPhone = '+15552990080';
    const invitationId = id('spec-staged-origin-invitation');
    const challengeId = id('spec-staged-origin-challenge');
    const setupId = id('spec-staged-origin-setup');
    await h.insert('users', { id: target, name: 'W02 synthetic initial claimant', passwordHash: 'W02_SYNTHETIC_NON_LOGIN_HASH', createdAt: at(68), updatedAt: at(68), recordContract: 'PILOT', normalizedPhone: '+15552990081', neighborhoodId: nb, role: 'user', accountStatus: 'ACTIVE', admission: 'UNADMITTED', authVersion: 1, identityVersion: 1, phoneVersion: 1 });
    await h.insert('invitations', { id: invitationId, secretHash: hash('spec-staged-origin-invitation'), purpose: 'ADMISSION', normalizedPhone: invitedPhone, neighborhoodId: nb, authorizedById: users.superAdmin, authorizedAt: at(68), createdAt: at(68), expiresAt: at(75) });
    await h.insert('phone_challenges', { id: challengeId, secretHash: hash('spec-staged-origin-challenge'), purpose: 'ADMISSION', normalizedPhone: invitedPhone, neighborhoodId: nb, invitationId, authorizedById: users.superAdmin, authorizedAt: at(68), createdAt: at(68), expiresAt: at(68, 10), deliveredAt: at(68, 1), deliveryReference: 'W02_SYNTHETIC_DELIVERY', outcome: 'VERIFIED', verifiedAt: at(68, 2), verifiedById: users.committee, verificationReference: 'W02_SYNTHETIC_PHONE_PROOF' });
    await h.insert('credential_setups', { id: setupId, secretHash: hash('spec-staged-origin-setup'), purpose: 'ADMISSION', normalizedPhone: invitedPhone, neighborhoodId: nb, invitationId, phoneChallengeId: challengeId, authorizedById: users.superAdmin, authorizedAt: at(68, 3), createdAt: at(68, 3), expiresAt: at(68, 18), verificationReference: 'W02_SYNTHETIC_SETUP_PROOF' });
    await h.update('phone_challenges', challengeId, { consumedAt: at(68, 4) });
    await h.update('invitations', invitationId, { consumedAt: at(68, 4), consumedById: target });
    await h.update('credential_setups', setupId, { consumedAt: at(68, 4), consumedById: target });
    await h.update('users', target, { admissionInvitationId: invitationId, admittedAt: at(68, 4), phoneVerifiedAt: at(68, 2) });
    await h.update('users', target, { admission: 'ADMITTED' });
  });
  for (const [label, options] of [
    ['old proof not consumed', { oldConsumed: false }],
    ['new proof not consumed', { newConsumed: false }],
    ['case not consumed', { caseConsumed: false }],
    ['setup not consumed', { setupConsumed: false }],
    ['old session still unrevoked', { revokeSessions: false }],
    ['phone version not advanced', { changes: { phoneVersion: subject.phoneVersion } }],
    ['auth version not advanced', { changes: { authVersion: subject.authVersion } }],
    ['invented current verification time', { changes: { phoneVerifiedAt: at(65, 1) } }],
    ['unproven destination number', { changes: { normalizedPhone: '+15552990002' } }],
    ['rewritten admission time', { changes: { admittedAt: at(65, 4) } }],
  ]) await h.bad(`SPEC P1.3: phone change rejects ${label}`, () => completePhone(options), { codes: ['23514'] }, true);
  await h.probe('SPEC P1.3: profile edits after a valid phone change retain original admission proof', async () => {
    await completePhone();
    const row = await h.update('users', subject.id, { bio: 'W02 synthetic profile edit' });
    assert.equal(row.admissionInvitationId, subject.admissionInvitationId);
    assert.equal(row.normalizedPhone, phoneChange.newNormalizedPhone);
  });
  await h.bad('SPEC P1.3: admission provenance cannot be cleared after authorization', () => completePhone({ changes: { admission: 'UNADMITTED', admissionInvitationId: null, admittedAt: null } }), { codes: ['23514'] }, true);
  await h.bad('SPEC P1.3: consumed phone change cannot run again against the new version', async () => {
    await completePhone();
    await client.query('SET CONSTRAINTS ALL IMMEDIATE');
    await h.update('users', subject.id, { normalizedPhone: '+15552990002', phoneVersion: subject.phoneVersion + 2, authVersion: subject.authVersion + 2 });
  }, { codes: ['23514'] }, true);

  const authorizeLost = async (label, overrides = {}, mode = 'LOST_PHONE') => {
    const c = { ...recoveryBase(label, 67, mode, mode === 'PHONE_CHANGE' ? 'PHONE_CHANGE_NEW' : 'RECOVERY'), ...(mode === 'PHONE_CHANGE' ? { newNormalizedPhone: '+15552990003' } : {}) };
    await h.insert('recovery_cases', c);
    const witness = await readUser(users.outsider);
    const authorization = { status: 'AUTHORIZED', authorizedById: users.superAdmin, authorizedAt: at(67, 3), verifiedById: users.committee, verifiedAt: at(67, 2), verificationReference: 'W02_SYNTHETIC_RECOVERY_PROOF', inPersonVerifierId: users.committee, inPersonVerifiedAt: at(67, 1), attestorId: witness.id, attestedAt: at(67, 2), attestationReference: 'W02_SYNTHETIC_INDEPENDENT_RELATIONSHIP', relationshipEstablishedAt: at(10), attestorPhoneVerifiedAt: witness.phoneVerifiedAt, ...overrides };
    return { recovery: c, authorization };
  };
  for (const [label, overrides] of [
    ['missing in-person verification', { inPersonVerifierId: null, inPersonVerifiedAt: null }],
    ['missing attestation', { attestorId: null, attestationReference: null }],
    ['self witness', { attestorId: subject.id }],
    ['committee reset authorizer', { authorizedById: users.committee }],
    ['ordinary in-person verifier', { inPersonVerifierId: users.helper }],
    ['ordinary proof verifier', { verifiedById: users.helper }],
    ['unverified actual witness', { attestorId: users.helperTwo }],
    ['fabricated witness verification date', { attestorPhoneVerifiedAt: at(-10) }],
    ['relationship established after case opening', { relationshipEstablishedAt: at(68) }],
    ['approval before in-person proof', { inPersonVerifiedAt: at(67, 4) }],
    ['expired approval', { authorizedAt: at(75) }],
  ]) await h.bad(`SPEC P1.4: lost-phone authority rejects ${label}`, async () => {
    const { recovery, authorization } = await authorizeLost(`spec-invalid-lost-${label}`, overrides);
    await h.update('recovery_cases', recovery.id, authorization);
  });
  await h.bad('SPEC P1.4: witness must currently belong to the recovery neighborhood', async () => {
    await h.update('users', users.outsider, { neighborhoodId: otherNb });
    const { recovery, authorization } = await authorizeLost('spec-foreign-witness');
    await h.update('recovery_cases', recovery.id, authorization);
  });
  await h.bad('SPEC P1.4: blocked authorizer cannot approve a lost-phone case', async () => {
    await h.update('users', users.superAdmin, { accountStatus: 'BLOCKED' });
    const { recovery, authorization } = await authorizeLost('spec-blocked-authorizer');
    await h.update('recovery_cases', recovery.id, authorization);
  });
  await h.bad('SPEC P1.4: approved attestation cannot be rewritten after issuance', () => h.update('recovery_cases', lost.id, { attestationReference: 'W02_SYNTHETIC_REPLACEMENT_ATTESTATION' }));
  for (const [label, changes] of [
    ['wrong verification reference', { verificationReference: 'W02_SYNTHETIC_UNRELATED_PROOF' }],
    ['ordinary setup authorizer', { authorizedById: users.helper }],
    ['wrong subject version', { subjectAuthVersion: subject.authVersion + 1 }],
    ['wrong purpose', { purpose: 'PHONE_CHANGE_EXISTING' }],
    ['plaintext setup credential', { secretHash: 'W02_SYNTHETIC_PLAINTEXT' }],
    ['overlong setup', { expiresAt: at(66, 19) }],
    ['missing case', { recoveryCaseId: null }],
  ]) await h.bad(`SPEC P1.4: lost-phone setup rejects ${label}`, () => h.insert('credential_setups', { ...lostSetup, ...changes }));
  await h.bad('SPEC P1.4: one approved lost-phone case cannot issue two reset credentials', async () => {
    await h.insert('credential_setups', lostSetup);
    await h.insert('credential_setups', { ...lostSetup, id: id('spec-lost-setup-again'), secretHash: hash('spec-lost-setup-again') });
  }, { codes: ['23505'] });
  await h.probe('SPEC P1.4: lost-phone reset remains usable just before its 15-minute setup expiry', () => completeLost(new Date(lostSetup.expiresAt.getTime() - 1)));
  await h.bad('SPEC P1.4: lost-phone reset is rejected just after setup expiry', () => completeLost(new Date(lostSetup.expiresAt.getTime() + 1)), { codes: ['23514'], constraint: 'w02_credential_bounds' }, true);
  await h.bad('SPEC P1.4: exhausted lost-phone setup attempts cannot be consumed', () => completeLost(at(66, 4), { failedAttempts: 5 }), { codes: ['23514'], constraint: 'w02_credential_bounds' }, true);
  await h.bad('SPEC P1.4: revoked lost-phone setup cannot be consumed', () => completeLost(at(66, 4), { revokedAt: at(66, 3), revocationReason: 'W02_SYNTHETIC_SETUP_REVOKED' }), { codes: ['23514'], constraint: 'w02_credential_bounds' }, true);
  await h.bad('SPEC P1.4: expired lost-phone case cannot issue reset authority', async () => {
    await h.update('recovery_cases', lost.id, { status: 'EXPIRED' });
    await h.insert('credential_setups', lostSetup);
  });
  await h.bad('SPEC P1.4 minimized: an expired approved recovery cannot be reauthorized in place', async () => {
    await h.update('recovery_cases', lost.id, { status: 'EXPIRED' });
    await h.update('recovery_cases', lost.id, { status: 'AUTHORIZED' });
  });
  await h.bad('SPEC P1.4: consumed lost-phone authority cannot reset the next account version', async () => {
    await completeLost();
    await client.query('SET CONSTRAINTS ALL IMMEDIATE');
    await h.update('users', subject.id, { passwordHash: 'W02_SYNTHETIC_REPLAY_NON_LOGIN_HASH', authVersion: subject.authVersion + 2 });
  }, { codes: ['23514'], signal: 'W02_CREDENTIAL_CHANGE_LINEAGE_REQUIRED' }, true);
  await h.bad('SPEC P1.4: lost-phone setup consumption cannot be detached from the account reset', async () => {
    await h.insert('credential_setups', lostSetup);
    await h.update('recovery_cases', lost.id, { status: 'CONSUMED', consumedAt: at(66, 4) });
    await h.update('credential_setups', lostSetup.id, { consumedAt: at(66, 4), consumedById: subject.id });
  }, { codes: ['23514'] }, true);
  await h.bad('SPEC P1.4: a reset cannot preserve an unrevoked old session', async () => {
    await h.insert('credential_setups', lostSetup);
    await h.update('recovery_cases', lost.id, { status: 'CONSUMED', consumedAt: at(66, 4) });
    await h.update('credential_setups', lostSetup.id, { consumedAt: at(66, 4), consumedById: subject.id });
    await h.update('users', subject.id, { passwordHash: 'W02_SYNTHETIC_CLAIMANT_CHOSEN_NON_LOGIN_HASH', authVersion: subject.authVersion + 1 });
  }, { codes: ['23514'] }, true);
  await h.bad('SPEC P1.4: reset consumption cannot substitute a version bump for the actual credential change', async () => {
    await h.insert('credential_setups', lostSetup);
    await h.update('recovery_cases', lost.id, { status: 'CONSUMED', consumedAt: at(66, 4) });
    await h.update('credential_setups', lostSetup.id, { consumedAt: at(66, 4), consumedById: subject.id });
    await revoke(at(66, 4));
    await h.update('users', subject.id, { authVersion: subject.authVersion + 1 });
  }, { codes: ['23514'] }, true);
  await h.bad('SPEC P1.4: REGISTERED_PHONE recovery still requires the actual registered-number challenge', async () => {
    const c = recoveryBase('spec-unproven-registered', 67, 'REGISTERED_PHONE');
    await h.insert('recovery_cases', c);
    await h.update('recovery_cases', c.id, { status: 'AUTHORIZED', authorizedById: users.superAdmin, authorizedAt: at(67, 3), verifiedById: users.committee, verifiedAt: at(67, 2), verificationReference: 'W02_SYNTHETIC_RECOVERY_PROOF' });
    await h.insert('credential_setups', setupFor('spec-unproven-registered-setup', c, 67));
  });
  await h.bad('SPEC P1.4: PHONE_CHANGE with lost-phone proof still requires new-number ownership', async () => {
    const { recovery, authorization } = await authorizeLost('spec-lost-change-missing-new', {}, 'PHONE_CHANGE');
    await h.update('recovery_cases', recovery.id, authorization);
  });
  await h.probe('SPEC P1.4: REGISTERED_PHONE proof still supports authorized one-time password reset', async () => {
    const c = recoveryBase('spec-valid-registered', 67, 'REGISTERED_PHONE');
    const p = proof('spec-valid-registered-proof', c, 'RECOVERY', subject.normalizedPhone);
    const setup = setupFor('spec-valid-registered-setup', c, 67, { phoneChallengeId: p.id });
    await h.insert('recovery_cases', c);
    await h.insert('phone_challenges', p);
    await h.update('recovery_cases', c.id, { status: 'AUTHORIZED', registeredPhoneProofId: p.id, authorizedById: users.superAdmin, authorizedAt: at(67, 3), verifiedById: users.committee, verifiedAt: at(67, 2), verificationReference: setup.verificationReference });
    await h.insert('credential_setups', setup);
    await h.update('phone_challenges', p.id, { consumedAt: at(67, 4) });
    await h.update('recovery_cases', c.id, { status: 'CONSUMED', consumedAt: at(67, 4) });
    await h.update('credential_setups', setup.id, { consumedAt: at(67, 4), consumedById: subject.id });
    await revoke(at(67, 4));
    await h.update('users', subject.id, { passwordHash: 'W02_SYNTHETIC_CLAIMANT_CHOSEN_NON_LOGIN_HASH', authVersion: subject.authVersion + 1 });
  });
  await h.probe('SPEC P1.3/P1.4: new-number challenge plus independent lost-phone procedure permits phone change', async () => {
    const { recovery, authorization } = await authorizeLost('spec-lost-phone-change', {}, 'PHONE_CHANGE');
    const p = proof('spec-lost-change-new-proof', recovery, 'PHONE_CHANGE_NEW', recovery.newNormalizedPhone);
    const setup = setupFor('spec-lost-change-setup', recovery, 67, { phoneChallengeId: p.id });
    await h.insert('phone_challenges', p);
    await h.update('recovery_cases', recovery.id, { ...authorization, newPhoneProofId: p.id });
    await h.insert('credential_setups', setup);
    await h.update('phone_challenges', p.id, { consumedAt: at(67, 4) });
    await h.update('recovery_cases', recovery.id, { status: 'CONSUMED', consumedAt: at(67, 4) });
    await h.update('credential_setups', setup.id, { consumedAt: at(67, 4), consumedById: subject.id });
    await revoke(at(67, 4));
    const changed = await h.update('users', subject.id, { normalizedPhone: recovery.newNormalizedPhone, phoneVerifiedAt: p.verifiedAt, phoneVersion: subject.phoneVersion + 1, authVersion: subject.authVersion + 1 });
    assert.equal(changed.admissionInvitationId, subject.admissionInvitationId);
  });
}

module.exports = { runSpecContracts };
