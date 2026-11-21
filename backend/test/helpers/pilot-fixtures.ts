import { randomBytes, randomUUID } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import type { PrismaClient } from '@prisma/client';
import { assertOwnedDatabase, type OwnedProof } from '../owned-db/guard.cjs';

export const ACTOR_ALIASES = [
  'requester',
  'helperOne',
  'helperTwo',
  'foreignUser',
  'committee',
  'unassignedCommittee',
  'legacyAdmin',
  'superAdmin',
  'blocked',
] as const;

export type ActorAlias = (typeof ACTOR_ALIASES)[number];
export interface SyntheticActor {
  id: string;
  alias: ActorAlias;
  name: string;
  phone: string;
  password: string;
  passwordHash: string;
  email: string;
  avatar: string;
  neighborhood: string;
  userType: string;
  status: string;
  lat: number;
  lng: number;
}

export interface PilotFixtures {
  proof: OwnedProof;
  actors: Record<ActorAlias, SyntheticActor>;
  posts: Record<
    'ordinary' | 'foreign' | 'anonymous' | 'selfHelp' | 'duplicate' | 'race',
    string
  >;
  swaps: Record<
    'PENDING' | 'ACCEPTED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED',
    string
  >;
  requestPostId: string;
  acceptedRequestPostId: string;
  activeRequestPostId: string;
  initiativeId: string;
  venue: string;
  anonymousTitle: string;
  anonymousDescription: string;
  anonymousImage: string;
  notificationId: string;
  foreignNotificationId: string;
  foreignNotificationMessage: string;
  alertId: string;
  ticketId: string;
  privateValues: (string | number)[];
  participantPrivateValues: (string | number)[];
  ordinaryRequestTitle: string;
  helperControlledTitle: string;
}

export function assertFixtureOwnership(fixtures: PilotFixtures): void {
  const current = assertOwnedDatabase();
  if (
    current.containerId !== fixtures.proof.containerId ||
    current.nonce !== fixtures.proof.nonce ||
    current.port !== fixtures.proof.port ||
    current.password !== fixtures.proof.password
  ) {
    throw new Error('W00_FIXTURE_TARGET_MISMATCH');
  }
}

export async function makePilotFixtures(): Promise<PilotFixtures> {
  const proof = assertOwnedDatabase();
  const actors = {} as Record<ActorAlias, SyntheticActor>;
  const privateValues: (string | number)[] = [];
  for (const [index, alias] of ACTOR_ALIASES.entries()) {
    const password = `W00-${alias}-${randomBytes(24).toString('base64url')}`;
    const passwordHash = await bcrypt.hash(password, 10);
    const actor: SyntheticActor = {
      id: randomUUID(),
      alias,
      name: `W00 synthetic ${alias}`,
      phone: `+1555100${String(index + 1).padStart(4, '0')}`,
      password,
      passwordHash,
      email: `w00-private-${alias}-${proof.nonce}@example.invalid`,
      avatar: `/w00-synthetic-avatar/${alias}-${proof.nonce}.png`,
      neighborhood:
        alias === 'foreignUser'
          ? 'W00 synthetic neighborhood B'
          : alias === 'unassignedCommittee'
            ? 'W00 unknown legacy neighborhood'
            : 'W00 synthetic neighborhood A',
      userType:
        alias === 'committee' || alias === 'unassignedCommittee'
          ? 'committee'
          : alias === 'legacyAdmin'
            ? 'admin'
            : alias === 'superAdmin'
              ? 'super_admin'
              : 'user',
      status: alias === 'blocked' ? 'blocked' : 'active',
      lat: 11.123456789 + index * 0.015,
      lng: -21.987654321 - index * 0.011,
    };
    actors[alias] = actor;
    privateValues.push(
      password,
      passwordHash,
      actor.phone,
      actor.email,
      actor.lat,
      actor.lng,
    );
  }
  const venue = `W00_PRIVATE_VENUE_${proof.nonce}`;
  privateValues.push(venue);
  return {
    proof: { ...proof },
    actors,
    posts: {
      ordinary: randomUUID(),
      foreign: randomUUID(),
      anonymous: randomUUID(),
      selfHelp: randomUUID(),
      duplicate: randomUUID(),
      race: randomUUID(),
    },
    swaps: {
      PENDING: randomUUID(),
      ACCEPTED: randomUUID(),
      ACTIVE: randomUUID(),
      COMPLETED: randomUUID(),
      CANCELLED: randomUUID(),
    },
    requestPostId: randomUUID(),
    acceptedRequestPostId: randomUUID(),
    activeRequestPostId: randomUUID(),
    initiativeId: randomUUID(),
    venue,
    anonymousTitle: `W00_PRIVATE_ANONYMOUS_TITLE_${proof.nonce}`,
    anonymousDescription: `W00_PRIVATE_ANONYMOUS_TEXT_${proof.nonce}`,
    anonymousImage: `/W00_PRIVATE_ANONYMOUS_IMAGE_${proof.nonce}.png`,
    notificationId: randomUUID(),
    foreignNotificationId: randomUUID(),
    foreignNotificationMessage: `W00_FOREIGN_RECIPIENT_MESSAGE_${proof.nonce}`,
    alertId: randomUUID(),
    ticketId: randomUUID(),
    privateValues,
    participantPrivateValues: Object.values(actors).flatMap((actor) => [
      actor.id,
      actor.name,
      actor.avatar,
    ]),
    ordinaryRequestTitle: 'W00 synthetic request ordinary',
    helperControlledTitle: [
      actors.helperOne.phone,
      actors.helperOne.name,
      actors.helperOne.lat,
      actors.helperOne.lng,
    ].join(' / '),
  };
}

