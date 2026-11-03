const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { SafetyError } = require('./guard.cjs');
const { sqlDiagnostics } = require('./sql-diagnostics.cjs');

const TABLES = new Set(['users','neighborhoods','committee_assignments','invitations','phone_challenges','credential_setups','recovery_cases','auth_sessions','refresh_credentials','posts','swap_items','ratings','exchange_terms','terms_acknowledgments','exchange_confirmations','exchange_obligations','request_reopenings','disclosure_snapshots','consent_grants','dispute_cases','case_assignments','case_submissions','dispute_decisions','decision_notices','appeal_submissions','appeal_reviews','stored_objects','case_evidence','retention_holds','purge_tasks','community_initiatives','initiative_participants','initiative_events','audit_events','outbox_events','notification_deliveries','notifications','legacy_quarantine']);
const hash = (value) => createHash('sha256').update(value).digest('hex');
const id = (value) => { const h = hash(`W02_OWNED_SYNTHETIC_ONLY:${value}`); return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`; };

function identifier(value) {
  if (!/^[A-Za-z][A-Za-z0-9_]{0,100}$/.test(value)) throw new SafetyError('W02_SQL_IDENTIFIER_REFUSED');
  return `"${value}"`;
}

function insertStatement(table, data) {
  if (!TABLES.has(table) || !data || !Object.keys(data).length) throw new SafetyError('W02_SQL_TABLE_REFUSED');
  const entries = Object.entries(data);
  return { text: `INSERT INTO ${identifier(table)} (${entries.map(([key]) => identifier(key)).join(',')}) VALUES (${entries.map((_, index) => `$${index + 1}`).join(',')}) RETURNING *`, values: entries.map(([,value]) => value) };
}

function harness(client, report, onCheck) {
  let sequence = 0;
  const insert = (table, data) => client.query(insertStatement(table, data)).then((result) => result.rows[0]);
  const update = (table, rowId, data) => {
    if (!TABLES.has(table)) throw new SafetyError('W02_SQL_TABLE_REFUSED');
    const entries = Object.entries(data);
    return client.query(`UPDATE ${identifier(table)} SET ${entries.map(([key], index) => `${identifier(key)} = $${index + 1}`).join(',')} WHERE id = $${entries.length + 1} RETURNING *`, [...entries.map(([,value]) => value), rowId]).then((result) => result.rows[0]);
  };
  const check = async (name, action, expected, flush = false, isolated = false) => {
    const savepoint = `w02_probe_${++sequence}`;
    await client.query(`SAVEPOINT ${savepoint}`);
    let result; let error;
    try {
      result = await action();
      if (flush) await client.query('SET CONSTRAINTS ALL IMMEDIATE');
    } catch (caught) { error = caught; }
    if (expected || error || isolated) await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
    await client.query(`RELEASE SAVEPOINT ${savepoint}`);
    if (flush) await client.query('SET CONSTRAINTS ALL DEFERRED');
    const diagnostic = error ? sqlDiagnostics(error) : undefined;
    const passed = expected
      ? Boolean(error && expected.codes.includes(error.code) && (!expected.signal || diagnostic.signal === expected.signal) && (!expected.constraint || diagnostic.constraint === expected.constraint))
      : !error;
    const entry = { name, kind: expected ? 'rejection' : 'success', passed, ...(diagnostic ? { diagnostic } : {}), ...(expected ? { expected } : {}) };
    report.checks.push(entry);
    await onCheck?.(entry);
    if (!expected && error && !isolated) throw new SafetyError('W02_SQL_PREREQUISITE_FAILED');
    return result;
  };
  return {
    insert, update,
    good: (name, action, flush = false) => check(name, action, undefined, flush),
    bad: (name, action, expected = { codes: ['23514'] }, flush = false) => check(name, action, expected, flush),
    // Independent lifecycle probes always roll back and still count failures.
    // Unlike prerequisites, one red probe must not hide the other SPEC findings.
    probe: (name, action) => check(name, action, undefined, true, true),
  };
}

async function runContracts(client, { onCheck } = {}) {
  const report = { syntheticOnly: true, checks: [], skipped: 0 };
  const h = harness(client, report, onCheck);
  const time = (await client.query('SELECT transaction_timestamp() AS now')).rows[0].now.getTime();
  const at = (days = 0, minutes = 0) => new Date(time - 90 * 86400000 + days * 86400000 + minutes * 60000);
  const now = () => new Date(time);
  const nb = id('neighborhood'); const otherNb = id('other-neighborhood');
  const users = Object.fromEntries(['requester','helper','helperTwo','outsider','committee','reviewer','superAdmin','appealAdmin'].map((name) => [name, id(name)]));
  const user = (name, overrides = {}) => ({ id: users[name] ?? id(name), name: 'W02 synthetic actor', passwordHash: 'W02_SYNTHETIC_NON_LOGIN_HASH', city: 'W02 synthetic city', neighborhood: 'W02 synthetic neighborhood', createdAt: at(), updatedAt: at(), ...overrides });
  const pilotUser = (name, index, overrides = {}) => user(name, { recordContract: 'PILOT', normalizedPhone: `+1555200${String(index).padStart(4,'0')}`, neighborhoodId: nb, role: ['superAdmin','appealAdmin'].includes(name) ? 'super_admin' : ['committee','reviewer'].includes(name) ? 'committee' : 'user', accountStatus: 'ACTIVE', admission: 'UNADMITTED', authVersion: 1, identityVersion: 1, phoneVersion: 1, ...overrides });
  const post = (name, overrides = {}) => ({ id: id(name), title: 'W02 synthetic request', description: 'Synthetic ordinary content.', category: 'W02_SYNTHETIC', location: 'W02 coarse neighborhood', userId: users.requester, createdAt: at(), updatedAt: at(), ...overrides });
  const pilotPost = (name, overrides = {}) => post(name, { recordContract: 'PILOT', neighborhoodId: nb, availability: 'OPEN', version: 1, ...overrides });
  const swap = (name, postId, overrides = {}) => ({ id: id(name), title: 'W02 synthetic exchange', postId, borrowerId: users.requester, lenderId: users.helper, createdAt: at(), updatedAt: at(), ...overrides });
  const pilotSwap = (name, postId, overrides = {}) => swap(name, postId, { recordContract: 'PILOT', neighborhoodId: nb, requesterAlias: 'Requester-A', helperAlias: 'Helper-B', requestSnapshot: { title: 'W02 synthetic request', version: 1, urgent: false }, version: 1, ...overrides });
  const statement = (name, swapId, participantId, overrides = {}) => ({ id: id(name), swapId, termsVersion: 1, participantId, speakerId: participantId, recordedById: participantId, source: 'SELF', statementReference: 'W02_SYNTHETIC_ACTUAL_STATEMENT_REFERENCE', statedAt: at(0,20), recordedAt: at(0,21), ...overrides });
  const terms = (name, swapId, kind = 'LOAN', version = 1, overrides = {}) => ({ id: id(name), swapId, version, proposerId: users.helper, assistanceKind: kind, returnRequired: kind === 'LOAN', plannedStartAt: at(1), dueAt: kind === 'LOAN' ? at(7) : null, conditions: 'W02 synthetic agreed conditions', proposedAt: at(), ...overrides });
  const expect = (signal) => ({ codes: ['23514'], signal });
  const unique = { codes: ['23505'] };

  try {
    await h.good('catalog: all 41 Section 9 tables exist', async () => {
      const result = await client.query("SELECT count(*)::int AS count FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'");
      assert.equal(result.rows[0].count, 41);
    });
    await h.good('catalog: winner/live-application/rating SQL partial indexes are unique', async () => {
      const result = await client.query("SELECT c.relname, i.indisunique, pg_get_expr(i.indpred,i.indrelid) AS predicate FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid WHERE c.relname IN ('w02_swap_winner_per_request','w02_swap_live_application','w02_rating_author_exchange') ORDER BY c.relname");
      assert.equal(result.rows.length,3);
      for (const row of result.rows) { assert.equal(row.indisunique,true); assert.match(row.predicate,/legacyFrozen/); }
      assert.match(result.rows.find((row) => row.relname === 'w02_swap_winner_per_request').predicate,/ACCEPTED.*ACTIVE/);
    });
    await h.good('catalog: 11 historical reference replacements enforce new writes without validating dirty history', async () => {
      const result = await client.query("SELECT count(*)::int AS count FROM pg_constraint WHERE contype='f' AND NOT convalidated");
      assert.equal(result.rows[0].count,11);
    });
    await h.good('nullable canonical centroid remains genuinely unknown', () => h.insert('neighborhoods',{ id: nb, city: 'W02 synthetic city', name: 'W02 synthetic neighborhood', slug: 'w02-synthetic-a', updatedAt: at() }));
    await h.good('valid centroid boundary pair is accepted', () => h.insert('neighborhoods',{ id: otherNb, city: 'W02 synthetic city', name: 'W02 second neighborhood', slug: 'w02-synthetic-b', centroidLat: -90, centroidLng: 180, updatedAt: at() }));
    for (const [name, coordinates] of [['half',{centroidLat: 1}],['out-of-range',{centroidLat: 91,centroidLng: 0}],['NaN',{centroidLat: 'NaN',centroidLng: 0}],['infinity',{centroidLat: 0,centroidLng: 'Infinity'}]]) {
      await h.bad(`centroid ${name} pair is rejected`, () => h.insert('neighborhoods',{ id: id(`centroid-${name}`), city:'W02 synthetic city',name:'Synthetic',slug:`w02-${name.toLowerCase()}`,updatedAt:at(),...coordinates }));
    }
    await h.bad('canonical city/slug uniqueness is real PostgreSQL uniqueness', () => h.insert('neighborhoods',{ id:id('duplicate-neighborhood'), city:'W02 synthetic city',name:'Synthetic duplicate',slug:'w02-synthetic-a',updatedAt:at() }),unique);
    await h.good('new compatibility user has no manufactured verification/reputation/geography',async () => {
      const row = await h.insert('users',user('quarantined'));
      for (const key of ['isVerified','trustPoints','helpsGiven','neighborhoodId','role','accountStatus','admission','authVersion','identityVersion','phoneVersion']) assert.equal(row[key],null);
      assert.equal(row.legacyFrozen,false); assert.equal(row.recordContract,'QUARANTINED');
    });
    await h.bad('runtime cannot insert a legacy exemption',() => h.insert('users',user('forged-legacy',{legacyFrozen:true})),expect('W02_LEGACY_MARKER_FORBIDDEN'));
    await h.bad('runtime cannot mint migration-captured IDs',() => h.insert('legacy_quarantine',{tableName:'users',recordId:id('forged-capture'),reasonCode:'FORGED'}),expect('W02_APPEND_ONLY_HISTORY'));
    await h.bad('new quarantined user cannot toggle contract to gain pilot eligibility',() => h.update('users',id('quarantined'),{recordContract:'PILOT'}),expect('W02_CONTRACT_ID_IMMUTABLE'));
    await h.bad('new quarantined user cannot change its opaque ID',() => h.update('users',id('quarantined'),{id:id('changed-quarantined')}),expect('W02_CONTRACT_ID_IMMUTABLE'));
    await h.bad('new user coordinate half-pair is not a legacy exemption',() => h.insert('users',user('half-user',{lat:4})));
    for (const [index,name] of Object.keys(users).entries()) await h.good(`complete typed ${name} row is accepted without claiming admission`,() => h.insert('users',pilotUser(name,index+1)));
    await h.bad('pilot row cannot use NULL to bypass required versions',() => h.insert('users',pilotUser('null-version',90,{authVersion:null})));
    await h.bad('normalized phone atomically rejects duplicate canonical number',() => h.insert('users',pilotUser('phone-duplicate',1)),unique);
    await h.bad('normalized phone rejects arbitrary legacy formatting in the canonical field',() => h.insert('users',user('bad-phone',{normalizedPhone:'1555 1234'})));
    await h.bad('admission cannot be asserted without consumed verified lineage',() => h.update('users',users.requester,{admission:'ADMITTED',admittedAt:at(),phoneVerifiedAt:at(),admissionInvitationId:id('missing-invitation')}),expect('W02_ADMISSION_PROVENANCE_REQUIRED'));
    await h.good('committee jurisdiction is explicitly granted by a typed Super Admin',() => h.insert('committee_assignments',{id:id('committee-grant'),userId:users.committee,neighborhoodId:nb,grantedById:users.superAdmin,grantPurpose:'W02_SYNTHETIC_GRANT',grantedAt:at()}));
    await h.good('independent reviewer has a separate explicit neighborhood grant',() => h.insert('committee_assignments',{id:id('reviewer-grant'),userId:users.reviewer,neighborhoodId:nb,grantedById:users.superAdmin,grantPurpose:'W02_SYNTHETIC_GRANT',grantedAt:at()}));
    await h.bad('ordinary account cannot be used as an implicit committee assignment',() => h.insert('committee_assignments',{id:id('bad-grant'),userId:users.requester,neighborhoodId:nb,grantedById:users.superAdmin,grantPurpose:'W02_SYNTHETIC_GRANT',grantedAt:at()}),expect('W02_EXPLICIT_COMMITTEE_GRANT'));
    await h.bad('committee cannot rewrite historical grant actor',() => h.update('committee_assignments',id('committee-grant'),{grantedById:users.appealAdmin}),expect('W02_COMMITTEE_GRANT_IMMUTABLE'));

    const invitation = { id:id('invitation'),secretHash:hash('invitation-secret-synthetic'),purpose:'ADMISSION',subjectUserId:users.requester,normalizedPhone:'+15552000001',neighborhoodId:nb,authorizedById:users.superAdmin,authorizedAt:at(),createdAt:at(),expiresAt:at(7) };
    await h.good('hashed phone-bound seven-day invitation is accepted',() => h.insert('invitations',invitation));
    await h.bad('invitation cannot contain a plaintext secret',() => h.insert('invitations',{...invitation,id:id('plaintext-invitation'),secretHash:'W02_SYNTHETIC_PLAINTEXT'}));
    await h.bad('invitation expiry cannot exceed seven days',() => h.insert('invitations',{...invitation,id:id('long-invitation'),secretHash:hash('long'),expiresAt:at(8)}));
    await h.bad('legacy or ordinary role cannot authorize invitations',() => h.insert('invitations',{...invitation,id:id('ordinary-invitation'),secretHash:hash('ordinary'),authorizedById:users.requester}),expect('W02_INVITATION_AUTHORIZER'));
    const challenge = {id:id('admission-challenge'),secretHash:hash('admission-challenge-secret'),purpose:'ADMISSION',subjectUserId:users.requester,subjectAuthVersion:1,normalizedPhone:invitation.normalizedPhone,neighborhoodId:nb,invitationId:invitation.id,authorizedById:users.superAdmin,authorizedAt:at(),createdAt:at(),expiresAt:at(0,10),deliveredAt:at(0,1),deliveryReference:'W02_SYNTHETIC_SUPERVISED_DELIVERY',outcome:'VERIFIED',verifiedAt:at(0,2),verifiedById:users.committee,verificationReference:'W02_SYNTHETIC_PHONE_PROOF'};
    await h.good('delivered verified ten-minute challenge preserves independent provenance',() => h.insert('phone_challenges',challenge));
    await h.bad('verified challenge without actual delivery is rejected',() => h.insert('phone_challenges',{...challenge,id:id('undelivered'),secretHash:hash('undelivered'),deliveredAt:null,deliveryReference:null}));
    await h.bad('verified challenge cannot claim NULL verification reference',() => h.insert('phone_challenges',{...challenge,id:id('null-verification'),secretHash:hash('null-verification'),verificationReference:null}));
    await h.bad('challenge rejects more than five attempts',() => h.insert('phone_challenges',{...challenge,id:id('unbounded-attempts'),secretHash:hash('attempts'),maxAttempts:6}));
    await h.bad('challenge invitation cannot be rebound to another canonical neighborhood',() => h.insert('phone_challenges',{...challenge,id:id('foreign-challenge'),secretHash:hash('foreign-challenge'),neighborhoodId:otherNb}));
    const setup = {id:id('admission-setup'),secretHash:hash('setup-secret'),purpose:'ADMISSION',subjectUserId:users.requester,subjectAuthVersion:1,normalizedPhone:invitation.normalizedPhone,neighborhoodId:nb,invitationId:invitation.id,phoneChallengeId:challenge.id,verificationReference:'W02_SYNTHETIC_SETUP_PROOF',authorizedById:users.superAdmin,authorizedAt:at(0,3),createdAt:at(0,3),expiresAt:at(0,18)};
    await h.good('short-lived setup is bound to the exact verified proof',() => h.insert('credential_setups',setup));
    await h.bad('setup cannot switch credential purpose during updates',() => h.update('credential_setups',setup.id,{purpose:'RECOVERY'}),expect('W02_CREDENTIAL_BINDING_IMMUTABLE'));
    await h.good('actual invitation/challenge/setup consumption permits admission only after all proof writes',async () => {
      await h.update('phone_challenges',challenge.id,{consumedAt:at(0,4)});
      await h.update('invitations',invitation.id,{consumedAt:at(0,4),consumedById:users.requester});
      await h.update('credential_setups',setup.id,{consumedAt:at(0,4),consumedById:users.requester});
      const row = await h.update('users',users.requester,{admission:'ADMITTED',admissionInvitationId:invitation.id,phoneVerifiedAt:challenge.verifiedAt,admittedAt:at(0,4)});
      assert.equal(row.admission,'ADMITTED');
    });
    await h.bad('consumed setup timestamp cannot be cleared for replay',() => h.update('credential_setups',setup.id,{consumedAt:null,consumedById:null}),expect('W02_CREDENTIAL_CONSUME_MONOTONIC'));
    await h.bad('verified proof cannot be rewritten after consumption',() => h.update('phone_challenges',challenge.id,{verifiedAt:at(0,3)}),expect('W02_CREDENTIAL_CONSUME_MONOTONIC'));
    const recovery = {id:id('recovery'),purpose:'RECOVERY',mode:'REGISTERED_PHONE',subjectUserId:users.requester,subjectAuthVersion:1,normalizedPhone:invitation.normalizedPhone,neighborhoodId:nb,createdAt:at(1),expiresAt:at(8)};
    await h.good('unverified recovery intake is storable but never claims authorization',() => h.insert('recovery_cases',recovery));
    await h.bad('recovery cannot become authorized with NULL phone/in-person proof',() => h.update('recovery_cases',recovery.id,{status:'AUTHORIZED',authorizedById:users.superAdmin,authorizedAt:at(1),verifiedById:users.committee,verifiedAt:at(1),verificationReference:'W02_SYNTHETIC_UNPROVEN'}));
    await h.bad('lost-phone self-attestation is not an independent relationship',() => h.insert('recovery_cases',{...recovery,id:id('lost-self'),mode:'LOST_PHONE',status:'AUTHORIZED',authorizedById:users.superAdmin,authorizedAt:at(1),verifiedById:users.committee,verifiedAt:at(1),verificationReference:'W02_SYNTHETIC_UNPROVEN',inPersonVerifierId:users.committee,inPersonVerifiedAt:at(1),attestorId:users.requester,attestedAt:at(1),attestationReference:'W02_SYNTHETIC_SELF',relationshipEstablishedAt:at(-20),attestorPhoneVerifiedAt:at(-30)}));

    const session = {id:id('web-session'),familyId:id('web-family'),userId:users.requester,transport:'WEB_COOKIE',clientClass:'WEB',authVersion:1,authenticatedAt:at(2),absoluteExpiresAt:at(9),csrfTokenHash:hash('csrf')};
    await h.good('seven-day web family accepts hashed CSRF and exact current auth version',() => h.insert('auth_sessions',session));
    await h.good('30-day mobile family accepts only explicit bearer transport',() => h.insert('auth_sessions',{...session,id:id('mobile-session'),familyId:id('mobile-family'),transport:'MOBILE_BEARER',clientClass:'MOBILE',csrfTokenHash:null,absoluteExpiresAt:at(32)}));
    await h.bad('mixed web/mobile credential transport is rejected',() => h.insert('auth_sessions',{...session,id:id('mixed-session'),familyId:id('mixed-family'),clientClass:'MOBILE'}));
    await h.bad('web absolute expiry cannot be extended beyond seven days',() => h.insert('auth_sessions',{...session,id:id('long-session'),familyId:id('long-family'),absoluteExpiresAt:at(10)}));
    await h.bad('web family cannot bypass CSRF hash with NULL',() => h.insert('auth_sessions',{...session,id:id('no-csrf'),familyId:id('no-csrf-family'),csrfTokenHash:null}));
    const refresh = {id:id('refresh-0'),sessionId:session.id,secretHash:hash('refresh-0'),generation:0,issuedAt:at(2),expiresAt:at(9)};
    await h.good('hashed generation-zero refresh is accepted',() => h.insert('refresh_credentials',refresh));
    await h.bad('refresh cannot extend the absolute session end',() => h.insert('refresh_credentials',{...refresh,id:id('late-refresh'),secretHash:hash('late-refresh'),generation:1,parentId:refresh.id,expiresAt:at(10)}));
    await h.bad('unconsumed refresh parent cannot issue a new generation',() => h.insert('refresh_credentials',{...refresh,id:id('early-child'),secretHash:hash('early-child'),generation:1,parentId:refresh.id}));
    await h.good('atomic consume then next-generation lineage is accepted',async () => {
      await h.update('refresh_credentials',refresh.id,{consumedAt:at(3)});
      await h.insert('refresh_credentials',{id:id('refresh-1'),sessionId:session.id,secretHash:hash('refresh-1'),generation:1,parentId:refresh.id,issuedAt:at(3),expiresAt:at(9)});
    });
    await h.bad('refresh consumed timestamp cannot be cleared',() => h.update('refresh_credentials',refresh.id,{consumedAt:null}),expect('W02_REFRESH_CONSUME_IMMUTABLE'));
    await h.bad('refresh generation cannot cross device families',() => h.insert('refresh_credentials',{id:id('cross-family'),sessionId:id('mobile-session'),secretHash:hash('cross-family'),generation:2,parentId:id('refresh-1'),issuedAt:at(4),expiresAt:at(9)}));
    await h.bad('session family/authentication metadata cannot be rewritten',() => h.update('auth_sessions',session.id,{absoluteExpiresAt:at(8)}),expect('W02_SESSION_FAMILY_IMMUTABLE'));

    await h.good('new compatibility request retains NULL authoritative distance',async () => {const row=await h.insert('posts',post('compat-post'));assert.equal(row.distanceKm,null);});
    await h.bad('new OFFER rows are not a quarantine exemption',() => h.insert('posts',post('new-offer',{type:'OFFER'})));
    await h.bad('request UPDATE cannot become OFFER',() => h.update('posts',id('compat-post'),{type:'OFFER'}));
    await h.bad('caller-authoritative distance is rejected on UPDATE',() => h.update('posts',id('compat-post'),{distanceKm:0.5}));
    await h.bad('request coordinates reject a NULL half-pair',() => h.insert('posts',post('half-post',{lat:40})));
    await h.good('structured anonymous pilot request stores no public free text/images/position',() => h.insert('posts',pilotPost('anonymous-post',{title:'',description:'',location:'',isAnonymous:true,anonymousCategoryCode:'BASIC_NEED',anonymousNeedCode:'W02_SYNTHETIC',anonymousQuantity:2})));
    await h.bad('anonymous pilot UPDATE cannot inject free text',() => h.update('posts',id('anonymous-post'),{description:'W02 identifying synthetic text',version:2}),{codes:['23514'],constraint:'w02_post_pilot_contract'});
    await h.bad('anonymous pilot UPDATE cannot attach a public image',() => h.update('posts',id('anonymous-post'),{image:'/synthetic-private-image',version:2}),{codes:['23514'],constraint:'w02_post_pilot_contract'});
    await h.bad('new exchange requires a post even while quarantined',() => h.insert('swap_items',swap('no-post',null)));
    await h.bad('new exchange derives requester from the actual request',() => h.insert('swap_items',swap('spoof-requester',id('compat-post'),{borrowerId:users.outsider})));
    await h.bad('new exchange cannot be self-help',() => h.insert('swap_items',swap('self-help',id('compat-post'),{lenderId:users.requester})));
    await h.good('first quarantined pending application is structurally valid',() => h.insert('swap_items',swap('compat-pending',id('compat-post'))));
    await h.good('a different helper may have a second pending application',() => h.insert('swap_items',swap('compat-second',id('compat-post'),{lenderId:users.helperTwo})));
    await h.bad('same live request/helper application is atomically unique',() => h.insert('swap_items',swap('compat-duplicate',id('compat-post'))),unique);
    await h.good('one compatibility winner may be stored without claiming pilot evidence',() => h.update('swap_items',id('compat-pending'),{status:'ACCEPTED'}));
    await h.bad('second winner UPDATE is atomically rejected',() => h.update('swap_items',id('compat-second'),{status:'ACTIVE'}),unique);
    await h.bad('application UPDATE cannot move parties/post to evade uniqueness',() => h.update('swap_items',id('compat-second'),{postId:id('anonymous-post')}),expect('W02_EXCHANGE_CONTEXT_IMMUTABLE'));
    await h.bad('history references restrict deleting a user with active exchanges',() => client.query('DELETE FROM users WHERE id=$1',[users.requester]));
    await h.bad('history references restrict deleting a linked compatibility request',() => client.query('DELETE FROM posts WHERE id=$1',[id('compat-post')]),{codes:['23503']});

    await h.good('pilot request context is explicitly complete',() => h.insert('posts',pilotPost('loan-post')));
    await h.good('new pilot application binds the request/parties/coarse safe snapshot',() => h.insert('swap_items',pilotSwap('loan-swap',id('loan-post'))));
    await h.bad('QUARANTINED cannot opt out inside a pilot request graph',() => h.insert('swap_items',swap('pilot-opt-out',id('loan-post'),{lenderId:users.helperTwo})));
    await h.bad('pilot snapshot cannot store private contact/position keys',() => h.insert('swap_items',pilotSwap('unsafe-snapshot',id('loan-post'),{lenderId:users.helperTwo,requestSnapshot:{phone:'W02_SYNTHETIC_PRIVATE'}})));
    await h.good('loan terms preserve a required return and loan-only deadline',() => h.insert('exchange_terms',terms('loan-terms',id('loan-swap'))));
    await h.bad('terms proposer must be the actual application helper',() => h.insert('exchange_terms',terms('wrong-proposer',id('loan-swap'),'LOAN',2,{proposerId:users.requester})));
    await h.bad('loan terms cannot omit return obligation or due date',() => h.insert('exchange_terms',terms('invalid-loan',id('loan-swap'),'LOAN',2,{dueAt:null})));
    await h.bad('donation terms forbid a return due date',() => h.insert('exchange_terms',terms('invalid-donation',id('loan-swap'),'DONATION',2,{dueAt:at(7)})));
    await h.bad('one immutable terms version per exchange is unique',() => h.insert('exchange_terms',terms('duplicate-terms',id('loan-swap'))),unique);
    await h.bad('historical terms UPDATE is append-only',() => h.update('exchange_terms',id('loan-terms'),{conditions:'W02 rewritten conditions'}),expect('W02_APPEND_ONLY_HISTORY'));
    await h.good('actual helper acknowledgment records speaker/source/time',() => h.insert('terms_acknowledgments',statement('helper-ack',id('loan-swap'),users.helper)));
    await h.bad('unilateral acceptance cannot point to current terms',() => h.update('swap_items',id('loan-swap'),{status:'ACCEPTED',currentAcceptedTermsId:id('loan-terms'),version:2}),expect('W02_CURRENT_TERMS_BILATERAL_PROOF'));
    await h.bad('acknowledgment cannot forge a speaker from another account',() => h.insert('terms_acknowledgments',statement('forged-speaker',id('loan-swap'),users.requester,{speakerId:users.helper})));
    await h.bad('unrelated account cannot acknowledge this exchange',() => h.insert('terms_acknowledgments',statement('unrelated-ack',id('loan-swap'),users.outsider)));
    await h.good('requester acknowledgment supplies the second actual party',() => h.insert('terms_acknowledgments',statement('requester-ack',id('loan-swap'),users.requester)));
    await h.bad('duplicate acknowledgment for one party/version is unique',() => h.insert('terms_acknowledgments',statement('duplicate-ack',id('loan-swap'),users.requester)),unique);
    await h.good('accepted exact bilateral terms and matched parent are valid',async () => {
      await h.update('swap_items',id('loan-swap'),{status:'ACCEPTED',currentAcceptedTermsId:id('loan-terms'),version:2});
      await h.update('posts',id('loan-post'),{availability:'MATCHED',matchedSwapId:id('loan-swap'),version:2});
    });
    await h.bad('matched reference cannot point to another request exchange',() => h.update('posts',id('loan-post'),{matchedSwapId:id('compat-pending')}));
    const obligation={id:id('loan-obligation'),swapId:id('loan-swap'),termsVersion:1,obligorId:users.requester,recipientId:users.helper,dueAt:at(7),openedAt:at(1)};
    await h.good('independent outstanding loan obligation is stored',() => h.insert('exchange_obligations',obligation));
    await h.bad('obligation cannot reverse requester/helper or fabricate its due date',() => h.insert('exchange_obligations',{...obligation,id:id('bad-obligation'),obligorId:users.helper,recipientId:users.requester}));
    await h.bad('fulfillment cannot skip bilateral handover/start',() => h.insert('exchange_confirmations',statement('skipped-start',id('loan-swap'),users.requester,{phase:'FULFILLMENT'})));
    await h.good('one actual handover claim is recordable without automatic completion',() => h.insert('exchange_confirmations',statement('first-handover',id('loan-swap'),users.requester,{phase:'HANDOVER'})));
    await h.bad('ordinary cancellation after one handover claim is rejected',() => h.update('swap_items',id('loan-swap'),{status:'CANCELLED',terminalAt:at(2),terminalReason:'W02_ORDINARY_CANCEL',version:3}));
    await h.bad('ACTIVE cannot be asserted with only one handover',() => h.update('swap_items',id('loan-swap'),{status:'ACTIVE',version:3}));
    await h.good('second actual handover plus ordered ACTIVE is valid',async () => {
      await h.insert('exchange_confirmations',statement('second-handover',id('loan-swap'),users.helper,{phase:'HANDOVER'}));
      await h.update('swap_items',id('loan-swap'),{status:'ACTIVE',version:3});
    });
    await h.bad('one party cannot rewrite historical confirmation',() => h.update('exchange_confirmations',id('first-handover'),{recordedById:users.superAdmin}),expect('W02_APPEND_ONLY_HISTORY'));
    await h.good('first actual fulfillment statement is recordable',() => h.insert('exchange_confirmations',statement('first-fulfillment',id('loan-swap'),users.requester,{phase:'FULFILLMENT',statedAt:at(7),recordedAt:at(7,1)})));
    await h.bad('one fulfillment cannot yield verified completion',() => h.update('swap_items',id('loan-swap'),{status:'COMPLETED',version:4,terminalAt:at(7),terminalReason:'VERIFIED_FULFILLMENT',verifiedCompletedAt:at(7),completionRecordedById:users.requester,completionVerificationReference:'W02_SYNTHETIC_COMPLETION'}));
    await h.good('second actual fulfillment preserves bilateral return evidence',() => h.insert('exchange_confirmations',statement('second-fulfillment',id('loan-swap'),users.helper,{phase:'FULFILLMENT',statedAt:at(7),recordedAt:at(7,1)})));
    await h.bad('verified loan completion cannot erase an unresolved independent return',() => h.update('swap_items',id('loan-swap'),{status:'COMPLETED',version:4,terminalAt:at(7),terminalReason:'VERIFIED_FULFILLMENT',verifiedCompletedAt:at(7),completionRecordedById:users.requester,completionVerificationReference:'W02_SYNTHETIC_COMPLETION'}));
    await h.bad('obligation cannot be satisfied using another party or phase confirmation',() => h.update('exchange_obligations',obligation.id,{status:'SATISFIED',returnedAt:at(7),returnConfirmationId:id('second-handover'),verifiedById:users.superAdmin,verificationReference:'W02_SYNTHETIC_RETURN'}));
    await h.good('actual return proof satisfies independent obligation, then ordered completion is valid',async () => {
      await h.update('exchange_obligations',obligation.id,{status:'SATISFIED',returnedAt:at(7),returnConfirmationId:id('first-fulfillment'),verifiedById:users.superAdmin,verificationReference:'W02_SYNTHETIC_RETURN'});
      await h.update('swap_items',id('loan-swap'),{status:'COMPLETED',version:4,terminalAt:at(7),terminalReason:'VERIFIED_FULFILLMENT',verifiedCompletedAt:at(7),completionRecordedById:users.requester,completionVerificationReference:'W02_SYNTHETIC_COMPLETION'});
      await h.update('posts',id('loan-post'),{availability:'FULFILLED',version:3});
    });
    await h.bad('returned obligation cannot be reset to OPEN',() => h.update('exchange_obligations',obligation.id,{status:'OPEN',returnedAt:null,returnConfirmationId:null,verifiedById:null,verificationReference:null}));
    await h.bad('terminal exchange cannot be resurrected',() => h.update('swap_items',id('loan-swap'),{status:'PENDING',currentAcceptedTermsId:null,verifiedCompletedAt:null,completionRecordedById:null,completionVerificationReference:null,terminalAt:null,terminalReason:null}));
    await h.bad('completed request cannot reopen by ordinary availability UPDATE',() => h.update('posts',id('loan-post'),{availability:'OPEN',matchedSwapId:null,version:4}));
    const rating={id:id('rating-requester'),rating:5,authorId:users.requester,targetUserId:users.helper,swapItemId:id('loan-swap'),recordContract:'PILOT'};
    await h.good('eligible verified-completed counterpart rating accepts optional NULL comment',() => h.insert('ratings',rating));
    await h.good('other actual counterpart may rate once independently',() => h.insert('ratings',{...rating,id:id('rating-helper'),rating:4,authorId:users.helper,targetUserId:users.requester}));
    await h.bad('one author/exchange rating is unique',() => h.insert('ratings',{...rating,id:id('duplicate-rating')}),unique);
    await h.bad('rating cannot derive a third-party target',() => h.insert('ratings',{...rating,id:id('unrelated-rating'),authorId:users.outsider}));
    await h.bad('rating rejects NULL exchange ID even if quarantined',() => h.insert('ratings',{...rating,id:id('no-exchange-rating'),recordContract:'QUARANTINED',swapItemId:null}));
    for (const value of [0,6]) await h.bad(`rating integer ${value} is rejected`,() => h.insert('ratings',{...rating,id:id(`range-rating-${value}`),rating:value,swapItemId:id('compat-pending'),recordContract:'QUARANTINED'}));
    await h.bad('fractional wire value is not accepted by PostgreSQL integer input',() => h.insert('ratings',{...rating,id:id('fractional-rating'),rating:'4.5'}),{codes:['22P02']});

    // Leave an accepted permanent-assistance exchange for case/consent contracts.
    for (const kind of ['DONATION','SERVICE']) {
      const label=kind.toLowerCase();
      await h.good(`${label} request/application/terms preserve no invented loan dates`,async () => {
        await h.insert('posts',pilotPost(`${label}-post`));
        await h.insert('swap_items',pilotSwap(`${label}-swap`,id(`${label}-post`)));
        await h.insert('exchange_terms',terms(`${label}-terms`,id(`${label}-swap`),kind));
        for (const name of ['requester','helper']) await h.insert('terms_acknowledgments',statement(`${label}-${name}-ack`,id(`${label}-swap`),users[name]));
        await h.update('swap_items',id(`${label}-swap`),{status:'ACCEPTED',currentAcceptedTermsId:id(`${label}-terms`),version:2});
        await h.update('posts',id(`${label}-post`),{availability:'MATCHED',matchedSwapId:id(`${label}-swap`),version:2});
      });
    }
    const disclosure={id:id('phone-snapshot'),swapId:id('donation-swap'),ownerId:users.requester,scope:'PHONE',version:1,ownerDataVersion:1,protectedValue:Buffer.from('W02_SYNTHETIC_ENCRYPTED_VALUE'),encryptionKeyRef:'W02_SYNTHETIC_KEY_REFERENCE',createdAt:at(2)};
    await h.good('protected disclosure snapshot is version-bound to its owner',() => h.insert('disclosure_snapshots',disclosure));
    await h.bad('snapshot cannot claim a foreign owner data version',() => h.insert('disclosure_snapshots',{...disclosure,id:id('bad-owner-version'),version:2,ownerDataVersion:2}));
    await h.bad('protected snapshot cannot be overwritten with a changed value',() => h.update('disclosure_snapshots',disclosure.id,{protectedValue:Buffer.from('W02_CHANGED_SYNTHETIC_VALUE')}));
    const grant={id:id('phone-grant'),swapId:disclosure.swapId,ownerId:users.requester,recipientId:users.helper,scope:'PHONE',dataVersion:1,snapshotId:disclosure.id,grantedAt:at(2)};
    await h.good('one explicit owner-to-counterpart PHONE grant is accepted',() => h.insert('consent_grants',grant));
    await h.bad('grant cannot select a third-party recipient',() => h.insert('consent_grants',{...grant,id:id('foreign-grant'),recipientId:users.outsider}));
    await h.bad('PHONE grant cannot authorize the IDENTITY snapshot scope',() => h.insert('consent_grants',{...grant,id:id('cross-scope'),scope:'IDENTITY'}));
    await h.bad('grant cannot cross exchange snapshot linkage',() => h.insert('consent_grants',{...grant,id:id('cross-swap-grant'),swapId:id('service-swap')}));
    await h.bad('new disclosure cannot be created on a terminal exchange',() => h.insert('disclosure_snapshots',{...disclosure,id:id('terminal-snapshot'),swapId:id('loan-swap')}));
    await h.good('grant revocation records reason/time without a reciprocal side effect',async () => {
      await h.update('consent_grants',grant.id,{revokedAt:at(3),revocationReason:'W02_SYNTHETIC_OWNER_REVOKED'});
      const rows=await client.query('SELECT count(*)::int AS count FROM consent_grants WHERE "swapId"=$1 AND "ownerId"=$2',[grant.swapId,users.helper]); assert.equal(rows.rows[0].count,0);
    });
    await h.bad('revoked grant cannot be cleared or rebound for replay',() => h.update('consent_grants',grant.id,{revokedAt:null,revocationReason:null}));

    await caseStorageInitiativeDelivery({ client, h, users, nb, otherNb, at, now, post, pilotPost, swap, pilotSwap, statement, terms, id, hash, expect, unique });
    await require('./w02-spec-contracts.cjs').runSpecContracts({ client, h, users, nb, otherNb, at, now, pilotPost, pilotSwap, statement, terms, id, hash, expect, unique });
    await require('./w02-remaining-contracts.cjs').runRemainingContracts({ client, h, users, nb, otherNb, at, now, pilotPost, pilotSwap, statement, terms, id, hash, expect, unique });
    await require('./w02-retention-contracts.cjs').runRetentionContracts({ client, h, users, nb, otherNb, at, now, pilotPost, pilotSwap, statement, terms, id, hash, expect, unique });
    await h.good('final deferred relational graph is valid at transaction end',() => client.query('SET CONSTRAINTS ALL IMMEDIATE'));
    report.passed=report.checks.filter((entry) => entry.passed).length;
    report.failed=report.checks.length-report.passed;
    return report;
  } catch (error) {
    report.passed=report.checks.filter((entry) => entry.passed).length;
    report.failed=report.checks.filter((entry) => !entry.passed).length;
    error.contractReport=report;
    throw error;
  }
}

async function caseStorageInitiativeDelivery({ client, h, users, nb, otherNb, at, now, pilotPost, pilotSwap, statement, terms, expect, unique }) {
  const c = { id:id('case'), swapId:id('donation-swap'), neighborhoodId:nb, openedById:users.requester, purpose:'ADJUDICATION', openedAt:at(10) };
  await h.bad('case cannot silently move the exchange jurisdiction',() => h.insert('dispute_cases',{...c,id:id('foreign-case'),neighborhoodId:otherNb}),expect('W02_CASE_JURISDICTION_SNAPSHOT'));
  await h.bad('case intake cannot forge an unrelated claimant',() => h.insert('dispute_cases',{...c,id:id('unrelated-case'),openedById:users.outsider}));
  await h.good('participant case and held exchange preserve distinct lifecycles',async () => {
    await h.update('swap_items',c.swapId,{caseHeld:true,version:3});
    await h.insert('dispute_cases',c);
  });
  await h.bad('case opening requires a serialized exchange hold in the final graph',async () => {
    await h.insert('dispute_cases',{...c,id:id('unheld-case'),swapId:id('service-swap')});
  },{codes:['23514']},true);
  await h.good('second case has a separate held exchange context',async () => {
    await h.update('swap_items',id('service-swap'),{caseHeld:true,version:3});
    await h.insert('dispute_cases',{...c,id:id('second-case'),swapId:id('service-swap')});
  });
  await h.bad('case origin cannot be changed during an UPDATE',() => h.update('dispute_cases',c.id,{openedById:users.helper}),expect('W02_CASE_ORIGIN_IMMUTABLE'));
  const assignment = (name, actor, purpose='ADJUDICATION', overrides={}) => ({id:id(name),caseId:c.id,userId:actor,purpose,grantedById:users.superAdmin,grantedAt:at(10,2),conflictCheckedById:users.reviewer,conflictCheckedAt:at(10,1),conflictReference:'W02_SYNTHETIC_INDEPENDENT_CONFLICT_CHECK',...overrides});
  await h.bad('case participant cannot be assigned to adjudicate their own case',() => h.insert('case_assignments',assignment('self-case-assignment',users.requester)),expect('W02_CASE_ASSIGNMENT_CONFLICT'));
  await h.bad('ordinary unassigned account has no case jurisdiction',() => h.insert('case_assignments',assignment('ordinary-case-assignment',users.outsider)));
  await h.good('explicit conflict-free neighborhood adjudication assignment is accepted',() => h.insert('case_assignments',assignment('adjudicator',users.committee)));
  await h.good('separate supervised-statement purpose does not broaden adjudication',() => h.insert('case_assignments',assignment('supervised',users.committee,'SUPERVISED_STATEMENT')));
  await h.bad('one live actor/case/purpose assignment is unique',() => h.insert('case_assignments',assignment('duplicate-assignment',users.committee)),unique);
  await h.bad('assignment cannot rewrite its original purpose',() => h.update('case_assignments',id('adjudicator'),{purpose:'EVIDENCE_REVIEW'}),expect('W02_ASSIGNMENT_PROVENANCE_IMMUTABLE'));
  const submission={id:id('submission'),caseId:c.id,authorId:users.requester,recordedById:users.requester,source:'SELF',purpose:'ADJUDICATION',visibility:'SHARED',redactedSummary:'W02 synthetic non-identifying case summary',statementReference:'W02_SYNTHETIC_STATEMENT',submittedAt:at(10,3),recordedAt:at(10,4)};
  await h.good('self-authored case submission preserves actual author/source',() => h.insert('case_submissions',submission));
  await h.bad('unrelated user cannot insert a case submission without assignment',() => h.insert('case_submissions',{...submission,id:id('unrelated-submission'),authorId:users.outsider,recordedById:users.outsider}));
  await h.bad('supervised statement cannot use an adjudication-only assignment',() => h.insert('case_submissions',{...submission,id:id('wrong-supervised-purpose'),source:'SUPERVISED',recordedById:users.committee,assignmentId:id('adjudicator'),verificationReference:'W02_SYNTHETIC_ACTUAL_VERIFICATION'}));
  await h.good('supervised participant statement records a separate authorized recorder',() => h.insert('case_submissions',{...submission,id:id('supervised-submission'),source:'SUPERVISED',recordedById:users.committee,assignmentId:id('supervised'),verificationReference:'W02_SYNTHETIC_ACTUAL_VERIFICATION'}));
  await h.good('assigned staff restricted note does not become public counterpart material',() => h.insert('case_submissions',{...submission,id:id('staff-note'),authorId:users.committee,recordedById:users.committee,assignmentId:id('adjudicator'),visibility:'RESTRICTED',protectedBody:Buffer.from('W02_SYNTHETIC_ENCRYPTED_NOTE'),encryptionKeyRef:'W02_SYNTHETIC_KEY'}));
  await h.bad('submission provenance cannot be rewritten via UPDATE',() => h.update('case_submissions',submission.id,{statementReference:'W02_SYNTHETIC_REWRITE'}));
  await h.bad('assignment cannot be removed to erase its provenance',() => client.query('DELETE FROM case_assignments WHERE id=$1',[id('supervised')]),{codes:['23514','23503']});
  await h.good('held case accepts actual bilateral handover evidence without setting ACTIVE',async () => {
    for (const name of ['requester','helper']) await h.insert('exchange_confirmations',statement(`held-${name}-handover`,c.swapId,users[name],{phase:'HANDOVER',statedAt:at(10,5),recordedAt:at(10,6)}));
    const result=await client.query('SELECT status FROM swap_items WHERE id=$1',[c.swapId]); assert.equal(result.rows[0].status,'ACCEPTED');
  });
  await h.bad('ordinary status progression is paused under a case hold',() => h.update('swap_items',c.swapId,{status:'ACTIVE',version:4}));
  await h.good('held case accepts actual fulfillment only after bilateral start',async () => {
    for (const name of ['requester','helper']) await h.insert('exchange_confirmations',statement(`held-${name}-fulfillment`,c.swapId,users[name],{phase:'FULFILLMENT',statedAt:at(11),recordedAt:at(11,1)}));
    await h.update('dispute_cases',c.id,{phase:'UNDER_REVIEW',version:2});
  });
  const decision={id:id('decision'),caseId:c.id,version:1,assignmentId:id('adjudicator'),decidedById:users.committee,reason:'W02 synthetic reasoned provisional resume',outcome:'RESUME',decidedAt:at(12)};
  await h.bad('decision requires an assigned adjudicator for the same purpose',() => h.insert('dispute_decisions',{...decision,id:id('wrong-decision-purpose'),assignmentId:id('supervised')}));
  await h.bad('decision cannot use an empty reason',() => h.insert('dispute_decisions',{...decision,id:id('empty-decision'),reason:''}));
  await h.good('reasoned append-only provisional decision does not terminalize exchange',async () => {
    await h.insert('dispute_decisions',decision);
    await h.update('dispute_cases',c.id,{phase:'DECISION_PROVISIONAL',version:3});
  });
  await h.bad('one immutable decision version per case is unique',() => h.insert('dispute_decisions',{...decision,id:id('duplicate-decision')}),unique);
  await h.bad('original decision cannot be overwritten by appeal',() => h.update('dispute_decisions',decision.id,{outcome:'SETTLEMENT'}),expect('W02_APPEND_ONLY_HISTORY'));
  await h.bad('case cannot declare final closure before verified notices and window end',() => h.update('dispute_cases',c.id,{phase:'CLOSED',held:false,finalClosedAt:at(13),finalOutcome:'RESUME',version:4}));
  const notice={id:id('notice-requester'),decisionId:decision.id,partyId:users.requester,transport:'SUPERVISED',recordedById:users.committee,assignmentId:id('supervised'),verificationReference:'W02_SYNTHETIC_VERIFIED_NOTICE',notifiedAt:at(12,1),deadlineAt:at(19,1),recordedAt:at(12,2)};
  await h.bad('notice cannot start a clock for an unrelated party',() => h.insert('decision_notices',{...notice,id:id('unrelated-notice'),partyId:users.outsider}));
  await h.bad('per-party notice must use its exact seven-day deadline',() => h.insert('decision_notices',{...notice,id:id('short-notice'),deadlineAt:at(18)}));
  await h.good('supervised notice begins only the first party actual clock',() => h.insert('decision_notices',notice));
  const event={id:id('decision-event'),dedupKey:'W02_DECISION_NOTICE',eventType:'DECISION_NOTICE',aggregateType:'DECISION',aggregateId:decision.id,aggregateVersion:1,purpose:'CASE_REVIEW',createdAt:at(12),availableAt:at(12),retainUntil:at(160)};
  await h.good('decision outbox event is transaction-linked and contains no private payload',() => h.insert('outbox_events',event));
  await h.good('recipient-scoped notification is independent of public browse',() => h.insert('notifications',{id:id('decision-notification'),userId:users.helper,title:'W02 synthetic decision notice',message:'Safe synthetic notification.',createdAt:at(13)}));
  const delivery={id:id('decision-delivery'),eventId:event.id,recipientId:users.helper,dedupKey:'W02_DECISION_HELPER',eventVersion:1,purpose:'CASE_REVIEW',createdAt:at(12),retainUntil:at(160)};
  await h.good('pending decision delivery does not prove notification success',() => h.insert('notification_deliveries',delivery));
  const appNotice={...notice,id:id('notice-helper'),partyId:users.helper,transport:'APP',assignmentId:null,deliveryId:delivery.id,notifiedAt:at(13),deadlineAt:at(20),recordedAt:at(13,1)};
  await h.bad('pending or failed app delivery cannot start an appeal clock',() => h.insert('decision_notices',appNotice));
  await h.good('actual recipient-specific delivery starts the second seven-day clock',async () => {
    await h.update('notification_deliveries',delivery.id,{notificationId:id('decision-notification'),status:'DELIVERED',attempts:1,lastAttemptAt:at(13),deliveredAt:at(13)});
    await h.insert('decision_notices',appNotice);
    await h.update('outbox_events',event.id,{status:'DELIVERED',attempts:1,processedAt:at(13)});
  });
  await h.bad('delivered notification recipient cannot be rewritten',() => h.update('notifications',id('decision-notification'),{userId:users.outsider}));
  await h.bad('one notice per actual party and decision is unique',() => h.insert('decision_notices',{...notice,id:id('duplicate-notice')}),unique);
  const appeal={id:id('appeal-requester'),decisionId:decision.id,partyId:users.requester,noticeId:notice.id,recordedById:users.requester,source:'SELF',reason:'W02 synthetic appeal reason',statementReference:'W02_SYNTHETIC_ACTUAL_APPEAL',submittedAt:at(18),recordedAt:at(18,1)};
  await h.bad('party cannot borrow the other party longer appeal deadline',() => h.insert('appeal_submissions',{...appeal,id:id('late-own-appeal'),submittedAt:at(19,2),recordedAt:at(19,3)}));
  await h.bad('party cannot attach another party notice to its appeal',() => h.insert('appeal_submissions',{...appeal,id:id('wrong-notice-appeal'),noticeId:appNotice.id}));
  await h.good('first party actual appeal stays inside its own notice window',() => h.insert('appeal_submissions',appeal));
  await h.good('second party may independently appeal in the same consolidated round',() => h.insert('appeal_submissions',{...appeal,id:id('appeal-helper'),partyId:users.helper,recordedById:users.helper,noticeId:appNotice.id,submittedAt:at(20),recordedAt:at(20,1)}));
  await h.bad('same party cannot submit a second appeal against one decision',() => h.insert('appeal_submissions',{...appeal,id:id('duplicate-appeal')}),unique);
  await h.bad('second automatic appeal round is forbidden',() => h.insert('appeal_submissions',{...appeal,id:id('second-round'),round:2}),{codes:['23514','23505']});
  await h.bad('original adjudicator cannot become an appeal reviewer',() => h.insert('case_assignments',assignment('involved-appeal',users.committee,'APPEAL_REVIEW')));
  await h.bad('committee role is insufficient for appeal review even if otherwise uninvolved',() => h.insert('case_assignments',assignment('committee-appeal',users.reviewer,'APPEAL_REVIEW')));
  await h.good('uninvolved Super Admin receives a distinct appeal-review assignment',() => h.insert('case_assignments',assignment('appeal-reviewer',users.appealAdmin,'APPEAL_REVIEW')));
  const review={id:id('appeal-review'),decisionId:decision.id,assignmentId:id('appeal-reviewer'),reviewerId:users.appealAdmin,findings:'W02 synthetic consolidated findings for both parties',outcome:'RESUME',windowClosedAt:at(20),finalizedAt:at(21),verificationReference:'W02_SYNTHETIC_FINAL_REVIEW'};
  await h.bad('review cannot close before the later verified party deadline',() => h.insert('appeal_reviews',{...review,id:id('early-review'),windowClosedAt:at(19),finalizedAt:at(19)}));
  await h.good('consolidated uninvolved review finalizes after both notice windows',async () => {
    await h.update('dispute_cases',c.id,{phase:'APPEAL_REVIEW',version:4});
    await h.insert('appeal_reviews',review);
  });
  await h.bad('one consolidated review per decision is unique',() => h.insert('appeal_reviews',{...review,id:id('duplicate-review')}),unique);
  await h.bad('closed case cannot apply an outcome different from its final findings',() => h.update('dispute_cases',c.id,{phase:'CLOSED',held:false,finalClosedAt:at(21),finalOutcome:'SETTLEMENT',version:5}));
  await h.good('final resume lifts the hold but does not invent completed assistance',async () => {
    await h.update('dispute_cases',c.id,{phase:'CLOSED',held:false,finalClosedAt:at(21),finalOutcome:'RESUME',version:5});
    await h.update('swap_items',c.swapId,{caseHeld:false,version:4});
    const result=await client.query('SELECT status,"verifiedCompletedAt" FROM swap_items WHERE id=$1',[c.swapId]); assert.equal(result.rows[0].status,'ACCEPTED'); assert.equal(result.rows[0].verifiedCompletedAt,null);
  });
  await h.bad('final case cannot be revived by UPDATE',() => h.update('dispute_cases',c.id,{phase:'OPEN',held:true,finalClosedAt:null,finalOutcome:null,version:6}));

  const object=(name,overrides={}) => ({id:id(name),provider:'LOCAL',bucket:'w02-private',key:`evidence/${hash(name)}`,visibility:'PRIVATE',size:'100',mediaType:'image/png',checksum:hash(`synthetic-${name}`),createdById:users.requester,purpose:'CASE_EVIDENCE',createdAt:at(10),durableWrittenAt:at(10),retainUntil:at(51),purgeAfter:at(51),...overrides});
  await h.good('provider-aware private object records actual durable reference',() => h.insert('stored_objects',object('object-original')));
  await h.bad('private evidence cannot use PUBLIC object visibility',() => h.insert('stored_objects',object('public-evidence',{visibility:'PUBLIC'})));
  for (const key of ['../private-key','/absolute-key','evidence/../../escape','https://synthetic.invalid/private']) await h.bad('provider key rejects traversal/URL/absolute form',() => h.insert('stored_objects',object(`unsafe-${key}`,{key})));
  await h.bad('provider object size must be positive',() => h.insert('stored_objects',object('zero-object',{size:'0'})));
  await h.bad('durable provider provenance cannot be changed by UPDATE',() => h.update('stored_objects',id('object-original'),{provider:'SUPABASE'}));
  await h.good('redacted object variant binds to the same private original owner/purpose',() => h.insert('stored_objects',object('object-redacted',{variant:'REDACTED',originalId:id('object-original')})));
  await h.bad('variant cannot claim a different owner than its original',() => h.insert('stored_objects',object('wrong-owner-variant',{variant:'DERIVED',originalId:id('object-original'),createdById:users.helper})));
  const evidence={id:id('evidence-original'),caseId:c.id,submissionId:submission.id,storedObjectId:id('object-original'),variant:'ORIGINAL',visibility:'RESTRICTED',submittedById:users.requester,purpose:'EVIDENCE_REVIEW',readPurpose:'EVIDENCE_REVIEW',submittedAt:at(10,5),finalClosedAt:at(21),retainUntil:at(51),purgeAfter:at(51)};
  await h.good('restricted original evidence is linked to its actual case/submission/object',() => h.insert('case_evidence',evidence));
  await h.good('explicit participant-readable redacted variant stays in the same case',() => h.insert('case_evidence',{...evidence,id:id('evidence-redacted'),storedObjectId:id('object-redacted'),variant:'REDACTED',visibility:'REDACTED',originalEvidenceId:evidence.id}));
  await h.bad('original cannot masquerade as shared participant material',() => h.insert('case_evidence',{...evidence,id:id('shared-original'),visibility:'SHARED'}));
  await h.bad('evidence cannot be relinked to a different case via UPDATE',() => h.update('case_evidence',evidence.id,{caseId:id('second-case'),submissionId:null}));
  await h.bad('attachment retention clock cannot use a provisional date',() => h.update('case_evidence',evidence.id,{finalClosedAt:at(12),retainUntil:at(42),purgeAfter:at(42)}));
  const hold={id:id('legal-hold'),caseId:c.id,storedObjectId:id('object-original'),swapId:c.swapId,purpose:'LEGAL',ownerId:users.superAdmin,authorizedById:users.superAdmin,reasonCode:'W02_SYNTHETIC_BOUNDED_LEGAL',createdAt:at(52),reviewAt:at(60),expiresAt:new Date(now().getTime()+86400000)};
  await h.bad('hold requires an explicit object/case/exchange scope',() => h.insert('retention_holds',{...hold,id:id('unscoped-hold'),caseId:null,storedObjectId:null,swapId:null}));
  await h.bad('hold cannot use an expiry earlier than creation',() => h.insert('retention_holds',{...hold,id:id('invalid-expiry'),expiresAt:at(51)}));
  await h.bad('hold cannot silently bind a file from a different case',() => h.insert('retention_holds',{...hold,id:id('cross-case-hold'),caseId:id('second-case')}));
  await h.good('authorized bounded hold commits eligibility protection in the row graph',() => h.insert('retention_holds',hold));
  await h.bad('hold purpose/expiry cannot be rewritten to evade history',() => h.update('retention_holds',hold.id,{expiresAt:at(53)}));
  const tombstone={key:null,deletionPendingAt:now(),deletedAt:now(),deletionReceiptHash:hash('synthetic-provider-receipt')};
  await h.bad('an active hold prevents irreversible purge despite an elapsed 30-day clock',() => h.update('stored_objects',id('object-original'),tombstone),expect('W02_COMMITTED_HOLD_PREVENTS_PURGE'));
  await h.good('explicit hold release preserves original authorization and scope',() => h.update('retention_holds',hold.id,{releasedAt:now(),releasedById:users.superAdmin,releaseReason:'W02_SYNTHETIC_RELEASE'}));
  await h.bad('released hold cannot be restored in place',() => h.update('retention_holds',hold.id,{releasedAt:null,releasedById:null,releaseReason:null}));
  const task=(name,objectId,overrides={}) => ({id:id(name),storedObjectId:objectId,objectReferenceHash:hash(objectId),dedupKey:`W02_${name.toUpperCase().replaceAll('-','_')}`,purpose:'CASE_EVIDENCE',eligibleAt:at(51),createdAt:at(51),retentionLedgerVersion:1,...overrides});
  await h.good('purge tasks persist retryable progress and non-content dedup ledger',async () => {
    await h.insert('purge_tasks',task('purge-original',id('object-original')));
    await h.insert('purge_tasks',task('purge-redacted',id('object-redacted')));
  });
  await h.bad('purge task cannot target a different object with an unrelated hash',() => h.insert('purge_tasks',task('wrong-object-task',id('object-original'),{objectReferenceHash:hash('unrelated')})));
  await h.bad('provider delete failure cannot be marked SUCCEEDED without receipt/tombstone',() => h.update('purge_tasks',id('purge-original'),{status:'SUCCEEDED',attempts:1,completedAt:now(),holdCheckedAt:now(),receiptHash:hash('synthetic-provider-receipt')}),{codes:['23514']},true);
  await h.good('failed provider deletion remains retryable rather than a false success',() => h.update('purge_tasks',id('purge-original'),{status:'RETRY',attempts:1,lastAttemptAt:now(),nextAttemptAt:new Date(now().getTime()+60000),lastFailureCode:'SYNTHETIC_PROVIDER_UNAVAILABLE'}));
  await h.bad('retry progress cannot erase prior attempts',() => h.update('purge_tasks',id('purge-original'),{attempts:0}));
  await h.bad('original purge cannot succeed while a derived variant is still live',async () => {
    await h.update('stored_objects',id('object-original'),tombstone);
    await h.update('purge_tasks',id('purge-original'),{status:'SUCCEEDED',attempts:2,lastAttemptAt:now(),completedAt:now(),holdCheckedAt:now(),receiptHash:tombstone.deletionReceiptHash});
  },{codes:['23514']},true);
  await h.good('all known variants and provider receipts atomically remove sensitive keys',async () => {
    for (const name of ['redacted','original']) {
      await h.update('stored_objects',id(`object-${name}`),tombstone);
      await h.update('purge_tasks',id(`purge-${name}`),{status:'SUCCEEDED',attempts:2,lastAttemptAt:now(),completedAt:now(),holdCheckedAt:now(),receiptHash:tombstone.deletionReceiptHash,storedObjectId:null});
    }
  },true);
  await h.bad('late hold cannot restore an already legitimately purged object',() => h.insert('retention_holds',{...hold,id:id('late-hold'),createdAt:now(),reviewAt:now()}));
  await h.bad('purged provider key cannot reappear through UPDATE',() => h.update('stored_objects',id('object-original'),{key:`evidence/${hash('resurrected')}`,deletedAt:null,deletionPendingAt:null,deletionReceiptHash:null}));

  const initiative=(name,overrides={}) => ({id:id(name),title:'W02 synthetic initiative',description:'Synthetic non-private material',date:'2026-11-01',time:'10:00',location:'W02 coarse neighborhood',organizerId:users.committee,createdAt:at(10),updatedAt:at(10),recordContract:'PILOT',neighborhoodId:nb,version:1,materialRevision:1,moderationStatus:'PENDING',scheduledStartAt:at(30),scheduledEndAt:at(31),timeZone:'Asia/Damascus',capacity:2,protectedVenue:Buffer.from('W02_SYNTHETIC_ENCRYPTED_VENUE'),venueEncryptionKeyRef:'W02_SYNTHETIC_KEY',venueVersion:1,...overrides});
  await h.good('committee SQL jurisdiction uses canonical ID, never the legacy neighborhood text',async () => {
    const result=await client.query('SELECT public.w02_staff_jurisdiction($1,$2) AS allowed, EXISTS (SELECT 1 FROM pg_timezone_names WHERE name=$3) AS zone, EXISTS (SELECT 1 FROM committee_assignments WHERE "userId"=$1 AND "neighborhoodId"=$2 AND "revokedAt" IS NULL) AS granted',[users.committee,nb,'Asia/Damascus']);
    assert.equal(result.rows[0].zone,true); assert.equal(result.rows[0].granted,true); assert.equal(result.rows[0].allowed,true);
  });
  await h.good('zoned UTC initiative stores protected venue but no inferred publication consent',() => h.insert('community_initiatives',initiative('initiative')));
  await h.bad('zero capacity is rejected even for a new quarantined initiative',() => h.insert('community_initiatives',initiative('zero-capacity',{recordContract:'QUARANTINED',capacity:0})));
  await h.bad('ordinary actor cannot curate a pilot initiative',() => h.insert('community_initiatives',initiative('ordinary-curation',{organizerId:users.outsider})));
  await h.bad('committee assignment does not silently cover a foreign neighborhood',() => h.insert('community_initiatives',initiative('foreign-curation',{neighborhoodId:otherNb})));
  await h.bad('unknown zone is not silently treated as UTC',() => h.insert('community_initiatives',initiative('unknown-zone',{timeZone:'W02/Unknown'})));
  const approval={moderationStatus:'APPROVED',reviewerId:users.reviewer,reviewedRevision:1,reviewedAt:at(12),reviewPurpose:'W02_SYNTHETIC_INDEPENDENT_PUBLICATION',reviewReference:'W02_SYNTHETIC_REVIEW',version:2};
  await h.bad('organizer cannot approve their own material revision',() => h.update('community_initiatives',id('initiative'),{...approval,reviewerId:users.committee}));
  await h.bad('ordinary reviewer cannot supply a pilot publication approval',() => h.update('community_initiatives',id('initiative'),{...approval,reviewerId:users.outsider}));
  await h.good('independent approval publishes UPCOMING but never fabricates ACTIVE',async () => {
    const row=await h.update('community_initiatives',id('initiative'),approval); assert.equal(row.status,'UPCOMING'); assert.equal(row.startedAt,null); assert.equal(row.completedAt,null);
  });
  await h.bad('material UPDATE cannot retain stale APPROVED status',() => h.update('community_initiatives',id('initiative'),{title:'W02 changed material',materialRevision:2,version:3}));
  await h.good('pre-join material revision invalidates publication approval explicitly',() => h.update('community_initiatives',id('initiative'),{title:'W02 changed material',materialRevision:2,version:3,moderationStatus:'PENDING',reviewerId:null,reviewedRevision:null,reviewedAt:null,reviewPurpose:null,reviewReference:null}));
  await h.bad('approval must review the exact current material revision',() => h.update('community_initiatives',id('initiative'),{...approval,version:4}));
  await h.good('new independent approval and organizer consent retain separate provenance',() => h.update('community_initiatives',id('initiative'),{...approval,reviewedRevision:2,version:4,venuePublicationGrantedById:users.committee,venuePublicationConsentedAt:at(13),materialLockedAt:at(14)}));
  const membership=(name,actor,overrides={}) => ({id:id(name),initiativeId:id('initiative'),userId:actor,recordContract:'PILOT',joinedAt:at(15),...overrides});
  await h.good('first unique approved UPCOMING RSVP is valid',() => h.insert('initiative_participants',membership('membership-requester',users.requester)));
  await h.good('second unique RSVP fills positive capacity',() => h.insert('initiative_participants',membership('membership-helper',users.helper)));
  await h.bad('one user/event membership is unique',() => h.insert('initiative_participants',membership('duplicate-membership',users.requester)),{codes:['23505','23514']});
  await h.bad('last-seat capacity is a row-lock-backed SQL defense',() => h.insert('initiative_participants',membership('over-capacity',users.outsider)));
  await h.bad('capacity cannot be lowered below current active registrations',() => h.update('community_initiatives',id('initiative'),{capacity:1,version:5}));
  await h.bad('PILOT membership cannot opt out into quarantine',() => h.insert('initiative_participants',membership('membership-opt-out',users.outsider,{recordContract:'QUARANTINED'})));
  await h.bad('material lock cannot be removed even if attendees later leave',() => h.update('community_initiatives',id('initiative'),{materialLockedAt:null}));
  await h.bad('post-join date/venue/material changes require a replacement event and fresh RSVP',() => h.update('community_initiatives',id('initiative'),{scheduledStartAt:at(32),materialRevision:3,version:5,moderationStatus:'PENDING',reviewerId:null,reviewedRevision:null}));
  await h.good('UPCOMING leave releases only the actual member seat',() => h.update('initiative_participants',id('membership-helper'),{leftAt:at(16)}));
  await h.good('another UPCOMING user can occupy a genuinely freed seat',() => h.insert('initiative_participants',membership('membership-outsider',users.outsider,{joinedAt:at(16,1)})));
  await h.bad('rejoin UPDATE cannot evade the current capacity floor',() => h.update('initiative_participants',id('membership-helper'),{leftAt:null}));
  await h.good('UPCOMING rejoin preserves identity after a seat actually becomes free',async () => {
    await h.update('initiative_participants',id('membership-outsider'),{leftAt:at(17)});
    await h.update('initiative_participants',id('membership-helper'),{leftAt:null});
  });
  const initiativeEvent={id:id('initiative-joined-event'),initiativeId:id('initiative'),participantId:id('membership-requester'),actorId:users.requester,type:'JOINED',initiativeVersion:4,materialRevision:2,effectiveAt:at(15),recordedAt:at(15,1),verificationReference:'W02_SYNTHETIC_ACTUAL_RSVP',dedupKey:'W02_ACTUAL_RSVP'};
  await h.good('membership lifecycle event is participant-bound and append-only',() => h.insert('initiative_events',initiativeEvent));
  await h.bad('membership event cannot impersonate another attendee',() => h.insert('initiative_events',{...initiativeEvent,id:id('spoof-membership-event'),actorId:users.outsider,dedupKey:'W02_SPOOF_RSVP'}));
  await h.bad('initiative history cannot be overwritten',() => h.update('initiative_events',initiativeEvent.id,{type:'LEFT'}),expect('W02_APPEND_ONLY_HISTORY'));
  await h.bad('start requires all active membership freeze snapshots atomically',() => h.update('community_initiatives',id('initiative'),{status:'ACTIVE',version:5,startedAt:at(30)}),{codes:['23514']},true);
  await h.good('manual ordered start freezes exact joined membership/revision/version',async () => {
    await h.update('community_initiatives',id('initiative'),{status:'ACTIVE',version:5,startedAt:at(30)});
    for (const name of ['requester','helper']) await h.update('initiative_participants',id(`membership-${name}`),{frozenAt:at(30),frozenMaterialRevision:2,frozenInitiativeVersion:5});
  },true);
  await h.bad('ACTIVE membership cannot leave or be transferred',() => h.update('initiative_participants',id('membership-requester'),{leftAt:at(30,1)}));
  await h.bad('ACTIVE cannot accept new RSVP',() => h.insert('initiative_participants',membership('active-new-rsvp',users.helperTwo,{joinedAt:at(30,1)})));
  await h.bad('approval/start is not evidence of successful attendance',() => h.update('initiative_participants',id('membership-requester'),{attendanceConfirmedAt:at(30),attendanceRecordedById:users.committee,attendanceReference:'W02_SYNTHETIC_TOO_EARLY'}));
  await h.good('manual completion is a separate ordered lifecycle transition',() => h.update('community_initiatives',id('initiative'),{status:'COMPLETED',completedAt:at(31),version:6}));
  await h.good('completed attendance records actual assigned recorder/time/reference',() => h.update('initiative_participants',id('membership-requester'),{attendanceConfirmedAt:at(31),attendanceRecordedById:users.committee,attendanceReference:'W02_SYNTHETIC_REAL_ATTENDANCE'}));
  await h.bad('completed event cannot be cancelled retroactively',() => h.update('community_initiatives',id('initiative'),{status:'CANCELLED',cancelledAt:at(32),cancelledById:users.superAdmin,cancellationReason:'W02_SYNTHETIC_FORGED_CANCEL',version:7}));
  await h.bad('completed event cannot be rescheduled or revived',() => h.update('community_initiatives',id('initiative'),{status:'UPCOMING',startedAt:null,completedAt:null,version:7}));
  await h.good('separate approved upcoming initiative supports truthful cancellation',() => h.insert('community_initiatives',initiative('cancel-initiative',{...approval,version:1})));
  await h.bad('unrelated actor cannot supply a cancellation actor',() => h.update('community_initiatives',id('cancel-initiative'),{status:'CANCELLED',cancelledAt:at(20),cancelledById:users.outsider,cancellationReason:'W02_SYNTHETIC_CANCEL',version:2}));
  await h.good('reasoned authorized cancellation retains venue/membership history without success',() => h.update('community_initiatives',id('cancel-initiative'),{status:'CANCELLED',cancelledAt:at(20),cancelledById:users.committee,cancellationReason:'W02_SYNTHETIC_CANCEL',version:2}));
  await h.bad('cancelled initiative cannot be rescheduled in place',() => h.update('community_initiatives',id('cancel-initiative'),{status:'UPCOMING',cancelledAt:null,cancelledById:null,cancellationReason:null,version:3}));

  const audit={id:id('audit'),actorId:users.superAdmin,purpose:'RETENTION',subjectType:'STORED_OBJECT',subjectReferenceHash:hash(id('object-original')),resultCode:'PURGE_VERIFIED',safeMetadata:{count:2,redacted:true},occurredAt:at(60),retainUntil:at(240)};
  await h.good('minimal audit retains only redacted typed metadata and bounded history',() => h.insert('audit_events',audit));
  await h.bad('audit JSON cannot smuggle nested phone/credential content',() => h.insert('audit_events',{...audit,id:id('unsafe-audit'),safeMetadata:{count:{phone:'W02_SYNTHETIC_PRIVATE'}}}));
  await h.bad('audit metadata keys cannot be arbitrary payload containers',() => h.insert('audit_events',{...audit,id:id('unknown-audit'),safeMetadata:{payload:'W02_SYNTHETIC_PRIVATE'}}));
  await h.bad('audit history cannot have indefinite retention',() => h.insert('audit_events',{...audit,id:id('long-audit'),retainUntil:at(241)}));
  await h.bad('audit purpose/result cannot be overwritten',() => h.update('audit_events',audit.id,{resultCode:'W02_SYNTHETIC_REWRITE'}));
  await h.bad('audit anonymization must bind its exact old actor, not an arbitrary hash',() => h.update('audit_events',audit.id,{actorId:null,actorReferenceHash:hash('wrong-actor')}));
  await h.good('audit may remove raw actor linkage while retaining an exact non-content reference',() => h.update('audit_events',audit.id,{actorId:null,actorReferenceHash:hash(users.superAdmin)}));
  const accountEvent={...event,id:id('account-event'),dedupKey:'W02_ACCOUNT_ACTION',eventType:'ACCOUNT_ACTION',aggregateType:'USER',aggregateId:users.requester,aggregateVersion:1,purpose:'ADMINISTRATION',createdAt:at(60),availableAt:at(60),retainUntil:at(240)};
  await h.good('account outbox dedup is bound to the actual write transaction',() => h.insert('outbox_events',accountEvent));
  await h.bad('outbox transaction ID cannot be invented by a caller',() => h.insert('outbox_events',{...accountEvent,id:id('forged-transaction'),dedupKey:'W02_FORGED_TX',transactionId:'1'}));
  await h.bad('outbox cannot log private strings in safe metadata',() => h.insert('outbox_events',{...accountEvent,id:id('unsafe-outbox'),dedupKey:'W02_UNSAFE_OUTBOX',safeMetadata:{version:'W02_SYNTHETIC_PRIVATE'}}));
  await h.bad('one transaction-linked outbox dedup key is unique',() => h.insert('outbox_events',{...accountEvent,id:id('duplicate-event')}),unique);
  await h.bad('outbox aggregate binding cannot change after publication',() => h.update('outbox_events',accountEvent.id,{aggregateId:users.outsider}));
  const accountDelivery={...delivery,id:id('account-delivery'),eventId:accountEvent.id,recipientId:users.requester,dedupKey:'W02_ACCOUNT_RECIPIENT',purpose:'ADMINISTRATION',createdAt:at(60),retainUntil:at(240)};
  await h.good('recipient-specific delivery starts pending without fake progress',() => h.insert('notification_deliveries',accountDelivery));
  await h.bad('account notification cannot be redirected to another user',() => h.insert('notification_deliveries',{...accountDelivery,id:id('wrong-account-recipient'),recipientId:users.outsider,dedupKey:'W02_WRONG_RECIPIENT'}));
  await h.bad('recipient event version must exactly match immutable event version',() => h.insert('notification_deliveries',{...accountDelivery,id:id('wrong-event-version'),eventVersion:2,dedupKey:'W02_WRONG_VERSION'}));
  await h.bad('recipient event/version dedup is atomic',() => h.insert('notification_deliveries',{...accountDelivery,id:id('duplicate-delivery'),dedupKey:'W02_DUPLICATE_RECIPIENT'}),unique);
  await h.bad('notification binding cannot reuse a different recipient message',() => h.update('notification_deliveries',accountDelivery.id,{notificationId:id('decision-notification')}));
  await h.bad('delivery cannot assert DELIVERED without a supported notification/attempt',() => h.update('notification_deliveries',accountDelivery.id,{status:'DELIVERED',deliveredAt:now()}));
  await h.good('retry stores safe static failure code without private payload',() => h.update('notification_deliveries',accountDelivery.id,{status:'RETRY',attempts:1,lastAttemptAt:now(),nextAttemptAt:new Date(now().getTime()+60000),lastFailureCode:'SYNTHETIC_DELIVERY_UNAVAILABLE'}));
  await h.bad('credential-version advance cannot leave an old session family unrevoked',() => h.update('users',users.requester,{authVersion:2}));
  await h.good('auth-version change revokes old families and makes older account work stale',async () => {
    await client.query('UPDATE auth_sessions SET "revokedAt"=$1,"revocationReason"=$2 WHERE "userId"=$3 AND "revokedAt" IS NULL',[at(60),'W02_SYNTHETIC_AUTH_VERSION_ADVANCE',users.requester]);
    await h.update('users',users.requester,{authVersion:2});
    assert.equal((await client.query('SELECT count(*)::int AS count FROM auth_sessions WHERE "userId"=$1 AND "revokedAt" IS NULL',[users.requester])).rows[0].count,0);
  });
  await h.good('safe requester notification can exist independently of stale delivery work',() => h.insert('notifications',{id:id('account-notification'),userId:users.requester,title:'W02 safe account message',message:'Safe synthetic account notification.',createdAt:now()}));
  await h.bad('stale aggregate version cannot be marked delivered',() => h.update('notification_deliveries',accountDelivery.id,{status:'DELIVERED',notificationId:id('account-notification'),attempts:2,lastAttemptAt:now(),deliveredAt:now()}));
  await h.good('stale work is explicitly invalidated rather than mutating domain status',async () => {
    await h.update('notification_deliveries',accountDelivery.id,{status:'INVALIDATED',invalidatedAt:now()});
    await h.update('outbox_events',accountEvent.id,{status:'INVALIDATED',attempts:1,processedAt:now()});
  });
  await h.bad('invalidated delivery cannot be resurrected as RETRY',() => h.update('notification_deliveries',accountDelivery.id,{status:'RETRY',invalidatedAt:null,attempts:2}));
  await h.bad('recipient/notification progress cannot rewrite immutable dedup provenance',() => h.update('notification_deliveries',accountDelivery.id,{dedupKey:'W02_REWRITE_DEDUP'}));
  const reminderEvent={...accountEvent,id:id('reminder-event'),dedupKey:'W02_LOAN_REMINDER',eventType:'LOAN_DUE',aggregateType:'EXCHANGE',aggregateId:id('loan-swap'),aggregateVersion:4,purpose:'EXCHANGE'};
  await h.good('loan reminder event stores explicit immutable due/version metadata',() => h.insert('outbox_events',reminderEvent));
  await h.bad('permanent assistance cannot be treated as a loan-due reminder',() => h.insert('notification_deliveries',{...accountDelivery,id:id('donation-reminder'),eventId:event.id,eventVersion:1,purpose:'CASE_REVIEW',dedupKey:'W02_NOT_A_LOAN',dueVersion:1,deadlineAt:at(7)}));
  const reminderDelivery={...accountDelivery,id:id('reminder-delivery'),eventId:reminderEvent.id,eventVersion:4,purpose:'EXCHANGE',dedupKey:'W02_LOAN_REQUESTER_DUE',dueVersion:1,deadlineAt:at(7)};
  await h.good('pending loan work is recipient/due-version specific',() => h.insert('notification_deliveries',reminderDelivery));
  await h.bad('wrong loan deadline cannot be stored as current due work',() => h.insert('notification_deliveries',{...reminderDelivery,id:id('wrong-due'),recipientId:users.helper,dedupKey:'W02_WRONG_DUE',deadlineAt:at(8)}));
  await h.bad('terminal exchange reminder cannot be delivered or fabricate lifecycle progress',() => h.update('notification_deliveries',reminderDelivery.id,{status:'DELIVERED',notificationId:id('account-notification'),attempts:1,lastAttemptAt:now(),deliveredAt:now()}));
  await h.good('reminder processing leaves terminal assistance/verification unchanged',async () => {
    await h.update('notification_deliveries',reminderDelivery.id,{status:'INVALIDATED',invalidatedAt:now()});
    const result=await client.query('SELECT status,"verifiedCompletedAt" FROM swap_items WHERE id=$1',[id('loan-swap')]); assert.equal(result.rows[0].status,'COMPLETED'); assert.ok(result.rows[0].verifiedCompletedAt);
  });
  for (const table of ['exchange_terms','terms_acknowledgments','dispute_decisions','appeal_submissions','initiative_events','legacy_quarantine']) await h.bad(`TRUNCATE ${table} cannot bypass preserved history`,() => client.query(`TRUNCATE ${identifier(table)} CASCADE`),expect('W02_APPEND_ONLY_HISTORY'));
}

module.exports = { runContracts, insertStatement, identifier, id, hash };
