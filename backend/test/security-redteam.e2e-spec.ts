import { createHmac, randomUUID } from 'node:crypto';
import request from 'supertest';
import { MutableUtcClock } from './helpers/test-adapters';
import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import {
  makeW07Fixture,
  type W07Actor,
  type W07Fixture,
} from './helpers/w07-fixtures';
import { assertNoPrivateData } from './helpers/privacy.cjs';

/**
 * W13 Cyber Shield Red-Team Suite (OWASP API Top 10).
 *
 * The main app keeps throttling skipped by default in NODE_ENV=test. The
 * API4 describe closes it, explicitly enables throttling, and boots a fresh
 * app so limits are tested against a clean in-memory Throttler storage.
 */
const ORIGINAL_ENV: Record<string, string | undefined> = {
  THROTTLE_ENABLED: process.env.THROTTLE_ENABLED,
  THROTTLE_AUTH_LIMIT: process.env.THROTTLE_AUTH_LIMIT,
  THROTTLE_REFRESH_LIMIT: process.env.THROTTLE_REFRESH_LIMIT,
  THROTTLE_UPLOAD_LIMIT: process.env.THROTTLE_UPLOAD_LIMIT,
  THROTTLE_GLOBAL_LIMIT: process.env.THROTTLE_GLOBAL_LIMIT,
};

// Set before any dynamic AppModule/rate-limit import (imports above are
// helpers that do not evaluate the rate-limit module).
process.env.THROTTLE_AUTH_LIMIT = '3';
process.env.THROTTLE_REFRESH_LIMIT = '4';
process.env.THROTTLE_UPLOAD_LIMIT = '2';
process.env.THROTTLE_GLOBAL_LIMIT = '500';
delete process.env.THROTTLE_ENABLED;