export async function clearPilotFixtures(
  prisma: PrismaClient,
  fixtures: PilotFixtures,
): Promise<void> {
  // Restrictive history FKs require child-first cleanup of this owned synthetic
  // graph, including rows created by HTTP tests using these exact actor IDs.
  assertFixtureOwnership(fixtures);
  const actorIds = ACTOR_ALIASES.map((alias) => fixtures.actors[alias].id);
  await prisma.$transaction([
    prisma.purgeTask.deleteMany({
      where: { storedObject: { createdById: { in: actorIds } } },
    }),
    prisma.storedObject.deleteMany({
      where: { createdById: { in: actorIds } },
    }),
    prisma.favorite.deleteMany({
      where: {
        OR: [
          { userId: { in: actorIds } },
          { post: { userId: { in: actorIds } } },
        ],
      },
    }),
    prisma.rating.deleteMany({
      where: {
        OR: [
          { authorId: { in: actorIds } },
          { targetUserId: { in: actorIds } },
        ],
      },
    }),
    prisma.notification.deleteMany({ where: { userId: { in: actorIds } } }),
    prisma.itemAlert.deleteMany({ where: { userId: { in: actorIds } } }),
    prisma.supportTicket.deleteMany({ where: { userId: { in: actorIds } } }),
    prisma.initiativeParticipant.deleteMany({
      where: {
        OR: [
          { userId: { in: actorIds } },
          { initiative: { organizerId: { in: actorIds } } },
        ],
      },
    }),
    prisma.communityInitiative.deleteMany({
      where: { organizerId: { in: actorIds } },
    }),
    prisma.swapItem.deleteMany({
      where: {
        OR: [{ borrowerId: { in: actorIds } }, { lenderId: { in: actorIds } }],
      },
    }),
    prisma.post.deleteMany({ where: { userId: { in: actorIds } } }),
    prisma.user.deleteMany({ where: { id: { in: actorIds } } }),
  ]);
}

// Suite order is duration-based, so a later suite can call resetPilotFixtures
// while an earlier suite's actors are still present. Those actors reuse the
// same fixed synthetic phones, which makes the user.email unique constraint
// collide. Remove any stale fixture graph by phone before recreating this set.
async function clearStalePilotFixtureActors(
  prisma: PrismaClient,
  fixtures: PilotFixtures,
): Promise<void> {
  const phones = ACTOR_ALIASES.map((alias) => fixtures.actors[alias].phone);
  const ownIds = ACTOR_ALIASES.map((alias) => fixtures.actors[alias].id);
  const stale = await prisma.user.findMany({
    where: { phone: { in: phones }, id: { notIn: ownIds } },
    select: { id: true, phone: true },
  });
  if (stale.length === 0) return;
  const byPhone = new Map(stale.map((user) => [user.phone, user.id]));
  const staleFixtures: PilotFixtures = {
    ...fixtures,
    actors: Object.fromEntries(
      ACTOR_ALIASES.map((alias) => {
        const id = byPhone.get(fixtures.actors[alias].phone);
        return [
          alias,
          id ? { ...fixtures.actors[alias], id } : fixtures.actors[alias],
        ];
      }),
    ) as PilotFixtures['actors'],
  };
  await clearPilotFixtures(prisma, staleFixtures);
}

