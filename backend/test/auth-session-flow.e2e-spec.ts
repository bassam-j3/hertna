import request from 'supertest';
import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import * as bcrypt from 'bcryptjs';

/**
 * W03: مسار جلسة الويب بالكوكيز (تسجيل الدخول ← تجديد ← خروج) ورفض
 * الانتهاكات: فقدان الأصل، عدم تطابق CSRF، النقل المختلط، وإعادة
 * استخدام مستهلَك. وبذرة الجوال بحامل Bearer يتجدد من جسم الطلب.
 */
describe('W03 web cookie session flow and abuse rejection', () => {
  let owned: OwnedApp;

  beforeAll(async () => {
    owned = await createOwnedApp();
  });

  afterAll(async () => {
    const seedUserIds = [
      'w03flowactor00000000000000000002',
      'w03flowactor00000000000000000003',
      'w03flowactor00000000000000000004',
      'w03flowactor00000000000000000005',
    ];
    const sessionRows = await owned.prisma.authSession.findMany({
      where: { userId: { in: seedUserIds } },
      select: { id: true },
    });
    if (sessionRows.length > 0) {
      await owned.prisma.refreshCredential.deleteMany({
        where: { sessionId: { in: sessionRows.map((row) => row.id) } },
      });
      await owned.prisma.authSession.deleteMany({
        where: { userId: { in: seedUserIds } },
      });
    }
    // PILOT rows are append-only (W02_PILOT_HISTORY_RESTRICTED); the seeded
    // actors use userType='committee' so they never pollute the admin users
    // list that asserts an exact fixture count.
    await owned?.close();
  });

  const origin = 'http://localhost:5173';

  async function seedPilot(phone: string, actorId: string): Promise<string> {
    await owned.prisma.neighborhood.upsert({
      where: {
        city_slug: {
          city: 'W03 flow synthetic city',
          slug: 'w03-flow-synthetic',
        },
      },
      create: {
        id: 'w03flowneighborhood0000000000001',
        city: 'W03 flow synthetic city',
        name: 'W03 flow synthetic neighborhood',
        slug: 'w03-flow-synthetic',
        pilotEnabled: true,
      },
      update: {},
    });
    await owned.prisma.user.upsert({
      where: { id: actorId },
      update: {},
      create: {
        id: actorId,
        phone,
        passwordHash: await bcrypt.hash(
          'FlowPass!123',
          await bcrypt.genSalt(10),
        ),
        name: 'Flow User',
        city: 'W03 flow synthetic city',
        neighborhood: 'W03 flow synthetic neighborhood',
        userType: 'committee',
        isVerified: false,
        trustPoints: 0,
        helpsGiven: 0,
        recordContract: 'PILOT',
        legacyFrozen: false,
        normalizedPhone: phone,
        neighborhoodId: 'w03flowneighborhood0000000000001',
        role: 'user',
        accountStatus: 'ACTIVE',
        admission: 'UNADMITTED',
        authVersion: 1,
        identityVersion: 1,
        phoneVersion: 1,
      },
    });
    return phone;
  }

  interface LoginCookies {
    access: string;
    refresh: string;
    csrf: string;
  }

  function cookiePairs(response: request.Response): string[] {
    const raw = response.headers['set-cookie'] ?? [];
    return (Array.isArray(raw) ? raw : [raw]).map(
      (cookie) => String(cookie).split(';')[0],
    );
  }

  async function webLogin(
    http: ReturnType<typeof request>,
    phone: string,
  ): Promise<{
    body: { sessionId?: string };
    cookies: LoginCookies;
    rawCookies: string[];
  }> {
    const logged = await http
      .post('/api/auth/login')
      .set('X-Client-Class', 'web')
      .set('Origin', origin)
      .send({ phone, password: 'FlowPass!123' });
    expect(logged.status).toBe(201);
    const pairs = cookiePairs(logged);
    const access = pairs.find((pair) => pair.startsWith('access_token='));
    const refresh = pairs.find((pair) => pair.startsWith('refresh_token='));
    const csrf = pairs.find((pair) => pair.startsWith('csrf_token='));
    expect(typeof access).toBe('string');
    expect(typeof refresh).toBe('string');
    expect(typeof csrf).toBe('string');
    return {
      body: logged.body as { sessionId?: string },
      cookies: {
        access: decodeURIComponent((access as string).split('=')[1]),
        refresh: decodeURIComponent((refresh as string).split('=')[1]),
        csrf: decodeURIComponent((csrf as string).split('=')[1]),
      },
      rawCookies: (Array.isArray(logged.headers['set-cookie'])
        ? logged.headers['set-cookie']
        : [logged.headers['set-cookie']]) as string[],
    };
  }

  it('logs in over HttpOnly cookies, rotates once, and revokes by reuse', async () => {
    const http = request(owned.app.getHttpServer());
    const phone = await seedPilot(
      '+15559990002',
      'w03flowactor00000000000000000002',
    );
    const { body, cookies, rawCookies } = await webLogin(http, phone);
    expect(typeof body.sessionId).toBe('string');

    const accessRaw = rawCookies.find((cookie) =>
      cookie.startsWith('access_token='),
    );
    const refreshRaw = rawCookies.find((cookie) =>
      cookie.startsWith('refresh_token='),
    );
    const csrfRaw = rawCookies.find((cookie) =>
      cookie.startsWith('csrf_token='),
    );
    expect(accessRaw).toContain('HttpOnly');
    expect(accessRaw).toContain('Max-Age=900');
    expect(refreshRaw).toContain('HttpOnly');
    expect(refreshRaw).toContain('Path=/api/auth');
    expect(csrfRaw).not.toContain('HttpOnly');

    const handshake = await http
      .get('/api/auth/csrf')
      .set('Origin', origin)
      .set(
        'Cookie',
        `access_token=${cookies.access}; refresh_token=${cookies.refresh}; csrf_token=${cookies.csrf}`,
      );
    expect(handshake.status).toBe(200);
    expect((handshake.body as { csrfToken: string }).csrfToken).toBe(
      cookies.csrf,
    );

    const renewed = await http
      .post('/api/auth/refresh')
      .set('Origin', origin)
      .set(
        'Cookie',
        `refresh_token=${cookies.refresh}; csrf_token=${cookies.csrf}`,
      )
      .set('X-CSRF-Token', cookies.csrf)
      .send({});
    expect(renewed.status).toBe(201);
    const rotatedRefresh = cookiePairs(renewed).find((pair) =>
      pair.startsWith('refresh_token='),
    );
    expect(typeof rotatedRefresh).toBe('string');
    expect(
      decodeURIComponent((rotatedRefresh as string).split('=')[1]),
    ).not.toBe(cookies.refresh);

    const reused = await http
      .post('/api/auth/refresh')
      .set('Origin', origin)
      .set(
        'Cookie',
        `refresh_token=${cookies.refresh}; csrf_token=${cookies.csrf}`,
      )
      .set('X-CSRF-Token', cookies.csrf)
      .send({});
    expect(reused.status).toBe(401);
    const session = await owned.prisma.authSession.findUnique({
      where: { id: body.sessionId as string },
    });
    expect(session?.revokedAt).not.toBeNull();
    expect(session?.revocationReason).toBe('W03_REFRESH_REUSE_DETECTED');
  });

  it('rejects missing origin, mismatched CSRF, and mixed transport on cookie requests', async () => {
    const http = request(owned.app.getHttpServer());
    const phone = await seedPilot(
      '+15559990003',
      'w03flowactor00000000000000000003',
    );
    const { cookies } = await webLogin(http, phone);
    const cookieHeader = `refresh_token=${cookies.refresh}; csrf_token=${cookies.csrf}`;

    const noOrigin = await http
      .post('/api/auth/refresh')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', cookies.csrf)
      .send({});
    expect(noOrigin.status).toBe(403);

    const badCsrf = await http
      .post('/api/auth/refresh')
      .set('Origin', origin)
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', 'not-the-cookie-value')
      .send({});
    expect(badCsrf.status).toBe(403);

    const mixed = await http
      .post('/api/auth/refresh')
      .set('Origin', origin)
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', cookies.csrf)
      .set('Authorization', `Bearer ${cookies.access}`)
      .send({});
    expect(mixed.status).toBe(403);
  });

  it('revokes the family by refresh-cookie logout even without a live access cookie', async () => {
    const http = request(owned.app.getHttpServer());
    const phone = await seedPilot(
      '+15559990004',
      'w03flowactor00000000000000000004',
    );
    const { body, cookies } = await webLogin(http, phone);

    const logout = await http
      .post('/api/auth/logout')
      .set('Origin', origin)
      .set(
        'Cookie',
        `refresh_token=${cookies.refresh}; csrf_token=${cookies.csrf}`,
      )
      .set('X-CSRF-Token', cookies.csrf)
      .send({});
    expect(logout.status).toBe(201);

    const afterLogout = await http
      .post('/api/auth/refresh')
      .set('Origin', origin)
      .set(
        'Cookie',
        `refresh_token=${cookies.refresh}; csrf_token=${cookies.csrf}`,
      )
      .set('X-CSRF-Token', cookies.csrf)
      .send({});
    expect(afterLogout.status).toBe(401);

    const session = await owned.prisma.authSession.findUnique({
      where: { id: body.sessionId as string },
    });
    expect(session?.revokedAt).not.toBeNull();
    expect(session?.revocationReason).toBe('W03_LOGOUT_CURRENT');
  });

  it('mobile bearer login issues no cookies and refreshes from the body', async () => {
    const http = request(owned.app.getHttpServer());
    const phone = await seedPilot(
      '+15559990005',
      'w03flowactor00000000000000000005',
    );
    const logged = await http
      .post('/api/auth/login')
      .set('X-Client-Class', 'mobile')
      .set('Origin', origin)
      .send({ phone, password: 'FlowPass!123' });
    expect(logged.status).toBe(201);
    expect(logged.headers['set-cookie']).toBeUndefined();
    const body = logged.body as {
      token: string;
      refreshToken: string;
      sessionId: string;
      user: { id: string };
    };
    expect(typeof body.token).toBe('string');
    expect(typeof body.refreshToken).toBe('string');
    expect(typeof body.sessionId).toBe('string');

    const renewed = await http
      .post('/api/auth/refresh')
      .send({ refreshToken: body.refreshToken });
    expect(renewed.status).toBe(201);
    expect((renewed.body as { refreshToken: string }).refreshToken).not.toBe(
      body.refreshToken,
    );
  });
});
