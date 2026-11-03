const assert = require('node:assert/strict');
const test = require('node:test');
const { sqlDiagnostics } = require('./sql-diagnostics.cjs');

test('SQL diagnostics retain only static codes/contract names/locations, never private rows or query text', () => {
  const secret = 'PRIVATE_CREDENTIAL_OR_ROW_VALUE';
  const result = sqlDiagnostics({ code: '23514', constraint: 'w02_integer_rating_range', message: secret, detail: secret, query: secret, where: `PL/pgSQL function w02_case_contract() line 13 at IF\nSQL statement ${secret}`, position: '128' });
  assert.deepEqual(result, { rawOutputSuppressed: true, sqlstate: '23514', constraint: 'w02_integer_rating_range', location: { function: 'w02_case_contract', line: 13 }, position: 128 });
  assert.equal(JSON.stringify(result).includes(secret), false);
  assert.deepEqual(sqlDiagnostics({ code: secret, message: secret, constraint: secret, where: secret }), { rawOutputSuppressed: true });
  assert.equal(sqlDiagnostics({ message: 'W02_CASE_LINK_REQUIRED' }).signal, 'W02_CASE_LINK_REQUIRED');
});
