import request from 'supertest';
import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import * as bcrypt from 'bcryptjs';

/**
 * W03: سباق إعادة استخدام رمز التحديث المتزامن (متزامن بحاجز).
 *
 * طلبان يحملان رمز التحديث نفسه في اللحظة ذاتها عبر حاجز صريح:
 * دوران واحد فقط ينجح (201)؛ والآخر يُرفض كإعادة استخدام (401) ويُبطِل
 * عائلة الجلسة كاملة ذرياً، فيموت كل ما صدر من الدوران الناجح قبل تفريق
 * العائلة أيضاً. البذرة الاصطناعية: جارٌ PILOT مُلحقٌ بحيّ canonical —
 * لا يزوّر سلسلة إثبات W02 (يبقى UNADMITTED)، والمجهول هنا هو سلالة
 * الدوران لا الإلحاق.
 */
describe('W03 concurrent refresh-reuse race (barrier synchronized)', () => {
  let owned: OwnedApp;

  beforeAll(async () => {
    owned = await createOwnedApp();
  });

  afterAll(async () => {
    const seedUserIds = ['w03raceactor00000000000000000001'];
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
    // 用户与街区行按 W02 为 PILOT 历史 append-only，不可删除；
    // 本测试将 actor 设为 committee，避开管理员用户列表的计数。
    await owned?.close();
  });

  it('revokes the whole family when two refreshes race on one token', async () => {
    const http = request(owned.app.getHttpServer());

    const neighborhoodId = 'w03raceneighborhood00000000000001';
    const actorId = 'w03raceactor00000000000000000001';
    const phone = '+15559990001';

    // بذرة الجلسة: حيّ canonical مجهَّز للطيار، وجاره PILOT غير مجمد
    // بمطابقة w02_user_pilot_contract وسلالة الجيل الصفري.
    await owned.prisma.neighborhood.upsert({
      where: {
        city_slug: {
          city: 'W03 race synthetic city',
          slug: 'w03-race-synthetic',
        },
      },
      create: {
        id: neighborhoodId,
        city: 'W03 race synthetic city',
        name: 'W03 race synthetic neighborhood',
        slug: 'w03-race-synthetic',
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
          'RacePass!123',
          await bcrypt.genSalt(10),
        ),
        name: 'Race User',
        city: 'W03 race synthetic city',
        neighborhood: 'W03 race synthetic neighborhood',
        userType: 'committee',
        isVerified: false,
        trustPoints: 0,
        helpsGiven: 0,
        recordContract: 'PILOT',
        legacyFrozen: false,
        normalizedPhone: phone,
        neighborhoodId,
        role: 'user',
        accountStatus: 'ACTIVE',
        admission: 'UNADMITTED',
        authVersion: 1,
        identityVersion: 1,
        phoneVersion: 1,
      },
    });

    // تسجيل الدخول بنقل الويب: كوكيز HttpOnly ومرساة CSRF مقروءة.
    const logged = await http
      .post('/api/auth/login')
      .set('X-Client-Class', 'web')
      .set('Origin', 'http://localhost:5173')
      .send({ phone, password: 'RacePass!123' });
    expect(logged.status).toBe(201);
    expect(typeof (logged.body as { sessionId?: unknown }).sessionId).toBe(
      'string',
    );

    const loginCookies = (
      Array.isArray(logged.headers['set-cookie'])
        ? logged.headers['set-cookie']
        : [logged.headers['set-cookie']]
    ).map((cookie) => String(cookie).split(';')[0]);

    const refreshCookie = loginCookies.find((pair) =>
      pair.startsWith('refresh_token='),
    );
    expect(typeof refreshCookie).toBe('string');
    const refreshToken = decodeURIComponent(
      (refreshCookie as string).split('=')[1],
    );

    const csrfCookie = loginCookies.find((pair) =>
      pair.startsWith('csrf_token='),
    );
    expect(typeof csrfCookie).toBe('string');
    const csrfValue = decodeURIComponent((csrfCookie as string).split('=')[1]);

    // الحاجز: الطلبان يزنان الوصول معاً؛ مرور الاثنين يرفع الحاجز مرة واحدة.
    let armed = 0;
    let releaseBarrier!: () => void;
    const barrier = new Promise<void>((resolve) => {
      releaseBarrier = resolve;
    });
    const arm = () => {
      armed += 1;
      if (armed === 2) releaseBarrier();
      return barrier;
    };

    const fire = () =>
      arm().then(() =>
        http
          .post('/api/auth/refresh')
          .set('Origin', 'http://localhost:5173')
          .set(
            'Cookie',
            `refresh_token=${refreshToken}; csrf_token=${csrfValue}`,
          )
          .set('X-CSRF-Token', csrfValue)
          .send({}),
      );

    const [first, second] = await Promise.all([fire(), fire()]);

    const statuses = [first.status, second.status];
    // دوران واحد ينجح (201) والآخر يُرفض كإعادة استخدام (401) — لا
    // ثالث، وبلا تحيُّز لترتيب الطلبات اللحظي.
    expect(statuses.filter((status) => status === 201)).toHaveLength(1);
    expect(statuses.filter((status) => status === 401)).toHaveLength(1);
    expect(statuses.every((status) => status === 201 || status === 401)).toBe(
      true,
    );

    const sessionId = (logged.body as { sessionId: string }).sessionId;
    const session = await owned.prisma.authSession.findUnique({
      where: { id: sessionId },
    });
    expect(session?.revokedAt).not.toBeNull();
    expect(session?.revocationReason ?? '').toMatch(/^W03_REFRESH_/);

    const credentials = await owned.prisma.refreshCredential.findMany({
      where: { sessionId },
    });
    expect(credentials.length).toBeGreaterThan(0);
    for (const credential of credentials) {
      expect(credential.revokedAt).not.toBeNull();
    }

    // الشفرة الأصلية نفسها: ميتة بلا عائلة تُبعث.
    const third = await http
      .post('/api/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', `refresh_token=${refreshToken}; csrf_token=${csrfValue}`)
      .set('X-CSRF-Token', csrfValue)
      .send({});
    expect(third.status).toBe(401);
  });
});
