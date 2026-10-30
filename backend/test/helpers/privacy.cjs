const PRIVATE_KEYS = new Set([
  'password', 'passwordhash', 'hash', 'phone', 'telephone', 'phonenumber',
  'mobilenumber', 'email', 'lat', 'lng', 'latitude', 'longitude', 'coordinates',
  'privatelocation', 'preciselocation', 'meetingpoint', 'meetingpointsnapshot',
  'passwordsalt', 'salt', 'secret', 'jwt', 'token', 'accesstoken', 'refreshtoken',
  'refreshhash', 'resettoken', 'resetsecret', 'otp', 'challenge', 'challengesecret',
  'authorization', 'bearer', 'credentials', 'storagekey', 'bucketkey', 'privatekey',
]);

function normalizedKey(key) {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function samePath(left, right) {
  return left.length === right.length && left.every((part, index) => part === right[index]);
}

function collectPrivateLeaks(payload, options = {}) {
  const values = (options.privateValues ?? []).filter((value) =>
    (typeof value === 'string' && value.length > 0) || typeof value === 'number',
  );
  const keys = new Set([...PRIVATE_KEYS, ...(options.forbiddenKeys ?? []).map(normalizedKey)]);
  const encodedValues = values.flatMap((value) => {
    const text = String(value);
    const url = encodeURIComponent(text);
    return [text, url, encodeURIComponent(url), Buffer.from(text).toString('base64'), Buffer.from(text).toString('base64url')];
  });
  const leaks = [];
  const seen = new WeakSet();
  const containsPrivateValue = (value) => {
    if (typeof value !== 'number' && typeof value !== 'string') return false;
    const text = String(value);
    return encodedValues.some((privateValue) => text.includes(privateValue)) ||
      /\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}/.test(text) ||
      /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(text);
  };

  function allowed(path, value) {
    // Identifiers are audience-scoped: only a known account's exact ID field
    // (or JWT subject) at an explicitly named owner/moderator path is allowed.
    // No wildcard, URL, renamed field, or containing-object exemption.
    if (typeof value === 'string' && ['id', 'sub'].includes(path.at(-1)) &&
      options.identifierAllowances?.some((allowance) =>
        samePath(path, allowance.path) && value === allowance.value)) return true;
    // Exact legacy owner response path AND that authenticated owner's exact
    // phone. No wildcard, renamed field, counterpart, or additional wrapper.
    if (options.ownerPhone &&
      samePath(path, options.ownerPhone.path) &&
      path.at(-1) === 'phone' && value === options.ownerPhone.value) return true;
    // The sole transport exception: the legitimately issued root login token.
    return options.legacyLoginToken !== undefined &&
      samePath(path, ['token']) && value === options.legacyLoginToken;
  }

  function visit(value, path) {
    if (allowed(path, value)) return;
    if (containsPrivateValue(value)) leaks.push({ kind: 'value', path });
    if (!value || typeof value !== 'object') return;
    if (seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value)) {
      value.forEach((entry, index) => visit(entry, [...path, index]));
      return;
    }
    for (const [key, entry] of Object.entries(value)) {
      const entryPath = [...path, key];
      if (!allowed(entryPath, entry) && keys.has(normalizedKey(key))) {
        leaks.push({ kind: 'key', path: entryPath });
      }
      if (containsPrivateValue(key)) leaks.push({ kind: 'value', path: [...path, '[redacted-key]'] });
      visit(entry, entryPath);
    }
  }
  visit(payload, []);
  return leaks;
}

function assertNoPrivateData(payload, options = {}) {
  const leaks = collectPrivateLeaks(payload, options);
  if (!leaks.length) return;
  const codes = [...new Set(leaks.map((leak) =>
    leak.kind === 'key' ? 'W00_PRIVACY_KEY' : 'W00_PRIVACY_VALUE',
  ))];
  // Never include values, bodies, tokens, hashes, or untrusted field names.
  const error = new Error(codes.join(' '));
  error.code = codes[0];
  throw error;
}

function requireStatus(response, expected) {
  const statuses = Array.isArray(expected) ? expected : [expected];
  if (!statuses.includes(response.status)) {
    const error = new Error(`W00_HTTP_STATUS expected=${statuses.join('/')} received=${response.status}`);
    error.code = 'W00_HTTP_STATUS';
    throw error;
  }
}

function requireCondition(condition, code = 'W00_CONTRACT_ASSERTION') {
  if (!condition) {
    const error = new Error(code);
    error.code = code;
    throw error;
  }
}

module.exports = { collectPrivateLeaks, assertNoPrivateData, requireStatus, requireCondition };
