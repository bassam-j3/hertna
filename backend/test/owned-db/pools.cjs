const { assertOwnedDatabase, SafetyError } = require('./guard.cjs');
let installed;

function installOwnedPools() {
  assertOwnedDatabase();
  if (installed) return installed;
  const pg = require('pg');
  const OriginalPool = pg.Pool;
  const pools = new Set();

  // Observe the actual pg adapter boundary, never fake queries/records. The
  // application currently passes an external pool to Prisma, which Prisma's
  // $disconnect does not own; the test process must close those real pools.
  class OwnedPool extends OriginalPool {
    constructor(config) {
      assertOwnedDatabase();
      if (config?.connectionString !== process.env.DATABASE_URL) {
        throw new SafetyError('W00_POOL_TARGET_MISMATCH');
      }
      super(config);
      pools.add(this);
    }

    async end() {
      if (!pools.has(this)) return;
      await super.end();
      pools.delete(this);
    }
  }
  pg.Pool = OwnedPool;
  installed = {
    async close() {
      const results = await Promise.allSettled([...pools].map((pool) => pool.end()));
      if (results.some((result) => result.status === 'rejected')) {
        throw new SafetyError('W00_POOL_CLEANUP_FAILED');
      }
      pg.Pool = OriginalPool;
      installed = undefined;
    },
    count: () => pools.size,
  };
  return installed;
}

async function closeOwnedPools() {
  await installed?.close();
}

module.exports = { installOwnedPools, closeOwnedPools };
