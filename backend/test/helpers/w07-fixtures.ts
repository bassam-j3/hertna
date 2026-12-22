import { createHash, randomInt, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import * as bcrypt from 'bcryptjs';
import type { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { fixtureLogin } from './fixture-login';
import { MutableUtcClock } from './test-adapters';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface W07Actor {
  id: string;
  phone: string;
  password: string;
  token?: string;
  role: string;
  neighborhoodId: string;
}

export interface W07Fixture {
  neighborhoodId: string;
  foreignNeighborhoodId: string;
  clock: MutableUtcClock;
  t0: Date;
  at(days: number, hours?: number, minutes?: number): Date;
  authorizer: W07Actor;
  requester: W07Actor;
  helper: W07Actor;
  outsider: W07Actor;
  superAdmin: W07Actor;
  cleaner: W07Actor;
  homeCommittee: W07Actor;
  appealReviewer: W07Actor;
  evidenceReviewer: W07Actor;
  supervisor: W07Actor;
  foreignAuthorizer: W07Actor;
  foreignCommittee: W07Actor;
  createPost(ownerId: string, title?: string): Promise<string>;
  createSwap(postId: string): Promise<string>;
  proposeTerms(swapId: string, body: Record<string, unknown>): Promise<void>;
  acceptTerms(swapId: string, expectedVersion?: number): Promise<void>;
  openCase(swapId: string): Promise<string>;
  login(actor: W07Actor): Promise<string>;
  bearer(actor: W07Actor): Promise<string>;
  http(): ReturnType<typeof request>;
  sha256(value: string | Buffer): string;
  createStoredObject(input: {
    createdById: string;
    variant: 'ORIGINAL' | 'REDACTED' | 'DERIVED';
    originalId?: string | null;
    body: string;
    bucket?: string;
    key?: string;
  }): Promise<{ id: string; key: string; bucket: string }>;
}

function sha256(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}

async function makeAdmittedActor(
  prisma: PrismaClient,
  neighborhoodId: string,
  label: string,
  role: 'user' | 'committee' | 'super_admin',
  authorizerId: string,
  userType: string,
  instant: Date,
): Promise<W07Actor> {
  const password = `W07-${label}-${randomUUID()}`;
  const phone = `+1555${randomInt(0, 1_000_000_000)
    .toString()
    .padStart(9, '0')}`;
  const now = instant.getTime();
  const authorizedAt = new Date(now - 240_000);
  const createdAt = new Date(now - 180_000);
  const deliveredAt = new Date(now - 120_000);
  const verifiedAt = new Date(now - 60_000);
  const setupAuthorizedAt = new Date(now - 45_000);
  const setupCreatedAt = new Date(now - 30_000);
  const consumedAt = new Date(now);
  const userId = randomUUID();
  await prisma.user.create({
    data: {
      id: userId,
      name: `W07 admitted ${label}`,
      phone,
      passwordHash: await bcrypt.hash(password, 10),
      email: `w07-admitted-${label}-${randomUUID()}@example.invalid`,
      neighborhood: 'W07 synthetic neighborhood',
      city: 'W07 synthetic city',
      userType,
      status: 'active',
      isVerified: true,
      trustPoints: 0,
      helpsGiven: 0,
      neighborhoodId,
      normalizedPhone: phone,
      recordContract: 'PILOT',
      role,
      accountStatus: 'ACTIVE',
      admission: 'UNADMITTED',
      authVersion: 1,
      identityVersion: 1,
      phoneVersion: 1,
    },
  });
  const invitation = await prisma.invitation.create({
    data: {
      secretHash:
        randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, ''),
      purpose: 'ADMISSION',
      normalizedPhone: phone,
      neighborhoodId,
      authorizedById: authorizerId,
      authorizedAt,
      createdAt,
      expiresAt: new Date(now + 3_600_000),
      consumedAt,
      consumedById: userId,
    },
  });
  const challenge = await prisma.phoneChallenge.create({
    data: {
      secretHash:
        randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, ''),
      purpose: 'ADMISSION',
      normalizedPhone: phone,
      neighborhoodId,
      invitationId: invitation.id,
      authorizedById: authorizerId,
      authorizedAt,
      createdAt,
      deliveryReference: 'w07-admission-delivery',
      deliveredAt,
      outcome: 'VERIFIED',
      verifiedAt,
      verifiedById: authorizerId,
      verificationReference: 'w07-admission-proof',
      expiresAt: new Date(now + 300_000),
      consumedAt,
    },
  });
  await prisma.credentialSetup.create({
    data: {
      secretHash:
        randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, ''),
      purpose: 'ADMISSION',
      normalizedPhone: phone,
      neighborhoodId,
      invitationId: invitation.id,
      phoneChallengeId: challenge.id,
      verificationReference: 'w07-admission-proof',
      authorizedById: authorizerId,
      authorizedAt: setupAuthorizedAt,
      createdAt: setupCreatedAt,
      expiresAt: new Date(now + 600_000),
      consumedAt,
      consumedById: userId,
    },
  });
  await prisma.user.update({
    where: { id: userId },
    data: {
      admission: 'ADMITTED',
      admissionInvitationId: invitation.id,
      phoneVerifiedAt: verifiedAt,
      admittedAt: consumedAt,
    },
  });
  return { id: userId, phone, password, role, neighborhoodId };
}

