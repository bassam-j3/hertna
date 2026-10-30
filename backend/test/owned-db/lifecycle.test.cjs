const assert = require('node:assert/strict');
const test = require('node:test');
const { withOwnedDatabase } = require('./lifecycle.cjs');
const { exampleProof, exampleInspection } = require('./test-fixtures.cjs');

function fakeDocker({ startupFailure = false, mismatchAtCleanup = false } = {}) {
  const proof = exampleProof();
  const events = [];
  let started = false;
  const docker = {
    async create() { events.push('create'); return proof; },
    async inspect() {
      events.push('inspect');
      const inspection = exampleInspection(proof);
      inspection.running = started;
      if (mismatchAtCleanup && events.includes('run')) inspection.labels = {};
      return inspection;
    },
    async start() {
      events.push('start');
      if (startupFailure) throw new Error('simulated startup failure');
      started = true;
    },
    async ready() { events.push('ready'); },
    async remove(id) { assert.ok(id === proof.containerId, 'remove only the full owned ID'); events.push('remove'); },
  };
  return { docker, events };
}

test('owned runner removes the exact container after a successful child', async () => {
  const { docker, events } = fakeDocker();
  await withOwnedDatabase(docker, async () => { events.push('run'); });
  assert.equal(events.at(-1), 'remove');
});

test('owned runner cleans up after startup failure without running imports or migrations', async () => {
  const { docker, events } = fakeDocker({ startupFailure: true });
  await assert.rejects(withOwnedDatabase(docker, async () => { events.push('run'); }));
  assert.ok(!events.includes('run'));
  assert.equal(events.at(-1), 'remove');
});

test('owned runner closes registered children before container cleanup after test failure', async () => {
  const { docker, events } = fakeDocker();
  await assert.rejects(withOwnedDatabase(docker, async ({ onCleanup }) => {
    events.push('run');
    onCleanup(async () => { events.push('close-server'); });
    throw new Error('simulated test failure');
  }));
  assert.ok(events.indexOf('close-server') < events.indexOf('remove'));
});

test('owned runner refuses removal on ownership mismatch and reports cleanup failure', async () => {
  const { docker, events } = fakeDocker({ mismatchAtCleanup: true });
  await assert.rejects(withOwnedDatabase(docker, async () => { events.push('run'); }), { code: 'W00_CLEANUP_REFUSED' });
  assert.ok(!events.includes('remove'));
});

test('owned runner still cleans the container when a child closer fails', async () => {
  const { docker, events } = fakeDocker();
  await assert.rejects(withOwnedDatabase(docker, async ({ onCleanup }) => {
    onCleanup(async () => { throw new Error('simulated close failure'); });
  }), { code: 'W00_CHILD_CLEANUP_FAILED' });
  assert.equal(events.at(-1), 'remove');
});

test('create-response failure recovers only the proven container created by this invocation', async () => {
  const { docker, events } = fakeDocker();
  docker.create = async () => { events.push('create'); throw new Error('simulated lost create response'); };
  docker.recoverCreated = async () => exampleProof();
  await assert.rejects(withOwnedDatabase(docker, async () => { events.push('run'); }));
  assert.ok(!events.includes('run'));
  assert.equal(events.at(-1), 'remove');
});

test('published-port mismatch at cleanup refuses deletion even when the nonce matches', async () => {
  const { docker, events } = fakeDocker();
  const inspect = docker.inspect;
  docker.inspect = async () => {
    const inspection = await inspect();
    if (events.includes('run')) inspection.ports['5432/tcp'][0].HostPort = '49153';
    return inspection;
  };
  await assert.rejects(withOwnedDatabase(docker, async () => { events.push('run'); }), { code: 'W00_CLEANUP_REFUSED' });
  assert.ok(!events.includes('remove'));
});

test('evidence observer failure cannot prevent exact container teardown or leak its error', async () => {
  const { docker, events } = fakeDocker();
  let failure;
  try {
    await withOwnedDatabase(docker, async ({ onCleanup }) => {
      onCleanup(async () => { events.push('close-child'); });
    }, {
      async childrenClosed() {
        events.push('evidence-failed');
        throw new Error('synthetic-private-evidence-value');
      },
      async removed() { events.push('removed-observed'); },
    });
  } catch (error) { failure = error; }
  assert.ok(events.includes('remove'), 'exact container removal must still be attempted');
  assert.ok(events.indexOf('close-child') < events.indexOf('remove'));
  assert.ok(events.indexOf('remove') < events.indexOf('evidence-failed'));
  assert.ok(events.includes('removed-observed'));
  assert.equal(failure?.code, 'W00_EVIDENCE_FAILED');
  assert.ok(!String(failure?.stack).includes('synthetic-private-evidence-value'));
});

for (const event of ['created', 'ready', 'removed']) {
  test(`${event} evidence failure is sanitized after exact removal, without a false refusal`, async () => {
    const { docker, events } = fakeDocker();
    await assert.rejects(withOwnedDatabase(docker, async () => { events.push('run'); }, {
      async [event]() { throw new Error('synthetic-private-evidence-value'); },
      async refused() { events.push('false-refusal'); },
    }), { code: 'W00_EVIDENCE_FAILED', message: 'W00_EVIDENCE_FAILED' });
    assert.ok(events.includes('remove'));
    assert.ok(!events.includes('false-refusal'));
    if (event !== 'removed') assert.ok(!events.includes('run'));
  });
}

test('failed refusal evidence cannot replace ownership refusal or delete another container', async () => {
  const { docker, events } = fakeDocker({ mismatchAtCleanup: true });
  await assert.rejects(withOwnedDatabase(docker, async () => { events.push('run'); }, {
    async refused() { throw new Error('synthetic-private-evidence-value'); },
  }), { code: 'W00_CLEANUP_REFUSED', message: 'W00_CLEANUP_REFUSED' });
  assert.ok(!events.includes('remove'));
});

test('child cleanup failure never emits children-closed evidence even if other observers fail', async () => {
  const { docker, events } = fakeDocker();
  await assert.rejects(withOwnedDatabase(docker, async ({ onCleanup }) => {
    onCleanup(async () => { throw new Error('synthetic child failure'); });
  }, {
    async childrenClosed() { events.push('false-child-closure'); },
    async removed() { throw new Error('synthetic-private-evidence-value'); },
  }), { code: 'W00_CHILD_CLEANUP_FAILED' });
  assert.ok(events.includes('remove'));
  assert.ok(!events.includes('false-child-closure'));
});
