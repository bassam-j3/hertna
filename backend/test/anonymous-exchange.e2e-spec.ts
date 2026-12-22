import { randomUUID } from 'node:crypto';
import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import { MutableUtcClock } from './helpers/test-adapters';
import { makeW07Fixture, type W07Fixture } from './helpers/w07-fixtures';
import {
  assertNoPrivateData,
  requireStatus,
  requireCondition,
} from './helpers/privacy.cjs';
import { SwapStatus } from '@prisma/client';
import { anonymousPostContent } from '../src/common/projections/post.projections';
import { OutboxDeliveryService } from '../src/outbox/outbox-delivery.service';

/**
 * A41: helpers may apply to an anonymous request. The exchange links the two
 * accounts server-side only; nothing the helper (or an unrelated user) can
 * reach names, identifies or locates the anonymous requester, and identity or
 * contact flows only through an explicit consent grant.
 */

function body(response: { body: unknown }): Record<string, unknown> {
  const value = response.body;
  requireCondition(
    !!value && typeof value === 'object' && !Array.isArray(value),
    'A41_SHAPE',
  );
  return value as Record<string, unknown>;
}

function rows(value: unknown): Record<string, unknown>[] {
  requireCondition(Array.isArray(value), 'A41_LIST');
  return value as Record<string, unknown>[];
}

// Requester identity fields that no helper-reachable projection may carry.
const FORBIDDEN_KEYS = [
  'userId',
  'authorId',
  'borrowerId',
  'lenderId',
  'targetUserId',
  'ownerId',
  'recipientId',
  'user',
  'author',
  'avatar',
  'bio',
];

/** Rating rows legitimately carry their own author's display fields. */
function probeValues(payload: unknown, values: string[]): void {
  assertNoPrivateData(payload, { privateValues: values });
}

