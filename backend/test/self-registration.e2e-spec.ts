import { randomInt } from 'node:crypto';
import { OutboxDeliveryService } from '../src/outbox/outbox-delivery.service';
import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import { MutableUtcClock } from './helpers/test-adapters';
import { makeW07Fixture, type W07Fixture } from './helpers/w07-fixtures';

type Body = Record<string, unknown>;
type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

const PASSWORD = 'synthetic-pass-1';
const APPROVED =
  'تم توثيق حسابك من قِبل لجنة الحي، يمكنك الآن نشر الطلبات ومساعدة الجيران.';
const local = () => `09${String(randomInt(0, 100_000_000)).padStart(8, '0')}`;
const e164 = (phone: string) => `+963${phone.slice(1)}`;

/** A49: residents register themselves; their committee opens the actions. */
describe('Self-registration with committee verification', () => {
  let owned: OwnedApp;
  let fx: W07Fixture;
  let superAdmin: string;
  let home: string;
  let foreign: string;
  let resident: string;

  beforeAll(async () => {
    const clock = new MutableUtcClock();
    clock.set(Date.now());
    owned = await createOwnedApp({ clock });
    fx = await makeW07Fixture(owned.prisma, owned.app.getHttpServer(), clock);
    superAdmin = await fx.bearer(fx.superAdmin);
    home = await fx.bearer(fx.homeCommittee);
    foreign = await fx.bearer(fx.foreignCommittee);
    resident = await fx.bearer(fx.requester);
  }, 60_000);
  afterAll(async () => {
    await owned?.close();
  });

  const send = async (
    method: Method,
    path: string,
    token?: string,
    data?: object,
  ) => {
    const request = fx.http()[method](`/api${path}`);
    if (token) void request.set('Authorization', token);
    const response = await (data ? request.send(data) : request);
    return { status: response.status, body: response.body as Body };
  };
  const post = (extra: Body = {}) => ({
    type: 'REQUEST',
    title: 'طلب اصطناعي',
    category: 'أدوات',
    neighborhoodId: fx.neighborhoodId,
    ...extra,
  });
  const signupRaw = (data: Body, client: string | null = 'mobile') => {
    const request = fx.http().post('/api/auth/signup');
    if (client) void request.set('X-Client-Class', client);
    return request.send(data);
  };
  const form = (extra: Body = {}): Body => ({
    name: 'جار اصطناعي',
    phone: local(),
    neighborhoodId: fx.neighborhoodId,
    password: PASSWORD,
    ...extra,
  });
  const signup = async (extra: Body = {}) => {
    const data = form(extra);
    const response = await signupRaw(data);
    expect(response.status).toBe(201);
    const body = response.body as Body & { user: Body };
    return {
      id: String(body.user.id),
      phone: String(data.phone),
      token: `Bearer ${String(body.token)}`,
      body,
    };
  };
  const login = async (phone: string) => {
    const response = await fx
      .http()
      .post('/api/auth/login')
      .set('X-Client-Class', 'mobile')
      .send({ phone, password: PASSWORD });
    return { status: response.status, body: response.body as Body };
  };
  const rows = async (token: string) => {
    const response = await send('get', '/admin/registrations', token);
    expect(response.status).toBe(200);
    return response.body as unknown as Body[];
  };
  const decide = (id: string, what: string, token: string, data?: object) =>
    send('post', `/admin/registrations/${id}/${what}`, token, data ?? {});
  const notices = async (token: string) => {
    // A run takes the oldest 100 events of the database all specs share.
    const delivery = owned.app.get(OutboxDeliveryService);
    for (let pass = 0; pass < 50; pass += 1) {
      const handled = Object.values(await delivery.run());
      if (handled.every((count) => count === 0)) break;
    }
    const response = await send('get', '/notifications', token);
    expect(response.status).toBe(200);
    return response.body as unknown as Body[];
  };

  it('goes from sign-up to a verified neighbor who can act', async () => {
    const helpPost = await fx.createPost(fx.requester.id);
    const user = await signup({ name: '  سامر   التجريبي ' });
    expect(user.body.verificationStatus).toBe('PENDING_VERIFICATION');
    expect(typeof user.body.refreshToken).toBe('string');
    expect(user.body.user).toMatchObject({
      name: 'سامر التجريبي',
      phone: e164(user.phone),
      verificationStatus: 'PENDING_VERIFICATION',
    });
    expect(JSON.stringify(user.body)).not.toContain('passwordHash');

    // The same status everywhere the client reads the account.
    const me = await send('get', '/auth/me', user.token);
    expect(me.body.verificationStatus).toBe('PENDING_VERIFICATION');
    const again = await login(user.phone);
    expect(again.status).toBe(201);
    expect((again.body.user as Body).verificationStatus).toBe(
      'PENDING_VERIFICATION',
    );

    for (const path of [
      '/posts',
      `/posts/${helpPost}`,
      '/neighborhoods',
      '/initiatives',
      '/notifications',
      '/swaps/my-swaps',
    ]) {
      expect((await send('get', path, user.token)).status).toBe(200);
    }
    for (const [path, data] of [
      ['/posts', post()],
      ['/swaps', { postId: helpPost }],
    ] as const) {
      const refused = await send('post', path, user.token, data);
      expect(refused.status).toBe(403);
      expect(refused.body.detail).toBe('ACCOUNT_PENDING_VERIFICATION');
    }

    // Only the committee of the chosen neighborhood, and Super Admin.
    expect((await rows(foreign)).map((row) => row.id)).not.toContain(user.id);
    expect((await decide(user.id, 'approve', foreign)).status).toBe(403);
    expect((await decide(user.id, 'reject', foreign)).status).toBe(403);
    expect((await decide(user.id, 'approve', resident)).status).toBe(403);
    expect((await send('get', '/admin/registrations', resident)).status).toBe(
      403,
    );
    expect((await decide(user.id, 'approve', user.token)).status).toBe(403);
    expect((await rows(superAdmin)).map((row) => row.id)).toContain(user.id);
    const listed = (await rows(home)).find((row) => row.id === user.id);
    expect(listed).toMatchObject({
      name: 'سامر التجريبي',
      phone: e164(user.phone),
      neighborhoodId: fx.neighborhoodId,
      verificationStatus: 'PENDING_VERIFICATION',
    });
    expect(listed?.neighborhoodName).toBeTruthy();
    expect(listed?.createdAt).toBeTruthy();

    const approved = await decide(user.id, 'approve', home);
    expect(approved.status).toBe(201);
    expect(approved.body.verificationStatus).toBe('VERIFIED');
    // The open session is enough: no new sign-in.
    expect(
      (await send('get', '/auth/me', user.token)).body.verificationStatus,
    ).toBe('VERIFIED');
    expect((await send('post', '/posts', user.token, post())).status).toBe(201);
    expect(
      (await send('post', '/swaps', user.token, { postId: helpPost })).status,
    ).toBe(201);
    expect((await notices(user.token)).map((row) => row.message)).toContain(
      APPROVED,
    );

    const twice = await decide(user.id, 'approve', home);
    expect(twice.status).toBe(409);
    expect(twice.body.detail).toBe('REGISTRATION_ALREADY_DECIDED');
    expect((await decide(user.id, 'reject', superAdmin)).status).toBe(409);
  });

  it('refuses every changing route but the own session and inbox', async () => {
    const user = await signup();
    const id = '00000000-0000-4000-8000-000000000000';
    const refused: Array<[Method, string]> = [
      ['patch', `/posts/${id}`],
      ['delete', `/posts/${id}`],
      ['post', `/swaps/${id}/terms`],
      ['post', `/swaps/${id}/accept`],
      ['post', `/swaps/${id}/handover`],
      ['post', `/swaps/${id}/fulfillment`],
      ['post', `/swaps/${id}/disputes`],
      ['post', '/ratings'],
      ['put', `/initiatives/${id}/membership`],
      ['delete', `/initiatives/${id}/membership`],
      ['patch', '/users/me'],
      ['post', '/tickets'],
    ];
    for (const [method, path] of refused) {
      const response = await send(method, path, user.token, {});
      expect([path, response.status, response.body.detail]).toEqual([
        path,
        403,
        'ACCOUNT_PENDING_VERIFICATION',
      ]);
    }
    expect(
      (await send('patch', '/notifications/read-all', user.token)).status,
    ).toBe(200);
    expect(
      (await send('post', '/auth/logout-all', user.token)).status,
    ).toBeLessThan(300);
  });

  it('rejects with a reason, and the committee can still correct it', async () => {
    const user = await signup();
    const rejected = await decide(user.id, 'reject', home, {
      reason: 'العنوان غير معروف',
    });
    expect(rejected.status).toBe(201);
    expect(rejected.body).toMatchObject({
      verificationStatus: 'REJECTED',
      reason: 'العنوان غير معروف',
    });
    const me = await send('get', '/auth/me', user.token);
    expect(me.body).toMatchObject({
      verificationStatus: 'REJECTED',
      verificationReason: 'العنوان غير معروف',
    });
    expect((await send('get', '/posts', user.token)).status).toBe(200);
    const write = await send('post', '/posts', user.token, post());
    expect(write.body.detail).toBe('ACCOUNT_PENDING_VERIFICATION');
    expect((await notices(user.token)).map((row) => row.title)).toContain(
      'لم يُعتمد طلب تسجيلك',
    );
    expect((await decide(user.id, 'reject', home)).status).toBe(409);

    expect((await decide(user.id, 'approve', superAdmin)).status).toBe(201);
    expect((await send('post', '/posts', user.token, post())).status).toBe(201);
  });

  it('decides once when two reviewers answer together', async () => {
    const user = await signup();
    const answers = await Promise.all([
      decide(user.id, 'approve', home),
      decide(user.id, 'approve', superAdmin),
    ]);
    expect(answers.map((row) => row.status).sort()).toEqual([201, 409]);
  });

  it('validates the form and keeps one account per number', async () => {
    const phone = local();
    const invalid: Array<[Body, string]> = [
      [{ name: ' ' }, 'NAME_INVALID'],
      [{ phone: '0911' }, 'PHONE_INVALID'],
      [{ phone: '+963112223344' }, 'PHONE_INVALID'],
      [{ password: '12345' }, 'PASSWORD_INVALID'],
      [{ neighborhoodId: 'unknown' }, 'NEIGHBORHOOD_INVALID'],
      [{ neighborhoodId: undefined }, 'NEIGHBORHOOD_INVALID'],
    ];
    for (const [extra, detail] of invalid) {
      const response = await signupRaw(form({ phone, ...extra }));
      expect([response.status, (response.body as Body).detail]).toEqual([
        400,
        detail,
      ]);
    }
    const disabled = await owned.prisma.neighborhood.create({
      data: {
        city: 'مدينة',
        name: 'حي مغلق',
        slug: `closed-${phone}`,
        pilotEnabled: false,
      },
    });
    expect(
      (await signupRaw(form({ neighborhoodId: disabled.id }))).status,
    ).toBe(400);
    // No session-less token for clients that do not name themselves.
    expect((await signupRaw(form(), null)).status).toBe(400);

    // Privileges in the body are ignored.
    const user = await signup({
      phone,
      role: 'super_admin',
      userType: 'admin',
      verificationStatus: 'VERIFIED',
    });
    expect(user.body.verificationStatus).toBe('PENDING_VERIFICATION');
    const stored = await owned.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    expect(stored).toMatchObject({ role: 'user', admission: 'UNADMITTED' });
    for (const same of [phone, e164(phone), `00${e164(phone).slice(1)}`]) {
      const response = await signupRaw(form({ phone: same }));
      expect(response.status).toBe(409);
      expect((response.body as Body).detail).toBe('PHONE_ALREADY_REGISTERED');
    }
  });

  it('lists neighborhoods for the signed-out form, without coordinates', async () => {
    const response = await send('get', '/auth/signup/neighborhoods');
    expect(response.status).toBe(200);
    const list = response.body as unknown as Body[];
    expect(list.map((row) => row.id)).toContain(fx.neighborhoodId);
    expect(Object.keys(list[0]).sort()).toEqual(['city', 'id', 'name', 'slug']);
    expect((await send('get', '/neighborhoods')).status).toBe(401);
  });

  it('signs a web client in with cookies and returns no token', async () => {
    const response = await signupRaw(form(), 'web');
    expect(response.status).toBe(201);
    const body = response.body as Body;
    expect(body.verificationStatus).toBe('PENDING_VERIFICATION');
    expect(body).not.toHaveProperty('token');
    expect(body).not.toHaveProperty('refreshToken');
    const cookies = String(response.headers['set-cookie']);
    expect(cookies).toContain('access_token=');
    expect(cookies).toContain('HttpOnly');
  });

  it('activates a waiting account through an invitation too', async () => {
    const user = await signup();
    // Super Admin can still take the invited path for the same number.
    const invited = await send('post', '/admin/invitations', superAdmin, {
      phone: user.phone,
      neighborhoodId: fx.neighborhoodId,
      purpose: 'ADMISSION',
    });
    expect(invited.status).toBe(201);
    const challenge = await send(
      'post',
      '/admin/phone-challenges',
      superAdmin,
      {
        purpose: 'ADMISSION',
        phone: user.phone,
        neighborhoodId: fx.neighborhoodId,
        invitationId: invited.body.id,
      },
    );
    expect(challenge.status).toBe(201);
    const verified = await send(
      'post',
      `/admin/phone-challenges/${String(challenge.body.id)}/verify`,
      superAdmin,
      {
        code: challenge.body.challengeToken,
        verificationReference: 'synthetic-call',
      },
    );
    expect(verified.status).toBe(201);
    const setup = await send(
      'post',
      `/admin/invitations/${String(invited.body.id)}/setup`,
      superAdmin,
      {},
    );
    expect(setup.status).toBe(201);
    const token = setup.body.setupToken ?? setup.body.token;
    const activated = await fx
      .http()
      .post('/api/auth/register')
      .set('X-Client-Class', 'mobile')
      .send({ setupToken: token, password: 'chosen-by-owner' });
    expect(activated.status).toBe(201);
    const activatedBody = activated.body as Body & { user: Body };
    expect(activatedBody.user).toMatchObject({
      id: user.id,
      name: 'جار اصطناعي',
      verificationStatus: 'VERIFIED',
    });
    // Whoever signed up on the number first no longer has a way in.
    expect((await send('get', '/auth/me', user.token)).status).toBe(401);
    expect((await login(user.phone)).status).toBe(401);
    const owner = `Bearer ${String(activatedBody.token)}`;
    expect((await send('post', '/posts', owner, post())).status).toBe(201);
  });

  it('keeps invited residents verified and unverified ones out of staff roles', async () => {
    const me = await send('get', '/auth/me', resident);
    expect(me.body.verificationStatus).toBe('VERIFIED');
    // Nothing to review: this account came by invitation.
    expect((await decide(fx.requester.id, 'reject', superAdmin)).status).toBe(
      404,
    );
    const user = await signup();
    const promoted = await send(
      'patch',
      `/admin/users/${user.id}/role`,
      superAdmin,
      { role: 'committee' },
    );
    expect(promoted.status).toBe(403);
  });

  it('refuses in the database a foreign authorizer and an unproven admission', async () => {
    const user = await signup();
    const now = new Date();
    const invitation = (authorizedById: string, subjectUserId: string | null) =>
      owned.prisma.invitation.create({
        data: {
          secretHash:
            'a'.repeat(56) + String(randomInt(10_000_000, 99_999_999)),
          purpose: 'ADMISSION',
          subjectUserId,
          normalizedPhone: e164(user.phone),
          neighborhoodId: fx.neighborhoodId,
          authorizedById,
          authorizedAt: now,
          createdAt: now,
          expiresAt: new Date(now.getTime() + 60_000),
        },
      });
    await expect(invitation(fx.foreignCommittee.id, user.id)).rejects.toThrow();
    await expect(invitation(fx.homeCommittee.id, null)).rejects.toThrow();
    await expect(invitation(user.id, user.id)).rejects.toThrow();
    await expect(
      owned.prisma.user.update({
        where: { id: user.id },
        data: { admission: 'ADMITTED' },
      }),
    ).rejects.toThrow();
    await expect(
      owned.prisma.user.update({
        where: { id: fx.requester.id },
        data: { verificationStatus: 'REJECTED' },
      }),
    ).rejects.toThrow();
  });
});
