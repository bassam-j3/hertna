const { assertOwnedDatabase } = require('./guard.cjs');

// Runs before test modules (and consequently AppModule/Prisma/Passport) load.
assertOwnedDatabase();
require('./pools.cjs').installOwnedPools();

// Keep fixture processes silent even if a dependency logs unexpectedly;
// only the allowlisted reporter emits results.
console.log = () => {};
console.info = () => {};
console.warn = () => {};
console.error = () => {};