export async function resetPilotFixtures(
  prisma: PrismaClient,
  fixtures: PilotFixtures,
): Promise<void> {
  await clearStalePilotFixtureActors(prisma, fixtures);
  await clearPilotFixtures(prisma, fixtures);
  await prisma.user.createMany({
    data: ACTOR_ALIASES.map((alias) => {
      const actor = fixtures.actors[alias];
      return {
        id: actor.id,
        name: actor.name,
        phone: actor.phone,
        passwordHash: actor.passwordHash,
        email: actor.email,
        avatar: actor.avatar,
        neighborhood: actor.neighborhood,
        city: 'W00 synthetic city',
        userType: actor.userType,
        status: actor.status,
        lat: actor.lat,
        lng: actor.lng,
        isVerified: false,
        trustPoints: 0,
        helpsGiven: 0,
      };
    }),
  });
  await prisma.post.createMany({
    data: Object.entries(fixtures.posts).map(([kind, id]) => ({
      id,
      title:
        kind === 'anonymous'
          ? fixtures.anonymousTitle
          : `W00 synthetic request ${kind}`,
      description:
        kind === 'anonymous'
          ? fixtures.anonymousDescription
          : 'Synthetic request; no real participant data.',
      category: kind === 'anonymous' ? 'W00_ANONYMOUS_ONLY' : 'W00_TEST',
      type: 'REQUEST',
      isAnonymous: kind === 'anonymous',
      image: kind === 'anonymous' ? fixtures.anonymousImage : undefined,
      location: 'W00 synthetic neighborhood A',
      lat: fixtures.actors.requester.lat,
      lng: fixtures.actors.requester.lng,
      userId:
        kind === 'foreign'
          ? fixtures.actors.foreignUser.id
          : kind === 'anonymous'
            ? fixtures.actors.helperTwo.id
            : fixtures.actors.requester.id,
    })),
  });
  // Lifecycle fixtures share safe requester-authored text, but each live winner
  // needs its own real request. The ordinary post stays free for creation tests.
  await prisma.post.createMany({
    data: [
      fixtures.requestPostId,
      fixtures.acceptedRequestPostId,
      fixtures.activeRequestPostId,
    ].map((id) => ({
      id,
      title: fixtures.ordinaryRequestTitle,
      description: 'Synthetic request; no real participant data.',
      category: 'W00_TEST',
      type: 'REQUEST',
      location: 'W00 synthetic neighborhood A',
      lat: fixtures.actors.requester.lat,
      lng: fixtures.actors.requester.lng,
      userId: fixtures.actors.requester.id,
    })),
  });
  await prisma.swapItem.createMany({
    data: (Object.keys(fixtures.swaps) as (keyof PilotFixtures['swaps'])[]).map(
      (status) => ({
        id: fixtures.swaps[status],
        // Historical helper text is deliberately unsafe in EVERY status; no
        // acceptance/completion fixture is evidence of a disclosure grant.
        title: fixtures.helperControlledTitle,
        startDate: new Date('2026-10-29T10:00:00.000Z'),
        dueDate: new Date('2026-11-05T10:00:00.000Z'),
        status,
        postId:
          status === 'ACCEPTED'
            ? fixtures.acceptedRequestPostId
            : status === 'ACTIVE'
              ? fixtures.activeRequestPostId
              : fixtures.requestPostId,
        borrowerId: fixtures.actors.requester.id,
        lenderId:
          status === 'ACCEPTED' || status === 'COMPLETED'
            ? fixtures.actors.helperTwo.id
            : fixtures.actors.helperOne.id,
      }),
    ),
  });
  await prisma.rating.create({
    data: {
      rating: 4,
      comment: 'W00 synthetic rating; not evidence of verified assistance.',
      // Seed the requester's direction; the mutation test exercises the helper's
      // distinct allowed author/exchange pair without a duplicate fixture row.
      authorId: fixtures.actors.requester.id,
      targetUserId: fixtures.actors.helperTwo.id,
      swapItemId: fixtures.swaps.COMPLETED,
    },
  });
  await prisma.communityInitiative.create({
    data: {
      id: fixtures.initiativeId,
      title: 'W00 synthetic initiative',
      description:
        'Synthetic event; no canonical assignment or approval proof.',
      organizerId: fixtures.actors.committee.id,
      location: fixtures.venue,
      date: '2026-11-01',
      time: '10:00',
      status: 'UPCOMING',
      maxParticipants: 3,
      participants: {
        create: [
          { userId: fixtures.actors.requester.id },
          { userId: fixtures.actors.helperOne.id },
        ],
      },
    },
  });
  await prisma.notification.createMany({
    data: [
      {
        id: fixtures.notificationId,
        userId: fixtures.actors.requester.id,
        title: 'W00 synthetic notification',
        message: 'Synthetic requester-only message.',
      },
      {
        id: fixtures.foreignNotificationId,
        userId: fixtures.actors.foreignUser.id,
        title: 'W00 foreign notification',
        message: fixtures.foreignNotificationMessage,
      },
    ],
  });
  await prisma.itemAlert.create({
    data: {
      id: fixtures.alertId,
      userId: fixtures.actors.requester.id,
      query: 'W00 synthetic query',
      category: 'W00_TEST',
    },
  });
  await prisma.supportTicket.create({
    data: {
      id: fixtures.ticketId,
      userId: fixtures.actors.requester.id,
      type: 'support',
      message: 'W00 synthetic support ticket; not an exchange case.',
    },
  });
}

export function browserFixtureInfo(fixtures: PilotFixtures) {
  return {
    version: 1,
    synthetic: true,
    canonicalAssignments: false,
    actors: Object.fromEntries(
      ACTOR_ALIASES.map((alias) => {
        const actor = fixtures.actors[alias];
        return [
          alias,
          {
            id: actor.id,
            name: actor.name,
            phone: actor.phone,
            password: actor.password,
            role: actor.userType,
            status: actor.status,
            neighborhood: actor.neighborhood,
          },
        ];
      }),
    ),
    posts: fixtures.posts,
    swaps: fixtures.swaps,
    initiativeId: fixtures.initiativeId,
    notificationId: fixtures.notificationId,
    foreignNotificationId: fixtures.foreignNotificationId,
    blockRoute: `/admin/users/${fixtures.actors.requester.id}/block`,
    privateValues: fixtures.privateValues,
  };
}
