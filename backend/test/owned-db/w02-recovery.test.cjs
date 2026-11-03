const assert = require('node:assert/strict');
const test = require('node:test');
const { backupCommand } = require('./w02-recovery.cjs');

test('backup and restore refuse ambient/live URLs before opening any process', async () => {
  for (const restoreBytes of [undefined, Buffer.from('not-a-backup')]) {
    let cleanupRegistered = false;
    await assert.rejects(backupCommand({ env: { DATABASE_URL: 'postgresql://unowned.invalid/production' }, onCleanup() { cleanupRegistered = true; } }, restoreBytes), /W00_/);
    assert.equal(cleanupRegistered, false);
  }
});
