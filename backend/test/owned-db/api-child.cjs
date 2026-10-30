const { assertOwnedDatabase } = require('./guard.cjs');
const { installOwnedPools, closeOwnedPools } = require('./pools.cjs');

// No application import or ts-node preloader before the ownership check.
assertOwnedDatabase();
installOwnedPools();
console.log = () => {};
console.info = () => {};
console.warn = () => {};
console.error = () => {};
require('ts-node/register/transpile-only');

let server;
let stopping;
async function stop(code = 0) {
  if (stopping) return stopping;
  stopping = (async () => {
    try {
      await server?.close();
      await closeOwnedPools();
      process.send?.({ type: 'closed', poolsClosed: true });
      process.exitCode = code;
    } catch {
      process.send?.({ type: 'failure', code: 'W00_API_CLEANUP_FAILED' });
      process.exitCode = 1;
    } finally {
      if (process.connected) process.disconnect();
    }
  })();
  return stopping;
}

process.on('message', (message) => { if (message?.type === 'stop') void stop(); });
process.on('disconnect', () => { void stop(); });
process.on('SIGINT', () => { void stop(130); });
process.on('SIGTERM', () => { void stop(143); });

async function main() {
  try {
    server = await require('../helpers/owned-server.ts').startOwnedServer();
    process.send?.({ type: 'ready', apiUrl: server.apiUrl, fixtures: server.fixtures });
  } catch {
    process.send?.({ type: 'failure', code: 'W00_API_STARTUP_FAILED' });
    await stop(1);
  }
}
void main();
