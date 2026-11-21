import request from 'supertest';
import { JwtService } from '@nestjs/jwt';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import {
  makePilotFixtures,
  resetPilotFixtures,
  clearPilotFixtures,
  assertFixtureOwnership,
  type ActorAlias,
  type PilotFixtures,
} from './helpers/pilot-fixtures';
import {
  assertNoPrivateData,
  requireStatus,
  requireCondition,
  type PrivacyOptions,
} from './helpers/privacy.cjs';

function objectBody(value: unknown): Record<string, unknown> {
  requireCondition(
    value && typeof value === 'object' && !Array.isArray(value),
    'W00_RESPONSE_SHAPE',
  );
  return value as Record<string, unknown>;
}

describe('W00 real AppModule/Prisma/Passport security baseline', () => {
  let owned: OwnedApp;
  let fixtures: PilotFixtures;
  const tokens = new Map<ActorAlias, string>();
  beforeAll(async () => {
    owned = await createOwnedApp();
    fixtures = await makePilotFixtures();
  });
  beforeEach(async () => {
    await resetPilotFixtures(owned.prisma, fixtures);
    tokens.clear();
    owned.storage.clear();
  });
  afterAll(async () => {
    await owned?.close();
  });

  const http = () => request(owned.app.getHttpServer());
  const safe = (response: { body: unknown }, options: PrivacyOptions = {}) =>
    assertNoPrivateData(response.body, {
      ...options,
      privateValues: [
        ...fixtures.privateValues,
        ...(options.privateValues ?? []),
      ],
    });
  const safeAccountIds = (
    response: { body: unknown },
    identifierAllowances: { path: (string | number)[]; value: string }[] = [],
    options: PrivacyOptions = {},
  ) => {
    // Separate from normal browse: account IDs are private in participant/
    // owner/moderator audits except at these explicitly authorized paths.
    const audienceOptions = {
      ...options,
      identifierAllowances,
      privateValues: [
        ...Object.values(fixtures.actors).map((actor) => actor.id),
        ...(options.privateValues ?? []),
      ],
    };
    safe(response, audienceOptions);
  };
  async function login(alias: ActorAlias = 'requester'): Promise<string> {
    const cached = tokens.get(alias);
    if (cached) return cached;
    const actor = fixtures.actors[alias];
    const response = await http()
      .post('/api/auth/login')
      .send({ phone: actor.phone, password: actor.password });
    requireStatus(response, 201);
    const token = objectBody(response.body).token;
    requireCondition(
      typeof token === 'string' && token.length > 0,
      'W00_LOGIN_FIXTURE_FAILED',
    );
    fixtures.privateValues.push(token);
    tokens.set(alias, token);
    return token;
  }
  async function alterActor(
    alias: ActorAlias,
    data: { status?: string; userType?: string },
  ) {
    assertFixtureOwnership(fixtures);
    await owned.prisma.user.update({
      where: { id: fixtures.actors[alias].id },
      data,
    });
  }

  describe('legitimately issued tokens and current account/role records', () => {
    it.each(['missing', 'blank'])(
      'AppModule refuses missing or blank signing configuration without dotenv fallback: %s',
      (kind) => {
        const result = spawnSync(
          process.execPath,
          [path.join(__dirname, 'owned-db/probe-signing.cjs'), 'app', kind],
          {
            env: process.env,
            stdio: 'pipe',
            timeout: 15000,
            windowsHide: true,
          },
        );
        requireCondition(
          result.status === 0,
          'W00_SIGNING_CONFIG_NOT_REQUIRED',
        );
      },
    );
    it.each(['missing', 'blank'])(
      'real Passport strategy separately refuses missing or blank signing configuration: %s',
      (kind) => {
        const result = spawnSync(
          process.execPath,
          [
            path.join(__dirname, 'owned-db/probe-signing.cjs'),
            'strategy',
            kind,
          ],
          {
            env: process.env,
            stdio: 'pipe',
            timeout: 15000,
            windowsHide: true,
          },
        );
        requireCondition(
          result.status === 0,
          'W00_SIGNING_CONFIG_NOT_REQUIRED',
        );
      },
    );
    it('retained issued token is denied on reads immediately after DB blocking', async () => {
      const token = await login();
      await alterActor('requester', { status: 'blocked' });
      const response = await http()
        .get('/api/posts')
        .auth(token, { type: 'bearer' });
      requireStatus(response, [401, 403]);
      safe(response);
    });
    it('retained issued token is denied on mutations immediately after DB blocking', async () => {
      const token = await login();
      await alterActor('requester', { status: 'blocked' });
      const response = await http()
        .patch('/api/users/me')
        .auth(token, { type: 'bearer' })
        .send({ name: 'W00 must not be applied' });
      requireStatus(response, [401, 403]);
      safe(response);
    });
    it.each(['GET', 'PATCH'])(
      'retained issued token is denied after account deletion: %s',
      async (method) => {
        const token = await login();
        assertFixtureOwnership(fixtures);
        await clearPilotFixtures(owned.prisma, fixtures);
        const response =
          method === 'GET'
            ? await http().get('/api/auth/me').auth(token, { type: 'bearer' })
            : await http()
                .patch('/api/users/me')
                .auth(token, { type: 'bearer' })
                .send({ bio: 'W00 denied mutation' });
        requireStatus(response, 401);
        safe(response);
      },
    );
    it('blocked account cannot log in with its correct synthetic password', async () => {
      const actor = fixtures.actors.blocked;
      const response = await http()
        .post('/api/auth/login')
        .send({ phone: actor.phone, password: actor.password });
      requireStatus(response, [401, 403]);
      safe(response);
    });
    it('legacy admin cannot log in as an approved account role', async () => {
      const actor = fixtures.actors.legacyAdmin;
      const response = await http()
        .post('/api/auth/login')
        .send({ phone: actor.phone, password: actor.password });
      requireStatus(response, [401, 403]);
      safe(response);
    });
    it('real Super Admin block API immediately denies a retained requester token on reads and mutations', async () => {
      const token = await login();
      const blocked = await http()
        .patch(`/api/admin/users/${fixtures.actors.requester.id}/block`)
        .auth(await login('superAdmin'), { type: 'bearer' });
      requireStatus(blocked, 200);
      safe(blocked);
      const read = await http()
        .get('/api/posts')
        .auth(token, { type: 'bearer' });
      requireStatus(read, [401, 403]);
      safe(read);
      const mutation = await http()
        .patch('/api/users/me')
        .auth(token, { type: 'bearer' })
        .send({ bio: 'W00 must remain denied' });
      requireStatus(mutation, [401, 403]);
      safe(mutation);
    });
    it('unknown phone and wrong password fail without echoing fixture secrets', async () => {
      const actor = fixtures.actors.requester;
      const response = await http().post('/api/auth/login').send({
        phone: actor.phone,
        password: 'W00 intentionally incorrect password',
      });
      requireStatus(response, 401);
      safe(response);
      const unknown = await http()
        .post('/api/auth/login')
        .send({ phone: '+15559999999', password: actor.password });
      requireStatus(unknown, 401);
      safe(unknown);
    });
    it('missing bearer token is rejected by Passport', async () => {
      const response = await http().get('/api/auth/me');
      requireStatus(response, 401);
      safe(response);
    });
    it('bad signature is rejected by Passport', async () => {
      const token = owned.app
        .get(JwtService)
        .sign(
          { sub: fixtures.actors.requester.id },
          { secret: 'W00-forged-signature-not-the-runner-secret' },
        );
      const response = await http()
        .get('/api/auth/me')
        .auth(token, { type: 'bearer' });
      requireStatus(response, 401);
      safe(response);
    });
    it('expired subject token is rejected without waiting or changing the production clock', async () => {
      const token = owned.app
        .get(JwtService)
        .sign({ sub: fixtures.actors.requester.id }, { expiresIn: -1 });
      const response = await http()
        .get('/api/auth/me')
        .auth(token, { type: 'bearer' });
      requireStatus(response, 401);
      safe(response);
    });
    it.each([
      ['missing subject', {}],
      ['empty subject', { sub: '' }],
      ['non-string subject', { sub: 42 }],
      ['unknown subject', { sub: 'W00-nonexistent-subject' }],
    ])(
      'invalid JWT subject is a safe 401, never a database 500: %s',
      async (_name, payload) => {
        const token = owned.app.get(JwtService).sign(payload);
        const response = await http()
          .get('/api/auth/me')
          .auth(token, { type: 'bearer' });
        requireStatus(response, 401);
        safe(response);
      },
    );
    it('current role demotion takes effect on a retained token', async () => {
      const token = await login('committee');
      await alterActor('committee', { userType: 'user' });
      const response = await http()
        .get('/api/admin/users')
        .auth(token, { type: 'bearer' });
      requireStatus(response, 403);
      safe(response);
    });
    it('current Super Admin role, not the old issued-token role, authorizes a global safe list', async () => {
      const token = await login();
      await alterActor('requester', { userType: 'super_admin' });
      const response = await http()
        .get('/api/admin/users')
        .auth(token, { type: 'bearer' });
      requireStatus(response, 200);
      safe(response);
    });
    it('an unknown current role fails closed instead of becoming a regular authenticated actor', async () => {
      const token = await login();
      await alterActor('requester', { userType: 'W00_unknown_role' });
      const response = await http()
        .get('/api/posts')
        .auth(token, { type: 'bearer' });
      requireStatus(response, [401, 403]);
      safe(response);
    });
    it('inactive current account status fails closed', async () => {
      const token = await login();
      await alterActor('requester', { status: 'suspended' });
      const response = await http()
        .get('/api/auth/me')
        .auth(token, { type: 'bearer' });
      requireStatus(response, [401, 403]);
      safe(response);
    });
  });

  describe('recursive key AND distinctive value containment, including successful mutations', () => {
    it('legacy login token has only its explicit root transport allowance and owner phone path', async () => {
      const actor = fixtures.actors.requester;
      const response = await http()
        .post('/api/auth/login')
        .send({ phone: actor.phone, password: actor.password });
      requireStatus(response, 201);
      const token = objectBody(response.body).token;
      requireCondition(typeof token === 'string', 'W00_LOGIN_FIXTURE_FAILED');
      safe(response, {
        legacyLoginToken: token,
        ownerPhone: { path: ['user', 'phone'], value: actor.phone },
      });
      safeAccountIds(response, [{ path: ['user', 'id'], value: actor.id }], {
        legacyLoginToken: token,
        ownerPhone: { path: ['user', 'phone'], value: actor.phone },
      });
    });
    it('issued JWT payload contains identifiers, not a phone or private profile claims', async () => {
      const token = await login();
      const payload: unknown = owned.app.get(JwtService).decode(token);
      assertNoPrivateData(payload, { privateValues: fixtures.privateValues });
      safeAccountIds({ body: payload }, [
        { path: ['sub'], value: fixtures.actors.requester.id },
      ]);
    });
    it('owner profile allows only its exact own phone, not hash/email/coordinates', async () => {
      const response = await http()
        .get('/api/auth/me')
        .auth(await login(), { type: 'bearer' });
      requireStatus(response, 200);
      safe(response, {
        ownerPhone: { path: ['phone'], value: fixtures.actors.requester.phone },
      });
      safeAccountIds(
        response,
        [{ path: ['id'], value: fixtures.actors.requester.id }],
        {
          ownerPhone: {
            path: ['phone'],
            value: fixtures.actors.requester.phone,
          },
        },
      );
    });
    it('user PATCH success is an explicit safe owner projection', async () => {
      const response = await http()
        .patch('/api/users/me')
        .auth(await login(), { type: 'bearer' })
        .send({ bio: 'W00 synthetic updated bio' });
      requireStatus(response, 200);
      safe(response, {
        ownerPhone: { path: ['phone'], value: fixtures.actors.requester.phone },
      });
    });
    it('direct profile phone change is denied rather than bypassing supervised verification', async () => {
      const response = await http()
        .patch('/api/users/me')
        .auth(await login(), { type: 'bearer' })
        .send({ phone: '+15558888888' });
      requireStatus(response, [400, 403]);
      safe(response);
    });
    it('avatar success wrapper cannot serialize the unrestricted updated user', async () => {
      const response = await http()
        .post('/api/users/me/avatar')
        .auth(await login(), { type: 'bearer' })
        .attach('avatar', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]), {
          filename: 'w00-avatar.png',
          contentType: 'image/png',
        });
      requireStatus(response, 201);
      safe(response, {
        ownerPhone: {
          path: ['user', 'phone'],
          value: fixtures.actors.requester.phone,
        },
      });
    });
    it('ratings list recursively redacts the nested author record', async () => {
      const response = await http()
        .get('/api/ratings')
        .auth(await login('foreignUser'), { type: 'bearer' });
      requireStatus(response, 200);
      safe(response);
    });
    it('legacy rating mutation is redacted or contained, not evidence of verified assistance', async () => {
      const response = await http()
        .post('/api/ratings')
        .auth(await login('helperTwo'), { type: 'bearer' })
        .send({
          rating: 4,
          comment: 'W00 synthetic legacy rating mutation',
          targetUserId: fixtures.actors.requester.id,
          swapItemId: fixtures.swaps.COMPLETED,
        });
      requireStatus(response, [201, 403, 404]);
      safe(response);
    });
    it.each<ActorAlias>(['requester', 'helperOne', 'helperTwo'])(
      'participant swap lists do not disclose any counterpart contact in any status: %s',
      async (alias) => {
        const response = await http()
          .get('/api/swaps/my-swaps')
          .auth(await login(alias), { type: 'bearer' });
        requireStatus(response, 200);
        safe(response, {
          forbiddenKeys: [
            'borrowerId',
            'lenderId',
            'userId',
            'accountId',
            'participantId',
            'authorId',
            'profileUrl',
            'profileLink',
          ],
          privateValues: fixtures.participantPrivateValues,
        });
        const body = objectBody(response.body);
        const rows = [
          ...(body.asBorrower as unknown[]),
          ...(body.asLender as unknown[]),
        ];
        const statuses = Object.keys(fixtures.swaps).filter(
          (status) =>
            alias === 'requester' ||
            (status === 'ACCEPTED' || status === 'COMPLETED') ===
              (alias === 'helperTwo'),
        );
        requireCondition(
          rows.length === statuses.length,
          'W01_PARTICIPANT_FIXTURES_NOT_PRESENT',
        );
        for (const status of statuses) {
          requireCondition(
            rows.some((row) => {
              const swap = objectBody(row);
              return (
                swap.status === status &&
                swap.title === fixtures.ordinaryRequestTitle
              );
            }),
            'W01_SAFE_LINKED_REQUEST_TITLE',
          );
        }
      },
    );
    it('legacy swap creation returns safe data or a containment denial', async () => {
      const response = await http()
        .post('/api/swaps')
        .auth(await login('helperOne'), { type: 'bearer' })
        .send({
          postId: fixtures.posts.duplicate,
          title: 'W00 synthetic application',
          startDate: '2026-10-29T10:00:00.000Z',
          dueDate: '2026-11-05T10:00:00.000Z',
        });
      requireStatus(response, [201, 403, 404]);
      safe(response);
    });
    it('helper-controlled phone/name/private-coordinate title cannot bypass default-denied disclosure', async () => {
      const response = await http()
        .post('/api/swaps')
        .auth(await login('helperOne'), { type: 'bearer' })
        .send({
          postId: fixtures.posts.ordinary,
          title: fixtures.helperControlledTitle,
          startDate: '2026-10-29T10:00:00.000Z',
          dueDate: '2026-11-05T10:00:00.000Z',
        });
      requireStatus(response, 201);
      const options = {
        privateValues: fixtures.participantPrivateValues,
        forbiddenKeys: [
          'borrowerId',
          'lenderId',
          'userId',
          'accountId',
          'participantId',
          'profileUrl',
          'profileLink',
        ],
      };
      safe(response, options);
      const created = objectBody(response.body);
      requireCondition(
        created.title === fixtures.ordinaryRequestTitle,
        'W01_SAFE_LINKED_REQUEST_TITLE',
      );
      requireCondition(
        typeof created.id === 'string',
        'W01_CREATED_SWAP_NOT_PRESENT',
      );
      assertFixtureOwnership(fixtures);
      const stored = await owned.prisma.swapItem.findUnique({
        where: { id: created.id },
        select: { title: true },
      });
      requireCondition(
        stored?.title === fixtures.ordinaryRequestTitle,
        'W01_HELPER_TEXT_PERSISTED',
      );
      const listing = await http()
        .get('/api/swaps/my-swaps')
        .auth(await login('requester'), { type: 'bearer' });
      requireStatus(listing, 200);
      safe(listing, options);
      const rows = objectBody(listing.body).asBorrower as unknown[];
      requireCondition(
        rows.some((row) => objectBody(row).id === created.id),
        'W01_CREATED_SWAP_NOT_PRESENT',
      );
      requireCondition(
        rows.every(
          (row) => objectBody(row).title === fixtures.ordinaryRequestTitle,
        ),
        'W01_SAFE_LINKED_REQUEST_TITLE',
      );
    });
    it('valid helper application needs no helper title and preserves linked requester title semantics', async () => {
      const response = await http()
        .post('/api/swaps')
        .auth(await login('helperOne'), { type: 'bearer' })
        .send({
          postId: fixtures.posts.ordinary,
          startDate: '2026-10-29T10:00:00.000Z',
          dueDate: '2026-11-05T10:00:00.000Z',
        });
      requireStatus(response, 201);
      safeAccountIds(response, [], {
        privateValues: fixtures.participantPrivateValues,
      });
      requireCondition(
        objectBody(response.body).title === fixtures.ordinaryRequestTitle,
        'W01_SAFE_LINKED_REQUEST_TITLE',
      );
    });
    it.each(['missing', 'orphan', 'anonymous'])(
      'helper title cannot create an unsafe or unlinked exchange: %s',
      async (kind) => {
        const response = await http()
          .post('/api/swaps')
          .auth(await login('helperOne'), { type: 'bearer' })
          .send({
            ...(kind === 'missing'
              ? {}
              : {
                  postId:
                    kind === 'anonymous'
                      ? fixtures.posts.anonymous
                      : 'W01-nonexistent-request',
                }),
            title: fixtures.helperControlledTitle,
            startDate: '2026-10-29T10:00:00.000Z',
            dueDate: '2026-11-05T10:00:00.000Z',
          });
        requireStatus(response, 404);
        safeAccountIds(response, [], {
          privateValues: fixtures.participantPrivateValues,
        });
        assertFixtureOwnership(fixtures);
        requireCondition(
          (await owned.prisma.swapItem.count({
            where: { id: { in: Object.values(fixtures.swaps) } },
          })) === 5,
          'W01_FIXTURE_SWAP_GRAPH_CHANGED',
        );
        requireCondition(
          (await owned.prisma.swapItem.count({
            where: { lenderId: fixtures.actors.helperOne.id },
          })) === 3,
          'W01_UNLINKED_EXCHANGE_CREATED',
        );
      },
    );
    it('post list and detail have safe nested browse users and no private coordinates', async () => {
      const token = await login('foreignUser');
      for (const route of [
        '/api/posts?category=W00_TEST',
        `/api/posts/${fixtures.posts.ordinary}`,
      ]) {
        const response = await http()
          .get(route)
          .auth(token, { type: 'bearer' });
        requireStatus(response, 200);
        safe(response);
      }
    });
    it('arbitrary-origin private-coordinate browse probes are denied without echoing coordinates', async () => {
      const response = await http()
        .get(
          `/api/posts?lat=${fixtures.actors.requester.lat}&lng=${fixtures.actors.requester.lng}`,
        )
        .auth(await login('foreignUser'), { type: 'bearer' });
      requireStatus(response, [400, 403]);
      safe(response);
    });
    it('post creation has the same safe browse projection as reads', async () => {
      const response = await http()
        .post('/api/posts')
        .auth(await login(), { type: 'bearer' })
        .send({
          title: 'W00 synthetic created request',
          description: 'Synthetic ordinary request.',
          category: 'W00_TEST',
          type: 'REQUEST',
          location: 'W00 synthetic neighborhood A',
        });
      requireStatus(response, 201);
      safe(response);
    });
    it('post deletion success cannot return the raw private-coordinate row', async () => {
      const response = await http()
        .delete(`/api/posts/${fixtures.posts.selfHelp}`)
        .auth(await login(), { type: 'bearer' });
      requireStatus(response, [200, 403, 404]);
      safe(response);
    });
    it('unsafe historical anonymous request browse/detail is quarantined or non-identifying', async () => {
      const token = await login('foreignUser');
      const hidden = fixtures.actors.helperTwo;
      const values = [
        hidden.id,
        hidden.name,
        hidden.avatar,
        fixtures.anonymousTitle,
        fixtures.anonymousDescription,
        fixtures.anonymousImage,
      ];
      const listing = await http()
        .get('/api/posts?category=W00_ANONYMOUS_ONLY')
        .auth(token, { type: 'bearer' });
      requireStatus(listing, 200);
      safe(listing, { privateValues: values });
      const detail = await http()
        .get(`/api/posts/${fixtures.posts.anonymous}`)
        .auth(token, { type: 'bearer' });
      requireStatus(detail, [200, 403, 404]);
      safe(detail, { privateValues: values });
    });
    it('initiative browse contains no venue or attendee roster, including renamed values', async () => {
      const response = await http()
        .get('/api/initiatives')
        .auth(await login('foreignUser'), { type: 'bearer' });
      requireStatus(response, 200);
      safe(response, {
        forbiddenKeys: ['participants', 'attendees', 'roster'],
        privateValues: ['requester', 'helperOne'].flatMap((alias) => {
          const actor = fixtures.actors[alias as ActorAlias];
          return [actor.id, actor.name, actor.avatar];
        }),
      });
    });
    it('legacy initiative creation response is contained or free of private venue data', async () => {
      const response = await http()
        .post('/api/initiatives')
        .auth(await login('committee'), { type: 'bearer' })
        .send({
          title: 'W00 synthetic initiative creation',
          description: 'Synthetic event.',
          date: '2026-11-01',
          time: '10:00',
          location: fixtures.venue,
        });
      requireStatus(response, [201, 403, 404]);
      safe(response);
    });
    it.each(['warn', 'block', 'activate', 'promote'])(
      'legacy admin mutation response is redacted or denied, never a full user: %s',
      async (command) => {
        const response = await http()
          .patch(`/api/admin/users/${fixtures.actors.helperOne.id}/${command}`)
          .auth(await login('committee'), { type: 'bearer' });
        requireStatus(response, [200, 403]);
        safe(response);
      },
    );
    it.each(['users', 'tickets', 'initiatives'])(
      'legacy admin list is safe or denied, including nested objects: %s',
      async (resource) => {
        const response = await http()
          .get(`/api/admin/${resource}`)
          .auth(await login('committee'), { type: 'bearer' });
        requireStatus(response, [200, 403]);
        safe(response);
      },
    );
    it.each(['approve', 'reject'])(
      'legacy admin initiative mutation is contained or safe, not lifecycle proof: %s',
      async (command) => {
        const response = await http()
          .patch(`/api/admin/initiatives/${fixtures.initiativeId}/${command}`)
          .auth(await login('committee'), { type: 'bearer' });
        requireStatus(response, [200, 403]);
        safe(response);
      },
    );
    it('notifications are recipient-isolated and their read mutation is safe', async () => {
      const token = await login();
      const listing = await http()
        .get('/api/notifications')
        .auth(token, { type: 'bearer' });
      requireStatus(listing, 200);
      safe(listing, {
        privateValues: [
          fixtures.foreignNotificationMessage,
          fixtures.foreignNotificationId,
          fixtures.actors.foreignUser.id,
        ],
      });
      const read = await http()
        .patch(`/api/notifications/${fixtures.notificationId}/read`)
        .auth(token, { type: 'bearer' });
      requireStatus(read, 200);
      safe(read);
    });
    it('notification creation and deletion do not expand a nested user', async () => {
      const token = await login();
      const created = await http()
        .post('/api/notifications')
        .auth(token, { type: 'bearer' })
        .send({
          title: 'W00 synthetic authored notification',
          message: 'W00 synthetic message',
        });
      requireStatus(created, [201, 403]);
      safe(created);
      const removed = await http()
        .delete(`/api/notifications/${fixtures.notificationId}`)
        .auth(token, { type: 'bearer' });
      requireStatus(removed, 200);
      safe(removed);
    });
    it('alerts list/create/delete and support-ticket creation use safe nested responses', async () => {
      const token = await login();
      const listing = await http()
        .get('/api/alerts')
        .auth(token, { type: 'bearer' });
      requireStatus(listing, 200);
      safe(listing);
      const created = await http()
        .post('/api/alerts')
        .auth(token, { type: 'bearer' })
        .send({ query: 'W00 synthetic alert', category: 'W00_TEST' });
      requireStatus(created, 201);
      safe(created);
      const removed = await http()
        .delete(`/api/alerts/${fixtures.alertId}`)
        .auth(token, { type: 'bearer' });
      requireStatus(removed, 200);
      safe(removed);
      const ticket = await http()
        .post('/api/tickets')
        .auth(token, { type: 'bearer' })
        .send({ type: 'support', message: 'W00 synthetic ticket' });
      requireStatus(ticket, 201);
      safe(ticket);
    });
    it('invalid status errors do not echo a distinctive private input value', async () => {
      const response = await http()
        .patch(`/api/swaps/${fixtures.swaps.PENDING}/status`)
        .auth(await login(), { type: 'bearer' })
        .send({ status: fixtures.actors.helperOne.phone });
      requireStatus(response, [400, 403, 404]);
      safe(response);
    });
    it('avatar validation and injected storage-failure errors are safe, with real guards/validation', async () => {
      const token = await login();
      const invalid = await http()
        .post('/api/users/me/avatar')
        .auth(token, { type: 'bearer' })
        .attach('avatar', Buffer.from('not an image'), {
          filename: 'w00-invalid.png',
          contentType: 'image/png',
        });
      requireStatus(invalid, 400);
      safe(invalid);
      owned.storage.failNextUpload = true;
      const failed = await http()
        .post('/api/users/me/avatar')
        .auth(token, { type: 'bearer' })
        .attach('avatar', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0]), {
          filename: 'w00-valid-header.png',
          contentType: 'image/png',
        });
      requireStatus(failed, 500);
      safe(failed);
    });
  });

  describe('approved roles and fail-closed legacy capabilities (no synthetic jurisdiction proof)', () => {
    it('initiatives are authenticated browse, not a public private-data route', async () => {
      const response = await http().get('/api/initiatives');
      requireStatus(response, 401);
      safe(response);
    });
    it('regular user cannot administer a global user list', async () => {
      const response = await http()
        .get('/api/admin/users')
        .auth(await login(), { type: 'bearer' });
      requireStatus(response, 403);
      safe(response);
    });
    it('legacy admin is not silently elevated to an approved moderator', async () => {
      await alterActor('legacyAdmin', { userType: 'user' });
      const token = await login('legacyAdmin');
      await alterActor('legacyAdmin', { userType: 'admin' });
      const response = await http()
        .get('/api/admin/users')
        .auth(token, { type: 'bearer' });
      requireStatus(response, [401, 403]);
      safe(response);
    });
    it('approved Super Admin has a global safe user list', async () => {
      const response = await http()
        .get('/api/admin/users')
        .auth(await login('superAdmin'), { type: 'bearer' });
      requireStatus(response, 200);
      safe(response);
      requireCondition(
        Array.isArray(response.body) &&
          response.body.length >= Object.keys(fixtures.actors).length,
        'W01_MODERATOR_FIXTURES_NOT_PRESENT',
      );
      const rows = response.body as unknown[];
      const actors = Object.values(fixtures.actors);
      const indices = actors.map((actor) =>
        rows.findIndex((row) => objectBody(row).id === actor.id),
      );
      requireCondition(
        indices.every((index) => index >= 0) &&
          new Set(indices).size === actors.length,
        'W01_MODERATOR_FIXTURES_NOT_PRESENT',
      );
      const allowances = indices.map((index, position) => ({
        path: [index, 'id'],
        value: actors[position].id,
      }));
      safeAccountIds(response, allowances);
    });
    it('Super Admin successful ticket list and resolve retain only minimal authorized user identifiers', async () => {
      const token = await login('superAdmin');
      const listing = await http()
        .get('/api/admin/tickets')
        .auth(token, { type: 'bearer' });
      requireStatus(listing, 200);
      requireCondition(
        Array.isArray(listing.body) && listing.body.length === 1,
        'W01_TICKET_FIXTURE_NOT_PRESENT',
      );
      const row = objectBody((listing.body as unknown[])[0]);
      requireCondition(
        row.id === fixtures.ticketId &&
          objectBody(row.user).id === fixtures.actors.requester.id,
        'W01_TICKET_FIXTURE_NOT_PRESENT',
      );
      safeAccountIds(
        listing,
        [{ path: [0, 'user', 'id'], value: fixtures.actors.requester.id }],
        {
          forbiddenKeys: [
            'userId',
            'borrowerId',
            'lenderId',
            'profileUrl',
            'profileLink',
          ],
        },
      );
      const resolved = await http()
        .patch(`/api/admin/tickets/${fixtures.ticketId}/resolve`)
        .auth(token, { type: 'bearer' });
      requireStatus(resolved, 200);
      requireCondition(
        objectBody(resolved.body).id === fixtures.ticketId &&
          objectBody(resolved.body).status === 'resolved',
        'W01_TICKET_RESOLVE_NOT_APPLIED',
      );
      safeAccountIds(
        resolved,
        [{ path: ['user', 'id'], value: fixtures.actors.requester.id }],
        {
          forbiddenKeys: [
            'userId',
            'borrowerId',
            'lenderId',
            'profileUrl',
            'profileLink',
          ],
        },
      );
      assertFixtureOwnership(fixtures);
      const stored = await owned.prisma.supportTicket.findUnique({
        where: { id: fixtures.ticketId },
        select: { status: true },
      });
      requireCondition(
        stored?.status === 'resolved',
        'W01_TICKET_RESOLVE_NOT_APPLIED',
      );
    });
    it('Super Admin successful initiative list has actual fixtures but no venue/attendee graph', async () => {
      const listing = await http()
        .get('/api/admin/initiatives')
        .auth(await login('superAdmin'), { type: 'bearer' });
      requireStatus(listing, 200);
      requireCondition(
        Array.isArray(listing.body) && (listing.body as unknown[]).length >= 1,
        'W01_INITIATIVE_FIXTURE_NOT_PRESENT',
      );
      const rows = listing.body as unknown[];
      const index = rows.findIndex(
        (entry) => objectBody(entry).id === fixtures.initiativeId,
      );
      requireCondition(index >= 0, 'W01_INITIATIVE_FIXTURE_NOT_PRESENT');
      const row = objectBody(rows[index]);
      requireCondition(
        objectBody(row.organizer).id === fixtures.actors.committee.id,
        'W01_INITIATIVE_FIXTURE_NOT_PRESENT',
      );
      safeAccountIds(
        listing,
        [
          {
            path: [index, 'organizer', 'id'],
            value: fixtures.actors.committee.id,
          },
        ],
        {
          forbiddenKeys: [
            'participants',
            'attendees',
            'roster',
            'userId',
            'organizerId',
            'profileUrl',
            'profileLink',
          ],
          privateValues: [
            fixtures.actors.requester.name,
            fixtures.actors.requester.avatar,
            fixtures.actors.helperOne.name,
            fixtures.actors.helperOne.avatar,
          ],
        },
      );
    });
    it.each(['approve', 'reject'])(
      'genuine Super Admin cannot use unsafe initiative shortcut and does not mutate it: %s',
      async (command) => {
        assertFixtureOwnership(fixtures);
        const before = await owned.prisma.communityInitiative.findUnique({
          where: { id: fixtures.initiativeId },
          select: { status: true, updatedAt: true },
        });
        requireCondition(before, 'W01_INITIATIVE_FIXTURE_NOT_PRESENT');
        const response = await http()
          .patch(`/api/admin/initiatives/${fixtures.initiativeId}/${command}`)
          .auth(await login('superAdmin'), { type: 'bearer' });
        requireStatus(response, 403);
        safeAccountIds(response);
        assertFixtureOwnership(fixtures);
        const after = await owned.prisma.communityInitiative.findUnique({
          where: { id: fixtures.initiativeId },
          select: { status: true, updatedAt: true },
        });
        requireCondition(
          after?.status === before.status &&
            after.updatedAt.getTime() === before.updatedAt.getTime(),
          'W01_DENIED_INITIATIVE_MUTATED',
        );
      },
    );
    it.each(['users', 'tickets', 'initiatives'])(
      'committee legacy neighborhood string is not canonical assignment proof for list: %s',
      async (resource) => {
        const response = await http()
          .get(`/api/admin/${resource}`)
          .auth(await login('committee'), { type: 'bearer' });
        requireStatus(response, 403);
        safe(response);
      },
    );
    it.each(['warn', 'block', 'activate', 'promote'])(
      'committee cannot mutate a foreign-neighborhood user or change roles: %s',
      async (command) => {
        const response = await http()
          .patch(
            `/api/admin/users/${fixtures.actors.foreignUser.id}/${command}`,
          )
          .auth(await login('committee'), { type: 'bearer' });
        requireStatus(response, 403);
        safe(response);
      },
    );
    it('committee cannot sanction a privileged peer', async () => {
      const response = await http()
        .patch(`/api/admin/users/${fixtures.actors.superAdmin.id}/block`)
        .auth(await login('committee'), { type: 'bearer' });
      requireStatus(response, 403);
      safe(response);
    });
    it('empty/unknown committee assignment fails closed', async () => {
      const response = await http()
        .get('/api/admin/users')
        .auth(await login('unassignedCommittee'), { type: 'bearer' });
      requireStatus(response, 403);
      safe(response);
    });
    it.each(['warn', 'block', 'activate', 'promote'])(
      'Super Admin user mutation has a safe moderator response, not an owner-phone exception: %s',
      async (command) => {
        const response = await http()
          .patch(`/api/admin/users/${fixtures.actors.helperOne.id}/${command}`)
          .auth(await login('superAdmin'), { type: 'bearer' });
        requireStatus(response, 200);
        safe(response);
      },
    );
    it('Super Admin cannot self-block', async () => {
      const response = await http()
        .patch(`/api/admin/users/${fixtures.actors.superAdmin.id}/block`)
        .auth(await login('superAdmin'), { type: 'bearer' });
      requireStatus(response, 403);
      safe(response);
    });
    it('committee cannot resolve an unassigned support ticket', async () => {
      const response = await http()
        .patch(`/api/admin/tickets/${fixtures.ticketId}/resolve`)
        .auth(await login('committee'), { type: 'bearer' });
      requireStatus(response, 403);
      safe(response);
    });
    it.each(['approve', 'reject'])(
      'committee cannot use unsafe initiative moderation/lifecycle mutation: %s',
      async (command) => {
        const response = await http()
          .patch(`/api/admin/initiatives/${fixtures.initiativeId}/${command}`)
          .auth(await login('committee'), { type: 'bearer' });
        requireStatus(response, 403);
        safe(response);
      },
    );
    it('regular user cannot create an initiative using a legacy authenticated-only path', async () => {
      const response = await http()
        .post('/api/initiatives')
        .auth(await login(), { type: 'bearer' })
        .send({
          title: 'W00 regular user must be denied',
          description: 'Synthetic fixture.',
          date: '2026-11-01',
          time: '10:00',
          location: fixtures.venue,
        });
      requireStatus(response, 403);
      safe(response);
    });
    it('unsafe legacy initiative join toggle is denied pending canonical membership/capacity work', async () => {
      const response = await http()
        .post(`/api/initiatives/${fixtures.initiativeId}/join`)
        .auth(await login('helperTwo'), { type: 'bearer' });
      requireStatus(response, [403, 404]);
      safe(response);
    });
    it.each([
      ['PENDING', 'ACCEPTED'],
      ['ACCEPTED', 'ACTIVE'],
      ['ACTIVE', 'COMPLETED'],
    ] as const)(
      'unsafe generic unilateral status mutation is denied, not fabricated bilateral proof: %s to %s',
      async (from, to) => {
        const response = await http()
          .patch(`/api/swaps/${fixtures.swaps[from]}/status`)
          .auth(await login(), { type: 'bearer' })
          .send({ status: to });
        requireStatus(response, [403, 404]);
        safe(response);
      },
    );
  });
});
