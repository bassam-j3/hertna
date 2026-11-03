const assert = require('node:assert/strict');
const test = require('node:test');
const { databaseUrl, PROOF_ENV } = require('./guard.cjs');
const { exampleProof, exampleInspection } = require('./test-fixtures.cjs');

function pair() {
  const target = exampleProof();
  const nonce = 'c'.repeat(32);
  const shadow = {
    ...target, nonce, containerId: 'd'.repeat(64),
    containerName: `haretna-w00-${nonce}`, database: `haretna_w00_${nonce}`,
    username: `haretna_w00_${nonce}`, password: 'y'.repeat(43), port: 49153,
  };
  return { target, shadow };
}

const guard = () => require('./migration-guard.cjs');

test('W02 migration environment strips inherited DB, dotenv, npm, signing and storage values', () => {
  const { target, shadow } = pair();
  const env = guard().createMigrationEnv(target, shadow, {
    PATH: '/allowed/bin', DATABASE_URL: 'ambient', SHADOW_DATABASE_URL: 'ambient',
    HARETNA_W02_SHADOW_PROOF: 'ambient', JWT_SECRET: 'ambient',
    PGHOST: 'ambient', DIRECT_URL: 'ambient', NODE_OPTIONS: 'ambient',
    DOTENV_CONFIG_PATH: 'ambient', npm_config_yes: 'true', SUPABASE_URL: 'ambient',
  });
  assert.equal(env.PATH, '/allowed/bin');
  assert.equal(env.DATABASE_URL, databaseUrl(target));
  assert.equal(env.HARETNA_W02_SHADOW_URL, databaseUrl(shadow));
  for (const key of ['SHADOW_DATABASE_URL', 'JWT_SECRET', 'PGHOST', 'DIRECT_URL', 'NODE_OPTIONS', 'DOTENV_CONFIG_PATH', 'npm_config_yes', 'SUPABASE_URL']) {
    assert.equal(env[key], undefined);
  }
});

test('W02 create-only requires explicit shadow proof before any inspection or CLI launch', () => {
  const { target } = pair();
  const env = guard().createMigrationEnv(target);
  let inspected = 0;
  assert.throws(() => guard().assertOwnedMigrationTargets(env, () => { inspected++; }), { code: 'W02_MISSING_SHADOW_PROOF' });
  assert.equal(inspected, 0);
});

test('W02 rejects an implicit alternate shadow URL even with valid owned proofs', () => {
  const { target, shadow } = pair();
  const env = guard().createMigrationEnv(target, shadow);
  assert.throws(() => guard().assertOwnedMigrationTargets({ ...env, SHADOW_DATABASE_URL: 'ambient' }), { code: 'W00_AMBIENT_DATABASE_ENV' });
});

test('W02 rejects malformed shadow proof before inspecting either container', () => {
  const { target, shadow } = pair();
  const env = { ...guard().createMigrationEnv(target, shadow), HARETNA_W02_SHADOW_PROOF: 'invalid-json' };
  let inspected = 0;
  assert.throws(() => guard().assertOwnedMigrationTargets(env, () => { inspected++; }), { code: 'W02_INVALID_SHADOW_PROOF' });
  assert.equal(inspected, 0);
});

test('W02 rejects changed target credentials before any inspection', () => {
  const { target, shadow } = pair();
  const env = { ...guard().createMigrationEnv(target, shadow), DATABASE_URL: databaseUrl(shadow) };
  let inspected = 0;
  assert.throws(() => guard().assertOwnedMigrationTargets(env, () => { inspected++; }), { code: 'W00_URL_MISMATCH' });
  assert.equal(inspected, 0);
});

