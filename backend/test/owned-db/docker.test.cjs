const assert = require('node:assert/strict');
const test = require('node:test');
const { classifyDockerError } = require('./docker.cjs');
const { IMAGE } = require('./guard.cjs');

test('owned runner uses the project PostgreSQL 15 image, never an existing container', () => {
  assert.equal(IMAGE, 'postgres:15-alpine');
});

test('Docker diagnostics classify failures without emitting stderr, credentials or argv', () => {
  const code = classifyDockerError({ stderr: 'error getting credentials: distinctive-private-value', cmd: 'distinctive-private-argv' });
  assert.equal(code, 'W00_DOCKER_CREDENTIAL_HELPER_FAILED');
  assert.ok(!code.includes('distinctive-private'));
  assert.equal(classifyDockerError({ stderr: 'unknown flag: untrusted' }), 'W00_DOCKER_OPTION_REFUSED');
});
