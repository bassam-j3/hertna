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
 *
 *   PILOT_DEMO_SEED=enabled DEPLOYMENT_TIER=staging \
 *   DATABASE_URL=<neon direct or pooled url> npx ts-node seed.ts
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
const phone = () =>
  `+9639${randomInt(0, 100_000_000).toString().padStart(8, '0')}`;

async function main() {
  assertSeedAllowed(process.env);
  // The in-process app is a seeding client only: no scheduler, no throttle.
  process.env.SCHEDULER_ENABLED = 'false';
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

    // --- neighborhoods: one pilot-enabled, one NOT enabled (exclusion demo)
    const home = await prisma.neighborhood.create({
      data: {
        city: 'دمشق',
        name: 'حي الميدان (تجريبي)',
        slug: `midan-demo-${randomUUID().slice(0, 8)}`,
        pilotEnabled: true,
        centroidLat: 33.4975,
        centroidLng: 36.2985,
      },
    });
    await prisma.neighborhood.create({
      data: {
        city: 'دمشق',
        name: 'حي غير مفعّل في التجربة',
        slug: `disabled-demo-${randomUUID().slice(0, 8)}`,
        pilotEnabled: false,
        centroidLat: 33.52,
        centroidLng: 36.31,
      },
    });

    // --- accounts are created UNADMITTED, then admitted through the truthful
    // invitation -> phone challenge -> credential setup chain authorized by a
    // different Super Admin (W02 admission provenance triggers verify it).
    const createUser = async (key: string, name: string, role: Role) => {
      const actor: Actor = {
        key,
        id: randomUUID(),
        name,
        role,
        phone: phone(),
        password: password(),
      };
      await prisma.user.create({
        data: {
          id: actor.id,
          name,
          phone: actor.phone,
          normalizedPhone: actor.phone,
          passwordHash: await bcrypt.hash(actor.password, 12),
          city: home.city,
          neighborhood: home.name,
          neighborhoodId: home.id,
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
          neighborhoodId: home.id,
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
          neighborhoodId: home.id,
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
          neighborhoodId: home.id,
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
    const admit = async (key: string, name: string, role: Role) =>
      admitThrough(await createUser(key, name, role), sa1);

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
    const u1 = await admit('user1', 'أبو خالد', 'user');
    const u2 = await admit('user2', 'أم سامر', 'user');
    const u3 = await admit('user3', 'رنا', 'user');
    const actors = [sa1, sa2, committee, u1, u2, u3];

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

      const request = async (
        owner: Actor,
        title: string,
        description: string,
      ) =>
        String(
          (
            await call(owner, 'POST', '/posts', {
              title,
              description,
              category: 'tools',
              neighborhoodId: home.id,
            })
          ).id,
        );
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
        phase: 'handover' | 'fulfillment',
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

      // OPEN ordinary + OPEN anonymous
      await request(u1, 'سلم خشبي لمدة يومين', 'أحتاج سلماً لتركيب ستارة.');
      await call(u2, 'POST', '/posts', {
        isAnonymous: true,
        anonymousCategoryCode: 'FOOD',
        anonymousNeedCode: 'ITEM',
        anonymousQuantity: 2,
        neighborhoodId: home.id,
      });

      // MATCHED (accepted, before handover)
      await exchange(
        u1,
        u2,
        await request(u1, 'مثقب كهربائي', 'لتعليق رفوف.'),
        donation,
      );

      // ACTIVE loan (both handed over)
      const loanSwap = await exchange(
        u2,
        u3,
        await request(u2, 'كرسي متحرك مؤقت', 'لأسبوع بعد عملية.'),
        {
          assistanceKind: 'LOAN',
          returnRequired: true,
          dueAt: new Date(Date.now() + 7 * DAY).toISOString(),
          conditions: 'إعادة الكرسي نظيفاً خلال أسبوع',
        },
      );
      await both('handover', u2, u3, loanSwap);

      // COMPLETED + ratings
      const doneSwap = await exchange(
        u3,
        u1,
        await request(u3, 'مساعدة في نقل خزانة', 'الطابق الثالث بدون مصعد.'),
        {
          assistanceKind: 'SERVICE',
          returnRequired: false,
          conditions: 'يوم الجمعة صباحاً',
        },
      );
      await both('handover', u3, u1, doneSwap);
      await both('fulfillment', u3, u1, doneSwap);
      await call(u3, 'POST', '/ratings', { swapId: doneSwap, rating: 5 });
      await call(u1, 'POST', '/ratings', { swapId: doneSwap, rating: 5 });

      // CLOSED_UNFULFILLED (cancelled before handover; requester may reopen)
      const cancelSwap = await exchange(
        u1,
        u3,
        await request(u1, 'بطانيات للشتاء', 'لعائلة نازحة في الحي.'),
        donation,
      );
      await call(u3, 'POST', `/swaps/${cancelSwap}/cancel`, {
        expectedVersion: await version(u3, cancelSwap),
        reason: 'تغيّر الموعد',
      });

      // Dispute with a provisional decision and a party appeal
      const disputeSwap = await exchange(
        u2,
        u1,
        await request(u2, 'غسالة صغيرة مستعملة', 'بحالة جيدة.'),
        donation,
      );
      const caseId = String(
        (
          await call(u2, 'POST', `/swaps/${disputeSwap}/disputes`, {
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
      for (const party of [u2, u1]) {
        await call(committee, 'POST', `/admin/disputes/${caseId}/notices`, {
          decisionId,
          partyId: party.id,
          transport: 'APP',
          verificationReference: `w14-demo-notice-${party.key}`,
        });
      }
      await call(u2, 'POST', `/disputes/${caseId}/appeal`, {
        reason: 'أطلب مراجعة مستقلة للقرار.',
        statementReference: 'appeal',
      });

      // Initiatives: one approved by an independent reviewer, one pending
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
      const approved = await call(
        committee,
        'POST',
        '/initiatives',
        initiative('حملة تنظيف الحي'),
      );
      await call(sa2, 'POST', `/initiatives/${String(approved.id)}/approve`, {
        materialRevision: 1,
        expectedVersion: 1,
      });
      await call(
        committee,
        'POST',
        '/initiatives',
        initiative('ورشة إسعافات أولية'),
      );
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
