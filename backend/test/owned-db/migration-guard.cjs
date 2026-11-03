const {
  SafetyError, PROOF_ENV, cleanEnvironment, validateProof, databaseUrl,
  readProofFromEnv, assertOwnedDatabase, inspectOwnedContainerSync,
  validateOwnedTarget,
} = require('./guard.cjs');

const SHADOW_PROOF = 'HARETNA_W02_SHADOW_PROOF';
const SHADOW_URL = 'HARETNA_W02_SHADOW_URL';

function assertIsolated(target, shadow) {
  validateProof(target);
  validateProof(shadow);
  if (target.dockerEndpoint !== shadow.dockerEndpoint) throw new SafetyError('W02_DOCKER_ENDPOINT_MISMATCH');
  if (['containerId', 'nonce', 'database', 'username', 'port', 'password'].some((key) => target[key] === shadow[key])) {
    throw new SafetyError('W02_TARGET_SHADOW_NOT_ISOLATED');
  }
}

// No JWT/storage/application configuration is needed by migration children.
// Dedicated names are not Prisma's ambient SHADOW_DATABASE_URL escape hatch.
function createMigrationEnv(target, shadow, source = process.env) {
  validateProof(target);
  if (shadow) assertIsolated(target, shadow);
  const env = {
    ...cleanEnvironment(source), NODE_ENV: 'test', HARETNA_W00_OWNED: '1',
    [PROOF_ENV]: JSON.stringify(target), DATABASE_URL: databaseUrl(target), NO_COLOR: '1',
  };
  if (shadow) {
    env[SHADOW_PROOF] = JSON.stringify(shadow);
    env[SHADOW_URL] = databaseUrl(shadow);
  }
  readProofFromEnv(env);
  return env;
}

function readMigrationProofs(env) {
  const target = readProofFromEnv(env);
  if (!env[SHADOW_PROOF] || !env[SHADOW_URL]) throw new SafetyError('W02_MISSING_SHADOW_PROOF');
  let shadow;
  try { shadow = JSON.parse(env[SHADOW_PROOF]); validateProof(shadow); }
  catch { throw new SafetyError('W02_INVALID_SHADOW_PROOF'); }
  if (env[SHADOW_URL] !== databaseUrl(shadow)) throw new SafetyError('W02_SHADOW_URL_MISMATCH');
  assertIsolated(target, shadow);
  return { target, shadow };
}

function assertOwnedMigrationTargets(env = process.env, inspect = inspectOwnedContainerSync) {
  // Validate BOTH URLs/proofs before inspecting either or reaching any CLI seam.
  const pair = readMigrationProofs(env);
  validateOwnedTarget(pair.target, env.DATABASE_URL, inspect(pair.target));
  validateOwnedTarget(pair.shadow, env[SHADOW_URL], inspect(pair.shadow));
  return pair;
}

function assertOwnedMigrationTarget(env = process.env, inspect = inspectOwnedContainerSync) {
  if (env[SHADOW_PROOF] !== undefined || env[SHADOW_URL] !== undefined) throw new SafetyError('W02_UNEXPECTED_SHADOW');
  return assertOwnedDatabase(env, inspect);
}

module.exports = { SHADOW_PROOF, SHADOW_URL, assertIsolated, createMigrationEnv, readMigrationProofs, assertOwnedMigrationTargets, assertOwnedMigrationTarget };
