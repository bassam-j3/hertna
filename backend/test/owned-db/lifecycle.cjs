const {
  SafetyError,
  validateProof,
  validateContainerIdentity,
  publishedPort,
  databaseUrl,
  validateOwnedTarget,
} = require('./guard.cjs');

// Docker and child processes are the external seams. Tests can simulate their
// failures here without replacing Prisma, guards, or authenticated actors.
async function withOwnedDatabase(docker, run, observer = {}) {
  let proof;
  let result;
  let failure;
  let cleanupFailure;
  let evidenceFailure;
  const closers = [];
  const observe = async (event, ...args) => {
    try { await observer[event]?.(...args); }
    catch { evidenceFailure = new SafetyError('W00_EVIDENCE_FAILED'); }
  };
  try {
    proof = await docker.create();
    validateProof(proof, false);
    await observe('created', proof);
    if (evidenceFailure) throw evidenceFailure;
    validateContainerIdentity(proof, await docker.inspect(proof));
    await docker.start(proof);
    const inspection = await docker.inspect(proof);
    validateContainerIdentity(proof, inspection);
    proof.port = publishedPort(inspection);
    validateOwnedTarget(proof, databaseUrl(proof), inspection);
    await docker.ready(proof);
    await observe('ready', proof);
    if (evidenceFailure) throw evidenceFailure;
    result = await run({
      proof,
      onCleanup: (close) => closers.push(close),
    });
  } catch (error) {
    failure = error;
  } finally {
    if (!proof && docker.recoverCreated) {
      try { proof = await docker.recoverCreated(); }
      catch { cleanupFailure = new SafetyError('W00_CLEANUP_REFUSED'); }
    }
    for (const close of closers.reverse()) {
      try {
        await close();
      } catch {
        cleanupFailure = new SafetyError('W00_CHILD_CLEANUP_FAILED');
      }
    }
    const childrenClosed = !cleanupFailure;
    let removed = false;
    if (proof) {
      try {
        const inspection = await docker.inspect(proof);
        validateContainerIdentity(proof, inspection);
        if (inspection.running) {
          // Startup can fail after Docker published a port but before it was
          // recorded. Derive it only from the already-proven exact container.
          if (proof.port === undefined) proof.port = publishedPort(inspection);
          validateOwnedTarget(proof, databaseUrl(proof), inspection);
        } else if (proof.port !== undefined) {
          const binding = inspection.configuredPorts['5432/tcp'][0].HostPort;
          if (binding && Number(binding) !== proof.port) {
            throw new SafetyError('W00_PORT_MISMATCH');
          }
        }
        await docker.remove(proof.containerId, proof);
        removed = true;
      } catch {
        cleanupFailure = new SafetyError('W00_CLEANUP_REFUSED');
      }
    }
    // Evidence is advisory: a failed write must never bypass resource teardown
    // or turn a successful removal into an ownership refusal.
    if (childrenClosed) await observe('childrenClosed');
    if (proof) await observe(removed ? 'removed' : 'refused', proof);
  }
  if (cleanupFailure) throw cleanupFailure;
  if (evidenceFailure) throw evidenceFailure;
  if (failure) throw failure;
  return result;
}

module.exports = { withOwnedDatabase };
