const { execFile } = require('node:child_process');
const { SafetyError, cleanEnvironment } = require('./guard.cjs');
const { assertOwnedMigrationTarget } = require('./migration-guard.cjs');

// Backup stays in memory; only its digest is evidence. No credentials or data
// are passed to a shell, written to artifacts, or surfaced in child diagnostics.
async function backupCommand({ env, onCleanup }, restoreBytes) {
  const proof = assertOwnedMigrationTarget(env);
  const restore = restoreBytes !== undefined;
  const args = ['--host', proof.dockerEndpoint, 'exec', ...(restore ? ['-i'] : []), proof.containerId,
    restore ? 'pg_restore' : 'pg_dump', '-U', proof.username, '-d', proof.database, '--no-owner', '--no-acl',
    ...(restore ? ['--exit-on-error', '--single-transaction'] : ['--format=custom'])];
  let child;
  const completion = new Promise((resolve, reject) => {
    child = execFile('docker', args, { env: cleanEnvironment(), encoding: 'buffer', timeout: 60000, maxBuffer: 16 * 1024 * 1024, windowsHide: true }, (error, stdout) => {
      if (error) reject(new SafetyError(restore ? 'W02_RESTORE_FAILED' : 'W02_BACKUP_FAILED'));
      else resolve(stdout);
    });
    child.stdin.on('error', () => {});
    child.stdin.end(restoreBytes);
  });
  onCleanup(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await completion.catch(() => {});
  });
  return completion;
}

module.exports = { backupCommand };