function restoreEnv(): void {
  for (const [key, value] of Object.entries(ORIGINAL_ENV)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

afterAll(() => {
  restoreEnv();
});

function asRecord(value: unknown): Record<string, unknown> {
  return value as Record<string, unknown>;
}

function rawSetCookies(response: request.Response): string[] {
  const raw = response.headers['set-cookie'] ?? [];
  return (Array.isArray(raw) ? raw : [raw]).map((cookie) =>
    String(cookie),
  );
}

function cookiePair(response: request.Response, name: string): string {
  const pair = rawSetCookies(response)
    .map((cookie) => cookie.split(';')[0])
    .find((entry) => entry.startsWith(`${name}=`));
  if (!pair) throw new Error(`W13_MISSING_COOKIE ${name}`);
  return decodeURIComponent(pair.slice(name.length + 1));
}

function tokenPayload(token: string): Record<string, unknown> {
  const part = token.split('.')[1];
  if (!part) throw new Error('W13_INVALID_JWT');
  return asRecord(JSON.parse(Buffer.from(part, 'base64url').toString('utf8')));
}

function signHs256(payload: Record<string, unknown>, secret: string): string {
  const header = Buffer.from(
    JSON.stringify({ alg: 'HS256', typ: 'JWT' }),
  ).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', secret)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
}

function unsignedNoneToken(payload: Record<string, unknown>): string {
  const header = Buffer.from(
    JSON.stringify({ alg: 'none', typ: 'JWT' }),
  ).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.`;
}

describe('W13 Cyber Shield red-team (OWASP API Top 10)', () => {
  const origin = 'http://localhost:5173';
  const clock = new MutableUtcClock(Date.now() - 240 * 24 * 60 * 60 * 1000);
  let owned: OwnedApp;
  let fx: W07Fixture;

  const auth = (actor: W07Actor): { Authorization: string } => {
    if (!actor.token) throw new Error('W13_MISSING_ACTOR_TOKEN');
    return { Authorization: `Bearer ${actor.token}` };
  };

  async function mobileLogin(
    actor: W07Actor,
  ): Promise<{ token: string; refreshToken: string; sessionId: string }> {
    const response = await fx
      .http()
      .post('/api/auth/login')
      .set('X-Client-Class', 'mobile')
      .set('Origin', origin)
      .send({ phone: actor.phone, password: actor.password });
    expect(response.status).toBe(201);
    expect(response.headers['set-cookie']).toBeUndefined();
    const body = asRecord(response.body);
    expect(typeof body.token).toBe('string');
    expect(typeof body.refreshToken).toBe('string');
    expect(typeof body.sessionId).toBe('string');
    return {
      token: body.token as string,
      refreshToken: body.refreshToken as string,
      sessionId: body.sessionId as string,
    };
  }

  async function webLogin(actor: W07Actor): Promise<{
    cookies: { access: string; refresh: string; csrf: string };
    rawCookies: string[];
    body: Record<string, unknown>;
  }> {
    const response = await fx
      .http()
      .post('/api/auth/login')
      .set('X-Client-Class', 'web')
      .set('Origin', origin)
      .send({ phone: actor.phone, password: actor.password });
    expect(response.status).toBe(201);
    return {
      body: asRecord(response.body),
      cookies: {
        access: cookiePair(response, 'access_token'),
        refresh: cookiePair(response, 'refresh_token'),
        csrf: cookiePair(response, 'csrf_token'),
      },
      rawCookies: rawSetCookies(response),
    };
  }

  async function makeAcceptedSwap(
    postTitle: string,
  ): Promise<{ postId: string; swapId: string }> {
    const postId = await fx.createPost(fx.requester.id, postTitle);
    const swapId = await fx.createSwap(postId);
    await fx.proposeTerms(swapId, {
      assistanceKind: 'DONATION',
      returnRequired: false,
      conditions: 'W13 red-team synthetic terms',
    });
    await fx.acceptTerms(swapId);
    return { postId, swapId };
  }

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
    await fx.login(fx.outsider);
    await fx.login(fx.superAdmin);
    await fx.login(fx.homeCommittee);
    await fx.login(fx.foreignCommittee);
    await fx.login(fx.evidenceReviewer);
  }, 60_000);

  afterAll(async () => {
    await owned?.close();
  });

  it('keeps throttling off in tests unless THROTTLE_ENABLED=true', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await fx
        .http()
        .post('/api/auth/login')
        .send({ phone: '+15550009997', password: 'WrongPass!123' });
      expect(response.status).toBe(401);
    }
  });

  it('API1 BOLA: denies foreign swap, counterpart disclosures, notification, and post reopen', async () => {
    const { postId, swapId } = await makeAcceptedSwap(
      'W13 BOLA swap request',
    );

    const foreignSwap = await fx
      .http()
      .get(`/api/swaps/${swapId}`)
      .set(auth(fx.outsider));
    expect(foreignSwap.status).toBe(404);
    expect(asRecord(foreignSwap.body).code).toBe(
      'SWAP_RESOURCE_UNAVAILABLE',
    );

    const foreignDisclosures = await fx
      .http()
      .get(`/api/swaps/${swapId}/counterpart-disclosures`)
      .set(auth(fx.outsider));
    expect(foreignDisclosures.status).toBe(403);
    expect(asRecord(foreignDisclosures.body).code).toBe(
      'SWAP_RESOURCE_UNAVAILABLE',
    );

    const notification = await owned.prisma.notification.create({
      data: {
        userId: fx.requester.id,
        title: 'W13 synthetic notice',
        message: 'W13 synthetic notification body',
      },
    });
    const foreignMark = await fx
      .http()
      .patch(`/api/notifications/${notification.id}/read`)
      .set(auth(fx.outsider))
      .send({});
    expect(foreignMark.status).toBe(403);
    const foreignDelete = await fx
      .http()
      .delete(`/api/notifications/${notification.id}`)
      .set(auth(fx.outsider));
    expect(foreignDelete.status).toBe(403);
    const notificationAfter = await owned.prisma.notification.findUnique({
      where: { id: notification.id },
      select: { read: true },
    });
    expect(notificationAfter).not.toBeNull();
    expect(notificationAfter?.read).toBe(false);

    const postBefore = await owned.prisma.post.findUniqueOrThrow({
      where: { id: postId },
      select: { availability: true },
    });
    const foreignReopen = await fx
      .http()
      .post(`/api/posts/${postId}/reopen`)
      .set(auth(fx.outsider))
      .send({ cancelledSwapId: swapId });
    expect(foreignReopen.status).toBe(404);
    expect(asRecord(foreignReopen.body).code).toBe(
      'POST_RESOURCE_UNAVAILABLE',
    );
    const postAfter = await owned.prisma.post.findUniqueOrThrow({
      where: { id: postId },
      select: { availability: true },
    });
    expect(postAfter.availability).toBe(postBefore.availability);
  });

  it('API1 BOLA: denies foreign dispute reads, submissions, evidence linking/reading, and raw media', async () => {
    const { swapId } = await makeAcceptedSwap('W13 dispute request');
    const caseId = await fx.openCase(swapId);

    const uploaded = await fx
      .http()
      .post(`/api/disputes/${caseId}/evidence`)
      .set(auth(fx.requester))
      .attach(
        'file',
        Buffer.from('W13 restricted original evidence'),
        { filename: 'w13-original.txt', contentType: 'text/plain' },
      )
      .field('visibility', 'RESTRICTED')
      .field('variant', 'ORIGINAL');
    expect(uploaded.status).toBe(201);
    const uploadedBody = asRecord(uploaded.body);
    expect(typeof uploadedBody.id).toBe('string');
    expect(typeof uploadedBody.storedObjectId).toBe('string');
    const evidenceId = uploadedBody.id as string;
    const storedObjectId = uploadedBody.storedObjectId as string;

    const foreignCase = await fx
      .http()
      .get(`/api/disputes/${caseId}`)
      .set(auth(fx.outsider));
    expect(foreignCase.status).toBe(403);

    const foreignSubmission = await fx
      .http()
      .post(`/api/disputes/${caseId}/submissions`)
      .set(auth(fx.outsider))
      .send({ body: 'W13 outsider statement', source: 'SELF' });
    expect(foreignSubmission.status).toBe(403);

    const foreignLink = await fx
      .http()
      .post(`/api/disputes/${caseId}/evidence`)
      .set(auth(fx.outsider))
      .send({
        storedObjectId,
        visibility: 'SHARED',
        variant: 'ORIGINAL',
      });
    expect(foreignLink.status).toBe(403);

    const foreignEvidence = await fx
      .http()
      .get(`/api/disputes/${caseId}/evidence/${evidenceId}`)
      .set(auth(fx.outsider));
    expect(foreignEvidence.status).toBe(403);

    const helperEvidence = await fx
      .http()
      .get(`/api/disputes/${caseId}/evidence/${evidenceId}`)
      .set(auth(fx.helper));
    expect(helperEvidence.status).toBe(403);

    for (const actor of [fx.requester, fx.helper, fx.outsider]) {
      const rawMedia = await fx
        .http()
        .get(`/api/media/${storedObjectId}`)
        .set(auth(actor));
      expect(rawMedia.status).toBe(403);
    }
  });

  it('API2 Broken Authentication: rejects alg:none, tampered, and expired JWTs', async () => {
    const session = await mobileLogin(fx.requester);
    const livePayload = tokenPayload(session.token);

    const noneToken = unsignedNoneToken({
      sub: fx.requester.id,
      sid: session.sessionId,
      av: livePayload.av ?? 1,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 900,
    });
    const noneResult = await fx
      .http()
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${noneToken}`);
    expect(noneResult.status).toBe(401);

    const parts = session.token.split('.');
    const signature = parts[2];
    const tamperedSignature =
      signature.slice(0, -1) + (signature.endsWith('A') ? 'B' : 'A');
    const tamperedToken = `${parts[0]}.${parts[1]}.${tamperedSignature}`;
    const tamperedResult = await fx
      .http()
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${tamperedToken}`);
    expect(tamperedResult.status).toBe(401);

    const secret = process.env.JWT_SECRET;
    expect(typeof secret).toBe('string');
    const nowSeconds = Math.floor(Date.now() / 1000);
    const expiredToken = signHs256(
      {
        ...livePayload,
        iat: nowSeconds - 7200,
        exp: nowSeconds - 3600,
      },
      secret as string,
    );
    const expiredResult = await fx
      .http()
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(expiredResult.status).toBe(401);
  });

  it('API2 Broken Authentication: logout and role change revoke live session tokens', async () => {
    const helperSession = await mobileLogin(fx.helper);
    const loggedOut = await fx
      .http()
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${helperSession.token}`)
      .send({});
    expect(loggedOut.status).toBe(201);
    const helperAfterLogout = await fx
      .http()
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${helperSession.token}`);
    expect(helperAfterLogout.status).toBe(401);
    const loggedOutSession = await owned.prisma.authSession.findUnique({
      where: { id: helperSession.sessionId },
      select: { revokedAt: true, revocationReason: true },
    });
    expect(loggedOutSession?.revokedAt).not.toBeNull();
    expect(loggedOutSession?.revocationReason).toBe('W03_LOGOUT_CURRENT');

    const outsiderSession = await mobileLogin(fx.outsider);
    try {
      const changed = await fx
        .http()
        .patch(`/api/admin/users/${fx.outsider.id}/role`)
        .set(auth(fx.superAdmin))
        .send({ role: 'committee' });
      expect(changed.status).toBe(200);
      const revokedResult = await fx
        .http()
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${outsiderSession.token}`);
      expect(revokedResult.status).toBe(401);
      const roleSession = await owned.prisma.authSession.findUnique({
        where: { id: outsiderSession.sessionId },
        select: { revokedAt: true, revocationReason: true },
      });
      expect(roleSession?.revokedAt).not.toBeNull();
      expect(roleSession?.revocationReason).toBe('W02_ROLE_CHANGED');
    } finally {
      const restored = await fx
        .http()
        .patch(`/api/admin/users/${fx.outsider.id}/role`)
        .set(auth(fx.superAdmin))
        .send({ role: 'user' });
      expect(restored.status).toBe(200);
      fx.outsider.token = undefined;
      await fx.login(fx.outsider);
    }
  });

  it('API2 Broken Authentication: refresh replay revokes the family and mixed transport is rejected', async () => {
    const session = await mobileLogin(fx.requester);
    const rotated = await fx
      .http()
      .post('/api/auth/refresh')
      .send({ refreshToken: session.refreshToken });
    expect(rotated.status).toBe(201);
    const rotatedBody = asRecord(rotated.body);
    expect(typeof rotatedBody.refreshToken).toBe('string');

    const replay = await fx
      .http()
      .post('/api/auth/refresh')
      .send({ refreshToken: session.refreshToken });
    expect(replay.status).toBe(401);
    const replaySession = await owned.prisma.authSession.findUnique({
      where: { id: session.sessionId },
      select: { revokedAt: true, revocationReason: true },
    });
    expect(replaySession?.revokedAt).not.toBeNull();
    expect(replaySession?.revocationReason).toBe(
      'W03_REFRESH_REUSE_DETECTED',
    );

    const rotatedReplay = await fx
      .http()
      .post('/api/auth/refresh')
      .send({ refreshToken: rotatedBody.refreshToken });
    expect(rotatedReplay.status).toBe(401);

    const web = await webLogin(fx.requester);
    const mixed = await fx
      .http()
      .patch('/api/users/me')
      .set('Origin', origin)
      .set(
        'Cookie',
        `access_token=${web.cookies.access}; csrf_token=${web.cookies.csrf}`,
      )
      .set('X-CSRF-Token', web.cookies.csrf)
      .set('Authorization', `Bearer ${web.cookies.access}`)
      .send({ name: 'W13 Mixed Transport Attack' });
    expect(mixed.status).toBe(403);
    expect(asRecord(mixed.body).code).toBe(
      'AUTH_MIXED_TRANSPORT_REJECTED',
    );
  });

  it('API3 BOLA/Property Authorization: blocks phone self-change and strips mass-assignment fields', async () => {
    const outsiderBefore = await owned.prisma.user.findUniqueOrThrow({
      where: { id: fx.outsider.id },
      select: {
        name: true,
        role: true,
        userType: true,
        accountStatus: true,
        warnings: true,
        trustPoints: true,
        isVerified: true,
        phone: true,
        passwordHash: true,
      },
    });

    const phoneAttack = await fx
      .http()
      .patch('/api/users/me')
      .set(auth(fx.outsider))
      .send({
        name: 'W13 Phone Attack',
        phone: '+15550001111',
        role: 'super_admin',
        userType: 'super_admin',
        accountStatus: 'SUSPENDED',
        warnings: 99,
        trustPoints: 999999,
        isVerified: false,
      });
    expect(phoneAttack.status).toBe(403);
    expect(asRecord(phoneAttack.body).code).toBe(
      'PROFILE_PHONE_CHANGE_UNAVAILABLE',
    );
    expect(JSON.stringify(phoneAttack.body)).not.toContain('+15550001111');
    const outsiderAfterPhone = await owned.prisma.user.findUniqueOrThrow({
      where: { id: fx.outsider.id },
      select: {
        name: true,
        role: true,
        userType: true,
        accountStatus: true,
        warnings: true,
        trustPoints: true,
        isVerified: true,
        phone: true,
        passwordHash: true,
      },
    });
    expect(outsiderAfterPhone).toEqual(outsiderBefore);

    const safeUpdate = await fx
      .http()
      .patch('/api/users/me')
      .set(auth(fx.outsider))
      .send({
        name: 'W13 Safe Display Name',
        role: 'super_admin',
        userType: 'super_admin',
        accountStatus: 'SUSPENDED',
        warnings: 99,
        trustPoints: 999999,
        isVerified: false,
      });
    expect(safeUpdate.status).toBe(200);
    const safeUpdateBody = asRecord(safeUpdate.body);
    expect(safeUpdateBody.name).toBe('W13 Safe Display Name');
    expect(safeUpdateBody.passwordHash).toBeUndefined();
    const outsiderAfterSafe = await owned.prisma.user.findUniqueOrThrow({
      where: { id: fx.outsider.id },
      select: {
        name: true,
        role: true,
        userType: true,
        accountStatus: true,
        warnings: true,
        trustPoints: true,
        isVerified: true,
        phone: true,
        passwordHash: true,
      },
    });
    expect(outsiderAfterSafe.name).toBe('W13 Safe Display Name');
    expect(outsiderAfterSafe.role).toBe(outsiderBefore.role);
    expect(outsiderAfterSafe.userType).toBe(outsiderBefore.userType);
    expect(outsiderAfterSafe.accountStatus).toBe(
      outsiderBefore.accountStatus,
    );
    expect(outsiderAfterSafe.warnings).toBe(outsiderBefore.warnings);
    expect(outsiderAfterSafe.trustPoints).toBe(
      outsiderBefore.trustPoints,
    );
    expect(outsiderAfterSafe.isVerified).toBe(outsiderBefore.isVerified);
    expect(outsiderAfterSafe.phone).toBe(outsiderBefore.phone);
    expect(outsiderAfterSafe.passwordHash).toBe(
      outsiderBefore.passwordHash,
    );

    const created = await fx
      .http()
      .post('/api/posts')
      .set(auth(fx.outsider))
      .send({
        title: 'W13 mass assignment request',
        description: 'Synthetic security regression post.',
        category: 'W13_SECURITY',
        type: 'REQUEST',
        location: 'W13 synthetic location',
        neighborhoodId: fx.neighborhoodId,
        userId: fx.requester.id,
        role: 'super_admin',
        availability: 'CLOSED',
        status: 'approved',
        warnings: 123,
        trustPoints: 99999,
        isVerified: false,
        recordContract: 'LEGACY',
      });
    expect(created.status).toBe(201);
    const createdBody = asRecord(created.body);
    expect(asRecord(createdBody.user).id).toBe(fx.outsider.id);
    expect(createdBody.isAnonymous).toBe(false);
    expect(createdBody.passwordHash).toBeUndefined();
    assertNoPrivateData(created.body, {
      privateValues: [fx.outsider.phone, fx.outsider.password],
    });

    const postId = createdBody.id as string;
    const storedPost = await owned.prisma.post.findUniqueOrThrow({
      where: { id: postId },
      select: {
        userId: true,
        availability: true,
        isAnonymous: true,
        recordContract: true,
      },
    });
    expect(storedPost.userId).toBe(fx.outsider.id);
    expect(storedPost.availability).not.toBe('CLOSED');
    // W14: availability is server-derived (a PILOT author's request is born
    // OPEN); the caller-supplied 'CLOSED' is never honored.
    expect(storedPost.availability).toBe('OPEN');
    expect(storedPost.isAnonymous).toBe(false);
    expect(storedPost.recordContract).not.toBe('LEGACY');

    const fetched = await fx
      .http()
      .get(`/api/posts/${postId}`)
      .set(auth(fx.requester));
    expect(fetched.status).toBe(200);
    assertNoPrivateData(fetched.body, {
      privateValues: [fx.outsider.phone, fx.outsider.password],
    });
  });

  it('API5 BFLA: restricts admin listing/role changes and blocks legacy swap status changes', async () => {
    const regularList = await fx
      .http()
      .get('/api/admin/users')
      .set(auth(fx.requester));
    expect(regularList.status).toBe(403);
    expect(asRecord(regularList.body).code).toBe('ADMIN_FORBIDDEN');

    const committeeList = await fx
      .http()
      .get('/api/admin/users')
      .set(auth(fx.homeCommittee));
    expect(committeeList.status).toBe(403);
    expect(asRecord(committeeList.body).code).toBe('ADMIN_FORBIDDEN');

    const adminList = await fx
      .http()
      .get('/api/admin/users')
      .set(auth(fx.superAdmin));
    expect(adminList.status).toBe(200);
    expect(Array.isArray(adminList.body)).toBe(true);
    assertNoPrivateData(adminList.body, {
      privateValues: [
        fx.requester.phone,
        fx.requester.password,
        fx.outsider.phone,
        fx.superAdmin.phone,
      ],
    });

    const targetBefore = await owned.prisma.user.findUniqueOrThrow({
      where: { id: fx.helper.id },
      select: { role: true, userType: true },
    });
    const regularRole = await fx
      .http()
      .patch(`/api/admin/users/${fx.helper.id}/role`)
      .set(auth(fx.requester))
      .send({ role: 'super_admin' });
    expect(regularRole.status).toBe(403);
    expect(asRecord(regularRole.body).code).toBe('ADMIN_FORBIDDEN');
    const committeeRole = await fx
      .http()
      .patch(`/api/admin/users/${fx.helper.id}/role`)
      .set(auth(fx.homeCommittee))
      .send({ role: 'super_admin' });
    expect(committeeRole.status).toBe(403);
    expect(asRecord(committeeRole.body).code).toBe('ADMIN_FORBIDDEN');
    const targetAfter = await owned.prisma.user.findUniqueOrThrow({
      where: { id: fx.helper.id },
      select: { role: true, userType: true },
    });
    expect(targetAfter).toEqual(targetBefore);

    const legacyStatus = await fx
      .http()
      .patch(`/api/swaps/${randomUUID()}/status`)
      .set(auth(fx.requester))
      .send({ status: 'COMPLETED' });
    expect(legacyStatus.status).toBe(403);
    expect(asRecord(legacyStatus.body).code).toBe(
      'SWAP_STATUS_CHANGE_UNAVAILABLE',
    );

    const invitation = await owned.prisma.invitation.create({
      data: {
        secretHash: fx.sha256(randomUUID() + randomUUID()),
        purpose: 'ADMISSION',
        normalizedPhone: `+1555${randomUUID()
          .replace(/[^0-9]/g, '')
          .slice(0, 7)
          .padEnd(7, '0')}`,
        neighborhoodId: fx.neighborhoodId,
        authorizedById: fx.superAdmin.id,
        authorizedAt: clock.now(),
        createdAt: clock.now(),
        expiresAt: new Date(clock.now().getTime() + 3_600_000),
      },
      select: { id: true },
    });
    const foreignChallenge = await fx
      .http()
      .post('/api/admin/phone-challenges')
      .set(auth(fx.foreignCommittee))
      .send({ purpose: 'ADMISSION', invitationId: invitation.id });
    expect(foreignChallenge.status).toBe(403);
    expect(asRecord(foreignChallenge.body).code).toBe('ADMIN_FORBIDDEN');
    const homeChallenge = await fx
      .http()
      .post('/api/admin/phone-challenges')
      .set(auth(fx.homeCommittee))
      .send({ purpose: 'ADMISSION', invitationId: invitation.id });
    expect(homeChallenge.status).toBe(201);
    expect(typeof asRecord(homeChallenge.body).id).toBe('string');
    expect(asRecord(homeChallenge.body).neighborhoodId).toBe(
      fx.neighborhoodId,
    );
  });

  it('API8 Misconfiguration: emits hardened headers, enforces CSRF/origin, and rejects unsafe uploads', async () => {
    const headersResponse = await fx.http().get('/api/auth/csrf');
    expect(headersResponse.status).toBe(200);
    const headers = headersResponse.headers;
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['x-powered-by']).toBeUndefined();
    expect(String(headers['content-security-policy'])).toContain(
      "default-src 'none'",
    );
    expect(String(headers['content-security-policy'])).toContain(
      "base-uri 'none'",
    );
    expect(String(headers['content-security-policy'])).toContain(
      "form-action 'none'",
    );
    expect(String(headers['content-security-policy'])).toContain(
      "frame-ancestors 'none'",
    );
    expect(headers['referrer-policy']).toBe('no-referrer');
    expect(headers['cross-origin-resource-policy']).toBe('same-site');
    expect(headers['cross-origin-opener-policy']).toBe('same-origin');
    expect(headers['strict-transport-security']).toBeUndefined();

    const requesterBefore = await owned.prisma.user.findUniqueOrThrow({
      where: { id: fx.requester.id },
      select: { name: true },
    });
    const web = await webLogin(fx.requester);
    const accessRaw = web.rawCookies.find((cookie) =>
      cookie.startsWith('access_token='),
    );
    const refreshRaw = web.rawCookies.find((cookie) =>
      cookie.startsWith('refresh_token='),
    );
    const csrfRaw = web.rawCookies.find((cookie) =>
      cookie.startsWith('csrf_token='),
    );
    expect(accessRaw).toContain('HttpOnly');
    expect(accessRaw).toContain('SameSite=Strict');
    expect(refreshRaw).toContain('HttpOnly');
    expect(refreshRaw).toContain('Path=/api/auth');
    expect(refreshRaw).toContain('SameSite=Strict');
    expect(csrfRaw).not.toContain('HttpOnly');
    expect(csrfRaw).toContain('SameSite=Strict');

    const cookieHeader = `access_token=${web.cookies.access}; csrf_token=${web.cookies.csrf}`;
    const missingCsrf = await fx
      .http()
      .patch('/api/users/me')
      .set('Origin', origin)
      .set('Cookie', cookieHeader)
      .send({ name: 'W13 CSRF Missing' });
    expect(missingCsrf.status).toBe(403);
    expect(asRecord(missingCsrf.body).code).toBe(
      'AUTH_CSRF_TOKEN_MISSING',
    );

    const mismatchedCsrf = await fx
      .http()
      .patch('/api/users/me')
      .set('Origin', origin)
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', 'W13-mismatched-token')
      .send({ name: 'W13 CSRF Mismatch' });
    expect(mismatchedCsrf.status).toBe(403);
    expect(asRecord(mismatchedCsrf.body).code).toBe(
      'AUTH_CSRF_TOKEN_MISMATCH',
    );

    const missingOrigin = await fx
      .http()
      .patch('/api/users/me')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', web.cookies.csrf)
      .send({ name: 'W13 Origin Missing' });
    expect(missingOrigin.status).toBe(403);
    expect(asRecord(missingOrigin.body).code).toBe(
      'AUTH_ORIGIN_REQUIRED',
    );

    const spoofedOrigin = await fx
      .http()
      .patch('/api/users/me')
      .set('Origin', 'https://evil.example')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', web.cookies.csrf)
      .send({ name: 'W13 Origin Spoof' });
    expect(spoofedOrigin.status).toBe(403);
    expect(asRecord(spoofedOrigin.body).code).toBe(
      'AUTH_ORIGIN_REQUIRED',
    );

    const requesterAfter = await owned.prisma.user.findUniqueOrThrow({
      where: { id: fx.requester.id },
      select: { name: true },
    });
    expect(requesterAfter.name).toBe(requesterBefore.name);

    const traversalName = await fx
      .http()
      .post('/api/uploads')
      .set(auth(fx.requester))
      .attach('file', Buffer.from('not a png'), {
        filename: '../../etc/passwd',
        contentType: 'image/png',
      });
    expect(traversalName.status).toBe(400);

    const fakeMagic = await fx
      .http()
      .post('/api/uploads')
      .set(auth(fx.requester))
      .attach('file', Buffer.from('not a png'), {
        filename: 'w13-fake.png',
        contentType: 'image/png',
      });
    expect(fakeMagic.status).toBe(400);

    const validPngHeader = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    const traversalPrefix = await fx
      .http()
      .post('/api/uploads')
      .set(auth(fx.requester))
      .field('pathPrefix', '../../etc')
      .attach('file', validPngHeader, {
        filename: 'w13-ok.png',
        contentType: 'image/png',
      });
    expect(traversalPrefix.status).toBe(400);
  });
});

