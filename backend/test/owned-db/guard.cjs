const { execFileSync } = require('node:child_process');

const IMAGE = 'postgres:15-alpine';
const DATA_DIRECTORY = '/var/lib/postgresql/data';
const OWNER_LABEL = 'org.haretna.test.owner';
const NONCE_LABEL = 'org.haretna.test.nonce';
const DATABASE_LABEL = 'org.haretna.test.database';
const PROOF_ENV = 'HARETNA_W00_DB_PROOF';

// Deliberately do not inspect Config.Env (or print Docker's error output).
const INSPECT_FORMAT = JSON.stringify({
  id: '__ID__',
  name: '__NAME__',
  image: '__IMAGE__',
  labels: '__LABELS__',
  mounts: '__MOUNTS__',
  tmpfs: '__TMPFS__',
  configuredPorts: '__CONFIGURED_PORTS__',
  ports: '__PORTS__',
  running: '__RUNNING__',
  networkMode: '__NETWORK_MODE__',
  privileged: '__PRIVILEGED__',
})
  .replace('"__ID__"', '{{json .Id}}')
  .replace('"__NAME__"', '{{json .Name}}')
  .replace('"__IMAGE__"', '{{json .Config.Image}}')
  .replace('"__LABELS__"', '{{json .Config.Labels}}')
  .replace('"__MOUNTS__"', '{{json .Mounts}}')
  .replace('"__TMPFS__"', '{{json .HostConfig.Tmpfs}}')
  .replace('"__CONFIGURED_PORTS__"', '{{json .HostConfig.PortBindings}}')
  .replace('"__PORTS__"', '{{json .NetworkSettings.Ports}}')
  .replace('"__RUNNING__"', '{{json .State.Running}}')
  .replace('"__NETWORK_MODE__"', '{{json .HostConfig.NetworkMode}}')
  .replace('"__PRIVILEGED__"', '{{json .HostConfig.Privileged}}');

class SafetyError extends Error {
  constructor(code) {
    super(code);
    this.name = 'SafetyError';
    this.code = code;
  }
}

