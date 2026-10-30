import { writeFileSync } from 'node:fs';
import { assertOwnedDatabase } from './owned-db/guard.cjs';
import { requireCondition, requireStatus } from './helpers/privacy.cjs';
import { RequestBarrier, MutableUtcClock } from './helpers/test-adapters';

interface ActorInfo {
  id: string;
  phone: string;
  password: string;
}
interface FixtureInfo {
  actors: Record<string, ActorInfo>;
  posts: Record<string, string>;
}

async function main() {
  assertOwnedDatabase();
  const apiUrl = process.env.HARETNA_API_URL;
  requireCondition(
    apiUrl && /^http:\/\/127\.0\.0\.1:\d+\/api$/.test(apiUrl),
    'W00_API_TARGET_REFUSED',
  );
  const info = JSON.parse(
    process.env.HARETNA_FIXTURES_JSON ?? '',
  ) as FixtureInfo;
  async function call(
    path: string,
    method: string,
    token?: string,
    data?: unknown,
  ) {
    const response = await fetch(`${apiUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
    const body: unknown = await response.json();
    return { status: response.status, body };
  }
  async function login(alias: string): Promise<string> {
    const actor = info.actors[alias];
    const result = await call('/auth/login', 'POST', undefined, {
      phone: actor.phone,
      password: actor.password,
    });
    requireStatus(result, 201);
    requireCondition(
      result.body &&
        typeof result.body === 'object' &&
        'token' in result.body &&
        typeof result.body.token === 'string',
      'W00_LOGIN_FIXTURE_FAILED',
    );
    return result.body.token;
  }
  const requester = await login('requester');
  const helperOne = await login('helperOne');
  const helperTwo = await login('helperTwo');
  const clock = new MutableUtcClock();
  const startDate = clock.now().toISOString();
  clock.advance(7 * 24 * 60 * 60 * 1000);
  const dueDate = clock.now().toISOString();
  const create = (postId: string, token: string) =>
    call('/swaps', 'POST', token, {
      postId,
      title: 'W00 deferred synthetic diagnostic',
      startDate,
      dueDate,
    });
  const self = await create(info.posts.selfHelp, requester);
  const duplicateOne = await create(info.posts.duplicate, helperOne);
  const duplicateTwo = await create(info.posts.duplicate, helperOne);
  const applications = await Promise.all([
    create(info.posts.race, helperOne),
    create(info.posts.race, helperTwo),
  ]);
  const barrier = new RequestBarrier(2);
  const winners = await Promise.all(
    applications.map(async (application) => {
      requireCondition(
        application.body &&
          typeof application.body === 'object' &&
          'id' in application.body &&
          typeof application.body.id === 'string',
        'W00_DIAGNOSTIC_APPLICATION_FAILED',
      );
      await barrier.wait();
      return call(`/swaps/${application.body.id}/status`, 'PATCH', requester, {
        status: 'ACCEPTED',
      });
    }),
  );
  const listing = await call('/swaps/my-swaps', 'GET', requester);
  requireStatus(listing, 200);
  requireCondition(
    listing.body &&
      typeof listing.body === 'object' &&
      'asBorrower' in listing.body &&
      Array.isArray(listing.body.asBorrower),
    'W00_DIAGNOSTIC_LIST_FAILED',
  );
  const winnerCount = listing.body.asBorrower.filter(
    (entry: unknown) =>
      entry &&
      typeof entry === 'object' &&
      'postId' in entry &&
      entry.postId === info.posts.race &&
      'status' in entry &&
      ['ACCEPTED', 'ACTIVE'].includes(String(entry.status)),
  ).length;
  const report = {
    kind: 'DEFERRED_DIAGNOSTICS_NOT_SECURITY_GATE',
    date: new Date().toISOString(),
    observations: [
      {
        name: 'self-help',
        outcome: self.status === 201 ? 'DEFECT_OBSERVED' : 'NOT_REPRODUCED',
        httpStatuses: [self.status],
      },
      {
        name: 'duplicate live helper application',
        outcome:
          duplicateOne.status === 201 && duplicateTwo.status === 201
            ? 'DEFECT_OBSERVED'
            : 'NOT_REPRODUCED',
        httpStatuses: [duplicateOne.status, duplicateTwo.status],
      },
      {
        name: 'concurrent accepted winners',
        outcome: winnerCount > 1 ? 'DEFECT_OBSERVED' : 'NOT_REPRODUCED',
        winnerCount,
        httpStatuses: winners.map((winner) => winner.status),
        synchronizedRealHttpRequests: 2,
      },
    ],
  };
  requireCondition(
    process.env.HARETNA_W00_RESULT_FILE,
    'W00_ARTIFACT_PATH_REFUSED',
  );
  writeFileSync(
    process.env.HARETNA_W00_RESULT_FILE,
    JSON.stringify(report, null, 2),
    { mode: 0o600 },
  );
}

main().catch(() => {
  process.exitCode = 1;
});