describe('W13 API4 resource consumption controls (throttling enabled)', () => {
  let throttled: OwnedApp | undefined;

  beforeAll(async () => {
    process.env.THROTTLE_ENABLED = 'true';
    throttled = await createOwnedApp();
  }, 60_000);

  afterAll(async () => {
    await throttled?.close();
  });

  it('fails closed in production even when THROTTLE_ENABLED=false', async () => {
    const { isThrottlingEnabled } = await import(
      '../src/security/rate-limit'
    );
    expect(
      isThrottlingEnabled({
        NODE_ENV: 'production',
        THROTTLE_ENABLED: 'false',
      } as NodeJS.ProcessEnv),
    ).toBe(true);
    expect(
      isThrottlingEnabled({
        NODE_ENV: 'production',
      } as NodeJS.ProcessEnv),
    ).toBe(true);
    expect(
      isThrottlingEnabled({
        NODE_ENV: 'test',
      } as NodeJS.ProcessEnv),
    ).toBe(false);
    expect(
      isThrottlingEnabled({
        NODE_ENV: 'test',
        THROTTLE_ENABLED: 'true',
      } as NodeJS.ProcessEnv),
    ).toBe(true);
    expect(
      isThrottlingEnabled({
        NODE_ENV: 'development',
        THROTTLE_ENABLED: 'false',
      } as NodeJS.ProcessEnv),
    ).toBe(false);
  });

  it('limits repeated failed logins with a safe 429', async () => {
    if (!throttled) throw new Error('W13_THROTTLED_APP_MISSING');
    const http = request(throttled.app.getHttpServer());
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await http.post('/api/auth/login').send({
        phone: '+15550009999',
        password: 'WrongPass!123',
      });
      expect(response.status).toBe(401);
    }
    const limited = await http.post('/api/auth/login').send({
      phone: '+15550009999',
      password: 'WrongPass!123',
    });
    expect(limited.status).toBe(429);
    expect(asRecord(limited.body).code).toBe('RATE_LIMITED');
  });

  it('limits repeated recovery requests with a safe 429', async () => {
    if (!throttled) throw new Error('W13_THROTTLED_APP_MISSING');
    const http = request(throttled.app.getHttpServer());
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await http
        .post('/api/auth/recovery/request')
        .send({ phone: '+15550009998' });
      expect(response.status).toBe(201);
    }
    const limited = await http
      .post('/api/auth/recovery/request')
      .send({ phone: '+15550009998' });
    expect(limited.status).toBe(429);
    expect(asRecord(limited.body).code).toBe('RATE_LIMITED');
  });

  it('rejects JSON bodies over 1mb with a safe 413', async () => {
    if (!throttled) throw new Error('W13_THROTTLED_APP_MISSING');
    const http = request(throttled.app.getHttpServer());
    const oversized = await http
      .post('/api/auth/register')
      .send({
        phone: '+15550008888',
        password: 'WrongPass!123',
        payload: 'x'.repeat(1_100_000),
      });
    expect(oversized.status).toBe(413);
    const body = asRecord(oversized.body);
    expect(body.statusCode).toBe(413);
    expect(body.code).toBe('UPLOAD_TOO_LARGE');
    const serialized = JSON.stringify(oversized.body);
    expect(serialized.length).toBeLessThan(500);
    expect(serialized).not.toContain('x'.repeat(100));
  });
});
