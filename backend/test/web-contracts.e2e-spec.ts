import request from 'supertest';
import { fixtureLogin } from './helpers/fixture-login';
import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import * as bcrypt from 'bcryptjs';
import { randomUUID, randomInt } from 'node:crypto';
import { makeAdmittedActor } from './helpers/w06-fixtures';
import { assertNoPrivateData } from './helpers/privacy.cjs';

interface InvitationBody {
  id: string;
  invitationToken: string;
}

interface ChallengeBody {
  id: string;
  challengeToken: string;
}

interface VerificationBody {
  outcome: string;
}

interface SetupBody {
  setupToken: string;
}

interface AuthTokenBody {
  token?: unknown;
  refreshToken?: unknown;
}

interface ProfileBody {
  userType: string;
  admission: string;
  role: string;
}

interface RegisterBody extends ProfileBody {
  token: string;
  user: ProfileBody;
}

interface RecoveryCaseBody {
  id: string;
  subjectUserId: string;
  mode: string;
  status: string;
}

interface RoleBody {
  role: string;
  authVersion: number;
}

interface AssignmentsBody {
  assignments: Array<{ neighborhoodId: string }>;
}

interface SessionBody {
  current: boolean;
}

interface SwapDetailBody {
  postId?: string;
  version: number;
  myRole: string;
  terms: unknown;
  proposedTerms: { version: number };
  confirmationState: unknown;
  caseHold: unknown;
  allowedActions: string[];
  termsHistory: unknown[];
}

interface SwapRowBody {
  id: string;
  allowedActions: string[];
}

interface SwapListBody {
  asBorrower: SwapRowBody[];
  asLender: SwapRowBody[];
}

interface SwapCreateBody {
  id: string;
}

interface ActionsBody {
  allowedActions: string[];
}

function bodyOf<T>(res: { body: unknown }): T {
  return res.body as T;
}