export async function makeW07Fixture(
  prisma: PrismaClient,
  server: Server,
  clock: MutableUtcClock,
  storage?: { objects: Map<string, Buffer> },
): Promise<W07Fixture> {
  const neighborhood = await prisma.neighborhood.create({
    data: {
      city: 'W07 synthetic city',
      name: 'W07 synthetic neighborhood',
      slug: `w07-${randomUUID()}`,
      pilotEnabled: true,
      centroidLat: 11.1,
      centroidLng: -21.9,
    },
  });
  const foreignNeighborhood = await prisma.neighborhood.create({
    data: {
      city: 'W07 foreign city',
      name: 'W07 foreign neighborhood',
      slug: `w07-foreign-${randomUUID()}`,
      pilotEnabled: true,
      centroidLat: 12.2,
      centroidLng: -22.9,
    },
  });

  const { makePilotAuthorizer } = await import('./w06-fixtures');
  const authorizerRaw = await makePilotAuthorizer(prisma, neighborhood.id);
  const authorizer: W07Actor = {
    id: authorizerRaw.id,
    phone: authorizerRaw.phone,
    password: authorizerRaw.password,
    role: 'super_admin',
    neighborhoodId: neighborhood.id,
  };

  const foreignAuthorizerRaw = await makePilotAuthorizer(
    prisma,
    foreignNeighborhood.id,
  );
  const foreignAuthorizer: W07Actor = {
    id: foreignAuthorizerRaw.id,
    phone: foreignAuthorizerRaw.phone,
    password: foreignAuthorizerRaw.password,
    role: 'super_admin',
    neighborhoodId: foreignNeighborhood.id,
  };

  const superAdmin = await makeAdmittedActor(
    prisma,
    neighborhood.id,
    'super',
    'super_admin',
    authorizer.id,
    'super_admin',
    clock.now(),
  );
  const requester = await makeAdmittedActor(
    prisma,
    neighborhood.id,
    'requester',
    'user',
    superAdmin.id,
    'user',
    clock.now(),
  );
  const helper = await makeAdmittedActor(
    prisma,
    neighborhood.id,
    'helper',
    'user',
    superAdmin.id,
    'user',
    clock.now(),
  );
  const outsider = await makeAdmittedActor(
    prisma,
    neighborhood.id,
    'outsider',
    'user',
    superAdmin.id,
    'user',
    clock.now(),
  );
  const cleaner = await makeAdmittedActor(
    prisma,
    neighborhood.id,
    'cleaner',
    'super_admin',
    superAdmin.id,
    'super_admin',
    clock.now(),
  );
  const homeCommittee = await makeAdmittedActor(
    prisma,
    neighborhood.id,
    'home-committee',
    'committee',
    superAdmin.id,
    'committee',
    clock.now(),
  );
  const appealReviewer = await makeAdmittedActor(
    prisma,
    neighborhood.id,
    'appeal-reviewer',
    'super_admin',
    superAdmin.id,
    'super_admin',
    clock.now(),
  );
  const evidenceReviewer = await makeAdmittedActor(
    prisma,
    neighborhood.id,
    'evidence-reviewer',
    'committee',
    superAdmin.id,
    'committee',
    clock.now(),
  );
  const supervisor = await makeAdmittedActor(
    prisma,
    neighborhood.id,
    'supervisor',
    'committee',
    superAdmin.id,
    'committee',
    clock.now(),
  );
  const foreignCommittee = await makeAdmittedActor(
    prisma,
    foreignNeighborhood.id,
    'foreign-committee',
    'committee',
    foreignAuthorizer.id,
    'committee',
    clock.now(),
  );

  // committee grants
  for (const actor of [homeCommittee, evidenceReviewer, supervisor]) {
    await prisma.committeeAssignment.create({
      data: {
        userId: actor.id,
        neighborhoodId: neighborhood.id,
        grantedById: superAdmin.id,
        grantedAt: clock.now(),
        grantPurpose: 'W07_TEST',
      },
    });
  }
  await prisma.committeeAssignment.create({
    data: {
      userId: foreignCommittee.id,
      neighborhoodId: foreignNeighborhood.id,
      grantedById: superAdmin.id,
      grantedAt: clock.now(),
      grantPurpose: 'W07_TEST',
    },
  });

  const t0 = clock.now();

  const createPost = async (ownerId: string, title?: string) => {
    const post = await prisma.post.create({
      data: {
        id: randomUUID(),
        title: title ?? `W07 synthetic request ${randomUUID()}`,
        description: 'Synthetic W07 request',
        category: 'W07_TEST',
        type: 'REQUEST',
        location: 'W07 synthetic location',
        userId: ownerId,
        recordContract: 'PILOT',
        neighborhoodId: neighborhood.id,
        availability: 'OPEN',
        version: 1,
        isAnonymous: false,
      },
    });
    return post.id;
  };

  const createSwap = async (postId: string) => {
    await loginInternal(server, helper);
    const res = await request(server)
      .post('/api/swaps')
      .set('Authorization', `Bearer ${helper.token}`)
      .send({ postId });
    if (res.status !== 201)
      throw new Error(
        `SWAP_CREATE_FAILED ${res.status} ${JSON.stringify(res.body)}`,
      );
    return (res.body as { id: string }).id;
  };

  const proposeTerms = async (
    swapId: string,
    body: Record<string, unknown>,
  ) => {
    await loginInternal(server, helper);
    const res = await request(server)
      .post(`/api/swaps/${swapId}/terms`)
      .set('Authorization', `Bearer ${helper.token}`)
      .send(body);
    if (res.status !== 201)
      throw new Error(
        `TERMS_PROPOSE_FAILED ${res.status} ${JSON.stringify(res.body)}`,
      );
  };

  const acceptTerms = async (swapId: string, expectedVersion = 1) => {
    await loginInternal(server, requester);
    const res = await request(server)
      .post(`/api/swaps/${swapId}/accept`)
      .set('Authorization', `Bearer ${requester.token}`)
      .send({ termsVersion: 1, expectedVersion });
    if (res.status !== 201)
      throw new Error(
        `ACCEPT_FAILED ${res.status} ${JSON.stringify(res.body)}`,
      );
  };

  const openCase = async (swapId: string) => {
    await loginInternal(server, requester);
    const res = await request(server)
      .post(`/api/swaps/${swapId}/disputes`)
      .set('Authorization', `Bearer ${requester.token}`)
      .send({ purpose: 'ADJUDICATION' });
    if (res.status !== 201)
      throw new Error(
        `OPEN_CASE_FAILED ${res.status} ${JSON.stringify(res.body)}`,
      );
    return (res.body as { id: string }).id;
  };

  const loginInternal = async (srv: Server, actor: W07Actor) => {
    if (actor.token) return actor.token;
    const response = await fixtureLogin(srv, {
      phone: actor.phone,
      password: actor.password,
    });
    const body = response.body as {
      token?: string;
      session?: { accessToken?: string };
    };
    let token: string | undefined;
    if (typeof body.token === 'string') token = body.token;
    else if (body.session?.accessToken) token = body.session.accessToken;
    if (!token)
      throw new Error(
        `W07_LOGIN_FAILED ${response.status} ${JSON.stringify(response.body)}`,
      );
    actor.token = token;
    return token;
  };

  const login = async (actor: W07Actor) => loginInternal(server, actor);

  const bearer = async (actor: W07Actor) => {
    await login(actor);
    return `Bearer ${actor.token as string}`;
  };

  const http = () => request(server);

  const createStoredObject = async (input: {
    createdById: string;
    variant: 'ORIGINAL' | 'REDACTED' | 'DERIVED';
    originalId?: string | null;
    body: string;
    bucket?: string;
    key?: string;
  }) => {
    const bucket = input.bucket ?? 'case-evidence';
    const key = input.key ?? `w07/${randomUUID()}.txt`;
    const buffer = Buffer.from(input.body);
    const row = await prisma.storedObject.create({
      data: {
        provider: 'LOCAL',
        bucket,
        key,
        visibility: 'PRIVATE',
        size: BigInt(buffer.length),
        mediaType: 'text/plain',
        checksum: sha256(buffer),
        variant: input.variant,
        originalId: input.originalId ?? null,
        createdById: input.createdById,
        purpose: 'CASE_EVIDENCE',
        durableWrittenAt: clock.now(),
      },
    });
    if (storage) {
      storage.objects.set(`${bucket}/${key}`, Buffer.from(buffer));
    }
    return { id: row.id, key, bucket };
  };

  return {
    neighborhoodId: neighborhood.id,
    foreignNeighborhoodId: foreignNeighborhood.id,
    clock,
    t0,
    at: (days: number, hours = 0, minutes = 0) =>
      new Date(
        t0.getTime() +
          days * DAY_MS +
          hours * 60 * 60 * 1000 +
          minutes * 60 * 1000,
      ),
    authorizer,
    requester,
    helper,
    outsider,
    superAdmin,
    cleaner,
    homeCommittee,
    appealReviewer,
    evidenceReviewer,
    supervisor,
    foreignAuthorizer,
    foreignCommittee,
    createPost,
    createSwap,
    proposeTerms,
    acceptTerms,
    openCase,
    login,
    bearer,
    http,
    sha256,
    createStoredObject,
  };
}