describe('A41 helpers apply to anonymous requests without de-anonymization', () => {
  let owned: OwnedApp;
  let fx: W07Fixture;
  let clock: MutableUtcClock;
  const nonce = randomUUID().replace(/-/g, '').slice(0, 12);
  const requesterName = `A41 anonymous requester ${nonce}`;
  const requesterAvatar = `/uploads/A41_PRIVATE_AVATAR_${nonce}.png`;
  const requesterBio = `A41 private requester bio ${nonce}`;
  let requesterPrivate: string[] = [];

  const syncClock = () => clock.set(Date.now());
  const delivery = (): OutboxDeliveryService =>
    owned.app.get(OutboxDeliveryService);

  async function drainOutbox(): Promise<void> {
    for (let pass = 0; pass < 50; pass += 1) {
      syncClock();
      const summary = await delivery().run();
      const activity =
        summary.fannedOut +
        summary.delivered +
        summary.retried +
        summary.invalidated +
        summary.skipped;
      if (activity === 0) return;
    }
    requireCondition(false, 'A41_OUTBOX_NOT_DRAINED');
  }

  /** Recursive probe: no requester identifier anywhere in the payload. */
  function probe(payload: unknown, extraForbidden: string[] = []): void {
    assertNoPrivateData(payload, {
      privateValues: requesterPrivate,
      forbiddenKeys: [...FORBIDDEN_KEYS, ...extraForbidden],
    });
  }

  async function createAnonymousRequest(quantity = 2): Promise<string> {
    const created = await fx
      .http()
      .post('/api/posts')
      .set('Authorization', await fx.bearer(fx.requester))
      .send({
        isAnonymous: true,
        anonymousCategoryCode: 'FOOD',
        anonymousNeedCode: 'ITEM',
        anonymousQuantity: quantity,
        neighborhoodId: fx.neighborhoodId,
      });
    requireStatus(created, 201);
    requireCondition(body(created).viewerIsOwner === true, 'A41_CREATE_OWNER');
    return body(created).id as string;
  }

  async function apply(postId: string, actor = fx.helper) {
    return fx
      .http()
      .post('/api/swaps')
      .set('Authorization', await fx.bearer(actor))
      .send({ postId });
  }

  async function step(
    swapId: string,
    action: string,
    actor: W07Fixture['requester'],
    payload: Record<string, unknown>,
  ) {
    const response = await fx
      .http()
      .post(`/api/swaps/${swapId}/${action}`)
      .set('Authorization', await fx.bearer(actor))
      .send(payload);
    requireStatus(response, 201);
    return response;
  }

  async function helperView(swapId: string) {
    const response = await fx
      .http()
      .get(`/api/swaps/${swapId}`)
      .set('Authorization', await fx.bearer(fx.helper));
    requireStatus(response, 200);
    probe(response.body, ['postId']);
    return body(response);
  }

  async function acceptService(swapId: string): Promise<void> {
    await step(swapId, 'terms', fx.helper, {
      assistanceKind: 'SERVICE',
      returnRequired: false,
      conditions: 'A41 structured help.',
      plannedStartAt: new Date(Date.now() + 3_600_000).toISOString(),
      dueAt: null,
    });
    await helperView(swapId);
    await step(swapId, 'accept', fx.requester, {
      termsVersion: 1,
      expectedVersion: 1,
    });
  }

  beforeAll(async () => {
    clock = new MutableUtcClock();
    clock.set(Date.now());
    owned = await createOwnedApp({ clock });
    fx = await makeW07Fixture(owned.prisma, owned.app.getHttpServer(), clock);
    await owned.prisma.user.update({
      where: { id: fx.requester.id },
      data: { name: requesterName, avatar: requesterAvatar, bio: requesterBio },
    });
    requesterPrivate = [
      fx.requester.id,
      fx.requester.phone,
      requesterName,
      requesterAvatar,
      requesterBio,
    ];
    await drainOutbox();
  });

  afterAll(async () => {
    await owned?.close();
  });

  it('lets a helper apply and complete an exchange while every reachable response stays alias-only', async () => {
    const postId = await createAnonymousRequest();
    const generatedTitle = anonymousPostContent('FOOD', 'ITEM', 2).title;

    // The anonymous request itself stays structured for the helper.
    const detail = await fx
      .http()
      .get(`/api/posts/${postId}`)
      .set('Authorization', await fx.bearer(fx.helper));
    requireStatus(detail, 200);
    requireCondition(body(detail).title === generatedTitle, 'A41_POST_TITLE');
    requireCondition(
      body(detail).viewerIsOwner === false,
      'A41_HELPER_NOT_OWNER',
    );
    probe(detail.body);

    // The author recognises their own anonymous request, in detail and feed,
    // without any author field being added.
    const ownDetail = await fx
      .http()
      .get(`/api/posts/${postId}`)
      .set('Authorization', await fx.bearer(fx.requester));
    requireStatus(ownDetail, 200);
    requireCondition(
      body(ownDetail).viewerIsOwner === true,
      'A41_OWNER_DETAIL',
    );
    for (const key of ['user', 'userId', 'author', 'authorId']) {
      requireCondition(!(key in body(ownDetail)), 'A41_OWNER_NO_AUTHOR_KEY');
    }
    for (const actor of [fx.requester, fx.helper, fx.outsider]) {
      const feed = await fx
        .http()
        .get('/api/posts?category=FOOD')
        .set('Authorization', await fx.bearer(actor));
      requireStatus(feed, 200);
      const row = rows(feed.body).find((item) => item.id === postId);
      // The Home feed never shows the caller's own requests.
      if (actor === fx.requester) {
        requireCondition(!row, 'A41_FEED_OWN_ROW_HIDDEN');
        continue;
      }
      requireCondition(!!row, 'A41_FEED_ROW');
      requireCondition(row?.viewerIsOwner === false, 'A41_FEED_VIEWER_OWNER');
      probeValues(feed.body, requesterPrivate);
    }

    // The helper can apply; the snapshot carries only the alias and the
    // generated title.
    const applied = await apply(postId);
    requireStatus(applied, 201);
    probe(applied.body, ['postId']);
    const created = body(applied);
    const swapId = created.id as string;
    requireCondition(created.title === generatedTitle, 'A41_SWAP_TITLE');
    requireCondition(created.myRole === 'helper', 'A41_SWAP_ROLE');
    requireCondition(
      (created.counterpart as Record<string, unknown>).alias === 'requester' &&
        Object.keys(created.counterpart as object).length === 1,
      'A41_SWAP_ALIAS',
    );
    const stored = await owned.prisma.swapItem.findUniqueOrThrow({
      where: { id: swapId },
      select: { title: true, requestSnapshot: true },
    });
    requireCondition(stored.title === generatedTitle, 'A41_STORED_TITLE');
    requireCondition(
      (stored.requestSnapshot as Record<string, unknown>)?.title ===
        generatedTitle,
      'A41_STORED_SNAPSHOT',
    );

    // Both sides see the exchange in their own lists.
    const requesterSwaps = await fx
      .http()
      .get('/api/swaps/my-swaps')
      .set('Authorization', await fx.bearer(fx.requester));
    requireStatus(requesterSwaps, 200);
    requireCondition(
      rows(body(requesterSwaps).asBorrower).some((row) => row.id === swapId),
      'A41_REQUESTER_LIST',
    );
    const helperSwaps = await fx
      .http()
      .get('/api/swaps/my-swaps')
      .set('Authorization', await fx.bearer(fx.helper));
    requireStatus(helperSwaps, 200);
    requireCondition(
      rows(body(helperSwaps).asLender).some((row) => row.id === swapId),
      'A41_HELPER_LIST',
    );
    probe(helperSwaps.body, ['postId']);

    await acceptService(swapId);
    await helperView(swapId);

    // Acceptance alone discloses nothing: no consent grant, no counterpart data.
    const disclosures = await fx
      .http()
      .get(`/api/swaps/${swapId}/counterpart-disclosures`)
      .set('Authorization', await fx.bearer(fx.helper));
    requireStatus(disclosures, 200);
    requireCondition(
      Object.keys(body(disclosures)).length === 0,
      'A41_NO_IMPLICIT_DISCLOSURE',
    );
    probe(disclosures.body);

    for (const action of ['handover', 'fulfillment']) {
      const expectedVersion = action === 'handover' ? 2 : 3;
      for (const actor of [fx.requester, fx.helper]) {
        await step(swapId, action, actor, {
          termsVersion: 1,
          expectedVersion,
        });
      }
      await helperView(swapId);
    }
    const completed = await owned.prisma.swapItem.findUniqueOrThrow({
      where: { id: swapId },
      select: { status: true, verifiedCompletedAt: true },
    });
    requireCondition(
      completed.status === SwapStatus.COMPLETED &&
        completed.verifiedCompletedAt !== null,
      'A41_COMPLETED',
    );

    // Notifications the helper receives are generic, recipient-scoped copy.
    await drainOutbox();
    const notifications = await fx
      .http()
      .get('/api/notifications')
      .set('Authorization', await fx.bearer(fx.helper));
    requireStatus(notifications, 200);
    const exchangeNotices = rows(notifications.body).filter(
      (row) => row.deepLink === `/exchanges/${swapId}`,
    );
    requireCondition(exchangeNotices.length > 0, 'A41_HELPER_NOTICES');
    requireCondition(
      exchangeNotices.some((row) => row.title === 'قبول عرض المساعدة'),
      'A41_ARABIC_NOTICE',
    );
    probe(notifications.body);

    // Ratings are kept in both directions but never surface where they could
    // tie the anonymous requester to the exchange.
    const helperRating = await fx
      .http()
      .post('/api/ratings')
      .set('Authorization', await fx.bearer(fx.helper))
      .send({ swapId, rating: 4, comment: 'A41 helper rating.' });
    requireStatus(helperRating, 201);
    probeValues(helperRating.body, requesterPrivate);
    const helperRatingId = body(helperRating).id as string;
    const requesterRating = await fx
      .http()
      .post('/api/ratings')
      .set('Authorization', await fx.bearer(fx.requester))
      .send({ swapId, rating: 5, comment: 'A41 requester rating.' });
    requireStatus(requesterRating, 201);
    const requesterRatingId = body(requesterRating).id as string;
    const stored2 = await owned.prisma.rating.findUniqueOrThrow({
      where: { id: helperRatingId },
      select: { targetUserId: true },
    });
    requireCondition(
      stored2.targetUserId === fx.requester.id,
      'A41_RATING_STORED',
    );

    for (const actor of [fx.helper, fx.outsider]) {
      const list = await fx
        .http()
        .get('/api/ratings')
        .set('Authorization', await fx.bearer(actor));
      requireStatus(list, 200);
      const ids = rows(list.body).map((row) => row.id);
      requireCondition(
        !ids.includes(helperRatingId) && !ids.includes(requesterRatingId),
        'A41_RATING_LIST_LINK',
      );
      probeValues(list.body, requesterPrivate);
    }

    // The anonymous requester's received rating moves no public aggregate.
    const requesterReputation = await fx
      .http()
      .get(`/api/ratings/users/${fx.requester.id}/reputation`)
      .set('Authorization', await fx.bearer(fx.outsider));
    requireStatus(requesterReputation, 200);
    requireCondition(
      body(requesterReputation).ratingCount === 0 &&
        body(requesterReputation).ratingAverage === null,
      'A41_REQUESTER_AGGREGATE',
    );
    // The helper is not anonymous: their completed help and received rating
    // count, and their reputation reveals nothing about the requester.
    const helperReputation = await fx
      .http()
      .get(`/api/ratings/users/${fx.helper.id}/reputation`)
      .set('Authorization', await fx.bearer(fx.outsider));
    requireStatus(helperReputation, 200);
    requireCondition(
      body(helperReputation).completedHelpCount === 1 &&
        body(helperReputation).ratingCount === 1,
      'A41_HELPER_AGGREGATE',
    );
    probeValues(helperReputation.body, requesterPrivate);
  });

  it('keeps a dispute on an anonymous exchange alias-only for the helper', async () => {
    const postId = await createAnonymousRequest(3);
    const applied = await apply(postId);
    requireStatus(applied, 201);
    const swapId = body(applied).id as string;
    await acceptService(swapId);

    const caseId = await fx.openCase(swapId);
    const submission = await fx
      .http()
      .post(`/api/disputes/${caseId}/submissions`)
      .set('Authorization', await fx.bearer(fx.requester))
      .send({
        source: 'SELF',
        visibility: 'SHARED',
        redactedSummary: 'A41 shared requester summary.',
      });
    requireStatus(submission, 201);

    const view = await fx
      .http()
      .get(`/api/disputes/${caseId}`)
      .set('Authorization', await fx.bearer(fx.helper));
    requireStatus(view, 200);
    const caseBody = body(view);
    requireCondition(caseBody.openedById === 'requester', 'A41_CASE_OPENER');
    requireCondition(
      rows(caseBody.submissions).some((row) => row.authorId === 'requester'),
      'A41_CASE_SUBMISSION_ALIAS',
    );
    assertNoPrivateData(view.body, { privateValues: requesterPrivate });
    await helperView(swapId);
  });

  it('shares identity only through an explicit consent grant', async () => {
    const postId = await createAnonymousRequest(4);
    const applied = await apply(postId);
    requireStatus(applied, 201);
    const swapId = body(applied).id as string;
    await acceptService(swapId);

    const disclosed = await fx
      .http()
      .put(`/api/swaps/${swapId}/disclosures/IDENTITY`)
      .set('Authorization', await fx.bearer(fx.requester))
      .send({});
    requireStatus(disclosed, 200);
    // A prepared snapshot is not a grant.
    const beforeGrant = await fx
      .http()
      .get(`/api/swaps/${swapId}/counterpart-disclosures`)
      .set('Authorization', await fx.bearer(fx.helper));
    requireStatus(beforeGrant, 200);
    requireCondition(
      Object.keys(body(beforeGrant)).length === 0,
      'A41_SNAPSHOT_NOT_GRANT',
    );

    const granted = await fx
      .http()
      .put(`/api/swaps/${swapId}/consents/IDENTITY`)
      .set('Authorization', await fx.bearer(fx.requester))
      .send({});
    requireStatus(granted, 200);
    const afterGrant = await fx
      .http()
      .get(`/api/swaps/${swapId}/counterpart-disclosures`)
      .set('Authorization', await fx.bearer(fx.helper));
    requireStatus(afterGrant, 200);
    const identity = body(afterGrant).IDENTITY as Record<string, unknown>;
    requireCondition(identity?.name === requesterName, 'A41_GRANTED_NAME');
    // The grant shares exactly the name/avatar snapshot: still no account ID
    // or phone, and the exchange snapshot itself stays alias-only.
    assertNoPrivateData(afterGrant.body, {
      privateValues: [fx.requester.id, fx.requester.phone, requesterBio],
    });
    await helperView(swapId);
  });

  it('refuses to publish the author of an anonymous request that has an application', async () => {
    const postId = await createAnonymousRequest(5);
    requireStatus(await apply(postId), 201);
    const toggled = await fx
      .http()
      .patch(`/api/posts/${postId}`)
      .set('Authorization', await fx.bearer(fx.requester))
      .send({
        isAnonymous: false,
        title: 'A41 de-anonymized title',
        category: 'A41_TEST',
      });
    requireStatus(toggled, 409);
    const row = await owned.prisma.post.findUniqueOrThrow({
      where: { id: postId },
      select: { isAnonymous: true },
    });
    requireCondition(row.isAnonymous, 'A41_STILL_ANONYMOUS');
  });

  it('teaches an unrelated user nothing about the anonymous exchange', async () => {
    const postId = await createAnonymousRequest(6);
    const applied = await apply(postId);
    requireStatus(applied, 201);
    const swapId = body(applied).id as string;
    await acceptService(swapId);
    const caseId = await fx.openCase(swapId);
    const outsider = await fx.bearer(fx.outsider);

    const probes = [
      { path: `/api/swaps/${swapId}`, statuses: [403, 404] },
      {
        path: `/api/swaps/${swapId}/counterpart-disclosures`,
        statuses: [403, 404],
      },
      { path: `/api/disputes/${caseId}`, statuses: [403, 404] },
      { path: '/api/swaps/my-swaps', statuses: [200] },
      { path: '/api/ratings', statuses: [200] },
      { path: '/api/notifications', statuses: [200] },
      { path: `/api/posts/${postId}`, statuses: [200] },
      {
        path: `/api/ratings/users/${fx.requester.id}/reputation`,
        statuses: [200],
      },
    ];
    for (const { path, statuses } of probes) {
      const response = await fx.http().get(path).set('Authorization', outsider);
      requireStatus(response, statuses);
      const isReputation = path.includes('/reputation');
      // The reputation probe necessarily echoes the ID it was asked about.
      probeValues(
        response.body,
        isReputation
          ? requesterPrivate.filter((value) => value !== fx.requester.id)
          : [...requesterPrivate, swapId],
      );
    }
    const outsiderRating = await fx
      .http()
      .post('/api/ratings')
      .set('Authorization', outsider)
      .send({ swapId, rating: 1 });
    requireStatus(outsiderRating, [403, 404, 409]);
    assertNoPrivateData(outsiderRating.body, {
      privateValues: requesterPrivate,
    });
  });

  it('still refuses applications to unsafe historic anonymous rows', async () => {
    const unsafe = await owned.prisma.post.create({
      data: {
        title: `A41 PRIVATE TITLE ${nonce}`,
        description: `A41 PRIVATE TEXT ${nonce}`,
        location: '',
        category: 'FOOD',
        type: 'REQUEST',
        isAnonymous: true,
        image: null,
        tags: [],
        anonymousCategoryCode: 'FOOD',
        anonymousNeedCode: 'ITEM',
        anonymousQuantity: 1,
        neighborhoodId: fx.neighborhoodId,
        userId: fx.requester.id,
      },
      select: { id: true },
    });
    const refused = await apply(unsafe.id);
    requireStatus(refused, 404);
    assertNoPrivateData(refused.body, {
      privateValues: [...requesterPrivate, `A41 PRIVATE TEXT ${nonce}`],
    });
  });

  it('stores and returns an anonymous request with its own Arabic title and description', async () => {
    const title = 'حليب أطفال لرضيع';
    const description = 'نحتاج علبتين هذا الأسبوع، والاستلام مساءً.';
    const requester = await fx.bearer(fx.requester);
    const helper = await fx.bearer(fx.helper);
    const payload = {
      isAnonymous: true,
      title: `  ${title} `,
      description,
      category: 'طعام',
      urgent: true,
      neighborhoodId: fx.neighborhoodId,
    };
    const createWith = (overrides: Record<string, unknown>) =>
      fx
        .http()
        .post('/api/posts')
        .set('Authorization', requester)
        .send({ ...payload, ...overrides });

    const created = await createWith({});
    requireStatus(created, 201);
    probe(created.body);
    requireCondition(body(created).viewerIsOwner === true, 'A42_OWNER');
    const postId = body(created).id as string;

    const stored = await owned.prisma.post.findUniqueOrThrow({
      where: { id: postId },
    });
    requireCondition(
      stored.title === title &&
        stored.description === description &&
        stored.category === 'طعام' &&
        stored.isAnonymous &&
        stored.anonymousCategoryCode === null &&
        stored.recordContract === 'PILOT',
      'A42_STORED',
    );

    // Detail, feed and text search return the text and never the author.
    const query = encodeURIComponent('حليب أطفال');
    for (const path of [
      `/api/posts/${postId}`,
      '/api/posts?limit=50',
      `/api/posts?search=${query}`,
      `/api/posts?category=${encodeURIComponent('طعام')}`,
    ]) {
      const response = await fx.http().get(path).set('Authorization', helper);
      requireStatus(response, 200);
      const row = Array.isArray(response.body)
        ? rows(response.body).find((item) => item.id === postId)
        : body(response);
      requireCondition(!!row, 'A42_ROW');
      requireCondition(
        row?.title === title &&
          row?.description === description &&
          row?.category === 'طعام' &&
          row?.isAnonymous === true &&
          row?.viewerIsOwner === false,
        'A42_TEXT',
      );
      probe(row);
      probeValues(response.body, requesterPrivate);
    }
    // Searching for the author's name must not find the request.
    const byName = await fx
      .http()
      .get(`/api/posts?search=${encodeURIComponent(requesterName)}`)
      .set('Authorization', helper);
    requireStatus(byName, 200);
    requireCondition(rows(byName.body).length === 0, 'A42_NAME_SEARCH');

    // The author can edit the text, but media, tags, location and the old
    // controlled codes stay refused on both create and edit.
    const patch = (changes: Record<string, unknown>) =>
      fx
        .http()
        .patch(`/api/posts/${postId}`)
        .set('Authorization', requester)
        .send(changes);
    const edited = await patch({ description: 'علبة واحدة تكفي.' });
    requireStatus(edited, 200);
    requireCondition(
      body(edited).title === title &&
        body(edited).description === 'علبة واحدة تكفي.' &&
        body(edited).isAnonymous === true,
      'A42_EDITED',
    );
    probe(edited.body);
    for (const refused of [
      { image: '/api/media/x' },
      { tags: ['x'] },
      { location: 'شارع' },
      { anonymousCategoryCode: 'FOOD' },
    ]) {
      requireStatus(await createWith(refused), 400);
      requireStatus(await patch(refused), 400);
    }
    requireStatus(await createWith({ title: '   ' }), 400);

    // An exchange on it shows the helper the title and nothing about the author.
    const applied = await apply(postId);
    requireStatus(applied, 201);
    requireCondition(body(applied).title === title, 'A42_SWAP_TITLE');
    probe(applied.body, ['postId']);
    await acceptService(body(applied).id as string);
    const view = await helperView(body(applied).id as string);
    requireCondition(view.title === title, 'A42_SWAP_VIEW_TITLE');
  });

  it('keeps the database guard on anonymous requests', async () => {
    const base = {
      title: 'عنوان',
      description: '',
      location: '',
      category: 'طعام',
      type: 'REQUEST' as const,
      isAnonymous: true,
      recordContract: 'PILOT' as const,
      availability: 'OPEN' as const,
      version: 1,
      neighborhoodId: fx.neighborhoodId,
      userId: fx.requester.id,
    };
    for (const unsafe of [
      { title: ' ' },
      { image: '/x.png' },
      { tags: ['x'] },
      { location: 'x' },
      { lat: 33.5, lng: 36.3 },
      {
        anonymousCategoryCode: 'FOOD',
        anonymousNeedCode: 'ITEM',
        anonymousQuantity: 1,
      },
    ]) {
      const message = await owned.prisma.post
        .create({ data: { ...base, ...unsafe } })
        .then(
          () => 'ACCEPTED',
          (error: unknown) => String(error),
        );
      requireCondition(
        message.includes('w02_post_pilot_contract'),
        'A42_DB_GUARD',
      );
    }
    // Historic (non-PILOT) anonymous free text stays hidden.
    const historic = await owned.prisma.post.create({
      data: {
        ...base,
        recordContract: 'QUARANTINED',
        availability: null,
        version: null,
      },
      select: { id: true },
    });
    const hidden = await fx
      .http()
      .get(`/api/posts/${historic.id}`)
      .set('Authorization', await fx.bearer(fx.helper));
    requireStatus(hidden, 404);
  });
});
