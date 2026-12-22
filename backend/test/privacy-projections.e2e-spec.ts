import request from 'supertest';
import { fixtureLogin } from './helpers/fixture-login';
import { randomUUID } from 'node:crypto';
import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import {
  ACTOR_ALIASES,
  makePilotFixtures,
  resetPilotFixtures,
  clearPilotFixtures,
  type ActorAlias,
  type PilotFixtures,
} from './helpers/pilot-fixtures';
import {
  assertNoPrivateData,
  requireStatus,
  requireCondition,
} from './helpers/privacy.cjs';
import { anonymousPostContent } from '../src/common/projections/post.projections';

interface PrivacySeeds {
  neighborhoodId: string;
  ordinaryId: string;
  anonymousId: string;
  unsafeAnonymousId: string;
  swapAnonymousId: string;
  swapUnsafeAnonymousId: string;
  ratingAnonymousId: string;
  ratingUnsafeAnonymousId: string;
  favoriteId: string;
}

function objectBody(value: unknown): Record<string, unknown> {
  requireCondition(
    value && typeof value === 'object' && !Array.isArray(value),
    'W04_PRIVACY_SHAPE',
  );
  return value as Record<string, unknown>;
}

function listRows(body: unknown): Record<string, unknown>[] {
  requireCondition(Array.isArray(body), 'W04_PRIVACY_LIST');
  return body as Record<string, unknown>[];
}

