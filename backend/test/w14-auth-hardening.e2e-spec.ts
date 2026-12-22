import request from 'supertest';
import { JwtService } from '@nestjs/jwt';
import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import {
  makeAdmittedActor,
  makePilotAuthorizer,
  makeW06Fixture,
  type W06Actor,
  type W06Fixture,
} from './helpers/w06-fixtures';

type Body = Record<string, unknown>;
const ORIGIN = 'http://localhost:5173';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * W14 Stage 2 (ADR-0001): no session-less bypass for PILOT accounts,
 * role/accountStatus as the identity authority, session-validated media,
 * and server-owned exchange terminal reasons.
 */
describe('W14 auth and identity hardening', () => {
  let owned: OwnedApp;
  let fx: W06Fixture;
  let admin: W06Actor;
  let requester: W06Actor;
  let helper: W06Actor;
  let target: W06Actor;

  beforeAll(async () => {
    owned = await createOwnedApp();
    fx = await makeW06Fixture(owned.prisma, owned.app.getHttpServer());
    admin = await makePilotAuthorizer(owned.prisma, fx.neighborhoodId);
    [requester, helper, target] = await Promise.all(
      ['w14-auth-requester', 'w14-auth-helper', 'w14-auth-target'].map(
        (label) =>
          makeAdmittedActor(owned.prisma, fx.neighborhoodId, label, admin.id),
      ),
    );
  });
  afterAll(async () => {
    await owned?.close();
  });

  const http = () => request(owned.app.getHttpServer());
  const bearer = async (actor: W06Actor) => ({
    Authorization: `Bearer ${await fx.login(actor)}`,
  });

  it('refuses a header-less (legacy) login for a PILOT account', async () => {
    const legacy = await http()
      .post('/api/auth/login')
      .send({ phone: requester.phone, password: requester.password });
    expect(legacy.status).toBe(401);
    expect(JSON.stringify(legacy.body)).not.toContain('token');

    const mobile = await http()
      .post('/api/auth/login')
      .set('X-Client-Class', 'mobile')
      .send({ phone: requester.phone, password: requester.password });
    expect(mobile.status).toBe(201);
    expect(typeof (mobile.body as Body).sessionId).toBe('string');
  });

  it('rejects a session-less token for a PILOT account on every guarded route', async () => {
    const forged = owned.app.get(JwtService).sign({ sub: requester.id });
    const me = await http()
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${forged}`);
    expect(me.status).toBe(401);
    const posts = await http()
      .get('/api/posts')
      .set('Authorization', `Bearer ${forged}`);
    expect(posts.status).toBe(401);
  });

  it('refuses header-less registration before any invitation is consumed', async () => {
    const response = await http()
      .post('/api/auth/register')
      .send({
        token: 'w14-unused-invitation-token',
        password: 'W14-pass-123!',
      });
    expect(response.status).toBe(400);
    expect(
      (response.body as Body).code ?? (response.body as Body).message,
    ).toBe('AUTH_CLIENT_CLASS_REQUIRED');
  });

  it('blocks a PILOT user through accountStatus, revokes sessions, and reactivates', async () => {
    const targetToken = await fx.login(target);
    const blocked = await http()
      .patch(`/api/admin/users/${target.id}/block`)
      .set(await bearer(admin));
    expect(blocked.status).toBe(200);
    expect((blocked.body as Body).accountStatus).toBe('BLOCKED');
    const row = await owned.prisma.user.findUniqueOrThrow({
      where: { id: target.id },
      select: { accountStatus: true },
    });
    expect(row.accountStatus).toBe('BLOCKED');

    const retained = await http()
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${targetToken}`);
    expect(retained.status).toBe(401);
    const relogin = await http()
      .post('/api/auth/login')
      .set('X-Client-Class', 'mobile')
      .send({ phone: target.phone, password: target.password });
    expect(relogin.status).toBe(401);

    const activated = await http()
      .patch(`/api/admin/users/${target.id}/activate`)
      .set(await bearer(admin));
    expect(activated.status).toBe(200);
    expect((activated.body as Body).accountStatus).toBe('ACTIVE');
    target.token = undefined;
    const back = await http()
      .post('/api/auth/login')
      .set('X-Client-Class', 'mobile')
      .send({ phone: target.phone, password: target.password });
    expect(back.status).toBe(201);
  });

  it('promotes a PILOT user by role, and a regular PILOT user is not an admin', async () => {
    const denied = await http()
      .get('/api/admin/users')
      .set(await bearer(helper));
    expect(denied.status).toBe(403);

    const promoted = await http()
      .patch(`/api/admin/users/${target.id}/promote`)
      .set(await bearer(admin));
    expect(promoted.status).toBe(200);
    expect((promoted.body as Body).role).toBe('committee');
  });

  it('reads private media only with a live session, via bearer or web cookie', async () => {
    const uploaded = await http()
      .post('/api/uploads')
      .set(await bearer(requester))
      .field('visibility', 'PRIVATE')
      .attach('file', PNG, { filename: 'w14.png', contentType: 'image/png' });
    expect(uploaded.status).toBe(201);
    const id = String((uploaded.body as Body).storedObjectId);

    expect((await http().get(`/api/media/${id}`)).status).toBe(401);
    const own = await http()
      .get(`/api/media/${id}`)
      .set(await bearer(requester));
    expect(own.status).toBe(200);
    expect(own.headers['cache-control']).toContain('no-store');

    const web = await http()
      .post('/api/auth/login')
      .set('X-Client-Class', 'web')
      .set('Origin', ORIGIN)
      .send({ phone: requester.phone, password: requester.password });
    expect(web.status).toBe(201);
    const raw = web.headers['set-cookie'] as unknown;
    const cookies = (Array.isArray(raw) ? raw : [raw])
      .map((cookie) => String(cookie).split(';')[0])
      .join('; ');
    const viaCookie = await http()
      .get(`/api/media/${id}`)
      .set('Origin', ORIGIN)
      .set('Cookie', cookies);
    expect(viaCookie.status).toBe(200);

    // Revoke every session: the previously valid bearer token is now dead.
    const staleToken = await fx.login(requester);
    const revoked = await http()
      .post('/api/auth/logout-all')
      .set('Authorization', `Bearer ${staleToken}`);
    expect(revoked.status).toBe(201);
    requester.token = undefined;
    const stale = await http()
      .get(`/api/media/${id}`)
      .set('Authorization', `Bearer ${staleToken}`);
    expect(stale.status).toBe(401);
  });

  it('stores a server-owned terminal reason, never caller text', async () => {
    const created = await http()
      .post('/api/posts')
      .set(await bearer(requester))
      .send({ title: 'W14 reason', category: 'tools' });
    expect(created.status).toBe(201);
    const applied = await http()
      .post('/api/swaps')
      .set(await bearer(helper))
      .send({ postId: (created.body as Body).id });
    expect(applied.status).toBe(201);
    const swapId = String((applied.body as Body).id);

    const tooLong = await http()
      .post(`/api/swaps/${swapId}/withdraw`)
      .set(await bearer(helper))
      .send({ expectedVersion: 1, reason: 'x'.repeat(201) });
    expect(tooLong.status).toBe(400);

    const withdrawn = await http()
      .post(`/api/swaps/${swapId}/withdraw`)
      .set(await bearer(helper))
      .send({ expectedVersion: 1, reason: '<script>caller text</script>' });
    expect(withdrawn.status).toBe(201);
    const row = await owned.prisma.swapItem.findUniqueOrThrow({
      where: { id: swapId },
      select: { terminalReason: true },
    });
    expect(row.terminalReason).toBe('WITHDRAWN');
  });
});
