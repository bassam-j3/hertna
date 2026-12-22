import request from 'supertest';
import { fixtureLogin } from './helpers/fixture-login';
import { randomUUID } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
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
import { PostsService } from '../src/posts/posts.service';
import { ClockService } from '../src/common/clock.service';
import type { PrismaService } from '../src/prisma/prisma.service';

interface SeededNeighborhoods {
  same: string;
  nearby: string;
  far: string;
  noCentroid: string;
  disabled: string;
  archived: string;
}

interface SeededPosts {
  same: string;
  nearby: string;
  far: string;
  noCentroid: string;
  disabled: string;
  archived: string;
  noNeighborhood: string;
  anonymous: string;
  unsafeAnonymous: string;
  pseudoAnonymous: string;
}

function listRows(body: unknown): Record<string, unknown>[] {
  requireCondition(Array.isArray(body), 'W04_LIST_SHAPE');
  return body as Record<string, unknown>[];
}

function objectBody(value: unknown): Record<string, unknown> {
  requireCondition(
    value && typeof value === 'object' && !Array.isArray(value),
    'W04_RESPONSE_SHAPE',
  );
  return value as Record<string, unknown>;
}

describe('W04 REQUEST-only, structured anonymity and coarse geography', () => {
  let owned: OwnedApp;
  let fixtures: PilotFixtures;
  let neighborhoods: SeededNeighborhoods;
  let seeded: SeededPosts;
  const tokens = new Map<ActorAlias, string>();
  const nonce = randomUUID().replace(/-/g, '').slice(0, 12);
  const neighborhoodSlugs: string[] = [];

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

  async function createNeighborhood(
    key: string,
    options: {
      pilotEnabled?: boolean;
      archived?: boolean;
      centroid?: { lat: number; lng: number } | null;
    } = {},
  ): Promise<string> {
    const slug = `w04-${key}-${nonce}`;
    neighborhoodSlugs.push(slug);
    const row = await owned.prisma.neighborhood.create({
      data: {
        city: 'W04 synthetic city',
        name: `W04 synthetic ${key}`,
        slug,
        pilotEnabled: options.pilotEnabled ?? true,
        archivedAt: options.archived
          ? new Date('2026-11-01T00:00:00.000Z')
          : null,
        centroidLat: options.centroid ? options.centroid.lat : null,
        centroidLng: options.centroid ? options.centroid.lng : null,
      },
      select: { id: true },
    });
    return row.id;
  }

  async function seedNeighborhoods(): Promise<SeededNeighborhoods> {
    return {
      same: await createNeighborhood('same', {
        centroid: { lat: 33.5, lng: 36.3 },
      }),
      nearby: await createNeighborhood('nearby', {
        centroid: { lat: 33.54, lng: 36.3 },
      }),
      far: await createNeighborhood('far', {
        centroid: { lat: 33.9, lng: 36.3 },
      }),
      noCentroid: await createNeighborhood('no-centroid', { centroid: null }),
      disabled: await createNeighborhood('disabled', {
        pilotEnabled: false,
        centroid: { lat: 33.51, lng: 36.3 },
      }),
      archived: await createNeighborhood('archived', {
        archived: true,
        centroid: { lat: 33.52, lng: 36.3 },
      }),
    };
  }

  async function seedPost(
    key: string,
    data: Record<string, unknown>,
  ): Promise<string> {
    const row = await owned.prisma.post.create({
      data: {
        title: `W04 geo ${key}`,
        description: 'W04 synthetic geography request.',
        category: 'W04_GEO',
        type: 'REQUEST',
        location: '',
        userId: fixtures.actors.requester.id,
        ...data,
      },
      select: { id: true },
    });
    return row.id;
  }

  async function seedBrowsePosts(): Promise<SeededPosts> {
    const owner = fixtures.actors.requester.id;
    return {
      same: await seedPost('same', {
        neighborhoodId: neighborhoods.same,
        userId: owner,
      }),
      nearby: await seedPost('nearby', {
        neighborhoodId: neighborhoods.nearby,
        userId: owner,
      }),
      far: await seedPost('far', {
        neighborhoodId: neighborhoods.far,
        userId: owner,
      }),
      noCentroid: await seedPost('no-centroid', {
        neighborhoodId: neighborhoods.noCentroid,
        userId: owner,
      }),
      disabled: await seedPost('disabled', {
        neighborhoodId: neighborhoods.disabled,
        userId: owner,
      }),
      archived: await seedPost('archived', {
        neighborhoodId: neighborhoods.archived,
        userId: owner,
      }),
      noNeighborhood: await seedPost('no-neighborhood', {
        neighborhoodId: null,
        userId: owner,
      }),
      anonymous: (
        await owned.prisma.post.create({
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
            anonymousQuantity: 3,
            neighborhoodId: neighborhoods.same,
            userId: fixtures.actors.helperTwo.id,
          },
          select: { id: true },
        })
      ).id,
      unsafeAnonymous: (
        await owned.prisma.post.create({
          data: {
            // Historic anonymous rows still carrying free text/photos/coords must
            // never be browseable merely because the author was stripped.
            title: `W04 PRIVATE ANONYMOUS TITLE ${nonce}`,
            description: `W04 PRIVATE ANONYMOUS TEXT ${nonce}`,
            location: `W04 PRIVATE ANONYMOUS LOCATION ${nonce}`,
            category: 'W04_UNSAFE',
            type: 'REQUEST',
            isAnonymous: true,
            image: `/W04_PRIVATE_ANONYMOUS_IMAGE_${nonce}.png`,
            tags: [`W04_PRIVATE_TAG_${nonce}`],
            lat: 11.25,
            lng: -21.5,
            anonymousCategoryCode: 'FOOD',
            anonymousNeedCode: 'ITEM',
            anonymousQuantity: 2,
            neighborhoodId: neighborhoods.same,
            userId: fixtures.actors.helperTwo.id,
          },
          select: { id: true },
        })
      ).id,
      pseudoAnonymous: (
        await owned.prisma.post.create({
          data: {
            title: '',
            description: '',
            location: '',
            category: 'W04_PSEUDO',
            type: 'REQUEST',
            isAnonymous: true,
            image: null,
            tags: [],
            anonymousCategoryCode: 'W04_NOT_A_CONTROLLED_CODE',
            anonymousNeedCode: 'ITEM',
            anonymousQuantity: 1,
            userId: fixtures.actors.helperTwo.id,
          },
          select: { id: true },
        })
      ).id,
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

  beforeAll(async () => {
    owned = await createOwnedApp();
    fixtures = await makePilotFixtures();
    await clearStaleFixtureActors();
    neighborhoods = await seedNeighborhoods();
  });

  beforeEach(async () => {
    await resetPilotFixtures(owned.prisma, fixtures);
    seeded = await seedBrowsePosts();
    tokens.clear();
  });

  afterAll(async () => {
    try {
      if (owned && fixtures) {
        await clearPilotFixtures(owned.prisma, fixtures);
      }
      if (owned && neighborhoodSlugs.length) {
        await owned.prisma.neighborhood.deleteMany({
          where: { slug: { in: neighborhoodSlugs } },
        });
      }
    } finally {
      await owned?.close();
    }
  });

  describe('REQUEST-only publication', () => {
    it('forces REQUEST when the caller omits type and returns the safe browse projection', async () => {
      const response = await http()
        .post('/api/posts')
        .auth(await login(), { type: 'bearer' })
        .send({
          title: 'W04 forced request',
          description: 'Synthetic request.',
          category: 'W04_CREATE',
          location: '',
        });
      requireStatus(response, 201);
      const body = objectBody(response.body);
      requireCondition(body.type === 'REQUEST', 'W04_REQUEST_FORCED');
      requireCondition(body.isAnonymous === false, 'W04_ORDINARY_SHAPE');
      assertNoPrivateData(response.body, {
        privateValues: fixtures.privateValues,
      });
    });

    it('rejects caller-authored OFFER with a safe 400 code', async () => {
      const response = await http()
        .post('/api/posts')
        .auth(await login(), { type: 'bearer' })
        .send({
          title: 'W04 offer must fail',
          description: 'Synthetic offer.',
          category: 'W04_OFFER',
          type: 'OFFER',
        });
      expectSafeError(response, 400, 'REQUEST_INVALID');
    });

    it('rejects caller-authoritative distance and coordinates on create and edit', async () => {
      const token = await login();
      const distance = await http()
        .post('/api/posts')
        .auth(token, { type: 'bearer' })
        .send({
          title: 'W04 distance must fail',
          category: 'W04_DISTANCE',
          type: 'REQUEST',
          distanceKm: 2.5,
        });
      expectSafeError(distance, 400, 'POST_DISTANCE_UNAVAILABLE');

      const coordinates = await http()
        .post('/api/posts')
        .auth(token, { type: 'bearer' })
        .send({
          title: 'W04 coordinates must fail',
          category: 'W04_COORDS',
          type: 'REQUEST',
          lat: 33.5,
          lng: 36.3,
        });
      expectSafeError(coordinates, 400, 'POST_ORIGIN_UNAVAILABLE');

      const created = await http()
        .post('/api/posts')
        .auth(token, { type: 'bearer' })
        .send({
          title: 'W04 editable request',
          category: 'W04_EDIT',
          type: 'REQUEST',
        });
      requireStatus(created, 201);
      const postId = String(objectBody(created.body).id);

      const editDistance = await http()
        .patch(`/api/posts/${postId}`)
        .auth(token, { type: 'bearer' })
        .send({ distanceKm: 3 });
      expectSafeError(editDistance, 400, 'POST_DISTANCE_UNAVAILABLE');

      const editCoordinates = await http()
        .patch(`/api/posts/${postId}`)
        .auth(token, { type: 'bearer' })
        .send({ lat: 33.5, lng: 36.3 });
      expectSafeError(editCoordinates, 400, 'POST_ORIGIN_UNAVAILABLE');

      const nullTitle = await http()
        .patch(`/api/posts/${postId}`)
        .auth(token, { type: 'bearer' })
        .send({ title: null });
      expectSafeError(nullTitle, 400, 'REQUEST_INVALID');

      const nullTags = await http()
        .patch(`/api/posts/${postId}`)
        .auth(token, { type: 'bearer' })
        .send({ tags: null });
      expectSafeError(nullTags, 400, 'REQUEST_INVALID');
    });

    it('rejects unsupported list type filters and coordinate origins without echoing input', async () => {
      const token = await login();
      const offerFilter = await http()
        .get('/api/posts?type=OFFER')
        .auth(token, { type: 'bearer' });
      expectSafeError(offerFilter, 400, 'POST_FILTER_UNAVAILABLE');

      const coordinates = await http()
        .get('/api/posts?lat=11.123456789&lng=-21.987654321')
        .auth(token, { type: 'bearer' });
      expectSafeError(coordinates, 400, 'POST_ORIGIN_UNAVAILABLE');

      const distanceFilter = await http()
        .get('/api/posts?distanceKm=5')
        .auth(token, { type: 'bearer' });
      expectSafeError(distanceFilter, 400, 'POST_DISTANCE_UNAVAILABLE');

      const radiusFilter = await http()
        .get('/api/posts?radiusKm=5')
        .auth(token, { type: 'bearer' });
      expectSafeError(radiusFilter, 400, 'POST_DISTANCE_UNAVAILABLE');

      const detailDistance = await http()
        .get(`/api/posts/${seeded.far}?distanceKm=5`)
        .auth(token, { type: 'bearer' });
      expectSafeError(detailDistance, 400, 'POST_DISTANCE_UNAVAILABLE');
    });

    it('paginates with a stable order and rejects malformed pagination safely', async () => {
      const token = await login();
      for (const suffix of ['one', 'two', 'three']) {
        const created = await http()
          .post('/api/posts')
          .auth(token, { type: 'bearer' })
          .send({
            title: `W04 page ${suffix}`,
            category: 'W04_PAGE',
            type: 'REQUEST',
            neighborhoodId: neighborhoods.same,
          });
        requireStatus(created, 201);
      }

      // The Home feed omits the author's own requests; page as a neighbor.
      const viewer = await login('helperTwo');
      const first = await http()
        .get('/api/posts?category=W04_PAGE&limit=2&offset=0')
        .auth(viewer, { type: 'bearer' });
      const second = await http()
        .get('/api/posts?category=W04_PAGE&limit=2&offset=2')
        .auth(viewer, { type: 'bearer' });
      requireStatus(first, 200);
      requireStatus(second, 200);
      const firstIds = listRows(first.body).map((row) => String(row.id));
      const secondIds = listRows(second.body).map((row) => String(row.id));
      requireCondition(firstIds.length === 2, 'W04_PAGE_FIRST');
      requireCondition(secondIds.length === 1, 'W04_PAGE_SECOND');
      requireCondition(
        firstIds.every((id) => !secondIds.includes(id)),
        'W04_PAGE_OVERLAP',
      );
      requireCondition(
        new Set([...firstIds, ...secondIds]).size === 3,
        'W04_PAGE_UNION',
      );

      for (const query of ['limit=0', 'limit=51', 'limit=abc', 'offset=-1']) {
        const response = await http()
          .get(`/api/posts?category=W04_PAGE&${query}`)
          .auth(token, { type: 'bearer' });
        expectSafeError(response, 400, 'POST_FILTER_UNAVAILABLE');
      }
    });

    it('updates ordinary requests for the owner only', async () => {
      const token = await login();
      const created = await http()
        .post('/api/posts')
        .auth(token, { type: 'bearer' })
        .send({
          title: 'W04 before edit',
          description: 'Before.',
          category: 'W04_EDIT_OWNER',
          type: 'REQUEST',
        });
      requireStatus(created, 201);
      const postId = String(objectBody(created.body).id);

      const updated = await http()
        .patch(`/api/posts/${postId}`)
        .auth(token, { type: 'bearer' })
        .send({ title: 'W04 after edit', description: 'After.' });
      requireStatus(updated, 200);
      requireCondition(
        objectBody(updated.body).title === 'W04 after edit',
        'W04_EDIT_APPLIED',
      );
      requireCondition(
        objectBody(updated.body).type === 'REQUEST',
        'W04_EDIT_REQUEST',
      );

      const foreign = await http()
        .patch(`/api/posts/${postId}`)
        .auth(await login('foreignUser'), { type: 'bearer' })
        .send({ title: 'W04 foreign edit must fail' });
      expectSafeError(foreign, 404, 'POST_RESOURCE_UNAVAILABLE');
    });

    it('deletes owned requests and refuses exchange-linked history safely', async () => {
      const token = await login();
      const created = await http()
        .post('/api/posts')
        .auth(token, { type: 'bearer' })
        .send({
          title: 'W04 deletable request',
          category: 'W04_DELETE',
          type: 'REQUEST',
        });
      requireStatus(created, 201);
      const postId = String(objectBody(created.body).id);

      const foreignDelete = await http()
        .delete(`/api/posts/${postId}`)
        .auth(await login('foreignUser'), { type: 'bearer' });
      expectSafeError(foreignDelete, 404, 'POST_RESOURCE_UNAVAILABLE');

      const swap = await owned.prisma.swapItem.create({
        data: {
          title: 'W04 linked exchange',
          startDate: new Date('2026-11-02T10:00:00.000Z'),
          dueDate: new Date('2026-11-09T10:00:00.000Z'),
          postId,
          borrowerId: fixtures.actors.requester.id,
          lenderId: fixtures.actors.helperOne.id,
        },
        select: { id: true },
      });
      requireCondition(typeof swap.id === 'string', 'W04_DELETE_SWAP');

      const linkedDelete = await http()
        .delete(`/api/posts/${postId}`)
        .auth(token, { type: 'bearer' });
      expectSafeError(linkedDelete, 404, 'POST_RESOURCE_UNAVAILABLE');

      const stillThere = await owned.prisma.post.findUnique({
        where: { id: postId },
        select: { id: true },
      });
      requireCondition(
        stillThere?.id === postId,
        'W04_DELETE_HISTORY_PRESERVED',
      );

      const unlinked = await http()
        .post('/api/posts')
        .auth(token, { type: 'bearer' })
        .send({
          title: 'W04 unlinked delete',
          category: 'W04_DELETE',
          type: 'REQUEST',
        });
      requireStatus(unlinked, 201);
      const unlinkedId = String(objectBody(unlinked.body).id);
      const deleted = await http()
        .delete(`/api/posts/${unlinkedId}`)
        .auth(token, { type: 'bearer' });
      requireStatus(deleted, 200);
      requireCondition(
        objectBody(deleted.body).id === unlinkedId,
        'W04_DELETE_OK',
      );
    });

    it('refuses legacy OFFER rows before any update or delete', async () => {
      // W02 constraints forbid inserting an OFFER row (REQUEST-only check plus
      // the legacy-marker guard), so use a service-level fake to prove the
      // legacy-row gate itself without bypassing database invariants.
      const userId = fixtures.actors.requester.id;
      const fakePrisma = {
        post: {
          findUnique: () =>
            Promise.resolve({
              id: 'legacy-offer',
              userId,
              recordContract: 'QUARANTINED',
              type: 'OFFER',
            }),
        },
      } as unknown as PrismaService;
      const service = new PostsService(fakePrisma, new ClockService());
      const expectUnavailable = async (run: Promise<unknown>) => {
        try {
          await run;
        } catch (error) {
          requireCondition(
            error instanceof NotFoundException &&
              error.message === 'POST_RESOURCE_UNAVAILABLE',
            'W04_LEGACY_OFFER_GATE',
          );
          return;
        }
        throw new Error('W04_LEGACY_OFFER_GATE');
      };

      await expectUnavailable(service.update('legacy-offer', {}, userId));
      await expectUnavailable(service.remove('legacy-offer', userId));
    });
  });

  describe('structured anonymity', () => {
    async function createAnonymous(
      token: string,
      overrides: Record<string, unknown> = {},
    ) {
      return http()
        .post('/api/posts')
        .auth(token, { type: 'bearer' })
        .send({
          isAnonymous: true,
          anonymousCategoryCode: 'FOOD',
          anonymousNeedCode: 'ITEM',
          anonymousQuantity: 4,
          urgent: true,
          neighborhoodId: neighborhoods.same,
          ...overrides,
        });
    }

    it('creates an anonymous request with generated content and no persisted free text', async () => {
      const response = await createAnonymous(await login('helperTwo'));
      requireStatus(response, 201);
      const body = objectBody(response.body);
      const content = anonymousPostContent('FOOD', 'ITEM', 4);
      requireCondition(body.title === content.title, 'W04_ANON_TITLE');
      requireCondition(
        body.description === content.description,
        'W04_ANON_DESCRIPTION',
      );
      requireCondition(body.isAnonymous === true, 'W04_ANON_FLAG');
      requireCondition(body.type === 'REQUEST', 'W04_ANON_REQUEST');
      requireCondition(body.image === null, 'W04_ANON_IMAGE');
      requireCondition(body.location === '', 'W04_ANON_LOCATION');
      requireCondition(
        Array.isArray(body.tags) && body.tags.length === 0,
        'W04_ANON_TAGS',
      );
      requireCondition(!('user' in body), 'W04_ANON_USER_LEAK');
      requireCondition(!('userId' in body), 'W04_ANON_USER_ID_LEAK');
      requireCondition(!('authorId' in body), 'W04_ANON_AUTHOR_ID_LEAK');
      requireCondition(body.distanceBand === 'UNKNOWN', 'W04_ANON_BAND');
      assertNoPrivateData(response.body, {
        privateValues: fixtures.privateValues,
        forbiddenKeys: ['user', 'author', 'authorId', 'userId'],
      });

      const storedRow = await owned.prisma.post.findUnique({
        where: { id: String(body.id) },
        select: {
          title: true,
          description: true,
          location: true,
          image: true,
          tags: true,
          lat: true,
          lng: true,
          category: true,
          type: true,
          isAnonymous: true,
          anonymousCategoryCode: true,
          anonymousNeedCode: true,
          anonymousQuantity: true,
        },
      });
      requireCondition(storedRow !== null, 'W04_ANON_ROW');
      if (!storedRow) throw new Error('W04_ANON_ROW');
      requireCondition(storedRow.title === '', 'W04_ANON_TITLE_STORAGE');
      requireCondition(storedRow.description === '', 'W04_ANON_TEXT_STORAGE');
      requireCondition(storedRow.location === '', 'W04_ANON_LOCATION_STORAGE');
      requireCondition(storedRow.image === null, 'W04_ANON_IMAGE_STORAGE');
      requireCondition(storedRow.tags.length === 0, 'W04_ANON_TAGS_STORAGE');
      requireCondition(
        storedRow.lat === null && storedRow.lng === null,
        'W04_ANON_COORDS',
      );
      requireCondition(storedRow.category === 'FOOD', 'W04_ANON_CATEGORY');
      requireCondition(storedRow.type === 'REQUEST', 'W04_ANON_TYPE');
      requireCondition(storedRow.isAnonymous === true, 'W04_ANON_DB_FLAG');
      requireCondition(
        storedRow.anonymousQuantity === 4,
        'W04_ANON_QUANTITY_STORAGE',
      );
    });

    it('rejects free text, photos, tags and coordinates on anonymous creation', async () => {
      const token = await login('helperTwo');
      const attempts: [Record<string, unknown>, string][] = [
        [{ title: 'W04 anonymous free text' }, 'POST_ANONYMOUS_UNAVAILABLE'],
        [
          { description: 'W04 anonymous description' },
          'POST_ANONYMOUS_UNAVAILABLE',
        ],
        [{ location: 'W04 anonymous location' }, 'POST_ANONYMOUS_UNAVAILABLE'],
        [{ image: `/W04_PRIVATE_${nonce}.png` }, 'POST_ANONYMOUS_UNAVAILABLE'],
        [{ tags: [`W04_PRIVATE_TAG_${nonce}`] }, 'POST_ANONYMOUS_UNAVAILABLE'],
        [{ lat: 33.5, lng: 36.3 }, 'POST_ORIGIN_UNAVAILABLE'],
      ];
      for (const [overrides, code] of attempts) {
        const response = await createAnonymous(token, overrides);
        expectSafeError(response, 400, code);
      }
    });

    it('rejects missing or uncontrolled anonymous vocabulary', async () => {
      const token = await login('helperTwo');
      const missing = await http()
        .post('/api/posts')
        .auth(token, { type: 'bearer' })
        .send({ isAnonymous: true });
      expectSafeError(missing, 400, 'REQUEST_INVALID');

      const invalidCode = await createAnonymous(token, {
        anonymousCategoryCode: 'W04_NOT_CONTROLLED',
      });
      expectSafeError(invalidCode, 400, 'REQUEST_INVALID');

      const invalidNeed = await createAnonymous(token, {
        anonymousNeedCode: 'W04_NOT_CONTROLLED',
      });
      expectSafeError(invalidNeed, 400, 'REQUEST_INVALID');

      const zeroQuantity = await createAnonymous(token, {
        anonymousQuantity: 0,
      });
      expectSafeError(zeroQuantity, 400, 'REQUEST_INVALID');

      const ordinaryWithCodes = await http()
        .post('/api/posts')
        .auth(token, { type: 'bearer' })
        .send({
          title: 'W04 ordinary with anonymous codes',
          category: 'W04_MIXED',
          anonymousCategoryCode: 'FOOD',
          anonymousNeedCode: 'ITEM',
          anonymousQuantity: 1,
        });
      requireStatus(ordinaryWithCodes, 400);
      assertNoPrivateData(ordinaryWithCodes.body, {
        privateValues: fixtures.privateValues,
      });
    });

    it('browses a safe anonymous request uniformly without author reconstruction', async () => {
      const tokensByName: ActorAlias[] = [
        'foreignUser',
        'helperTwo',
        'superAdmin',
      ];
      const forbidden = ['user', 'author', 'authorId', 'userId'];
      for (const alias of tokensByName) {
        const detail = await http()
          .get(`/api/posts/${seeded.anonymous}`)
          .auth(await login(alias), { type: 'bearer' });
        requireStatus(detail, 200);
        const body = objectBody(detail.body);
        requireCondition(body.isAnonymous === true, 'W04_ANON_DETAIL_FLAG');
        requireCondition(
          body.title === anonymousPostContent('FOOD', 'ITEM', 3).title,
          'W04_ANON_DETAIL_TITLE',
        );
        for (const key of forbidden) {
          requireCondition(!(key in body), 'W04_ANON_DETAIL_AUTHOR_LEAK');
        }
        assertNoPrivateData(detail.body, {
          privateValues: fixtures.privateValues,
          forbiddenKeys: forbidden,
        });
      }

      const listing = await http()
        .get('/api/posts?category=FOOD')
        .auth(await login('foreignUser'), { type: 'bearer' });
      requireStatus(listing, 200);
      const rows = listRows(listing.body);
      const row = rows.find((entry) => entry.id === seeded.anonymous);
      requireCondition(row !== undefined, 'W04_ANON_LIST_PRESENT');
      for (const key of forbidden) {
        requireCondition(!(key in row), 'W04_ANON_LIST_AUTHOR_LEAK');
      }
      assertNoPrivateData(listing.body, {
        privateValues: fixtures.privateValues,
        forbiddenKeys: forbidden,
      });
    });

    it('edits anonymous vocabulary without accepting free text or photos', async () => {
      const token = await login('helperTwo');
      const updated = await http()
        .patch(`/api/posts/${seeded.anonymous}`)
        .auth(token, { type: 'bearer' })
        .send({ anonymousNeedCode: 'SERVICE', anonymousQuantity: 5 });
      requireStatus(updated, 200);
      const body = objectBody(updated.body);
      requireCondition(body.isAnonymous === true, 'W04_ANON_EDIT_FLAG');
      requireCondition(
        body.title === anonymousPostContent('FOOD', 'SERVICE', 5).title,
        'W04_ANON_EDIT_TITLE',
      );
      requireCondition(!('user' in body), 'W04_ANON_EDIT_USER_LEAK');

      for (const [overrides, code] of [
        [{ title: 'W04 anonymous edit text' }, 'POST_ANONYMOUS_UNAVAILABLE'],
        [
          { image: `/W04_PRIVATE_EDIT_${nonce}.png` },
          'POST_ANONYMOUS_UNAVAILABLE',
        ],
        [
          { tags: [`W04_PRIVATE_EDIT_TAG_${nonce}`] },
          'POST_ANONYMOUS_UNAVAILABLE',
        ],
        [{ lat: 33.5, lng: 36.3 }, 'POST_ORIGIN_UNAVAILABLE'],
      ] as [Record<string, unknown>, string][]) {
        const rejected = await http()
          .patch(`/api/posts/${seeded.anonymous}`)
          .auth(token, { type: 'bearer' })
          .send(overrides);
        expectSafeError(rejected, 400, code);
      }

      const foreign = await http()
        .patch(`/api/posts/${seeded.anonymous}`)
        .auth(await login('foreignUser'), { type: 'bearer' })
        .send({ anonymousQuantity: 2 });
      expectSafeError(foreign, 404, 'POST_RESOURCE_UNAVAILABLE');
    });

    it('enforces safe anonymity toggles in both directions', async () => {
      const token = await login();
      const ordinary = await http()
        .post('/api/posts')
        .auth(token, { type: 'bearer' })
        .send({
          title: 'W04 ordinary toggle source',
          description: 'Synthetic ordinary.',
          category: 'W04_TOGGLE',
          type: 'REQUEST',
        });
      requireStatus(ordinary, 201);
      const ordinaryId = String(objectBody(ordinary.body).id);

      const toAnonymous = await http()
        .patch(`/api/posts/${ordinaryId}`)
        .auth(token, { type: 'bearer' })
        .send({ isAnonymous: true });
      expectSafeError(toAnonymous, 400, 'POST_ANONYMOUS_UNAVAILABLE');

      const helper = await login('helperTwo');
      const toOrdinaryWithoutContent = await http()
        .patch(`/api/posts/${seeded.anonymous}`)
        .auth(helper, { type: 'bearer' })
        .send({ isAnonymous: false });
      expectSafeError(toOrdinaryWithoutContent, 400, 'REQUEST_INVALID');

      const toOrdinaryNullUrgent = await http()
        .patch(`/api/posts/${seeded.anonymous}`)
        .auth(helper, { type: 'bearer' })
        .send({
          isAnonymous: false,
          title: 'W04 malformed toggle',
          category: 'W04_TOGGLE',
          urgent: null,
        });
      expectSafeError(toOrdinaryNullUrgent, 400, 'REQUEST_INVALID');

      const toOrdinary = await http()
        .patch(`/api/posts/${seeded.anonymous}`)
        .auth(helper, { type: 'bearer' })
        .send({
          isAnonymous: false,
          title: 'W04 ordinary after toggle',
          description: 'Synthetic ordinary restored.',
          category: 'W04_TOGGLE',
          location: '',
        });
      requireStatus(toOrdinary, 200);
      const toggled = objectBody(toOrdinary.body);
      requireCondition(toggled.isAnonymous === false, 'W04_TOGGLE_OFF');
      requireCondition(
        objectBody(toggled.user).id === fixtures.actors.helperTwo.id,
        'W04_TOGGLE_AUTHOR',
      );

      const stored = await owned.prisma.post.findUnique({
        where: { id: seeded.anonymous },
        select: {
          anonymousCategoryCode: true,
          anonymousNeedCode: true,
          anonymousQuantity: true,
        },
      });
      requireCondition(stored !== null, 'W04_TOGGLE_ROW');
      if (!stored) throw new Error('W04_TOGGLE_ROW');
      requireCondition(
        stored.anonymousCategoryCode === null &&
          stored.anonymousNeedCode === null &&
          stored.anonymousQuantity === null,
        'W04_TOGGLE_CLEARED',
      );
    });

    it('quarantines unsafe historic anonymous rows and excludes controlled-code impostors', async () => {
      const token = await login('helperTwo');
      const hidden = [
        fixtures.anonymousTitle,
        fixtures.anonymousDescription,
        fixtures.anonymousImage,
      ];
      for (const category of [
        'W00_ANONYMOUS_ONLY',
        'W04_UNSAFE',
        'W04_PSEUDO',
      ]) {
        const listing = await http()
          .get(`/api/posts?category=${category}`)
          .auth(token, { type: 'bearer' });
        requireStatus(listing, 200);
        requireCondition(
          listRows(listing.body).length === 0,
          'W04_QUARANTINE_LIST',
        );
        assertNoPrivateData(listing.body, { privateValues: hidden });
      }

      // Valid controlled codes do not make a row safe while its public category
      // column still carries private free text.
      const privateCategory = `W04_PRIVATE_CATEGORY_${nonce}`;
      const categoryOnly = await owned.prisma.post.create({
        data: {
          title: '',
          description: '',
          location: '',
          category: privateCategory,
          type: 'REQUEST',
          isAnonymous: true,
          image: null,
          tags: [],
          anonymousCategoryCode: 'FOOD',
          anonymousNeedCode: 'ITEM',
          anonymousQuantity: 2,
          neighborhoodId: neighborhoods.same,
          userId: fixtures.actors.helperTwo.id,
        },
        select: { id: true },
      });
      const categoryListing = await http()
        .get('/api/posts?category=FOOD')
        .auth(token, { type: 'bearer' });
      requireStatus(categoryListing, 200);
      requireCondition(
        !listRows(categoryListing.body).some(
          (row) => row.id === categoryOnly.id,
        ),
        'W04_PRIVATE_CATEGORY_LISTED',
      );
      const privateCategoryListing = await http()
        .get(`/api/posts?category=${encodeURIComponent(privateCategory)}`)
        .auth(token, { type: 'bearer' });
      requireStatus(privateCategoryListing, 200);
      requireCondition(
        listRows(privateCategoryListing.body).length === 0,
        'W04_PRIVATE_CATEGORY_FILTERED',
      );
      assertNoPrivateData(categoryListing.body, {
        privateValues: [privateCategory],
      });
      const categoryDetail = await http()
        .get(`/api/posts/${categoryOnly.id}`)
        .auth(token, { type: 'bearer' });
      expectSafeError(categoryDetail, 404, 'POST_RESOURCE_UNAVAILABLE');

      const detail = await http()
        .get(`/api/posts/${seeded.unsafeAnonymous}`)
        .auth(token, { type: 'bearer' });
      expectSafeError(detail, 404, 'POST_RESOURCE_UNAVAILABLE');

      const legacyDetail = await http()
        .get(`/api/posts/${fixtures.posts.anonymous}`)
        .auth(token, { type: 'bearer' });
      expectSafeError(legacyDetail, 404, 'POST_RESOURCE_UNAVAILABLE');

      const mutation = await http()
        .patch(`/api/posts/${seeded.unsafeAnonymous}`)
        .auth(token, { type: 'bearer' })
        .send({ anonymousQuantity: 9 });
      expectSafeError(mutation, 404, 'POST_RESOURCE_UNAVAILABLE');
    });
  });

  describe('coarse canonical geography', () => {
    it('computes coarse bands from the explicit origin neighborhood only', async () => {
      const token = await login('foreignUser');
      const response = await http()
        .get(
          `/api/posts?category=W04_GEO&originNeighborhoodId=${neighborhoods.same}`,
        )
        .auth(token, { type: 'bearer' });
      requireStatus(response, 200);
      const rows = listRows(response.body);
      const bands = new Map(
        rows.map((row) => [String(row.id), String(row.distanceBand)]),
      );
      requireCondition(
        bands.get(seeded.same) === 'SAME_NEIGHBORHOOD',
        'W04_BAND_SAME',
      );
      requireCondition(
        bands.get(seeded.nearby) === 'NEARBY',
        'W04_BAND_NEARBY',
      );
      requireCondition(bands.get(seeded.far) === 'FAR', 'W04_BAND_FAR');
      requireCondition(
        bands.get(seeded.noCentroid) === 'UNKNOWN',
        'W04_BAND_NO_CENTROID',
      );
      requireCondition(
        !bands.has(seeded.noNeighborhood),
        'W04_BAND_NO_NEIGHBORHOOD_ABSENT',
      );
      requireCondition(!bands.has(seeded.disabled), 'W04_BAND_DISABLED');
      requireCondition(!bands.has(seeded.archived), 'W04_BAND_ARCHIVED');
      assertNoPrivateData(response.body, {
        privateValues: fixtures.privateValues,
      });
    });

    it('never lists unknown-destination rows but keeps pre-W04 legacy detail continuity', async () => {
      const token = await login('foreignUser');
      const listing = await http()
        .get('/api/posts?category=W04_GEO')
        .auth(token, { type: 'bearer' });
      requireStatus(listing, 200);
      const listedIds = listRows(listing.body).map((row) => String(row.id));
      requireCondition(
        !listedIds.includes(seeded.noNeighborhood),
        'W04_UNKNOWN_DESTINATION_LISTED',
      );

      const noNeighborhoodDetail = await http()
        .get(`/api/posts/${seeded.noNeighborhood}`)
        .auth(token, { type: 'bearer' });
      expectSafeError(noNeighborhoodDetail, 404, 'POST_RESOURCE_UNAVAILABLE');

      // The W00 baseline owns a pre-W04 fixture without canonical geography
      // but with legacy coordinate columns; direct detail stays readable while
      // the row is never browse-listed.
      const legacyDetail = await http()
        .get(`/api/posts/${fixtures.posts.ordinary}`)
        .auth(token, { type: 'bearer' });
      requireStatus(legacyDetail, 200);
    });

    it('never invents a band without an explicit origin or centroid', async () => {
      const token = await login('foreignUser');
      const withoutOrigin = await http()
        .get('/api/posts?category=W04_GEO')
        .auth(token, { type: 'bearer' });
      requireStatus(withoutOrigin, 200);
      requireCondition(
        listRows(withoutOrigin.body).every(
          (row) => row.distanceBand === 'UNKNOWN',
        ),
        'W04_BAND_DEFAULT_UNKNOWN',
      );

      const centroidlessOrigin = await http()
        .get(
          `/api/posts?category=W04_GEO&originNeighborhoodId=${neighborhoods.noCentroid}`,
        )
        .auth(token, { type: 'bearer' });
      requireStatus(centroidlessOrigin, 200);
      const bands = new Map(
        listRows(centroidlessOrigin.body).map((row) => [
          String(row.id),
          String(row.distanceBand),
        ]),
      );
      requireCondition(
        bands.get(seeded.noCentroid) === 'SAME_NEIGHBORHOOD',
        'W04_BAND_SAME_WITHOUT_CENTROID',
      );
      requireCondition(
        bands.get(seeded.nearby) === 'UNKNOWN',
        'W04_BAND_MISSING_CENTROID',
      );
    });

    it('rejects unknown, disabled, archived and arbitrary origins safely', async () => {
      const token = await login('foreignUser');
      for (const origin of [
        randomUUID(),
        neighborhoods.disabled,
        neighborhoods.archived,
        '',
      ]) {
        const response = await http()
          .get(
            `/api/posts?category=W04_GEO&originNeighborhoodId=${encodeURIComponent(origin)}`,
          )
          .auth(token, { type: 'bearer' });
        expectSafeError(response, 400, 'POST_ORIGIN_UNAVAILABLE');
      }
    });

    it('applies the band on detail and hides posts in disabled or archived neighborhoods', async () => {
      const token = await login('foreignUser');
      const detail = await http()
        .get(
          `/api/posts/${seeded.far}?originNeighborhoodId=${neighborhoods.same}`,
        )
        .auth(token, { type: 'bearer' });
      requireStatus(detail, 200);
      requireCondition(
        objectBody(detail.body).distanceBand === 'FAR',
        'W04_BAND_DETAIL',
      );

      for (const id of [seeded.disabled, seeded.archived]) {
        const hidden = await http()
          .get(`/api/posts/${id}`)
          .auth(token, { type: 'bearer' });
        expectSafeError(hidden, 404, 'POST_RESOURCE_UNAVAILABLE');
      }
    });

    it('lists only enabled non-archived canonical neighborhoods', async () => {
      const unauthenticated = await http().get('/api/neighborhoods');
      requireStatus(unauthenticated, 401);
      assertNoPrivateData(unauthenticated.body, {
        privateValues: fixtures.privateValues,
      });

      const response = await http()
        .get('/api/neighborhoods')
        .auth(await login('foreignUser'), { type: 'bearer' });
      requireStatus(response, 200);
      const rows = listRows(response.body);
      const byId = new Map(rows.map((row) => [String(row.id), row]));
      for (const visible of [
        neighborhoods.same,
        neighborhoods.nearby,
        neighborhoods.far,
        neighborhoods.noCentroid,
      ]) {
        requireCondition(byId.has(visible), 'W04_NEIGHBORHOOD_VISIBLE');
      }
      requireCondition(
        !byId.has(neighborhoods.disabled),
        'W04_NEIGHBORHOOD_DISABLED',
      );
      requireCondition(
        !byId.has(neighborhoods.archived),
        'W04_NEIGHBORHOOD_ARCHIVED',
      );
      const same = byId.get(neighborhoods.same);
      requireCondition(
        same?.centroidLat === 33.5 && same?.centroidLng === 36.3,
        'W04_NEIGHBORHOOD_CENTROID',
      );
      requireCondition(
        same && !('lat' in same) && !('lng' in same),
        'W04_NEIGHBORHOOD_PRIVATE_KEYS',
      );
      assertNoPrivateData(response.body, {
        privateValues: fixtures.privateValues,
        forbiddenKeys: ['lat', 'lng', 'userId', 'phone'],
      });
    });
  });
});