describe('W09.5 web contract completion', () => {
  let owned: OwnedApp;
  const neighborhoodId = 'wc-neighborhood-0000000000001';
  const foreignNeighborhoodId = 'wc-neighborhood-foreign-0000001';
  const superAdminId = 'wc-superadmin-0000000000001';
  const committeeId = 'wc-committee-0000000000001';
  const superPhone = '+1555900000001';
  const committeePhone = '+1555900000002';
  const password = 'WebContractPass!123';

  beforeAll(async () => {
    owned = await createOwnedApp();
    await owned.prisma.neighborhood.upsert({
      where: { city_slug: { city: 'WC city', slug: 'wc-neighborhood' } },
      create: {
        id: neighborhoodId,
        city: 'WC city',
        name: 'WC neighborhood',
        slug: 'wc-neighborhood',
        pilotEnabled: true,
      },
      update: {},
    });
    await owned.prisma.neighborhood.upsert({
      where: { city_slug: { city: 'WC city', slug: 'wc-foreign' } },
      create: {
        id: foreignNeighborhoodId,
        city: 'WC city',
        name: 'WC foreign',
        slug: 'wc-foreign',
        pilotEnabled: true,
      },
      update: {},
    });
    const hash = await bcrypt.hash(password, 10);
    await owned.prisma.user.upsert({
      where: { id: superAdminId },
      update: {},
      create: {
        id: superAdminId,
        phone: superPhone,
        passwordHash: hash,
        name: 'WC Super Admin',
        city: 'WC city',
        neighborhood: 'WC neighborhood',
        userType: 'super_admin',
        status: 'active',
        isVerified: true,
        trustPoints: 0,
        helpsGiven: 0,
        neighborhoodId,
        normalizedPhone: superPhone,
        recordContract: 'PILOT',
        legacyFrozen: false,
        role: 'super_admin',
        accountStatus: 'ACTIVE',
        admission: 'UNADMITTED',
        authVersion: 1,
        identityVersion: 1,
        phoneVersion: 1,
      },
    });
    await owned.prisma.user.upsert({
      where: { id: committeeId },
      update: {},
      create: {
        id: committeeId,
        phone: committeePhone,
        passwordHash: hash,
        name: 'WC Committee',
        city: 'WC city',
        neighborhood: 'WC neighborhood',
        userType: 'committee',
        status: 'active',
        isVerified: true,
        trustPoints: 0,
        helpsGiven: 0,
        neighborhoodId,
        normalizedPhone: committeePhone,
        recordContract: 'PILOT',
        legacyFrozen: false,
        role: 'committee',
        accountStatus: 'ACTIVE',
        admission: 'UNADMITTED',
        authVersion: 1,
        identityVersion: 1,
        phoneVersion: 1,
      },
    });
    await owned.prisma.committeeAssignment.upsert({
      where: { userId_neighborhoodId: { userId: committeeId, neighborhoodId } },
      create: {
        userId: committeeId,
        neighborhoodId,
        grantedById: superAdminId,
        grantedAt: new Date(),
        grantPurpose: 'WC_TEST',
      },
      update: {},
    });
  });

  afterAll(async () => {
    await owned?.close();
  });

  const http = () => request(owned.app.getHttpServer());

  function expectStatus(
    res: { status: number; body: unknown },
    expected: number,
  ): void {
    if (res.status !== expected) {
      throw new Error(
        `EXPECTED_STATUS ${expected} GOT ${res.status} BODY ${JSON.stringify(
          res.body,
        )}`,
      );
    }
  }

  async function login(phone: string, pwd = password): Promise<string> {
    const res = await fixtureLogin(owned.app.getHttpServer(), {
      phone,
      password: pwd,
    });
    if (res.status !== 201) {
      throw new Error(`LOGIN_FAILED ${res.status} ${JSON.stringify(res.body)}`);
    }
    const body = bodyOf<AuthTokenBody>(res);
    if (typeof body.token !== 'string') {
      throw new Error('LOGIN_TOKEN_MISSING');
    }
    return body.token;
  }

  async function mobileLogin(
    phone: string,
    pwd: string,
  ): Promise<{ token: string; refreshToken?: string; status: number }> {
    const res = await http()
      .post('/api/auth/login')
      .set('X-Client-Class', 'mobile')
      .send({ phone, password: pwd });
    const body = bodyOf<AuthTokenBody>(res);
    return {
      token: typeof body.token === 'string' ? body.token : '',
      refreshToken:
        typeof body.refreshToken === 'string' ? body.refreshToken : undefined,
      status: res.status,
    };
  }

  it('admission full chain', async () => {
    const superToken = await login(superPhone);
    const committeeToken = await login(committeePhone);
    const claimantPhone = `+1555${randomInt(0, 1_000_000_000)
      .toString()
      .padStart(9, '0')}`;

    const inv = await http()
      .post('/api/admin/invitations')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ phone: claimantPhone, neighborhoodId });
    expect(inv.status).toBe(201);
    const invBody = bodyOf<InvitationBody>(inv);
    expect(typeof invBody.id).toBe('string');
    expect(typeof invBody.invitationToken).toBe('string');
    const invitationId = invBody.id;

    const ch = await http()
      .post('/api/admin/phone-challenges')
      .set('Authorization', `Bearer ${committeeToken}`)
      .send({
        invitationId,
        purpose: 'ADMISSION',
        deliveryReference: 'wc-delivery',
      });
    expect(ch.status).toBe(201);
    const chBody = bodyOf<ChallengeBody>(ch);
    const challengeId = chBody.id;
    const challengeToken = chBody.challengeToken;
    expect(typeof challengeToken).toBe('string');

    const ver = await http()
      .post(`/api/admin/phone-challenges/${challengeId}/verify`)
      .set('Authorization', `Bearer ${committeeToken}`)
      .send({ code: challengeToken, verificationReference: 'wc-verify' });
    expect(ver.status).toBe(201);
    expect(bodyOf<VerificationBody>(ver).outcome).toBe('VERIFIED');

    const setup = await http()
      .post(`/api/admin/invitations/${invitationId}/setup`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({});
    expect(setup.status).toBe(201);
    const setupToken = bodyOf<SetupBody>(setup).setupToken;
    expect(typeof setupToken).toBe('string');

    const reg = await http()
      .post('/api/auth/register')
      .set('X-Client-Class', 'mobile')
      .send({
        phone: claimantPhone,
        password: 'ClaimantPass!123',
        name: 'Claimant',
        setupToken,
      });
    expectStatus(reg, 201);
    const regBody = bodyOf<RegisterBody>(reg);
    expect(typeof regBody.token).toBe('string');

    const me = await http()
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${regBody.token}`);
    expect(me.status).toBe(200);
    const meBody = bodyOf<ProfileBody>(me);
    expect(meBody.userType).toBe('user');
    expect(meBody.admission).toBe('ADMITTED');
    expect(meBody.role).toBe('user');

    const replay = await http()
      .post('/api/auth/register')
      .set('X-Client-Class', 'mobile')
      .send({
        phone: claimantPhone,
        password: 'ClaimantPass!123',
        name: 'Claimant',
        setupToken,
      });
    expect(replay.status).toBeGreaterThanOrEqual(400);
  });

  it('recovery full chain revokes old sessions', async () => {
    const superToken = await login(superPhone);
    const admitted = await makeAdmittedActor(
      owned.prisma,
      neighborhoodId,
      'recovery',
      superAdminId,
    );

    const oldLogin = await mobileLogin(admitted.phone, admitted.password);
    expect(oldLogin.status).toBe(201);
    const oldRefresh = oldLogin.refreshToken;
    expect(typeof oldRefresh).toBe('string');

    const req = await http()
      .post('/api/auth/recovery/request')
      .send({ phone: admitted.phone, mode: 'REGISTERED_PHONE' });
    expectStatus(req, 201);

    const list = await http()
      .get('/api/admin/recoveries')
      .set('Authorization', `Bearer ${superToken}`);
    expect(list.status).toBe(200);
    const rc = bodyOf<RecoveryCaseBody[]>(list).find(
      (r) =>
        r.subjectUserId === admitted.id &&
        r.mode === 'REGISTERED_PHONE' &&
        r.status === 'OPEN',
    );
    if (!rc) throw new Error('RECOVERY_CASE_NOT_FOUND');
    const caseId = rc.id;

    const ch = await http()
      .post('/api/admin/phone-challenges')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        recoveryCaseId: caseId,
        purpose: 'RECOVERY',
        deliveryReference: 'wc-delivery',
      });
    expect(ch.status).toBe(201);
    const chBody = bodyOf<ChallengeBody>(ch);
    const verify = await http()
      .post(`/api/admin/phone-challenges/${chBody.id}/verify`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        code: chBody.challengeToken,
        verificationReference: 'wc-verify',
      });
    expect(verify.status).toBe(201);
    expect(bodyOf<VerificationBody>(verify).outcome).toBe('VERIFIED');

    const authz = await http()
      .post(`/api/admin/recoveries/${caseId}/authorize`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ verificationReference: 'wc-recovery-proof' });
    expectStatus(authz, 201);
    const setupToken = bodyOf<SetupBody>(authz).setupToken;
    expect(typeof setupToken).toBe('string');

    const consume = await http()
      .post('/api/auth/credentials/setup')
      .send({ setupToken, password: 'NewPass!123' });
    expect(consume.status).toBe(201);

    const newLogin = await mobileLogin(admitted.phone, 'NewPass!123');
    expect(newLogin.status).toBe(201);

    const refreshOld = await http()
      .post('/api/auth/refresh')
      .send({ refreshToken: oldRefresh });
    expect(refreshOld.status).toBeGreaterThanOrEqual(400);
  });

  it('phone change full chain', async () => {
    const superToken = await login(superPhone);
    const admitted = await makeAdmittedActor(
      owned.prisma,
      neighborhoodId,
      'phonechange',
      superAdminId,
    );
    const newPhone = `+1555${randomInt(0, 1_000_000_000)
      .toString()
      .padStart(9, '0')}`;

    const req = await http().post('/api/auth/recovery/request').send({
      phone: admitted.phone,
      mode: 'PHONE_CHANGE',
      newPhone,
    });
    expectStatus(req, 201);

    const list = await http()
      .get('/api/admin/recoveries')
      .set('Authorization', `Bearer ${superToken}`);
    const rc = bodyOf<RecoveryCaseBody[]>(list).find(
      (r) =>
        r.subjectUserId === admitted.id &&
        r.mode === 'PHONE_CHANGE' &&
        r.status === 'OPEN',
    );
    if (!rc) throw new Error('RECOVERY_CASE_NOT_FOUND');
    const caseId = rc.id;

    const chExisting = await http()
      .post('/api/admin/phone-challenges')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        recoveryCaseId: caseId,
        purpose: 'PHONE_CHANGE_EXISTING',
        deliveryReference: 'wc-delivery',
      });
    expect(chExisting.status).toBe(201);
    const existingBody = bodyOf<ChallengeBody>(chExisting);
    const verExisting = await http()
      .post(`/api/admin/phone-challenges/${existingBody.id}/verify`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        code: existingBody.challengeToken,
        verificationReference: 'wc-verify-existing',
      });
    expect(verExisting.status).toBe(201);

    const chNew = await http()
      .post('/api/admin/phone-challenges')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        recoveryCaseId: caseId,
        purpose: 'PHONE_CHANGE_NEW',
        deliveryReference: 'wc-delivery',
      });
    expect(chNew.status).toBe(201);
    const newBody = bodyOf<ChallengeBody>(chNew);
    const verNew = await http()
      .post(`/api/admin/phone-challenges/${newBody.id}/verify`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        code: newBody.challengeToken,
        verificationReference: 'wc-verify-new',
      });
    expect(verNew.status).toBe(201);

    const authz = await http()
      .post(`/api/admin/phone-changes/${caseId}/authorize`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ verificationReference: 'wc-phone-change-proof' });
    expect(authz.status).toBe(201);
    const setupToken = bodyOf<SetupBody>(authz).setupToken;
    expect(typeof setupToken).toBe('string');

    const complete = await http()
      .post('/api/auth/phone-change/complete')
      .send({ setupToken });
    expect(complete.status).toBe(201);

    const newLogin = await mobileLogin(newPhone, admitted.password);
    expect(newLogin.status).toBe(201);

    const oldLogin = await mobileLogin(admitted.phone, admitted.password);
    expect(oldLogin.status).toBeGreaterThanOrEqual(400);
  });

  it('role changes revoke sessions and assignments are scoped', async () => {
    const superToken = await login(superPhone);
    const admitted = await makeAdmittedActor(
      owned.prisma,
      neighborhoodId,
      'target',
      superAdminId,
    );

    const before = await owned.prisma.user.findUniqueOrThrow({
      where: { id: admitted.id },
      select: { authVersion: true },
    });
    const beforeAuthVersion = before.authVersion ?? 0;
    const oldLogin = await mobileLogin(admitted.phone, admitted.password);
    expect(oldLogin.status).toBe(201);

    const roleRes = await http()
      .patch(`/api/admin/users/${admitted.id}/role`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ role: 'committee' });
    expect(roleRes.status).toBe(200);
    const roleBody = bodyOf<RoleBody>(roleRes);
    expect(roleBody.role).toBe('committee');
    expect(roleBody.authVersion).toBe(beforeAuthVersion + 1);

    const after = await owned.prisma.user.findUniqueOrThrow({
      where: { id: admitted.id },
      select: { authVersion: true },
    });
    expect(after.authVersion).toBe(beforeAuthVersion + 1);
    const liveSessions = await owned.prisma.authSession.count({
      where: { userId: admitted.id, revokedAt: null },
    });
    expect(liveSessions).toBe(0);

    const oldMe = await http()
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${oldLogin.token}`);
    expect(oldMe.status).toBeGreaterThanOrEqual(400);

    const assignRes = await http()
      .put(`/api/admin/users/${admitted.id}/neighborhood-assignments`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ neighborhoodIds: [neighborhoodId] });
    expect(assignRes.status).toBe(200);

    const committeeLogin = await mobileLogin(admitted.phone, admitted.password);
    expect(committeeLogin.status).toBe(201);
    const committeeToken = committeeLogin.token;

    const ownAssignments = await http()
      .get(`/api/admin/users/${admitted.id}/neighborhood-assignments`)
      .set('Authorization', `Bearer ${committeeToken}`);
    expect(ownAssignments.status).toBe(200);
    const assignmentBody = bodyOf<AssignmentsBody>(ownAssignments);
    expect(
      assignmentBody.assignments.some(
        (row) => row.neighborhoodId === neighborhoodId,
      ),
    ).toBe(true);

    const foreignAssignments = await http()
      .get(`/api/admin/users/${superAdminId}/neighborhood-assignments`)
      .set('Authorization', `Bearer ${committeeToken}`);
    expect(foreignAssignments.status).toBe(403);

    const usersAsCommittee = await http()
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${committeeToken}`);
    expect(usersAsCommittee.status).toBe(403);

    const foreignPhone = `+1555${randomInt(0, 1_000_000_000)
      .toString()
      .padStart(9, '0')}`;
    const foreignInv = await http()
      .post('/api/admin/invitations')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ phone: foreignPhone, neighborhoodId: foreignNeighborhoodId });
    expect(foreignInv.status).toBe(201);
    const foreignInvBody = bodyOf<InvitationBody>(foreignInv);

    const foreignChallenge = await http()
      .post('/api/admin/phone-challenges')
      .set('Authorization', `Bearer ${committeeToken}`)
      .send({
        invitationId: foreignInvBody.id,
        purpose: 'ADMISSION',
        deliveryReference: 'wc',
      });
    expect(foreignChallenge.status).toBe(403);

    const regular = await makeAdmittedActor(
      owned.prisma,
      neighborhoodId,
      'regular',
      superAdminId,
    );
    const regularLogin = await mobileLogin(regular.phone, regular.password);
    expect(regularLogin.status).toBe(201);
    const regularUsers = await http()
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${regularLogin.token}`);
    expect(regularUsers.status).toBe(403);
    const regularAssignments = await http()
      .get(`/api/admin/users/${regular.id}/neighborhood-assignments`)
      .set('Authorization', `Bearer ${regularLogin.token}`);
    expect(regularAssignments.status).toBe(403);
  });

  it('sessions list safe metadata', async () => {
    const admitted = await makeAdmittedActor(
      owned.prisma,
      neighborhoodId,
      'sessions',
      superAdminId,
    );
    const l1 = await mobileLogin(admitted.phone, admitted.password);
    const l2 = await mobileLogin(admitted.phone, admitted.password);
    expect(l1.status).toBe(201);
    expect(l2.status).toBe(201);
    const res = await http()
      .get('/api/auth/sessions')
      .set('Authorization', `Bearer ${l1.token}`);
    expect(res.status).toBe(200);
    const sessions = bodyOf<SessionBody[]>(res);
    expect(Array.isArray(sessions)).toBe(true);
    expect(sessions.length).toBeGreaterThanOrEqual(2);
    expect(sessions.some((s) => s.current === true)).toBe(true);
    assertNoPrivateData(sessions, {
      privateValues: [admitted.phone],
    });
    const serialized = JSON.stringify(sessions);
    expect(serialized).not.toContain('secretHash');
    expect(serialized).not.toContain('refreshToken');
  });

  it('swap snapshot and reopen eligibility', async () => {
    const requester = await makeAdmittedActor(
      owned.prisma,
      neighborhoodId,
      'swapreq',
      superAdminId,
    );
    const helper = await makeAdmittedActor(
      owned.prisma,
      neighborhoodId,
      'swaphelp',
      superAdminId,
    );

    const postId = randomUUID();
    await owned.prisma.post.create({
      data: {
        id: postId,
        title: 'WC swap request',
        description: 'desc',
        category: 'WC',
        type: 'REQUEST',
        location: 'loc',
        userId: requester.id,
        recordContract: 'PILOT',
        neighborhoodId,
        availability: 'OPEN',
        version: 1,
        isAnonymous: false,
      },
    });

    const requesterLogin = await mobileLogin(
      requester.phone,
      requester.password,
    );
    const helperLogin = await mobileLogin(helper.phone, helper.password);
    expect(requesterLogin.status).toBe(201);
    expect(helperLogin.status).toBe(201);
    const requesterToken = requesterLogin.token;
    const helperToken = helperLogin.token;

    const createRes = await http()
      .post('/api/swaps')
      .set('Authorization', `Bearer ${helperToken}`)
      .send({ postId });
    expect(createRes.status).toBe(201);
    const swapId = bodyOf<SwapCreateBody>(createRes).id;

    const proposeRes = await http()
      .post(`/api/swaps/${swapId}/terms`)
      .set('Authorization', `Bearer ${helperToken}`)
      .send({
        assistanceKind: 'DONATION',
        returnRequired: false,
        conditions: 'help with moving',
        expectedVersion: 1,
      });
    expect(proposeRes.status).toBe(201);

    const detail = await http()
      .get(`/api/swaps/${swapId}`)
      .set('Authorization', `Bearer ${requesterToken}`);
    expect(detail.status).toBe(200);
    const detailBody = bodyOf<SwapDetailBody>(detail);
    expect(detailBody.version).toBeDefined();
    expect(detailBody.myRole).toBe('requester');
    expect(detailBody.terms).toBeDefined();
    expect(detailBody.proposedTerms.version).toBe(1);
    expect(detailBody.confirmationState).toBeDefined();
    expect(detailBody.caseHold).toBeDefined();
    expect(Array.isArray(detailBody.allowedActions)).toBe(true);
    expect(Array.isArray(detailBody.termsHistory)).toBe(true);
    expect(detailBody).not.toHaveProperty('post');
    // W14: the requester owns the request, so its ID is exposed to them only
    // (reopen without a title lookup). The helper view stays postId-free.
    expect(detailBody.postId).toBe(postId);

    const listing = await http()
      .get('/api/swaps/my-swaps')
      .set('Authorization', `Bearer ${requesterToken}`);
    expect(listing.status).toBe(200);
    const listingBody = bodyOf<SwapListBody>(listing);
    const rows = [...listingBody.asBorrower, ...listingBody.asLender];
    const row = rows.find((r) => r.id === swapId);
    if (!row) throw new Error('SWAP_LISTING_MISSING');
    expect(Array.isArray(row.allowedActions)).toBe(true);

    const now = new Date();
    const swapRow = await owned.prisma.swapItem.findUniqueOrThrow({
      where: { id: swapId },
      select: { version: true },
    });
    await owned.prisma.swapItem.update({
      where: { id: swapId },
      data: {
        status: 'CANCELLED',
        terminalAt: now,
        terminalReason: 'TEST',
        version: (swapRow.version ?? 1) + 1,
      },
    });
    const postRow = await owned.prisma.post.findUniqueOrThrow({
      where: { id: postId },
      select: { version: true },
    });
    await owned.prisma.post.update({
      where: { id: postId },
      data: {
        availability: 'CLOSED_UNFULFILLED',
        matchedSwapId: swapId,
        version: (postRow.version ?? 1) + 1,
      },
    });

    const requesterAfter = await http()
      .get(`/api/swaps/${swapId}`)
      .set('Authorization', `Bearer ${requesterToken}`);
    expect(requesterAfter.status).toBe(200);
    expect(bodyOf<ActionsBody>(requesterAfter).allowedActions).toContain(
      'reopen',
    );

    const helperAfter = await http()
      .get(`/api/swaps/${swapId}`)
      .set('Authorization', `Bearer ${helperToken}`);
    expect(helperAfter.status).toBe(200);
    expect(bodyOf<ActionsBody>(helperAfter).allowedActions).not.toContain(
      'reopen',
    );
  });
});
