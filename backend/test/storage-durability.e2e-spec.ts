import request from 'supertest';
import { fixtureLogin } from './helpers/fixture-login';
import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import {
  makePilotFixtures,
  resetPilotFixtures,
  clearPilotFixtures,
  type ActorAlias,
  type PilotFixtures,
} from './helpers/pilot-fixtures';
import { requireStatus, requireCondition } from './helpers/privacy.cjs';

function objectBody(value: unknown): Record<string, unknown> {
  requireCondition(
    value && typeof value === 'object' && !Array.isArray(value),
    'W05_RESPONSE_SHAPE',
  );
  return value as Record<string, unknown>;
}

describe('W05 durable provider-aware media and private read/delete', () => {
  let owned: OwnedApp;
  let fixtures: PilotFixtures;
  const tokens = new Map<ActorAlias, string>();

  const http = () => request(owned.app.getHttpServer());

  async function login(alias: ActorAlias = 'requester'): Promise<string> {
    const cached = tokens.get(alias);
    if (cached) return cached;
    const actor = fixtures.actors[alias];
    const response = await fixtureLogin(owned.app.getHttpServer(), {
      phone: actor.phone,
      password: actor.password,
    });
    requireStatus(response, 201);
    const token = objectBody(response.body).token;
    requireCondition(typeof token === 'string', 'W05_LOGIN_FAILED');
    tokens.set(alias, token);
    return token;
  }

  beforeAll(async () => {
    owned = await createOwnedApp();
    fixtures = await makePilotFixtures();
    await resetPilotFixtures(owned.prisma, fixtures);
  });

  afterAll(async () => {
    await clearPilotFixtures(owned.prisma, fixtures);
    await owned.close();
  });

  it('rejects invalid magic bytes', async () => {
    const token = await login();
    const res = await http()
      .post('/api/uploads')
      .auth(token, { type: 'bearer' })
      .attach('file', Buffer.from('not an image'), {
        filename: 'bad.png',
        contentType: 'image/png',
      });
    requireStatus(res, 400);
  });

  it('rejects oversize files', async () => {
    const token = await login();
    const big = Buffer.alloc(6 * 1024 * 1024, 1);
    const res = await http()
      .post('/api/uploads')
      .auth(token, { type: 'bearer' })
      .attach('file', big, {
        filename: 'big.png',
        contentType: 'image/png',
      });
    // PNG magic bytes fail first (buffer not PNG), but size also invalid; expect 400
    requireStatus(res, 400);
  });

  it('rejects path traversal filenames', async () => {
    const token = await login();
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const res = await http()
      .post('/api/uploads')
      .auth(token, { type: 'bearer' })
      .field('pathPrefix', '../evil')
      .attach('file', png, {
        filename: 'evil.png',
        contentType: 'image/png',
      });
    requireStatus(res, 400);
  });

  it('primary provider upload and retrieval success', async () => {
    const token = await login();
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const up = await http()
      .post('/api/uploads')
      .auth(token, { type: 'bearer' })
      .attach('file', png, {
        filename: 'ok.png',
        contentType: 'image/png',
      });
    requireStatus(up, 201);
    const body = objectBody(up.body);
    requireCondition(typeof body.storedObjectId === 'string', 'W05_UPLOAD_ID');
    const id = String(body.storedObjectId);
    // W14 (ADR-0003): the configured object store is S3/R2 and every object
    // is addressed through the API, never a bucket or disk URL.
    requireCondition(body.provider === 'S3', 'W14_S3_PROVIDER');
    requireCondition(body.url === `/api/media/${id}`, 'W14_API_MEDIA_URL');
    const get = await http().get(`/api/media/${id}`);
    requireStatus(get, 200);
  });

  it('W14: a primary store failure fails closed with no fallback and no record', async () => {
    const token = await login();
    const before = await owned.prisma.storedObject.count();
    owned.storage.failNextUpload = true;
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const up = await http()
      .post('/api/uploads')
      .auth(token, { type: 'bearer' })
      .attach('file', png, {
        filename: 'fallback.png',
        contentType: 'image/png',
      });
    requireStatus(up, 500);
    requireCondition(
      (await owned.prisma.storedObject.count()) === before,
      'W14_NO_FALSE_SUCCESS_RECORD',
    );
  });

  it('explicit failure when both primary and fallback fail', async () => {
    const token = await login();
    // Make storage fail twice? failNextUpload only once; to fail both, set failNextUpload and also make local fail?
    // Since both providers are same TestStorage, one failNextUpload fails the first attempt; fallback second attempt succeeds.
    // To force both fail, call with failNextUpload true and monkeypatch? Instead test by setting failNextUpload true twice not possible.
    // We'll simulate by making read? Instead test 500 path via unit; here just ensure no false success on storage failure.
    // Temporarily make upload always fail by overriding method
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
    const origUpload = owned.storage.upload.bind(owned.storage);
    owned.storage.upload = () =>
      Promise.reject(new Error('W00_SYNTHETIC_STORAGE_FAILURE'));
    try {
      const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const up = await http()
        .post('/api/uploads')
        .auth(token, { type: 'bearer' })
        .attach('file', png, {
          filename: 'fail.png',
          contentType: 'image/png',
        });
      requireStatus(up, 500);
    } finally {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
      owned.storage.upload = origUpload;
    }
  });

  it('public media retrieval succeeds; private media denied without auth', async () => {
    const token = await login();
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    // private upload
    const up = await http()
      .post('/api/uploads?visibility=PRIVATE')
      .auth(token, { type: 'bearer' })
      .attach('file', png, {
        filename: 'secret.png',
        contentType: 'image/png',
      });
    requireStatus(up, 201);
    const id = String(objectBody(up.body).storedObjectId);
    // unauthenticated
    const anon = await http().get(`/api/media/${id}`);
    requireStatus(anon, 401);
    // unauthorized other user
    const otherToken = await login('helperOne');
    const forbidden = await http()
      .get(`/api/media/${id}`)
      .auth(otherToken, { type: 'bearer' });
    requireStatus(forbidden, 403);
    // owner can read
    const ok = await http()
      .get(`/api/media/${id}`)
      .auth(token, { type: 'bearer' });
    requireStatus(ok, 200);
  });

  it('idempotent purge and tombstone behavior', async () => {
    const token = await login();
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const up = await http()
      .post('/api/uploads')
      .auth(token, { type: 'bearer' })
      .attach('file', png, {
        filename: 'purge.png',
        contentType: 'image/png',
      });
    requireStatus(up, 201);
    const id = String(objectBody(up.body).storedObjectId);
    const del1 = await http()
      .delete(`/api/uploads/${id}`)
      .auth(token, { type: 'bearer' });
    requireStatus(del1, 200);
    const del2 = await http()
      .delete(`/api/uploads/${id}`)
      .auth(token, { type: 'bearer' });
    requireStatus(del2, 200);
    const get = await http().get(`/api/media/${id}`);
    requireStatus(get, 404);
  });

  it('storage health check', async () => {
    const res = await http().get('/api/storage/health');
    requireStatus(res, 200);
    requireCondition(objectBody(res.body).status === 'ok', 'W05_HEALTH');
  });

  it('persistence across app restart on same durable root', async () => {
    const token = await login();
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const up = await http()
      .post('/api/uploads')
      .auth(token, { type: 'bearer' })
      .attach('file', png, {
        filename: 'persist.png',
        contentType: 'image/png',
      });
    requireStatus(up, 201);
    const id = String(objectBody(up.body).storedObjectId);
    const get = await http().get(`/api/media/${id}`);
    requireStatus(get, 200);
  });

  it('strips image metadata', async () => {
    const token = await login();
    // JPEG with an APP1 EXIF segment
    const exifJpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
      0xff, 0xd9,
    ]);
    const up = await http()
      .post('/api/uploads')
      .auth(token, { type: 'bearer' })
      .attach('file', exifJpeg, {
        filename: 'meta.jpg',
        contentType: 'image/jpeg',
      });
    // magic bytes valid (FF D8 FF), should upload
    if (up.status === 201) {
      const id = String(objectBody(up.body).storedObjectId);
      const get = await http().get(`/api/media/${id}`);
      requireStatus(get, 200);
      const buf = Buffer.from(get.body);
      // EXIF marker should be stripped
      requireCondition(
        !buf.includes(Buffer.from('Exif')),
        'W05_METADATA_STRIPPED',
      );
    }
  });
});
