const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { randomBytes } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const {
  IMAGE,
  DATA_DIRECTORY,
  OWNER_LABEL,
  NONCE_LABEL,
  DATABASE_LABEL,
  INSPECT_FORMAT,
  SafetyError,
  cleanEnvironment,
  assertLocalDockerEndpoint,
  validateContainerIdentity,
  validateOwnedTarget,
  databaseUrl,
} = require('./guard.cjs');

const exec = promisify(execFile);

function classifyDockerError(error) {
  const text = typeof error?.stderr === 'string' ? error.stderr : '';
  if (/docker-credential|error getting credentials/i.test(text)) return 'W00_DOCKER_CREDENTIAL_HELPER_FAILED';
  if (/certificate|tls handshake/i.test(text)) return 'W00_DOCKER_IMAGE_PULL_TLS_FAILED';
  if (/pull access denied|unauthorized|toomanyrequests/i.test(text)) return 'W00_DOCKER_IMAGE_PULL_DENIED';
  if (/no such image|unable to find image/i.test(text)) return 'W00_DOCKER_IMAGE_UNAVAILABLE';
  if (/unknown flag|invalid argument|invalid mount|invalid publish/i.test(text)) return 'W00_DOCKER_OPTION_REFUSED';
  if (/cannot connect|connection refused|pipe.*not.*found/i.test(text)) return 'W00_DOCKER_UNAVAILABLE';
  return 'W00_DOCKER_COMMAND_FAILED';
}

async function dockerCommand(endpoint, args, extraEnv = {}, timeout = 30000) {
  try {
    const { stdout } = await exec('docker', ['--host', endpoint, ...args], {
      env: { ...cleanEnvironment(), ...extraEnv },
      encoding: 'utf8',
      timeout,
      maxBuffer: 1024 * 1024,
      windowsHide: true,
    });
    return stdout.trim();
  } catch (error) {
    // execFile errors contain argv/stdout/stderr: never surface them.
    throw new SafetyError(classifyDockerError(error));
  }
}

async function localDockerEndpoint() {
  try {
    const { stdout } = await exec(
      'docker',
      ['context', 'inspect', '--format', '{{json .Endpoints.docker.Host}}'],
      { env: cleanEnvironment(), encoding: 'utf8', timeout: 15000, windowsHide: true },
    );
    return assertLocalDockerEndpoint(JSON.parse(stdout.trim()));
  } catch (error) {
    if (error instanceof SafetyError) throw error;
    throw new SafetyError('W00_DOCKER_UNAVAILABLE');
  }
}

async function makeDocker({ failAfterStart = false } = {}) {
  const endpoint = await localDockerEndpoint();
  let pendingProof;
  return {
    async create() {
      const nonce = randomBytes(16).toString('hex');
      const proof = {
        version: 1,
        nonce,
        containerName: `haretna-w00-${nonce}`,
        database: `haretna_w00_${nonce}`,
        username: `haretna_w00_${nonce}`,
        password: randomBytes(32).toString('base64url'),
        image: IMAGE,
        dockerEndpoint: endpoint,
      };
      pendingProof = proof;
      const id = await dockerCommand(
        endpoint,
        [
          'create',
          '--name', proof.containerName,
          '--label', `${OWNER_LABEL}=w00`,
          '--label', `${NONCE_LABEL}=${nonce}`,
          '--label', `${DATABASE_LABEL}=${proof.database}`,
          '--publish', '127.0.0.1::5432',
          // Override the image's VOLUME with RAM, not an anonymous volume.
          '--tmpfs', `${DATA_DIRECTORY}:rw,noexec,nosuid,size=268435456`,
          '--env', 'POSTGRES_DB',
          '--env', 'POSTGRES_USER',
          '--env', 'POSTGRES_PASSWORD',
          IMAGE,
        ],
        {
          POSTGRES_DB: proof.database,
          POSTGRES_USER: proof.username,
          POSTGRES_PASSWORD: proof.password,
        },
        180000,
      );
      if (!/^[a-f0-9]{64}$/.test(id)) throw new SafetyError('W00_INVALID_CONTAINER_ID');
      proof.containerId = id;
      return proof;
    },
    async recoverCreated() {
      if (!pendingProof) return undefined;
      // A create timeout can occur after Docker created the container but
      // before its ID reached us. Recover only this invocation's exact random
      // name, then prove full ID/labels/nonce/mounts before removing anything.
      const ids = await dockerCommand(endpoint, [
        'container', 'ls', '-a', '--no-trunc',
        '--filter', `name=^/${pendingProof.containerName}$`, '--format', '{{.ID}}',
      ]);
      if (!ids) return undefined;
      if (!/^[a-f0-9]{64}$/.test(ids)) throw new SafetyError('W00_CONTAINER_MISMATCH');
      pendingProof.containerId = ids;
      validateContainerIdentity(pendingProof, await this.inspect(pendingProof));
      return pendingProof;
    },
    async inspect(proof) {
      try {
        return JSON.parse(await dockerCommand(endpoint, ['inspect', '--format', INSPECT_FORMAT, proof.containerId]));
      } catch {
        throw new SafetyError('W00_INSPECTION_FAILED');
      }
    },
    async start(proof) {
      validateContainerIdentity(proof, await this.inspect(proof));
      await dockerCommand(endpoint, ['start', proof.containerId]);
      if (failAfterStart) throw new SafetyError('W00_INJECTED_STARTUP_FAILURE');
    },
    async ready(proof) {
      for (let attempt = 0; attempt < 60; attempt += 1) {
        validateOwnedTarget(proof, databaseUrl(proof), await this.inspect(proof));
        try {
          await dockerCommand(endpoint, [
            'exec', proof.containerId,
            'pg_isready', '-q', '-h', '127.0.0.1', '-p', '5432',
            '-U', proof.username, '-d', proof.database,
          ], {}, 5000);
          return;
        } catch {
          await delay(500);
        }
      }
      throw new SafetyError('W00_DATABASE_STARTUP_TIMEOUT');
    },
    async remove(id, proof) {
      if (id !== proof.containerId) throw new SafetyError('W00_CONTAINER_MISMATCH');
      const inspection = await this.inspect(proof);
      validateContainerIdentity(proof, inspection);
      if (inspection.running) validateOwnedTarget(proof, databaseUrl(proof), inspection);
      // No names, prefixes, volumes, global prune, or other containers.
      await dockerCommand(endpoint, ['rm', '--force', id]);
    },
  };
}

module.exports = { makeDocker, localDockerEndpoint, classifyDockerError };
