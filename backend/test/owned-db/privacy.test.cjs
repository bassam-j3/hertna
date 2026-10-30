const assert = require('node:assert/strict');
const test = require('node:test');
const { collectPrivateLeaks, assertNoPrivateData } = require('../helpers/privacy.cjs');

test('recursive privacy checks inspect both forbidden keys and renamed distinctive values in arrays', () => {
  const leaks = collectPrivateLeaks({ rows: [{ nested: { password_hash: 'distinctive-private', contact: 'prefix distinctive-private suffix' } }] }, { privateValues: ['distinctive-private'] });
  assert.ok(leaks.some((leak) => leak.kind === 'key'));
  assert.ok(leaks.some((leak) => leak.kind === 'value'));
});

test('privacy checks recognize numeric private coordinates in renamed or encoded values', () => {
  assert.throws(() => assertNoPrivateData({ x: [{ alternate: 11.123456789 }] }, { privateValues: [11.123456789] }), { code: 'W00_PRIVACY_VALUE' });
  assert.throws(() => assertNoPrivateData({ x: 'point=11.123456789' }, { privateValues: [11.123456789] }), { code: 'W00_PRIVACY_VALUE' });
});

test('owner phone exception is exact-path and exact-owner only', () => {
  const options = { privateValues: ['private-owner', 'private-counterpart'], ownerPhone: { path: ['user', 'phone'], value: 'private-owner' } };
  assert.doesNotThrow(() => assertNoPrivateData({ user: { phone: 'private-owner' } }, options));
  assert.throws(() => assertNoPrivateData({ user: { phone: 'private-counterpart' } }, options));
  assert.throws(() => assertNoPrivateData({ wrapper: { user: { phone: 'private-owner' } } }, options));
  assert.throws(() => assertNoPrivateData({ user: { contact: 'private-owner' } }, options));
  assert.throws(() => assertNoPrivateData({ user: { phone: 'private-owner', copied: 'private-owner' } }, options));
});

test('legacy login token exception cannot authorize nested or renamed token disclosure', () => {
  const options = { privateValues: ['private-issued-token'], legacyLoginToken: 'private-issued-token' };
  assert.doesNotThrow(() => assertNoPrivateData({ token: 'private-issued-token' }, options));
  assert.throws(() => assertNoPrivateData({ user: { token: 'private-issued-token' } }, options));
  assert.throws(() => assertNoPrivateData({ credential: 'private-issued-token' }, options));
});

test('privacy failure messages never serialize distinctive private values or response bodies', () => {
  try {
    assertNoPrivateData({ renamed: 'distinctive-private-value' }, { privateValues: ['distinctive-private-value'] });
    assert.fail('expected privacy refusal');
  } catch (error) {
    assert.ok(!String(error).includes('distinctive-private-value'));
    assert.match(String(error), /W00_PRIVACY_VALUE/);
  }
});

test('participant identifier key rules are scoped, recursive, and independent of known fixture IDs', () => {
  const options = { forbiddenKeys: ['borrowerId', 'lenderId', 'userId', 'accountId', 'participantId', 'profileUrl', 'profileLink'] };
  for (const key of options.forbiddenKeys) {
    assert.throws(() => assertNoPrivateData({ rows: [{ nested: { [key]: 'unknown-identifier' } }] }, options), { code: 'W00_PRIVACY_KEY' });
  }
  assert.doesNotThrow(() => assertNoPrivateData({ id: 'resource-identifier', owner: { id: 'own-identifier' } }));
});

test('renamed and URL/base64 encoded participant account identifiers cannot evade value checks', () => {
  const id = 'W00 counterpart identifier/with+encoding';
  const options = { privateValues: [id] };
  const values = [id, `/users/${encodeURIComponent(id)}`, `/profiles/${encodeURIComponent(encodeURIComponent(id))}`,
    Buffer.from(id).toString('base64'), Buffer.from(id).toString('base64url')];
  for (const value of values) {
    assert.throws(() => assertNoPrivateData({ nested: [{ renamed: value }] }, options), { code: 'W00_PRIVACY_VALUE' });
  }
});

test('identifier allowances are exact-path and exact-account, never counterpart/link/renamed exemptions', () => {
  const options = {
    privateValues: ['own-account', 'counterpart-account'], forbiddenKeys: ['userId'],
    identifierAllowances: [{ path: ['user', 'id'], value: 'own-account' }],
  };
  assert.doesNotThrow(() => assertNoPrivateData({ user: { id: 'own-account' } }, options));
  for (const payload of [
    { user: { id: 'counterpart-account' } }, { wrapper: { user: { id: 'own-account' } } },
    { user: { renamed: 'own-account' } }, { user: { id: '/users/own-account' } },
    { user: { id: 'own-account', nested: { userId: 'counterpart-account' } } },
  ]) assert.throws(() => assertNoPrivateData(payload, options));
});
