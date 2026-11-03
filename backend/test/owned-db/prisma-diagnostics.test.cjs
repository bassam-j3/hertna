const assert = require('node:assert/strict');
const test = require('node:test');
const { prismaDiagnostics } = require('./prisma-diagnostics.cjs');

test('Prisma diagnostics retain exact static non-interactive refusal but never private URLs/rows', () => {
  const diagnostic = prismaDiagnostics('postgresql://private-user:private-password@127.0.0.1:5432/private-db\nPrisma Migrate has detected that the environment is non-interactive, which is not supported.\nprivate-phone-value\nP3006');
  assert.deepEqual(diagnostic.codes, ['P3006']);
  assert.deepEqual(diagnostic.messages, ['Prisma Migrate has detected that the environment is non-interactive, which is not supported.']);
  assert.ok(!JSON.stringify(diagnostic).includes('private-'));
});

test('Prisma unknown error output cannot be written to evidence through the diagnostics interface', () => {
  const diagnostic = prismaDiagnostics('Error: unknown-private-value\nDETAIL: account-private-value\n--> prisma/schema.prisma:25:8');
  assert.deepEqual(diagnostic.locations, [{ line: 25, column: 8 }]);
  assert.ok(!JSON.stringify(diagnostic).includes('private-value'));
  assert.equal(diagnostic.outputSuppressed, true);
});
