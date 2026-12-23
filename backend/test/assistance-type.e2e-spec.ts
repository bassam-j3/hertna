import {
  REFERENCE_NEIGHBORHOODS,
  syncReferenceNeighborhoods,
} from '../src/neighborhoods/reference-neighborhoods';
import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import { MutableUtcClock } from './helpers/test-adapters';
import { makeW07Fixture, type W07Fixture } from './helpers/w07-fixtures';

type Body = Record<string, unknown>;
const TYPES = ['LOAN', 'DONATION', 'SERVICE'] as const;
const DUE = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

/** A46: the requester chooses the type of help; the helper's terms inherit it. */
describe('Requester-chosen assistance type', () => {
  let owned: OwnedApp;
  let fx: W07Fixture;
  let requester: string;
  let helper: string;

  beforeAll(async () => {
    const clock = new MutableUtcClock();
    clock.set(Date.now());
    owned = await createOwnedApp({ clock });
    fx = await makeW07Fixture(owned.prisma, owned.app.getHttpServer(), clock);
    requester = await fx.bearer(fx.requester);
    helper = await fx.bearer(fx.helper);
  }, 60_000);
  afterAll(async () => {
    await owned?.close();
  });

  const send = async (
    method: 'get' | 'post' | 'patch',
    path: string,
    token: string,
    data?: object,
  ) => {
    const request = fx.http()[method](path).set('Authorization', token);
    const response = await (data ? request.send(data) : request);
    return { status: response.status, body: response.body as Body };
  };
  const create = (extra: Body) =>
    send('post', '/api/posts', requester, {
      type: 'REQUEST',
      title: 'طلب اصطناعي',
      category: 'أدوات',
      neighborhoodId: fx.neighborhoodId,
      ...extra,
    });
  const apply = async (postId: unknown) => {
    const applied = await send('post', '/api/swaps', helper, { postId });
    expect(applied.status).toBe(201);
    return applied.body;
  };
  const propose = (swapId: unknown, terms: Body) =>
    send('post', `/api/swaps/${String(swapId)}/terms`, helper, terms);

  describe.each([false, true])('anonymous: %s', (isAnonymous) => {
    it.each(TYPES)('%s passes from the request to the terms', async (type) => {
      const created = await create({ isAnonymous, assistanceType: type });
      expect(created.status).toBe(201);
      expect(created.body.assistanceType).toBe(type);
      const id = created.body.id as string;

      const detail = await send('get', `/api/posts/${id}`, helper);
      expect(detail.body.assistanceType).toBe(type);
      if (isAnonymous) {
        expect(detail.body).not.toHaveProperty('user');
        expect(JSON.stringify(detail.body)).not.toContain(fx.requester.id);
      }
      const feed = await send('get', '/api/posts?limit=50', helper);
      expect(
        (feed.body as unknown as Body[]).find((row) => row.id === id)
          ?.assistanceType,
      ).toBe(type);

      const swap = await apply(id);
      expect(swap.assistanceType).toBe(type);

      // The helper cannot turn it into another kind of exchange.
      for (const other of TYPES.filter((kind) => kind !== type)) {
        const refused = await propose(swap.id, {
          assistanceKind: other,
          returnRequired: other === 'LOAN',
          ...(other === 'LOAN' ? { dueAt: DUE } : {}),
        });
        expect(refused.status).toBe(400);
        expect(refused.body.detail).toBe('ASSISTANCE_TYPE_MISMATCH');
      }
      // A return date is required for a loan and refused for anything else.
      const wrongDate = type === 'LOAN' ? {} : { dueAt: DUE };
      expect((await propose(swap.id, wrongDate)).status).toBe(400);

      const proposed = await propose(
        swap.id,
        type === 'LOAN' ? { dueAt: DUE } : {},
      );
      expect(proposed.status).toBe(201);
      expect(proposed.body.assistanceKind).toBe(type);
      const view = await send(
        'get',
        `/api/swaps/${String(swap.id)}`,
        requester,
      );
      expect(view.body.proposedTerms).toMatchObject({
        assistanceKind: type,
        returnRequired: type === 'LOAN',
        dueAt: type === 'LOAN' ? DUE : null,
      });
    });
  });

  it('refuses an unknown type and names the field', async () => {
    const refused = await create({ assistanceType: 'GIFT' });
    expect(refused.status).toBe(400);
    expect(refused.body.detail).toBe('ASSISTANCE_TYPE_INVALID');
  });

  it('lets the owner correct the type only while no helper is waiting', async () => {
    const { body: post } = await create({ assistanceType: 'DONATION' });
    const path = `/api/posts/${String(post.id)}`;
    const changed = await send('patch', path, requester, {
      assistanceType: 'SERVICE',
    });
    expect(changed.status).toBe(200);
    expect(changed.body.assistanceType).toBe('SERVICE');
    expect(
      (await send('patch', path, requester, { assistanceType: null })).status,
    ).toBe(400);

    await apply(post.id);
    const locked = await send('patch', path, requester, {
      assistanceType: 'LOAN',
    });
    expect(locked.status).toBe(409);
    expect(locked.body.detail).toBe('ASSISTANCE_TYPE_LOCKED');
    // Other edits, and repeating the same type, still work.
    expect(
      (
        await send('patch', path, requester, {
          assistanceType: 'SERVICE',
          urgent: true,
        })
      ).status,
    ).toBe(200);
  });

  it('keeps requests from older apps open to any kind of terms', async () => {
    const { status, body: post } = await create({});
    expect(status).toBe(201);
    expect(post.assistanceType).toBeNull();
    const swap = await apply(post.id);
    expect(swap.assistanceType).toBeNull();
    expect((await propose(swap.id, {})).status).toBe(400);
    const proposed = await propose(swap.id, {
      assistanceKind: 'LOAN',
      returnRequired: true,
      dueAt: DUE,
    });
    expect(proposed.status).toBe(201);
  });
});

