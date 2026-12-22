/**
 * Requests exactly as the mobile app sends them: creating a named and an
 * anonymous request, the photo upload before a named one, and applying again
 * after withdrawing.
 */
import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import { MutableUtcClock } from './helpers/test-adapters';
import { makeW07Fixture, type W07Fixture } from './helpers/w07-fixtures';
import { requireCondition, requireStatus } from './helpers/privacy.cjs';

const body = (response: { body: unknown }) =>
  response.body as Record<string, unknown>;

const JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xd9,
]);

describe('mobile request and application flow', () => {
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

  const payload = (extra: Record<string, unknown> = {}) => ({
    type: 'REQUEST',
    isAnonymous: false,
    title: 'إبرة مسكن',
    category: 'طبي',
    urgent: false,
    description: 'إبرة مسكن ألم لمريض ديسك',
    neighborhoodId: fx.neighborhoodId,
    ...extra,
  });
  const send = (path: string, token: string, data: object) =>
    fx.http().post(path).set('Authorization', token).send(data);
  const create = (extra?: Record<string, unknown>) =>
    send('/api/posts', requester, payload(extra));
  const apply = (postId: string) =>
    send('/api/swaps', helper, { postId, idempotencyKey: `mobile-${postId}` });
  const upload = (file: Buffer, filename: string, contentType: string) =>
    fx
      .http()
      .post('/api/uploads')
      .set('Authorization', requester)
      .field('visibility', 'PUBLIC')
      .field('purpose', 'REQUEST_IMAGE')
      .attach('file', file, { filename, contentType });
  const expectDetail = (
    response: { status: number; body: unknown },
    status: number,
    detail: string,
  ) => {
    requireStatus(response, status);
    requireCondition(body(response).detail === detail, `DETAIL_${detail}`);
  };

  it.each([false, true])(
    'creates a medical request (anonymous: %s)',
    async (isAnonymous) => {
      const created = await create({ isAnonymous });
      requireStatus(created, 201);
      const seen = await fx
        .http()
        .get(`/api/posts/${String(body(created).id)}`)
        .set('Authorization', helper);
      requireStatus(seen, 200);
      const post = body(seen);
      expect(post.title).toBe('إبرة مسكن');
      expect(post.category).toBe('طبي');
      expect(post.description).toBe('إبرة مسكن ألم لمريض ديسك');
      expect(post.isAnonymous).toBe(isAnonymous);
      expect('user' in post && post.user !== null).toBe(!isAnonymous);
    },
  );

  it('accepts a photo sent as generic binary and attaches it', async () => {
    const uploaded = await upload(
      JPEG,
      'photo.jpg',
      'application/octet-stream',
    );
    requireStatus(uploaded, 201);
    expect(body(uploaded).mimetype).toBe('image/jpeg');
    const created = await create({ image: body(uploaded).url });
    requireStatus(created, 201);
    expect(body(created).image).toBe(body(uploaded).url);
  });

  it('names the refused field without echoing input', async () => {
    expectDetail(await create({ title: '  ' }), 400, 'TITLE_REQUIRED');
    expectDetail(await create({ title: 7 }), 400, 'TITLE_REQUIRED');
    expectDetail(await create({ category: ' ' }), 400, 'CATEGORY_REQUIRED');
    expectDetail(
      await create({ description: { a: 1 } }),
      400,
      'DESCRIPTION_INVALID',
    );
    const stale = await create({ neighborhoodId: 'private-stale-id' });
    expectDetail(stale, 400, 'NEIGHBORHOOD_INVALID');
    expect(JSON.stringify(stale.body)).not.toContain('private-stale-id');
    expectDetail(
      await create({ isAnonymous: true, image: '/api/media/x' }),
      400,
      'ANONYMOUS_MEDIA_NOT_ALLOWED',
    );
    expectDetail(
      await upload(Buffer.from('text'), 'a.jpg', 'application/octet-stream'),
      400,
      'PHOTO_TYPE_UNSUPPORTED',
    );
    expectDetail(
      await upload(JPEG, 'a.png', 'image/png'),
      400,
      'PHOTO_TYPE_UNSUPPORTED',
    );
    expectDetail(
      await upload(
        Buffer.concat([JPEG, Buffer.alloc(5 * 1024 * 1024)]),
        'a.jpg',
        'image/jpeg',
      ),
      400,
      'PHOTO_TOO_LARGE',
    );
  });

  it.each([false, true])(
    'lets a helper withdraw and apply again (anonymous: %s)',
    async (isAnonymous) => {
      const postId = String(body(await create({ isAnonymous })).id);
      const ids = new Set<string>();
      for (let round = 0; round < 3; round++) {
        const applied = await apply(postId);
        requireStatus(applied, 201);
        const swap = body(applied);
        ids.add(String(swap.id));
        // A live application still blocks a second one.
        expectDetail(await apply(postId), 409, 'APPLICATION_ALREADY_ACTIVE');
        if (round === 2) break;
        expectDetail(
          await send(`/api/swaps/${String(swap.id)}/withdraw`, helper, {
            expectedVersion: 99,
          }),
          409,
          'VERSION_CHANGED',
        );
        requireStatus(
          await send(`/api/swaps/${String(swap.id)}/withdraw`, helper, {
            expectedVersion: swap.version,
            reason: 'USER_WITHDREW',
          }),
          201,
        );
      }
      expect(ids.size).toBe(3);
      const live = await owned.prisma.swapItem.count({
        where: { postId, status: 'PENDING' },
      });
      expect(live).toBe(1);
    },
  );

  it('needs the owner to reopen after an accepted exchange is cancelled', async () => {
    const postId = String(body(await create()).id);
    const swapId = String(body(await apply(postId)).id);
    const versionOf = async (token: string) =>
      body(
        await fx.http().get(`/api/swaps/${swapId}`).set('Authorization', token),
      ).version;
    requireStatus(
      await send(`/api/swaps/${swapId}/terms`, helper, {
        expectedVersion: await versionOf(helper),
        assistanceKind: 'DONATION',
        returnRequired: false,
        conditions: '',
      }),
      201,
    );
    requireStatus(
      await send(`/api/swaps/${swapId}/accept`, requester, {
        termsVersion: 1,
        expectedVersion: await versionOf(requester),
      }),
      201,
    );
    requireStatus(
      await send(`/api/swaps/${swapId}/cancel`, helper, {
        expectedVersion: await versionOf(helper),
      }),
      201,
    );
    expectDetail(await apply(postId), 409, 'REQUEST_NOT_OPEN');
    requireStatus(
      await send(`/api/posts/${postId}/reopen`, requester, {
        cancelledSwapId: swapId,
      }),
      201,
    );
    requireStatus(await apply(postId), 201);
  });
});
