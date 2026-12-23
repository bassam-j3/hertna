import { assertOwnedDatabase } from '../owned-db/guard.cjs';
import { installOwnedPools, closeOwnedPools } from '../owned-db/pools.cjs';
import {
  makePilotFixtures,
  resetPilotFixtures,
  browserFixtureInfo,
} from './pilot-fixtures';
import { makeAdmittedActor, makePilotAuthorizer } from './w06-fixtures';
import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';

/**
 * Real PILOT/ADMITTED browser actors. The shared W00 aliases stay schema-
 * default QUARANTINED (and are asserted to be rejected at the web login wall);
 * these are admitted through the same truthful invitation -> phone
 * challenge -> credential setup chain the W06/W14 e2e suites use, in their own
 * pilot-enabled neighborhood. No auth rule or trigger is bypassed.
 */
async function makeBrowserPilotActors(prisma: PrismaClient) {
  const neighborhood = await prisma.neighborhood.create({
    data: {
      city: 'W14 browser synthetic city',
      name: 'W14 browser synthetic neighborhood',
      slug: `w14-browser-${randomUUID()}`,
      pilotEnabled: true,
      centroidLat: 11.1,
      centroidLng: -21.9,
    },
  });
  const authorizer = await makePilotAuthorizer(prisma, neighborhood.id);
  const requester = await makeAdmittedActor(
    prisma,
    neighborhood.id,
    'browser-requester',
    authorizer.id,
  );
  const helper = await makeAdmittedActor(
    prisma,
    neighborhood.id,
    'browser-helper',
    authorizer.id,
  );
  const admin = await makeAdmittedActor(
    prisma,
    neighborhood.id,
    'browser-admin',
    authorizer.id,
    'super_admin',
  );
  const describe = (
    actor: { id: string; phone: string; password: string },
    label: string,
  ) => ({
    id: actor.id,
    name: `W06 admitted ${label}`,
    phone: actor.phone,
    password: actor.password,
  });
  return {
    neighborhoodId: neighborhood.id,
    neighborhoodName: neighborhood.name,
    requester: describe(requester, 'browser-requester'),
    helper: describe(helper, 'browser-helper'),
    admin: describe(admin, 'browser-admin'),
  };
}

export async function startOwnedServer() {
  assertOwnedDatabase();
  installOwnedPools();
  // W14: allow exactly the harness web origin, as production allows exactly
  // the deployed origin. The browser's real Origin header reaches the CSRF
  // guard unmodified (no proxy rewrite), including none on same-origin GETs.
  const webUrl = process.env.HARETNA_WEB_URL;
  if (webUrl && /^http:\/\/127\.0\.0\.1:\d+$/.test(webUrl)) {
    const configured = (process.env.CORS_ORIGINS ?? '')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);
    process.env.CORS_ORIGINS = [...new Set([...configured, webUrl])].join(',');
  }
  const { NestFactory } = await import('@nestjs/core');
  const { ValidationPipe, Logger } = await import('@nestjs/common');
  const { AppModule } = await import('../../src/app.module');
  const { PrismaService } = await import('../../src/prisma/prisma.service');
  const { AllExceptionsFilter } =
    await import('../../src/http-exception.filter');
  Logger.overrideLogger(false);
  const app = await NestFactory.create(AppModule, { logger: false });
  const prisma = app.get(PrismaService);
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    try {
      await app.close();
    } finally {
      try {
        await prisma.$disconnect();
      } finally {
        await closeOwnedPools();
      }
    }
  };
  try {
    // The browser runs the real AppModule, real local upload implementation,
    // validation, exception filter, Prisma and Passport. No test control route.
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    app.setGlobalPrefix('api');
    const origin = process.env.HARETNA_WEB_URL;
    if (!origin || !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) {
      throw new Error('W00_WEB_ORIGIN_REFUSED');
    }
    app.enableCors({ origin, credentials: true });
    await app.init();
    const fixtures = await makePilotFixtures();
    await resetPilotFixtures(prisma, fixtures);
    const pilot = await makeBrowserPilotActors(prisma);
    if (process.env.HARETNA_W00_FAIL_API_START === '1') {
      throw new Error('W00_INJECTED_API_STARTUP_FAILURE');
    }
    await app.listen(0, '127.0.0.1');
    const apiUrl = await app.getUrl();
    if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(apiUrl))
      throw new Error('W00_API_BINDING_FAILED');
    return {
      apiUrl: `${apiUrl}/api`,
      fixtures: { ...browserFixtureInfo(fixtures), pilot },
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