describe('Reference neighborhood sync', () => {
  let owned: OwnedApp;
  beforeAll(async () => {
    owned = await createOwnedApp();
  }, 60_000);
  afterAll(async () => {
    await owned?.close();
  });

  it('adds the four cities to a used database without replacing its rows', async () => {
    const { prisma } = owned;
    const before = (
      await prisma.neighborhood.findMany({ select: { id: true } })
    ).map((row) => row.id);
    // As the first demo seed left them: suffixed slug, city inside the name.
    const old = await prisma.neighborhood.create({
      data: {
        city: 'حماة',
        name: 'الحاضر - حماة',
        slug: 'hama-hader-demo-1a2b3c4d',
        pilotEnabled: true,
        centroidLat: 35.1385,
        centroidLng: 36.753,
      },
    });
    const disabled = await prisma.neighborhood.create({
      data: { city: 'حمص', name: 'الوعر', slug: 'homs-waer' },
    });
    try {
      const total = REFERENCE_NEIGHBORHOODS.length;
      expect(await syncReferenceNeighborhoods(prisma)).toEqual({
        created: total - 2,
        updated: 2,
        unchanged: 0,
      });
      expect(await syncReferenceNeighborhoods(prisma)).toEqual({
        created: 0,
        updated: 0,
        unchanged: total,
      });
      expect(
        await prisma.neighborhood.findUniqueOrThrow({ where: { id: old.id } }),
      ).toMatchObject({ name: 'الحاضر', slug: old.slug, pilotEnabled: true });
      // An operator's decision to disable a row stands.
      expect(
        await prisma.neighborhood.findUniqueOrThrow({
          where: { id: disabled.id },
        }),
      ).toMatchObject({ pilotEnabled: false, centroidLat: 34.738 });
    } finally {
      // The other suites count neighborhoods on this shared test database.
      await prisma.neighborhood.deleteMany({
        where: { id: { notIn: before } },
      });
    }
  }, 60_000);
});