function refuse(code) {
  throw new SafetyError(code);
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function assertLocalDockerEndpoint(endpoint) {
  if (
    typeof endpoint !== 'string' ||
    !(
      /^npipe:\/\/\/\/\.\/pipe\/[A-Za-z0-9_.-]+$/.test(endpoint) ||
      /^unix:\/\/\/[^\s\u0000]+$/.test(endpoint)
    )
  ) {
    refuse('W00_REMOTE_DOCKER');
  }
  return endpoint;
}

function validateProof(proof, requirePort = true) {
  if (!isRecord(proof) || proof.version !== 1) refuse('W00_INVALID_PROOF');
  if (typeof proof.nonce !== 'string' || !/^[a-f0-9]{32}$/.test(proof.nonce)) {
    refuse('W00_INVALID_NONCE');
  }
  if (!/^[a-f0-9]{64}$/.test(proof.containerId ?? '')) {
    refuse('W00_INVALID_CONTAINER_ID');
  }
  if (
    proof.containerName !== `haretna-w00-${proof.nonce}` ||
    proof.database !== `haretna_w00_${proof.nonce}` ||
    proof.username !== `haretna_w00_${proof.nonce}` ||
    proof.image !== IMAGE ||
    typeof proof.password !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(proof.password)
  ) {
    refuse('W00_INVALID_PROOF');
  }
  assertLocalDockerEndpoint(proof.dockerEndpoint);
  if (
    requirePort &&
    (!Number.isInteger(proof.port) ||
      proof.port < 1024 ||
      proof.port > 65535 ||
      proof.port === 5432)
  ) {
    refuse('W00_UNSAFE_PORT');
  }
  return proof;
}

function databaseUrl(proof) {
  validateProof(proof);
  return `postgresql://${proof.username}:${proof.password}@127.0.0.1:${proof.port}/${proof.database}?schema=public`;
}

function readProofFromEnv(env = process.env) {
  if (env.HARETNA_W00_OWNED !== '1' || !env[PROOF_ENV]) {
    refuse('W00_MISSING_PROOF');
  }
  if (env.NODE_ENV !== 'test') refuse('W00_NOT_TEST_ENV');
  let proof;
  try {
    proof = JSON.parse(env[PROOF_ENV]);
  } catch {
    refuse('W00_INVALID_PROOF');
  }
  validateProof(proof);
  if (env.DATABASE_URL !== databaseUrl(proof)) refuse('W00_URL_MISMATCH');
  if (
    Object.keys(env).some((key) =>
      /^(?:PG[A-Z_]+|DIRECT_URL|SHADOW_DATABASE_URL|TEST_DATABASE_URL|DATABASE_DIRECT_URL)$/i.test(
        key,
      ),
    )
  ) {
    refuse('W00_AMBIENT_DATABASE_ENV');
  }
  return proof;
}

function validateContainerIdentity(proof, inspection) {
  validateProof(proof, false);
  if (
    !isRecord(inspection) ||
    inspection.id !== proof.containerId ||
    inspection.name !== `/${proof.containerName}` ||
    inspection.image !== proof.image
  ) {
    refuse('W00_CONTAINER_MISMATCH');
  }
  const labels = inspection.labels;
  if (
    !isRecord(labels) ||
    labels[OWNER_LABEL] !== 'w00' ||
    labels[NONCE_LABEL] !== proof.nonce ||
    labels[DATABASE_LABEL] !== proof.database
  ) {
    refuse('W00_OWNERSHIP_MISMATCH');
  }
  if (
    !Array.isArray(inspection.mounts) ||
    inspection.mounts.some(
      (mount) =>
        !isRecord(mount) ||
        mount.Type !== 'tmpfs' ||
        mount.Destination !== DATA_DIRECTORY,
    ) ||
    !isRecord(inspection.tmpfs) ||
    Object.keys(inspection.tmpfs).length !== 1 ||
    typeof inspection.tmpfs[DATA_DIRECTORY] !== 'string' ||
    inspection.privileged !== false ||
    !['default', 'bridge'].includes(inspection.networkMode)
  ) {
    refuse('W00_UNSAFE_CONTAINER');
  }
  const configured = inspection.configuredPorts;
  if (
    !isRecord(configured) ||
    Object.keys(configured).length !== 1 ||
    !Array.isArray(configured['5432/tcp']) ||
    configured['5432/tcp'].length !== 1 ||
    configured['5432/tcp'][0].HostIp !== '127.0.0.1'
  ) {
    refuse('W00_UNSAFE_BINDING');
  }
  const configuredPort = configured['5432/tcp'][0].HostPort;
  if (
    configuredPort &&
    (!/^\d+$/.test(configuredPort) ||
      Number(configuredPort) < 1024 ||
      Number(configuredPort) > 65535 ||
      Number(configuredPort) === 5432)
  ) {
    refuse('W00_UNSAFE_PORT');
  }
  return inspection;
}

function publishedPort(inspection) {
  const ports = inspection.ports;
  const bindings = ports?.['5432/tcp'];
  if (
    !isRecord(ports) ||
    Object.keys(ports).length !== 1 ||
    !Array.isArray(bindings) ||
    bindings.length !== 1 ||
    bindings[0].HostIp !== '127.0.0.1' ||
    !/^\d+$/.test(bindings[0].HostPort ?? '')
  ) {
    refuse('W00_UNSAFE_BINDING');
  }
  const port = Number(bindings[0].HostPort);
  if (!Number.isInteger(port) || port < 1024 || port > 65535 || port === 5432) {
    refuse('W00_UNSAFE_PORT');
  }
  return port;
}

function validateOwnedTarget(proof, url, inspection) {
  validateProof(proof);
  if (url !== databaseUrl(proof)) refuse('W00_URL_MISMATCH');
  validateContainerIdentity(proof, inspection);
  if (inspection.running !== true) refuse('W00_CONTAINER_NOT_RUNNING');
  if (publishedPort(inspection) !== proof.port) refuse('W00_PORT_MISMATCH');
  const configuredPort = inspection.configuredPorts['5432/tcp'][0].HostPort;
  if (configuredPort && Number(configuredPort) !== proof.port) {
    refuse('W00_PORT_MISMATCH');
  }
  return proof;
}

// Only OS/CLI essentials survive. No inherited DB, signing, storage, dotenv,
// npm-script, Docker-host, or frontend application configuration survives.
function cleanEnvironment(source = process.env) {
  const allowed = new Set([
    'PATH',
    'PATHEXT',
    'SYSTEMROOT',
    'WINDIR',
    'COMSPEC',
    'TEMP',
    'TMP',
    'HOME',
    'USERPROFILE',
    'APPDATA',
    'LOCALAPPDATA',
    'PROGRAMDATA',
  ]);
  return Object.fromEntries(
    Object.entries(source).filter(
      ([key, value]) => allowed.has(key.toUpperCase()) && value !== undefined,
    ),
  );
}

function createChildEnv(proof, jwtSecret, source = process.env) {
  if (typeof jwtSecret !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(jwtSecret)) {
    refuse('W00_INVALID_SIGNING_CONFIG');
  }
  const env = {
    ...cleanEnvironment(source),
    NODE_ENV: 'test',
    HARETNA_W00_OWNED: '1',
    [PROOF_ENV]: JSON.stringify(validateProof(proof)),
    DATABASE_URL: databaseUrl(proof),
    JWT_SECRET: jwtSecret,
    NO_COLOR: '1',
  };
  readProofFromEnv(env);
  return env;
}

function inspectOwnedContainerSync(proof) {
  validateProof(proof, false);
  let output;
  try {
    output = execFileSync(
      'docker',
      ['--host', proof.dockerEndpoint, 'inspect', '--format', INSPECT_FORMAT, proof.containerId],
      {
        env: cleanEnvironment(),
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 15000,
        maxBuffer: 1024 * 1024,
      },
    );
    return JSON.parse(output);
  } catch {
    refuse('W00_INSPECTION_FAILED');
  }
}

function assertOwnedDatabase(env = process.env, inspect = inspectOwnedContainerSync) {
  const proof = readProofFromEnv(env);
  const inspection = inspect(proof);
  return validateOwnedTarget(proof, env.DATABASE_URL, inspection);
}

module.exports = {
  IMAGE,
  DATA_DIRECTORY,
  OWNER_LABEL,
  NONCE_LABEL,
  DATABASE_LABEL,
  PROOF_ENV,
  INSPECT_FORMAT,
  SafetyError,
  assertLocalDockerEndpoint,
  validateProof,
  databaseUrl,
  readProofFromEnv,
  validateContainerIdentity,
  publishedPort,
  validateOwnedTarget,
  cleanEnvironment,
  createChildEnv,
  inspectOwnedContainerSync,
  assertOwnedDatabase,
};
