import { randomInt, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import * as bcrypt from 'bcryptjs';
import type { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { fixtureLogin } from './fixture-login';

export interface W06Actor {
  id: string;
  phone: string;
  password: string;
  token?: string;
}

export interface W06Fixture {
  neighborhoodId: string;
  requester: W06Actor;
  helper: W06Actor;
  outsider: W06Actor;
  postId: string;
  createPost(ownerId: string, title?: string): Promise<string>;
  login(actor: W06Actor): Promise<string>;
  http(): ReturnType<typeof request>;
}

async function makeActor(
  prisma: PrismaClient,
  neighborhoodId: string,
  label: string,
): Promise<W06Actor> {
  const password = `W06-${label}-${randomUUID()}`;
  const phone = `+1555${randomInt(0, 1_000_000_000)
    .toString()
    .padStart(9, '0')}`;
  const user = await prisma.user.create({
    data: {
      id: randomUUID(),
      name: `W06 synthetic ${label}`,
      phone,
      passwordHash: await bcrypt.hash(password, 10),
      email: `w06-${label}-${randomUUID()}@example.invalid`,
      neighborhood: 'W06 synthetic neighborhood',
      city: 'W06 synthetic city',
      userType: 'user',
      status: 'active',
      isVerified: false,
      trustPoints: 0,
      helpsGiven: 0,
      neighborhoodId,
      identityVersion: 1,
      phoneVersion: 1,
    },
  });
  return { id: user.id, phone, password };
}

/** A real PILOT super_admin required to authorize admission invitations. */
export async function makePilotAuthorizer(
  prisma: PrismaClient,
  neighborhoodId: string,
): Promise<W06Actor> {
  const password = `W06-authorizer-${randomUUID()}`;
  const phone = `+1555${randomInt(0, 1_000_000_000)
    .toString()
    .padStart(9, '0')}`;
  const user = await prisma.user.create({
    data: {
      id: randomUUID(),
      name: 'W06 pilot authorizer',
      phone,
      passwordHash: await bcrypt.hash(password, 10),
      email: `w06-authorizer-${randomUUID()}@example.invalid`,
      neighborhood: 'W06 synthetic neighborhood',
      city: 'W06 synthetic city',
      userType: 'user',
      status: 'active',
      isVerified: false,
      trustPoints: 0,
      helpsGiven: 0,
      neighborhoodId,
      normalizedPhone: phone,
      recordContract: 'PILOT',
      role: 'super_admin',
      accountStatus: 'ACTIVE',
      admission: 'UNADMITTED',
      authVersion: 1,
      identityVersion: 1,
      phoneVersion: 1,
    },
  });
  return { id: user.id, phone, password };
}

/**
 * Seed a real PILOT/ADMITTED participant through the exact credential chain
 * enforced by w02_admission_proof. The credential tables carry no lifecycle
 * triggers, so this is a truthful fixture rather than a trigger bypass.
 */
export async function makeAdmittedActor(
  prisma: PrismaClient,
  neighborhoodId: string,
  label: string,
  authorizerId: string,
  role: 'user' | 'super_admin' = 'user',
): Promise<W06Actor> {
  const password = `W06-${label}-${randomUUID()}`;
  const phone = `+1555${randomInt(0, 1_000_000_000)
    .toString()
    .padStart(9, '0')}`;
  const now = Date.now();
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
      name: `W06 admitted ${label}`,
      phone,
      passwordHash: await bcrypt.hash(password, 10),
      email: `w06-admitted-${label}-${randomUUID()}@example.invalid`,
      neighborhood: 'W06 synthetic neighborhood',
      city: 'W06 synthetic city',
      userType: role,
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
      deliveryReference: 'w06-admission-delivery',
      deliveredAt,
      outcome: 'VERIFIED',
      verifiedAt,
      verifiedById: authorizerId,
      verificationReference: 'w06-admission-proof',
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
      verificationReference: 'w06-admission-proof',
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
  return { id: userId, phone, password };
}

/**
 * Dedicated W06 graph. IDs deliberately do not overlap the W00 PILOT actor
 * aliases, so the shared owned-DB suite never tries to delete an immutable
 * PILOT swap created here.
 */
export async function makeW06Fixture(
  prisma: PrismaClient,
  server: Server,
): Promise<W06Fixture> {
  const neighborhood = await prisma.neighborhood.create({
    data: {
      city: 'W06 synthetic city',
      name: 'W06 synthetic neighborhood',
      slug: `w06-${randomUUID()}`,
      pilotEnabled: true,
      centroidLat: 11.1,
      centroidLng: -21.9,
    },
  });
  const [requester, helper, outsider] = await Promise.all([
    makeActor(prisma, neighborhood.id, 'requester'),
    makeActor(prisma, neighborhood.id, 'helper'),
    makeActor(prisma, neighborhood.id, 'outsider'),
  ]);

  const createPost = async (ownerId: string, title?: string) => {
    const post = await prisma.post.create({
      data: {
        id: randomUUID(),
        title: title ?? `W06 synthetic request ${randomUUID()}`,
        description: 'Synthetic W06 request; no real participant data.',
        category: 'W06_TEST',
        type: 'REQUEST',
        location: 'W06 synthetic location',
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

  const postId = await createPost(requester.id);

  const login = async (actor: W06Actor) => {
    if (actor.token) return actor.token;
    const response = await fixtureLogin(server, {
      phone: actor.phone,
      password: actor.password,
    });
    const body = response.body as { token?: unknown };
    if (response.status !== 201 || typeof body.token !== 'string') {
      throw new Error(`W06_LOGIN_FAILED ${response.status}`);
    }
    actor.token = body.token;
    return actor.token;
  };

  return {
    neighborhoodId: neighborhood.id,
    requester,
    helper,
    outsider,
    postId,
    createPost,
    login,
    http: () => request(server),
  };
}