describe('W04 cross-endpoint audience projections and graph probes', () => {
  let owned: OwnedApp;
  let fixtures: PilotFixtures;
  let seeds: PrivacySeeds;
  const tokens = new Map<ActorAlias, string>();
  const nonce = randomUUID().replace(/-/g, '').slice(0, 12);
  const privateAnonymousText = `W04_PRIVATE_ANONYMOUS_TEXT_${nonce}`;
  let neighborhoodSlug = '';

  const http = () => request(owned.app.getHttpServer());

  // The W00 fixture helper uses fixed synthetic phones, so only one fixture set
  // can exist at a time. `pilot-contract` intentionally leaves its actors in the
  // owned database after it finishes; clear any finished set before creating the
  // W04 set, exactly as `resetPilotFixtures` would for a stale own set.
  async function clearStaleFixtureActors(): Promise<void> {
    const phones = ACTOR_ALIASES.map((alias) => fixtures.actors[alias].phone);
    const stale = await owned.prisma.user.findMany({
      where: {
        phone: { in: phones },
        id: {
          notIn: ACTOR_ALIASES.map((alias) => fixtures.actors[alias].id),
        },
      },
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
    await clearPilotFixtures(owned.prisma, staleFixtures);
  }

  async function login(alias: ActorAlias = 'requester'): Promise<string> {
    const cached = tokens.get(alias);
    if (cached) return cached;
    const actor = fixtures.actors[alias];
    const response = await fixtureLogin(owned.app.getHttpServer(), {
      phone: actor.phone,
      password: actor.password,
    });
    requireStatus(response, 201);
    const token = objectBody(response.body).token;
    requireCondition(typeof token === 'string', 'W04_LOGIN_FIXTURE_FAILED');
    tokens.set(alias, token);
    return token;
  }

  async function seedPrivacyGraph(): Promise<PrivacySeeds> {
    const requester = fixtures.actors.requester.id;
    const helperOne = fixtures.actors.helperOne.id;
    const helperTwo = fixtures.actors.helperTwo.id;

    const ordinary = await owned.prisma.post.create({
      data: {
        title: 'W04 privacy ordinary request',
        description: 'W04 synthetic ordinary request.',
        category: 'W04_GEO',
        type: 'REQUEST',
        location: '',
        neighborhoodId: seeds.neighborhoodId,
        userId: requester,
      },
      select: { id: true },
    });
    const anonymous = await owned.prisma.post.create({
      data: {
        title: '',
        description: '',
        location: '',
        category: 'FOOD',
        type: 'REQUEST',
        isAnonymous: true,
        image: null,
        tags: [],
        anonymousCategoryCode: 'FOOD',
        anonymousNeedCode: 'ITEM',
        anonymousQuantity: 2,
        neighborhoodId: seeds.neighborhoodId,
        userId: helperTwo,
      },
      select: { id: true },
    });
    const unsafeAnonymous = await owned.prisma.post.create({
      data: {
        title: `W04 PRIVATE ANONYMOUS TITLE ${nonce}`,
        description: privateAnonymousText,
        location: `W04 PRIVATE ANONYMOUS LOCATION ${nonce}`,
        category: 'W04_UNSAFE',
        type: 'REQUEST',
        isAnonymous: true,
        image: `/W04_PRIVATE_ANONYMOUS_IMAGE_${nonce}.png`,
        tags: [`W04_PRIVATE_TAG_${nonce}`],
        lat: 11.5,
        lng: -21.5,
        anonymousCategoryCode: 'FOOD',
        anonymousNeedCode: 'ITEM',
        anonymousQuantity: 2,
        neighborhoodId: seeds.neighborhoodId,
        userId: helperTwo,
      },
      select: { id: true },
    });

    const swapAnonymous = await owned.prisma.swapItem.create({
      data: {
        title: 'W04 anonymous-linked exchange',
        startDate: new Date('2026-11-02T10:00:00.000Z'),
        dueDate: new Date('2026-11-09T10:00:00.000Z'),
        postId: anonymous.id,
        // The W02 exchange trigger binds the request author to the borrower.
        borrowerId: helperTwo,
        lenderId: helperOne,
      },
      select: { id: true },
    });
    const swapUnsafeAnonymous = await owned.prisma.swapItem.create({
      data: {
        title: 'W04 hidden anonymous-linked exchange',
        startDate: new Date('2026-11-02T10:00:00.000Z'),
        dueDate: new Date('2026-11-09T10:00:00.000Z'),
        postId: unsafeAnonymous.id,
        borrowerId: helperTwo,
        lenderId: helperOne,
      },
      select: { id: true },
    });
    const ratingAnonymous = await owned.prisma.rating.create({
      data: {
        rating: 5,
        comment: 'W04 hidden anonymous rating',
        swapItemId: swapAnonymous.id,
        authorId: helperTwo,
        targetUserId: helperOne,
      },
      select: { id: true },
    });
    const ratingUnsafeAnonymous = await owned.prisma.rating.create({
      data: {
        rating: 4,
        comment: 'W04 hidden unsafe anonymous rating',
        swapItemId: swapUnsafeAnonymous.id,
        authorId: helperTwo,
        targetUserId: helperOne,
      },
      select: { id: true },
    });
    const favorite = await owned.prisma.favorite.create({
      data: { userId: helperTwo, postId: anonymous.id },
      select: { id: true },
    });

    return {
      neighborhoodId: seeds.neighborhoodId,
      ordinaryId: ordinary.id,
      anonymousId: anonymous.id,
      unsafeAnonymousId: unsafeAnonymous.id,
      swapAnonymousId: swapAnonymous.id,
      swapUnsafeAnonymousId: swapUnsafeAnonymous.id,
      ratingAnonymousId: ratingAnonymous.id,
      ratingUnsafeAnonymousId: ratingUnsafeAnonymous.id,
      favoriteId: favorite.id,
    };
  }

  function expectSafeError(
    response: { status: number; body: unknown },
    status: number,
    code: string,
  ): void {
    requireStatus(response, status);
    const body = objectBody(response.body);
    requireCondition(body.code === code, 'W04_SAFE_CODE');
    assertNoPrivateData(response.body, {
      privateValues: fixtures.privateValues,
    });
  }

  beforeAll(async () => {
    owned = await createOwnedApp();
    fixtures = await makePilotFixtures();
    await clearStaleFixtureActors();
    neighborhoodSlug = `w04-privacy-${nonce}`;
    const neighborhood = await owned.prisma.neighborhood.create({
      data: {
        city: 'W04 synthetic city',
        name: 'W04 privacy neighborhood',
        slug: neighborhoodSlug,
        pilotEnabled: true,
        centroidLat: 33.5,
        centroidLng: 36.3,
      },
      select: { id: true },
    });
    seeds = {
      neighborhoodId: neighborhood.id,
      ordinaryId: '',
      anonymousId: '',
      unsafeAnonymousId: '',
      swapAnonymousId: '',
      swapUnsafeAnonymousId: '',
      ratingAnonymousId: '',
      ratingUnsafeAnonymousId: '',
      favoriteId: '',
    };
  });

  beforeEach(async () => {
    await resetPilotFixtures(owned.prisma, fixtures);
    seeds = await seedPrivacyGraph();
    tokens.clear();
  });

  afterAll(async () => {
    try {
      if (owned && fixtures) {
        await clearPilotFixtures(owned.prisma, fixtures);
      }
      if (owned && neighborhoodSlug) {
        await owned.prisma.neighborhood.deleteMany({
          where: { slug: neighborhoodSlug },
        });
      }
    } finally {
      await owned?.close();
    }
  });

  it('scans feed, detail, ratings, alerts, notifications and swaps for private keys', async () => {
    const foreign = await login('foreignUser');
    const requester = await login('requester');

    const feed = await http()
      .get('/api/posts?category=W04_GEO')
      .auth(foreign, { type: 'bearer' });
    requireStatus(feed, 200);
    assertNoPrivateData(feed.body, {
      privateValues: fixtures.privateValues,
      forbiddenKeys: [
        'userId',
        'authorId',
        'passwordHash',
        'normalizedPhone',
        'secretHash',
        'csrfTokenHash',
        'accessToken',
        'refreshToken',
        'storageKey',
        'favorites',
        'favoritedBy',
      ],
    });

    // viewerIsOwner is false for every non-author row in the feed.
    const feedRows = listRows(feed.body);
    requireCondition(
      feedRows.every((row) => row.viewerIsOwner === false),
      'W04_PRIVACY_FEED_VIEWER_OWNER',
    );

    const detail = await http()
      .get(`/api/posts/${seeds.ordinaryId}`)
      .auth(foreign, { type: 'bearer' });
    requireStatus(detail, 200);
    requireCondition(
      objectBody(detail.body).viewerIsOwner === false,
      'W04_PRIVACY_DETAIL_VIEWER_OWNER',
    );
    const ownDetail = await http()
      .get(`/api/posts/${seeds.ordinaryId}`)
      .auth(requester, { type: 'bearer' });
    requireStatus(ownDetail, 200);
    requireCondition(
      objectBody(ownDetail.body).viewerIsOwner === true,
      'W04_PRIVACY_OWN_DETAIL_VIEWER_OWNER',
    );
    assertNoPrivateData(detail.body, {
      privateValues: fixtures.privateValues,
      forbiddenKeys: [
        'userId',
        'authorId',
        'passwordHash',
        'normalizedPhone',
        'secretHash',
        'csrfTokenHash',
        'favorites',
        'favoritedBy',
      ],
    });

    const ratings = await http()
      .get('/api/ratings')
      .auth(foreign, { type: 'bearer' });
    requireStatus(ratings, 200);
    assertNoPrivateData(ratings.body, {
      privateValues: fixtures.privateValues,
      forbiddenKeys: ['authorId', 'targetUserId', 'swapItemId', 'userId'],
    });

    // W14: item alerts are reserved; the endpoint no longer exists.
    const alerts = await http()
      .get('/api/alerts')
      .auth(requester, { type: 'bearer' });
    requireStatus(alerts, 404);
    assertNoPrivateData(alerts.body, {
      privateValues: fixtures.privateValues,
      forbiddenKeys: ['userId', 'passwordHash', 'normalizedPhone'],
    });

    const notifications = await http()
      .get('/api/notifications')
      .auth(requester, { type: 'bearer' });
    requireStatus(notifications, 200);
    assertNoPrivateData(notifications.body, {
      privateValues: fixtures.privateValues,
      forbiddenKeys: ['userId', 'passwordHash', 'normalizedPhone'],
    });

    const swaps = await http()
      .get('/api/swaps/my-swaps')
      .auth(requester, { type: 'bearer' });
    requireStatus(swaps, 200);
    assertNoPrivateData(swaps.body, {
      privateValues: fixtures.privateValues,
      // W14: `postId` is exposed to the requester only (their own request);
      // helper-side absence is asserted in w14-request-exchange.e2e-spec.ts.
      forbiddenKeys: ['userId', 'authorId', 'lenderId', 'borrowerId'],
    });

    const neighborhoods = await http()
      .get('/api/neighborhoods')
      .auth(foreign, { type: 'bearer' });
    requireStatus(neighborhoods, 200);
    assertNoPrivateData(neighborhoods.body, {
      privateValues: fixtures.privateValues,
      forbiddenKeys: ['lat', 'lng', 'userId', 'phone'],
    });
  });

  it('shows anonymous requests uniformly with no author fields for owner, peer or staff', async () => {
    const anonymousPrivateValues = [
      ...fixtures.participantPrivateValues,
      ...fixtures.privateValues,
      privateAnonymousText,
    ];
    const forbidden = ['user', 'author', 'authorId', 'userId'];
    for (const alias of [
      'helperTwo',
      'foreignUser',
      'superAdmin',
    ] as ActorAlias[]) {
      const response = await http()
        .get(`/api/posts/${seeds.anonymousId}`)
        .auth(await login(alias), { type: 'bearer' });
      requireStatus(response, 200);
      const body = objectBody(response.body);
      requireCondition(
        body.title === anonymousPostContent('FOOD', 'ITEM', 2).title,
        'W04_PRIVACY_ANON_CONTENT',
      );
      // Only the author learns the request is theirs; nobody else can tell.
      requireCondition(
        body.viewerIsOwner === (alias === 'helperTwo'),
        'W04_PRIVACY_ANON_VIEWER_OWNER',
      );
      for (const key of forbidden) {
        requireCondition(!(key in body), 'W04_PRIVACY_ANON_AUTHOR');
      }
      assertNoPrivateData(response.body, {
        privateValues: anonymousPrivateValues,
        forbiddenKeys: forbidden,
      });
    }
  });

  it('never reveals an anonymous author through a free-text author probe', async () => {
    const foreign = await login('foreignUser');
    const helperTwo = fixtures.actors.helperTwo;
    const response = await http()
      .get(`/api/posts?search=${encodeURIComponent(helperTwo.name)}`)
      .auth(foreign, { type: 'bearer' });
    requireStatus(response, 200);
    const ids = listRows(response.body).map((row) => String(row.id));
    requireCondition(
      !ids.includes(seeds.anonymousId),
      'W04_PRIVACY_SEARCH_ANON',
    );
    requireCondition(
      !ids.includes(seeds.unsafeAnonymousId),
      'W04_PRIVACY_SEARCH_UNSAFE_ANON',
    );
    assertNoPrivateData(response.body, {
      privateValues: [
        ...fixtures.privateValues,
        ...fixtures.participantPrivateValues,
      ],
    });
  });

  it('suppresses ratings linked to safe or unsafe anonymous requests', async () => {
    const linkedCount = await owned.prisma.rating.count({
      where: {
        id: {
          in: [seeds.ratingAnonymousId, seeds.ratingUnsafeAnonymousId],
        },
      },
    });
    requireCondition(linkedCount === 2, 'W04_PRIVACY_RATING_FIXTURE');

    const response = await http()
      .get('/api/ratings')
      .auth(await login('foreignUser'), { type: 'bearer' });
    requireStatus(response, 200);
    const ids = listRows(response.body).map((row) => String(row.id));
    requireCondition(
      !ids.includes(seeds.ratingAnonymousId) &&
        !ids.includes(seeds.ratingUnsafeAnonymousId),
      'W04_PRIVACY_RATING_LEAK',
    );
    assertNoPrivateData(response.body, {
      privateValues: fixtures.privateValues,
      forbiddenKeys: ['authorId', 'targetUserId', 'swapItemId', 'userId'],
    });
  });

  // A41 supersedes the W04 'no anonymous swap linkage' rule for exchanges:
  // a helper may apply to a safe anonymous request, but every projection the
  // helper or an unrelated user can reach stays free of author identifiers.
  // The full lifecycle probe lives in anonymous-exchange.e2e-spec.ts.
  it('lets a helper apply to a safe anonymous request without author linkage', async () => {
    const author = fixtures.actors.helperTwo;
    const authorValues = [
      author.id,
      author.name,
      author.phone,
      ...(author.avatar ? [author.avatar] : []),
    ];
    const authorKeys = ['userId', 'authorId', 'lenderId', 'borrowerId', 'user'];
    const foreign = await login('foreignUser');
    const applied = await http()
      .post('/api/swaps')
      .auth(foreign, { type: 'bearer' })
      .send({ postId: seeds.anonymousId });
    requireStatus(applied, 201);
    const created = objectBody(applied.body);
    requireCondition(
      created.title === anonymousPostContent('FOOD', 'ITEM', 2).title,
      'W04_PRIVACY_ANON_SWAP_TITLE',
    );
    requireCondition(
      objectBody(created.counterpart).alias === 'requester',
      'W04_PRIVACY_ANON_SWAP_ALIAS',
    );
    assertNoPrivateData(applied.body, {
      privateValues: [...authorValues, ...fixtures.privateValues],
      forbiddenKeys: [...authorKeys, 'postId'],
    });

    // Unsafe historic anonymous rows stay quarantined from applications.
    const unsafe = await http()
      .post('/api/swaps')
      .auth(foreign, { type: 'bearer' })
      .send({ postId: seeds.unsafeAnonymousId });
    expectSafeError(unsafe, 404, 'SWAP_RESOURCE_UNAVAILABLE');

    const linkedCount = await owned.prisma.swapItem.count({
      where: {
        id: {
          in: [seeds.swapAnonymousId, seeds.swapUnsafeAnonymousId],
        },
      },
    });
    requireCondition(linkedCount === 2, 'W04_PRIVACY_SWAP_FIXTURE');

    for (const alias of [
      'helperTwo',
      'helperOne',
      'foreignUser',
    ] as ActorAlias[]) {
      const response = await http()
        .get('/api/swaps/my-swaps')
        .auth(await login(alias), { type: 'bearer' });
      requireStatus(response, 200);
      const body = objectBody(response.body);
      for (const group of ['asBorrower', 'asLender']) {
        const rows = listRows(body[group]);
        const ids = rows.map((row) => String(row.id));
        requireCondition(
          !ids.includes(seeds.swapUnsafeAnonymousId),
          'W04_PRIVACY_SWAP_LEAK',
        );
        for (const row of rows) {
          requireCondition(!('user' in row), 'W04_PRIVACY_SWAP_USER');
          requireCondition(!('authorId' in row), 'W04_PRIVACY_SWAP_AUTHOR');
        }
      }
      // The author's own list naturally shows their own request; every other
      // audience must not see any author identifier.
      assertNoPrivateData(response.body, {
        privateValues:
          alias === 'helperTwo'
            ? fixtures.privateValues
            : [...authorValues, ...fixtures.privateValues],
        forbiddenKeys: authorKeys,
      });
    }

    // An unrelated user learns nothing about the new exchange.
    const unrelated = await http()
      .get(`/api/swaps/${String(created.id)}`)
      .auth(await login('requester'), { type: 'bearer' });
    requireStatus(unrelated, 404);
    assertNoPrivateData(unrelated.body, {
      privateValues: [...authorValues, ...fixtures.privateValues],
    });
  });

  it('keeps alerts and notifications recipient-scoped', async () => {
    const requester = await login('requester');
    const foreign = await login('foreignUser');

    // W14: item alerts are reserved; no alert can be created or read by
    // anyone, so no alert can leak across recipients.
    for (const actor of [requester, foreign]) {
      const listing = await http()
        .get('/api/alerts')
        .auth(actor, { type: 'bearer' });
      requireStatus(listing, 404);
      const created = await http()
        .post('/api/alerts')
        .auth(actor, { type: 'bearer' })
        .send({
          query: `W04 private alert query ${nonce}`,
          category: 'W04_TEST',
        });
      requireStatus(created, 404);
    }

    const ownNotifications = await http()
      .get('/api/notifications')
      .auth(requester, { type: 'bearer' });
    requireStatus(ownNotifications, 200);
    const ownNotificationIds = listRows(ownNotifications.body).map((row) =>
      String(row.id),
    );
    requireCondition(
      ownNotificationIds.includes(fixtures.notificationId),
      'W04_PRIVACY_NOTIFICATION_OWNER',
    );
    requireCondition(
      !ownNotificationIds.includes(fixtures.foreignNotificationId),
      'W04_PRIVACY_NOTIFICATION_RECIPIENT',
    );
    assertNoPrivateData(ownNotifications.body, {
      privateValues: [fixtures.foreignNotificationMessage],
    });

    const foreignNotifications = await http()
      .get('/api/notifications')
      .auth(foreign, { type: 'bearer' });
    requireStatus(foreignNotifications, 200);
    const foreignNotificationIds = listRows(foreignNotifications.body).map(
      (row) => String(row.id),
    );
    requireCondition(
      foreignNotificationIds.includes(fixtures.foreignNotificationId),
      'W04_PRIVACY_NOTIFICATION_FOREIGN_OWNER',
    );
    requireCondition(
      !foreignNotificationIds.includes(fixtures.notificationId),
      'W04_PRIVACY_NOTIFICATION_FOREIGN_RECIPIENT',
    );
    assertNoPrivateData(foreignNotifications.body, {
      privateValues: fixtures.privateValues,
    });
  });

  it('keeps the owner profile owner-only and free of hashes or coordinates', async () => {
    const requester = await login('requester');
    const actor = fixtures.actors.requester;
    const updated = await http()
      .patch('/api/users/me')
      .auth(requester, { type: 'bearer' })
      .send({
        name: 'W04 safe profile name',
        bio: 'W04 safe profile bio',
      });
    requireStatus(updated, 200);
    assertNoPrivateData(updated.body, {
      privateValues: fixtures.privateValues,
      ownerPhone: { path: ['phone'], value: actor.phone },
      forbiddenKeys: [
        'passwordHash',
        'normalizedPhone',
        'lat',
        'lng',
        'secretHash',
        'authVersion',
      ],
    });

    const phoneChange = await http()
      .patch('/api/users/me')
      .auth(requester, { type: 'bearer' })
      .send({ phone: actor.phone });
    expectSafeError(phoneChange, 403, 'PROFILE_PHONE_CHANGE_UNAVAILABLE');

    const enumeration = await http()
      .get(`/api/users/${fixtures.actors.helperTwo.id}`)
      .auth(requester, { type: 'bearer' });
    requireStatus(enumeration, 404);
    assertNoPrivateData(enumeration.body, {
      privateValues: fixtures.privateValues,
    });
  });

  it('exposes no favorites or user-post graph endpoints that could re-link anonymous authors', async () => {
    const requester = await login('requester');
    const favoriteRow = await owned.prisma.favorite.findUnique({
      where: { id: seeds.favoriteId },
      select: { id: true },
    });
    requireCondition(favoriteRow !== null, 'W04_PRIVACY_FAVORITE_FIXTURE');

    const favorites = await http()
      .get('/api/favorites')
      .auth(requester, { type: 'bearer' });
    requireStatus(favorites, 404);
    assertNoPrivateData(favorites.body, {
      privateValues: fixtures.privateValues,
    });

    const createFavorite = await http()
      .post('/api/favorites')
      .auth(requester, { type: 'bearer' })
      .send({ postId: seeds.anonymousId });
    requireStatus(createFavorite, 404);
    assertNoPrivateData(createFavorite.body, {
      privateValues: fixtures.privateValues,
    });

    const userPosts = await http()
      .get(`/api/users/${fixtures.actors.helperTwo.id}/posts`)
      .auth(requester, { type: 'bearer' });
    requireStatus(userPosts, 404);
    assertNoPrivateData(userPosts.body, {
      privateValues: fixtures.privateValues,
    });

    const feed = await http()
      .get('/api/posts?category=FOOD')
      .auth(requester, { type: 'bearer' });
    requireStatus(feed, 200);
    const anonymousRows = listRows(feed.body).filter(
      (row) => row.id === seeds.anonymousId,
    );
    requireCondition(anonymousRows.length === 1, 'W04_PRIVACY_ANON_FEED');
    assertNoPrivateData(feed.body, {
      privateValues: [
        ...fixtures.participantPrivateValues,
        ...fixtures.privateValues,
      ],
      forbiddenKeys: ['favorites', 'favoritedBy', 'favoriteCount'],
    });
  });
});
