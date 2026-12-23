/**
 * W14 Arabic demo seed for the QA/defense STAGING environment.
 *
 * Runs ONLY manually from an operator laptop (never from Render build/start)
 * and refuses unless ALL hold:
 *   1. PILOT_DEMO_SEED=enabled
 *   2. DEPLOYMENT_TIER=staging
 *   3. the database has zero PILOT users
 * and NODE_ENV is not "production" (the seed process itself never runs as the
 * production server).
 *
 * Users are admitted through the real invitation -> phone challenge ->
 * credential setup chain (the W02 admission triggers verify it). Everything
 * else is created through the PUBLIC HTTP API of an in-process app instance,
 * with mobile sessions, so every business rule and trigger applies.
 * Passwords are random and printed ONCE; nothing is written to disk.
 * Committed outbox events are delivered inside the seed after every step.
 *
 *   PILOT_DEMO_SEED=enabled DEPLOYMENT_TIER=staging \
 *   DATABASE_URL=<neon direct url> npx ts-node seed.ts
 * Re-seeding a used database: docs/PILOT_RUNBOOK.md §2.3 (staging reseed).
 *
 * What QA should expect. Passwords are random and printed once at the end.
 * Phones are random and printed at the end: QA and staff accounts use
 * +96393XXXXXXX; the two lifecycle-demo accounts use +96399XXXXXXX.
 *
 * Neighborhoods (pilot-enabled; coarse neighborhood centroids, ~1 km precision)
 *   الميدان          دمشق  33.4975, 36.2985
 *   المزة            دمشق  33.5030, 36.2550
 *   الشعلان          دمشق  33.5165, 36.2880
 *   المالكي          دمشق  33.5225, 36.2790
 *   الحاضر - حماة    حماة  35.1385, 36.7530
 *   القصور - حماة    حماة  35.1460, 36.7590
 *   النصر - حماة     حماة  35.1230, 36.7350
 *   حي غير مفعّل في التجربة  DISABLED (exclusion demo; nothing listed)
 * Distance bands: same neighborhood -> نفس الحي; another neighborhood in the
 * same city (< 10 km) -> قريب; Damascus <-> Hama (~180 km) -> بعيد.
 *
 * Accounts (all ADMITTED through invitation -> phone challenge -> setup)
 *   super_admin  مدير النظام الأول      الميدان  (suggested RETENTION_ACTOR_ID)
 *   super_admin  مديرة النظام الثانية   الميدان  (approves initiatives, appeals)
 *   committee    عضو لجنة الحي         الميدان  (assigned to الميدان)
 *   user         أبو خالد              الميدان       QA
 *   user         أم سامر               الميدان       QA
 *   user         سامي                  المزة         QA
 *   user         ليلى                  الشعلان       QA
 *   user         رنا                   الحاضر - حماة  QA
 *   user         نور                   القصور - حماة  QA
 *   user         تجريبي — وليد         الميدان       lifecycle demo only
 *   user         تجريبي — هالة         الميدان       lifecycle demo only
 *
 * QA accounts start clean: ZERO exchanges, disputes, ratings and
 * notifications; every request they own is OPEN. Every exchange a tester sees
 * is one they created.
 *
 * OPEN requests (12; newest first in the feed)
 *   نور       بطانيات للشتاء                 ملابس            النصر - حماة
 *   نور       حليب أطفال       (anonymous)   طعام             القصور - حماة
 *   رنا       طاولة دراسة صغيرة              أثاث             الحاضر - حماة
 *   رنا       معطف شتوي لطفل   (urgent)      ملابس            الحاضر - حماة
 *   ليلى      نقل كرسي لوالدتي               نقل              المالكي
 *   ليلى      جهاز قياس ضغط لأسبوع (urgent)  طبي              الشعلان
 *   سامي      توصيل أغراض من السوق           نقل              المزة
 *   سامي      مكواة ملابس ليوم واحد          مستلزمات منزلية  المزة
 *   أم سامر   رف كتب صغير                    أثاث             الميدان
 *   أم سامر   anonymous FOOD/ITEM x2         طعام (FOOD)      الميدان
 *   أبو خالد  مثقب كهربائي لتعليق رفوف        أدوات            الميدان
 *   أبو خالد  سلم خشبي لمدة يومين            أدوات            الميدان
 * The Home feed (GET /posts) shows each user every OPEN request EXCEPT their
 * own: أبو خالد sees 10 (أم سامر's 2 as نفس الحي, Damascus 4 as قريب, Hama 4
 * as بعيد); رنا sees 10 (نور's 2 as قريب, the 8 Damascus ones as بعيد). Own
 * requests are under GET /posts?scope=mine ("طلباتي").
 *
 * Lifecycle demo (defense walkthrough of ratings and disputes), ONLY between
 * the two "تجريبي —" accounts; never in any Home feed:
 *   مساعدة في نقل خزانة (وليد requests, هالة helps)  FULFILLED; COMPLETED, rated 5/5 both ways
 *   غسالة صغيرة مستعملة (هالة requests, وليد helps)  MATCHED; dispute: committee
 *                         decision RESUME + notices, appeal by هالة (super admin queue)
 * Initiatives (no notifications): حملة تنظيف الحي and ورشة إسعافات أولية
 * (approved by SA2, so residents see both on web and mobile), and
 * معرض تبادل الكتب (pending: staff only, for the approval demo).
 */