test('W02 rejects remote, default-port, wrong-schema and changed-credential shadow URLs', () => {
  const { target, shadow } = pair();
  const env = guard().createMigrationEnv(target, shadow);
  const url = databaseUrl(shadow);
  for (const altered of [url.replace('127.0.0.1', 'remote.invalid'), url.replace(':49153/', ':5432/'), url.replace('schema=public', 'schema=other'), url.replace(shadow.password, 'changed')]) {
    let inspected = 0;
    assert.throws(() => guard().assertOwnedMigrationTargets({ ...env, HARETNA_W02_SHADOW_URL: altered }, () => { inspected++; }), { code: 'W02_SHADOW_URL_MISMATCH' });
    assert.equal(inspected, 0);
  }
});

test('W02 target and shadow cannot alias by container ID, nonce, database, port or credentials', () => {
  const { target, shadow } = pair();
  for (const [key, value] of [['containerId', target.containerId], ['port', target.port], ['password', target.password]]) {
    const altered = { ...shadow, [key]: value };
    assert.throws(() => guard().createMigrationEnv(target, altered), { code: 'W02_TARGET_SHADOW_NOT_ISOLATED' });
  }
  assert.throws(() => guard().createMigrationEnv(target, target), { code: 'W02_TARGET_SHADOW_NOT_ISOLATED' });
});

test('W02 shadow and target must use the same exact proven local Docker endpoint', () => {
  const { target, shadow } = pair();
  assert.throws(() => guard().createMigrationEnv(target, { ...shadow, dockerEndpoint: 'unix:///other.sock' }), { code: 'W02_DOCKER_ENDPOINT_MISMATCH' });
});

test('W02 proves full target and shadow identities before the Prisma command seam', () => {
  const { target, shadow } = pair();
  const env = guard().createMigrationEnv(target, shadow);
  const inspected = [];
  const proven = guard().assertOwnedMigrationTargets(env, (proof) => {
    inspected.push(proof.containerId);
    return exampleInspection(proof);
  });
  assert.deepEqual(inspected, [target.containerId, shadow.containerId]);
  assert.equal(proven.target.containerId, target.containerId);
  assert.equal(proven.shadow.containerId, shadow.containerId);
});

test('W02 rejects changed shadow identity, mounts, labels, running state and published port', () => {
  const { target, shadow } = pair();
  const env = guard().createMigrationEnv(target, shadow);
  for (const [change, code] of [
    [{ id: 'e'.repeat(64) }, 'W00_CONTAINER_MISMATCH'],
    [{ labels: {} }, 'W00_OWNERSHIP_MISMATCH'],
    [{ mounts: [{ Type: 'volume', Destination: '/var/lib/postgresql/data' }] }, 'W00_UNSAFE_CONTAINER'],
    [{ running: false }, 'W00_CONTAINER_NOT_RUNNING'],
    [{ ports: { '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: '49154' }] } }, 'W00_PORT_MISMATCH'],
  ]) {
    assert.throws(() => guard().assertOwnedMigrationTargets(env, (proof) => ({ ...exampleInspection(proof), ...(proof.containerId === shadow.containerId ? change : {}) })), { code });
  }
});

test('W02 ordinary target-only operations reject stray shadow fields instead of falling back', () => {
  const { target, shadow } = pair();
  const env = guard().createMigrationEnv(target, shadow);
  assert.throws(() => guard().assertOwnedMigrationTarget(env, exampleInspection), { code: 'W02_UNEXPECTED_SHADOW' });
});

test('W02 missing ownership marker and production env remain refused by the W00 guard', () => {
  const { target, shadow } = pair();
  const env = guard().createMigrationEnv(target, shadow);
  assert.throws(() => guard().assertOwnedMigrationTargets({ ...env, HARETNA_W00_OWNED: '0' }), { code: 'W00_MISSING_PROOF' });
  assert.throws(() => guard().assertOwnedMigrationTargets({ ...env, NODE_ENV: 'production' }), { code: 'W00_NOT_TEST_ENV' });
  assert.equal(JSON.parse(env[PROOF_ENV]).containerId, target.containerId);
});
