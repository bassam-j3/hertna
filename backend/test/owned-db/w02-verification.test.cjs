const assert = require('node:assert/strict');
const test = require('node:test');
const { migrationBody, contractTrialBody, openOwnedClient } = require('./w02-verification.cjs');
const { insertStatement, identifier } = require('./w02-contracts.cjs');

test('W02 rollback trial refuses missing transaction boundaries and preserves exact SQL body', () => {
  assert.equal(migrationBody('-- provenance\nBEGIN;\nSELECT 1;\nCOMMIT;\n'), 'SELECT 1;\n');
  assert.throws(() => migrationBody('BEGIN;\nSELECT 1;'), /W02_TRANSACTION_NOT_CLOSED/);
  assert.throws(() => migrationBody('SELECT 1;\nCOMMIT;'), /W02_TRANSACTION_NOT_CLOSED/);
});
test('enum-only contract fixture setup removes exactly one known addition, never arbitrary DDL', () => {
  const addition = 'ALTER TYPE "InitiativeStatus" ADD VALUE \'CANCELLED\';';
  assert.match(contractTrialBody(`${addition}\nSELECT 1;`), /SELECT 1;/);
  assert.throws(() => contractTrialBody('SELECT 1;'), /W02_ENUM_TRIAL_SETUP_REFUSED/);
  assert.throws(() => contractTrialBody(`${addition}\n${addition}`), /W02_ENUM_TRIAL_SETUP_REFUSED/);
});
test('SQL probes parameterize values and refuse arbitrary identifiers/tables', () => {
  const privateValue = 'W02_NOT_FOR_SQL_TEXT';
  const statement = insertStatement('users', { id: 'synthetic', name: privateValue });
  assert.equal(statement.text.includes(privateValue), false);
  assert.deepEqual(statement.values, ['synthetic', privateValue]);
  assert.throws(() => identifier('id";DELETE'), /W02_SQL_IDENTIFIER_REFUSED/);
  assert.throws(() => insertStatement('_prisma_migrations', { id: 'forged' }), /W02_SQL_TABLE_REFUSED/);
});
test('verification refuses unowned connection before loading/opening a driver', async () => {
  await assert.rejects(openOwnedClient({}, () => {}), /W00_MISSING_PROOF/);
});