import 'dotenv/config';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

type Role = 'super_admin' | 'committee' | 'user';
interface Actor {
  key: string;
  id: string;
  hood: { id: string; city: string; name: string };
  name: string;
  role: Role;
  phone: string;
  password: string;
  token?: string;
}

function refuse(code: string): never {
  throw new Error(code);
}

export function assertSeedAllowed(env: NodeJS.ProcessEnv): void {
  if (env.NODE_ENV === 'production') refuse('DEMO_SEED_REFUSED_IN_PRODUCTION');
  if (env.PILOT_DEMO_SEED !== 'enabled') refuse('DEMO_SEED_NOT_ENABLED');
  if (env.DEPLOYMENT_TIER !== 'staging') refuse('DEMO_SEED_REQUIRES_STAGING');
  if (!env.DATABASE_URL) refuse('DATABASE_URL_REQUIRED');
}

const DAY = 24 * 60 * 60 * 1000;
const secret = () => randomBytes(32).toString('hex');
const password = () => `Hrt-${randomBytes(9).toString('base64url')}`;
// QA and staff accounts: +96393XXXXXXX; lifecycle-demo accounts: +96399XXXXXXX.
const phone = (range: '93' | '99' = '93') =>
  `+963${range}${randomInt(0, 10_000_000).toString().padStart(7, '0')}`;

