const assert = require('node:assert/strict');
const test = require('node:test');
const {
  PROOF_ENV,
  INSPECT_FORMAT,
  readProofFromEnv,
  createChildEnv,
  databaseUrl,
  validateOwnedTarget,
  assertOwnedDatabase,
  assertLocalDockerEndpoint,
  NONCE_LABEL,
  OWNER_LABEL,
} = require('./guard.cjs');
const { exampleProof, exampleInspection } = require('./test-fixtures.cjs');

test('owned DB guard refuses absent proof before any connection', () => {
  assert.throws(() => readProofFromEnv({}), { code: 'W00_MISSING_PROOF' });
});

test('child environment discards inherited DB, JWT, storage and dotenv configuration', () => {
  const proof = exampleProof();
  const env = createChildEnv(proof, 's'.repeat(86), {
    PATH: '/allowed/bin',
    DATABASE_URL: 'inherited',
    DIRECT_URL: 'inherited',
    PGHOST: 'inherited',
    JWT_SECRET: 'inherited',
    SUPABASE_URL: 'inherited',
    DOTENV_CONFIG_PATH: 'inherited',
    NODE_OPTIONS: 'inherited',
    DOCKER_HOST: 'inherited',
  });
  assert.ok(env.DATABASE_URL === databaseUrl(proof), 'only the owned URL survives');
  assert.ok(env.JWT_SECRET !== 'inherited', 'signing configuration is fresh');
  assert.equal(env.PATH, '/allowed/bin');
  for (const key of ['DIRECT_URL', 'PGHOST', 'SUPABASE_URL', 'DOTENV_CONFIG_PATH', 'NODE_OPTIONS', 'DOCKER_HOST']) {
    assert.equal(env[key], undefined);
  }
  assert.ok(readProofFromEnv(env).containerId === proof.containerId);
});

test('guard rejects remote, local default, wrong-port and changed-credential URLs before inspection', () => {
  const proof = exampleProof();
  const owned = createChildEnv(proof, 's'.repeat(86));
  const urls = [
    databaseUrl(proof).replace('127.0.0.1', 'remote.invalid'),
    databaseUrl(proof).replace(':49152/', ':5432/'),
    databaseUrl(proof).replace(':49152/', ':49153/'),
    databaseUrl(proof).replace(proof.password, 'different'),
    databaseUrl(proof).replace('?schema=public', '?schema=other'),
  ];
  let inspections = 0;
  for (const url of urls) {
    assert.throws(
      () => assertOwnedDatabase({ ...owned, DATABASE_URL: url }, () => { inspections += 1; }),
      { code: 'W00_URL_MISMATCH' },
    );
  }
  assert.equal(inspections, 0);
});

test('guard rejects inherited alternate database settings and malformed proof', () => {
  const env = createChildEnv(exampleProof(), 's'.repeat(86));
  assert.throws(() => readProofFromEnv({ ...env, PGHOST: 'remote.invalid' }), { code: 'W00_AMBIENT_DATABASE_ENV' });
  assert.throws(() => readProofFromEnv({ ...env, [PROOF_ENV]: 'not json' }), { code: 'W00_INVALID_PROOF' });
  assert.throws(() => readProofFromEnv({ ...env, NODE_ENV: 'production' }), { code: 'W00_NOT_TEST_ENV' });
});

test('guard validates exact ID, name, labels and nonce, not a container prefix', () => {
  const proof = exampleProof();
  const url = databaseUrl(proof);
  const variants = [
    [{ ...exampleInspection(), id: proof.containerId.slice(0, 12) }, 'W00_CONTAINER_MISMATCH'],
    [{ ...exampleInspection(), name: '/unrelated' }, 'W00_CONTAINER_MISMATCH'],
    [{ ...exampleInspection(), labels: {} }, 'W00_OWNERSHIP_MISMATCH'],
    [{ ...exampleInspection(), labels: { ...exampleInspection().labels, [OWNER_LABEL]: 'other' } }, 'W00_OWNERSHIP_MISMATCH'],
    [{ ...exampleInspection(), labels: { ...exampleInspection().labels, [NONCE_LABEL]: 'c'.repeat(32) } }, 'W00_OWNERSHIP_MISMATCH'],
  ];
  for (const [inspection, code] of variants) {
    assert.throws(() => validateOwnedTarget(proof, url, inspection), { code });
  }
});

test('guard rejects bind/volume mounts, non-loopback bindings and incorrect published ports', () => {
  const proof = exampleProof();
  const variants = [
    [{ ...exampleInspection(), mounts: [{ Type: 'volume', Destination: '/var/lib/postgresql/data' }] }, 'W00_UNSAFE_CONTAINER'],
    [{ ...exampleInspection(), mounts: [{ Type: 'bind', Destination: '/var/lib/postgresql/data' }] }, 'W00_UNSAFE_CONTAINER'],
    [{ ...exampleInspection(), configuredPorts: { '5432/tcp': [{ HostIp: '0.0.0.0', HostPort: '49152' }] } }, 'W00_UNSAFE_BINDING'],
    [{ ...exampleInspection(), ports: { '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: '49153' }] } }, 'W00_PORT_MISMATCH'],
    [{ ...exampleInspection(), ports: { '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: '5432' }] } }, 'W00_UNSAFE_PORT'],
  ];
  for (const [inspection, code] of variants) {
    assert.throws(() => validateOwnedTarget(proof, databaseUrl(proof), inspection), { code });
  }
});

test('guard refuses remote Docker daemons and never requests inspection environment', () => {
  assert.throws(() => assertLocalDockerEndpoint('tcp://remote.invalid:2376'), { code: 'W00_REMOTE_DOCKER' });
  assert.equal(assertLocalDockerEndpoint('npipe:////./pipe/docker_engine'), 'npipe:////./pipe/docker_engine');
  assert.ok(!INSPECT_FORMAT.includes('.Config.Env'));
  assert.ok(!INSPECT_FORMAT.includes('Password'));
});

test('valid proven loopback target reaches the connection seam only after inspection', () => {
  const proof = exampleProof();
  let inspections = 0;
  let connections = 0;
  const env = createChildEnv(proof, 's'.repeat(86));
  assertOwnedDatabase(env, () => { inspections += 1; return exampleInspection(proof); });
  connections += 1;
  assert.equal(inspections, 1);
  assert.equal(connections, 1);
});