async function main() {
  assertSeedAllowed(process.env);
  // The in-process app is a seeding client only: no scheduler, no throttle.
  process.env.SCHEDULER_ENABLED = 'false';
  // Delivery is driven explicitly after each step (below), not by the kick.
  process.env.OUTBOX_KICK_ENABLED = 'false';
  process.env.THROTTLE_ENABLED = 'false';
  process.env.JWT_SECRET ||= secret();
  delete process.env.WEB_DIST_DIR;

  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  try {
    const pilotUsers = await prisma.user.count({
      where: { recordContract: 'PILOT' },
    });
    if (pilotUsers > 0) refuse('DEMO_SEED_REQUIRES_EMPTY_PILOT_USERS');

    // --- neighborhoods: seven pilot-enabled across Damascus and Hama (so the
    // dropdown, the map and all three distance bands have something to show),
    // one NOT enabled (exclusion demo). Centroids are coarse neighborhood
    // estimates (~1 km), never personal coordinates.
    const hood = (
      city: string,
      name: string,
      slug: string,
      lat: number,
      lng: number,
      pilotEnabled = true,
    ) =>
      prisma.neighborhood.create({
        data: {
          city,
          name,
          slug: `${slug}-demo-${randomUUID().slice(0, 8)}`,
          pilotEnabled,
          centroidLat: lat,
          centroidLng: lng,
        },
      });
    const home = await hood('دمشق', 'الميدان', 'midan', 33.4975, 36.2985);
    const mazzeh = await hood('دمشق', 'المزة', 'mazzeh', 33.503, 36.255);
    const shaalan = await hood('دمشق', 'الشعلان', 'shaalan', 33.5165, 36.288);
    const malki = await hood('دمشق', 'المالكي', 'malki', 33.5225, 36.279);
    const hader = await hood(
      'حماة',
      'الحاضر - حماة',
      'hama-hader',
      35.1385,
      36.753,
    );
    const qusour = await hood(
      'حماة',
      'القصور - حماة',
      'hama-qusour',
      35.146,
      36.759,
    );
    const nasr = await hood(
      'حماة',
      'النصر - حماة',
      'hama-nasr',
      35.123,
      36.735,
    );
    await hood(
      'دمشق',
      'حي غير مفعّل في التجربة',
      'disabled',
      33.52,
      36.31,
      false,
    );
    const enabledHoods = [home, mazzeh, shaalan, malki, hader, qusour, nasr];

    // --- accounts are created UNADMITTED, then admitted through the truthful
    // invitation -> phone challenge -> credential setup chain authorized by a
    // different Super Admin (W02 admission provenance triggers verify it).
    const createUser = async (
      key: string,
      name: string,
      role: Role,
      hood: Actor['hood'] = home,
      phoneRange: '93' | '99' = '93',
    ) => {
      const actor: Actor = {
        key,
        id: randomUUID(),
        hood,
        name,
        role,
        phone: phone(phoneRange),
        password: password(),
      };
      await prisma.user.create({
        data: {
          id: actor.id,
          name,
          phone: actor.phone,
          normalizedPhone: actor.phone,
          passwordHash: await bcrypt.hash(actor.password, 12),
          city: hood.city,
          neighborhood: hood.name,
          neighborhoodId: hood.id,
          role,
          userType: role,
          status: 'active',
          accountStatus: 'ACTIVE',
          admission: 'UNADMITTED',
          recordContract: 'PILOT',
          authVersion: 1,
          identityVersion: 1,
          phoneVersion: 1,
        },
      });
      return actor;
    };

    const admitThrough = async (actor: Actor, authorizer: Actor) => {
      const t = Date.now();
      const invitation = await prisma.invitation.create({
        data: {
          secretHash: secret(),
          purpose: 'ADMISSION',
          normalizedPhone: actor.phone,
          neighborhoodId: actor.hood.id,
          authorizedById: authorizer.id,
          authorizedAt: new Date(t - 240_000),
          createdAt: new Date(t - 180_000),
          expiresAt: new Date(t + 3_600_000),
          consumedAt: new Date(t),
          consumedById: actor.id,
        },
      });
      const challenge = await prisma.phoneChallenge.create({
        data: {
          secretHash: secret(),
          purpose: 'ADMISSION',
          normalizedPhone: actor.phone,
          neighborhoodId: actor.hood.id,
          invitationId: invitation.id,
          authorizedById: authorizer.id,
          authorizedAt: new Date(t - 240_000),
          createdAt: new Date(t - 180_000),
          deliveryReference: 'w14-demo-seed-delivery',
          deliveredAt: new Date(t - 120_000),
          outcome: 'VERIFIED',
          verifiedAt: new Date(t - 60_000),
          verifiedById: authorizer.id,
          verificationReference: 'w14-demo-seed-proof',
          expiresAt: new Date(t + 300_000),
          consumedAt: new Date(t),
        },
      });
      await prisma.credentialSetup.create({
        data: {
          secretHash: secret(),
          purpose: 'ADMISSION',
          normalizedPhone: actor.phone,
          neighborhoodId: actor.hood.id,
          invitationId: invitation.id,
          phoneChallengeId: challenge.id,
          verificationReference: 'w14-demo-seed-proof',
          authorizedById: authorizer.id,
          authorizedAt: new Date(t - 45_000),
          createdAt: new Date(t - 30_000),
          expiresAt: new Date(t + 600_000),
          consumedAt: new Date(t),
          consumedById: actor.id,
        },
      });
      await prisma.user.update({
        where: { id: actor.id },
        data: {
          admission: 'ADMITTED',
          admissionInvitationId: invitation.id,
          phoneVerifiedAt: new Date(t - 60_000),
          admittedAt: new Date(t),
        },
      });
      return actor;
    };

    // Bootstrap: SA1 (unadmitted authorizer) admits SA2, then SA2 admits SA1.
    const sa1 = await createUser('sa1', 'مدير النظام الأول', 'super_admin');
    const sa2 = await admitThrough(
      await createUser('sa2', 'مديرة النظام الثانية', 'super_admin'),
      sa1,
    );
    await admitThrough(sa1, sa2);
    const admit = async (
      key: string,
      name: string,
      role: Role,
      hood: Actor['hood'] = home,
      phoneRange: '93' | '99' = '93',
    ) => admitThrough(await createUser(key, name, role, hood, phoneRange), sa1);

    const committee = await admit('committee', 'عضو لجنة الحي', 'committee');
    await prisma.committeeAssignment.create({
      data: {
        userId: committee.id,
        neighborhoodId: home.id,
        grantedById: sa1.id,
        grantedAt: new Date(),
        grantPurpose: 'W14_DEMO_SEED',
      },
    });
    // QA accounts: clean, OPEN requests only, homes across both cities.
    const abuKhaled = await admit('user1', 'أبو خالد', 'user', home);
    const umSamer = await admit('user2', 'أم سامر', 'user', home);
    const sami = await admit('user3', 'سامي', 'user', mazzeh);
    const layla = await admit('user4', 'ليلى', 'user', shaalan);
    const rana = await admit('user5', 'رنا', 'user', hader);
    const nour = await admit('user6', 'نور', 'user', qusour);
    const qaUsers = [abuKhaled, umSamer, sami, layla, rana, nour];
    // Lifecycle-demo accounts (ratings and dispute walkthrough) — kept apart
    // from QA accounts so testers never meet exchanges they did not create.
    const demoA = await admit('demoA', 'تجريبي — وليد', 'user', home, '99');
    const demoB = await admit('demoB', 'تجريبي — هالة', 'user', home, '99');
    const actors = [sa1, sa2, committee, ...qaUsers, demoA, demoB];

    // --- drive the real public API in-process
    // Loaded only after the guards and env overrides above (CommonJS require
    // keeps ts-node from resolving these as ESM specifiers).
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { NestFactory } =
      require('@nestjs/core') as typeof import('@nestjs/core');
    const { ValidationPipe } =
      require('@nestjs/common') as typeof import('@nestjs/common');
    const { AppModule } =
      require('./src/app.module') as typeof import('./src/app.module');
    const { AllExceptionsFilter } =
      require('./src/http-exception.filter') as typeof import('./src/http-exception.filter');
    const { applyHttpHardening } =
      require('./src/security/http-hardening') as typeof import('./src/security/http-hardening');
    const { JobsService } =
      require('./src/jobs/jobs.service') as typeof import('./src/jobs/jobs.service');
    /* eslint-enable @typescript-eslint/no-require-imports */
    const app = await NestFactory.create<
      import('@nestjs/platform-express').NestExpressApplication
    >(AppModule, { bodyParser: false, logger: false });
    applyHttpHardening(app);
    app.useGlobalFilters(new AllExceptionsFilter());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    app.setGlobalPrefix('api');
    await app.listen(0, '127.0.0.1');
    const base = `${await app.getUrl()}/api`.replace('[::1]', '127.0.0.1');
    const jobs = app.get(JobsService);

    const call = async (
      actor: Actor | null,
      method: string,
      path: string,
      body?: unknown,
    ): Promise<Record<string, unknown>> => {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: {
          'content-type': 'application/json',
          'x-client-class': 'mobile',
          ...(actor?.token ? { authorization: `Bearer ${actor.token}` } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await response.text();
      if (!response.ok) {
        throw new Error(
          `SEED_STEP_FAILED ${method} ${path} ${response.status} ${text}`,
        );
      }
      // Deliver this step's committed events now, as the server's outbox job
      // would, before a later step bumps the exchange version and makes them
      // stale (stale events are invalidated, not delivered).
      if (method !== 'GET' && (await jobs.runJob('outbox')) !== 'ran') {
        throw new Error('SEED_OUTBOX_DELIVERY_FAILED');
      }
      return text ? (JSON.parse(text) as Record<string, unknown>) : {};
    };

    try {
      for (const actor of actors) {
        const login = await call(null, 'POST', '/auth/login', {
          phone: actor.phone,
          password: actor.password,
        });
        actor.token = String(login.token);
      }

      // Categories are the Arabic labels the mobile app stores (NeedCategory)
      // and both clients' filter chips recognise.
      const CATEGORY = {
        tools: 'أدوات',
        furniture: 'أثاث',
        clothing: 'ملابس',
        medical: 'طبي',
        household: 'مستلزمات منزلية',
        transport: 'نقل',
      } as const;
      const request = async (
        owner: Actor,
        title: string,
        description: string,
        category: (typeof CATEGORY)[keyof typeof CATEGORY],
        options: { urgent?: boolean; hood?: Actor['hood'] } = {},
      ) =>
        String(
          (
            await call(owner, 'POST', '/posts', {
              title,
              description,
              category,
              urgent: options.urgent ?? false,
              neighborhoodId: (options.hood ?? owner.hood).id,
            })
          ).id,
        );
      const anonymousFood = (owner: Actor, quantity: number) =>
        call(owner, 'POST', '/posts', {
          isAnonymous: true,
          anonymousCategoryCode: 'FOOD',
          anonymousNeedCode: 'ITEM',
          anonymousQuantity: quantity,
          neighborhoodId: owner.hood.id,
        });
      const version = async (actor: Actor, swapId: string) =>
        Number((await call(actor, 'GET', `/swaps/${swapId}`)).version);
      const exchange = async (
        requester: Actor,
        helper: Actor,
        postId: string,
        terms: Record<string, unknown>,
      ) => {
        const swapId = String(
          (await call(helper, 'POST', '/swaps', { postId })).id,
        );
        await call(helper, 'POST', `/swaps/${swapId}/terms`, terms);
        await call(requester, 'POST', `/swaps/${swapId}/accept`, {
          termsVersion: 1,
          expectedVersion: await version(requester, swapId),
        });
        return swapId;
      };
      const both = async (
        phase: 'handover',
        requester: Actor,
        helper: Actor,
        swapId: string,
      ) => {
        for (const actor of [helper, requester]) {
          await call(actor, 'POST', `/swaps/${swapId}/${phase}`, {
            termsVersion: 1,
            expectedVersion: await version(actor, swapId),
          });
        }
      };
      const donation = {
        assistanceKind: 'DONATION',
        returnRequired: false,
        conditions: 'تسليم عند باب البناء مساءً',
      };

      // --- OPEN requests: 12 across all seven neighborhoods and both cities, six
      // owners, six categories, two urgent, two anonymous. Created oldest
      // first, so the feed (newest first) starts with نور's requests.
      await request(
        abuKhaled,
        'سلم خشبي لمدة يومين',
        'أحتاج سلماً لتركيب ستارة في الصالون.',
        CATEGORY.tools,
      );
      await request(
        abuKhaled,
        'مثقب كهربائي لتعليق رفوف',
        'لساعة واحدة فقط، وأعيده في نفس اليوم.',
        CATEGORY.tools,
      );
      await anonymousFood(umSamer, 2);
      await request(
        umSamer,
        'رف كتب صغير',
        'لترتيب كتب المدرسة في غرفة الأولاد.',
        CATEGORY.furniture,
      );
      await request(
        sami,
        'مكواة ملابس ليوم واحد',
        'تعطلت المكواة قبل مناسبة عائلية.',
        CATEGORY.household,
      );
      await request(
        sami,
        'توصيل أغراض من السوق',
        'أكياس خضار من سوق الشيخ سعد إلى البيت.',
        CATEGORY.transport,
      );
      await request(
        layla,
        'جهاز قياس ضغط لأسبوع',
        'لمتابعة ضغط والدتي بعد زيارة الطبيب.',
        CATEGORY.medical,
        { urgent: true },
      );
      await request(
        layla,
        'نقل كرسي لوالدتي',
        'كرسي مريح من بيتي إلى بيت والدتي في المالكي، مسافة قصيرة.',
        CATEGORY.transport,
        { hood: malki },
      );
      await request(
        rana,
        'معطف شتوي لطفل',
        'مقاس ست سنوات، لطفل في الحي، البرد اشتد هذا الأسبوع.',
        CATEGORY.clothing,
        { urgent: true },
      );
      await request(
        rana,
        'طاولة دراسة صغيرة',
        'لطالبة في المرحلة الإعدادية، أي حالة مقبولة.',
        CATEGORY.furniture,
      );
      // The app's current anonymous form: free text, author withheld (A42).
      await call(nour, 'POST', '/posts', {
        isAnonymous: true,
        title: 'حليب أطفال',
        description: 'لرضيع عمره ستة أشهر، علبة واحدة تكفي.',
        category: 'طعام',
        neighborhoodId: nour.hood.id,
      });
      await request(
        nour,
        'بطانيات للشتاء',
        'لعائلة وصلت حديثاً إلى حي النصر القريب.',
        CATEGORY.clothing,
        { hood: nasr },
      );

      // --- Lifecycle demo, ONLY between the two "تجريبي —" accounts (never in
      // a Home feed, never touching a QA account): a completed, rated
      // exchange and a dispute with a decision and an appeal.
      const doneSwap = await exchange(
        demoA,
        demoB,
        await request(
          demoA,
          'مساعدة في نقل خزانة',
          'الطابق الثالث بدون مصعد.',
          CATEGORY.furniture,
        ),
        {
          assistanceKind: 'SERVICE',
          returnRequired: false,
          conditions: 'يوم الجمعة صباحاً',
        },
      );
      await both('handover', demoA, demoB, doneSwap);
      await call(demoA, 'POST', '/ratings', { swapId: doneSwap, rating: 5 });
      await call(demoB, 'POST', '/ratings', { swapId: doneSwap, rating: 5 });

      const disputeSwap = await exchange(
        demoB,
        demoA,
        await request(
          demoB,
          'غسالة صغيرة مستعملة',
          'بحالة جيدة.',
          CATEGORY.household,
        ),
        donation,
      );
      const caseId = String(
        (
          await call(demoB, 'POST', `/swaps/${disputeSwap}/disputes`, {
            purpose: 'ADJUDICATION',
          })
        ).id,
      );
      await call(sa1, 'POST', `/admin/disputes/${caseId}/assignments`, {
        userId: committee.id,
        purpose: 'ADJUDICATION',
        conflictCheckedById: sa1.id,
        conflictReference: 'w14-demo-conflict-check',
      });
      const decisionId = String(
        (
          await call(committee, 'POST', `/admin/disputes/${caseId}/decisions`, {
            reason: 'لم يثبت التسليم؛ يُستأنف التبادل بشروطه الحالية.',
            outcome: 'RESUME',
          })
        ).id,
      );
      for (const party of [demoB, demoA]) {
        await call(committee, 'POST', `/admin/disputes/${caseId}/notices`, {
          decisionId,
          partyId: party.id,
          transport: 'APP',
          verificationReference: `w14-demo-notice-${party.key}`,
        });
      }
      await call(demoB, 'POST', `/disputes/${caseId}/appeal`, {
        reason: 'أطلب مراجعة مستقلة للقرار.',
        statementReference: 'appeal',
      });

      // Initiatives: two approved by an independent reviewer, one pending
      const initiative = (title: string) => ({
        title,
        description: 'مبادرة مجتمعية تجريبية لعرض دورة الموافقة.',
        date: new Date(Date.now() + 7 * DAY).toISOString().slice(0, 10),
        time: '10:00',
        location: 'ساحة الحي',
        timeZone: 'Africa/Cairo',
        scheduledStartAt: new Date(Date.now() + 7 * DAY).toISOString(),
        scheduledEndAt: new Date(
          Date.now() + 7 * DAY + 3 * 60 * 60 * 1000,
        ).toISOString(),
        maxParticipants: 20,
        neighborhoodId: home.id,
        venuePublicationConsent: true,
      });
      const published = ['حملة تنظيف الحي', 'ورشة إسعافات أولية'];
      for (const title of published) {
        const created = await call(
          committee,
          'POST',
          '/initiatives',
          initiative(title),
        );
        await call(sa2, 'POST', `/initiatives/${String(created.id)}/approve`, {
          materialRevision: 1,
          expectedVersion: 1,
        });
      }
      await call(
        committee,
        'POST',
        '/initiatives',
        initiative('معرض تبادل الكتب'),
      );
      const residentInitiatives = (await call(
        abuKhaled,
        'GET',
        '/initiatives',
      )) as unknown as Array<{ title: string }>;
      if (
        residentInitiatives
          .map((row) => row.title)
          .sort()
          .join() !== [...published].sort().join()
      ) {
        refuse('DEMO_SEED_INITIATIVE_VISIBILITY');
      }

      // --- QA summary and self-checks: each QA account's Home feed is every
      // OPEN request except their own; QA accounts own no exchange,
      // dispute or notification; per-neighborhood request counts.
      interface FeedRow {
        id: string;
        title: string;
        category: string;
        availability: string | null;
        isAnonymous: boolean;
        urgent?: boolean;
        distanceBand: string;
        viewerIsOwner: boolean;
        user?: { name: string } | null;
        neighborhood: { name: string } | null;
      }
      const feedOf = async (actor: Actor) =>
        (await call(
          actor,
          'GET',
          `/posts?limit=50&originNeighborhoodId=${actor.hood.id}`,
        )) as unknown as FeedRow[];
      const qaIds = qaUsers.map((actor) => actor.id);
      const openPosts = await prisma.post.findMany({
        where: { availability: 'OPEN' },
        select: { id: true, userId: true, neighborhoodId: true },
      });
      if (openPosts.some((post) => !qaIds.includes(post.userId))) {
        throw new Error('SEED_OPEN_REQUEST_OUTSIDE_QA_ACCOUNTS');
      }
      const qaPosts = await prisma.post.count({
        where: { userId: { in: qaIds }, availability: { not: 'OPEN' } },
      });
      const qaSwaps = await prisma.swapItem.count({
        where: {
          OR: [{ lenderId: { in: qaIds } }, { borrowerId: { in: qaIds } }],
        },
      });
      const qaNotifications = await prisma.notification.count({
        where: { userId: { in: qaIds } },
      });
      if (qaPosts + qaSwaps + qaNotifications > 0) {
        throw new Error('SEED_QA_ACCOUNTS_NOT_CLEAN');
      }
      const BAND: Record<string, string> = {
        SAME_NEIGHBORHOOD: 'نفس الحي',
        NEARBY: 'قريب',
        FAR: 'بعيد',
        UNKNOWN: 'غير معروف',
      };
      for (const actor of qaUsers) {
        const feed = await feedOf(actor);
        const expected = openPosts
          .filter((post) => post.userId !== actor.id)
          .map((post) => post.id)
          .sort();
        const got = feed.map((row) => row.id).sort();
        if (
          got.join(',') !== expected.join(',') ||
          feed.some((row) => row.viewerIsOwner)
        ) {
          throw new Error(`SEED_FEED_MISMATCH ${actor.key}`);
        }
        if (actor !== abuKhaled && actor !== rana) continue;
        process.stdout.write(
          `\nHome feed of ${actor.name} (${actor.hood.name}), ${feed.length} requests:\n`,
        );
        for (const row of feed) {
          const owner = row.isAnonymous ? 'مجهول' : (row.user?.name ?? '-');
          process.stdout.write(
            `  ${BAND[row.distanceBand] ?? row.distanceBand}  ${row.category}  ${row.title}${row.urgent ? ' (عاجل)' : ''}  | ${owner} | ${row.neighborhood?.name ?? '-'}\n`,
          );
        }
      }
      process.stdout.write('\nOPEN requests per neighborhood:\n');
      for (const place of enabledHoods) {
        const count = openPosts.filter(
          (post) => post.neighborhoodId === place.id,
        ).length;
        process.stdout.write(`  ${place.name}: ${count}\n`);
      }
      process.stdout.write('\nUnread notifications:\n');
      for (const actor of actors) {
        const { count } = (await call(
          actor,
          'GET',
          '/notifications/unread-count',
        )) as unknown as { count: number };
        process.stdout.write(`  ${actor.name}: ${count}\n`);
      }
    } finally {
      await app.close();
    }

    process.stdout.write(
      '\nW14 DEMO SEED COMPLETE. Credentials are shown ONCE:\n',
    );
    for (const actor of actors) {
      process.stdout.write(
        `${actor.role.padEnd(12)} ${actor.name}  phone=${actor.phone}  password=${actor.password}  id=${actor.id}\n`,
      );
    }
    process.stdout.write(
      `\nRETENTION_ACTOR_ID suggestion (uninvolved Super Admin): ${sa1.id}\n`,
    );
  } finally {
    await prisma.$disconnect();
    await pool.end().catch(() => undefined);
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    // First and last non-empty lines: Prisma puts the cause (constraint or
    // trigger code) last; the middle may echo call arguments, so skip it.
    const lines = message
      .split('\n')
      .map((part) => part.trim())
      .filter(Boolean);
    const summary =
      lines.length > 1
        ? `${lines[0]} ... ${lines[lines.length - 1]}`
        : (lines[0] ?? (error instanceof Error ? error.name : 'SEED_FAILED'));
    process.stderr.write(`${summary.slice(0, 600)}\n`);
    process.exitCode = 1;
  });
}
