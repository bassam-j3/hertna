import request from 'supertest';
import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import { assertNoPrivateData, requireStatus } from './helpers/privacy.cjs';

describe('W00 actual AppModule startup (owned DB only)', () => {
  let owned: OwnedApp;

  beforeAll(async () => {
    owned = await createOwnedApp();
  });

  it('has no obsolete root greeting endpoint', async () => {
    const response = await request(owned.app.getHttpServer()).get('/api');
    requireStatus(response, 404);
    assertNoPrivateData(response.body);
  });

  it('protects request browsing with the real Passport guard', async () => {
    const response = await request(owned.app.getHttpServer()).get('/api/posts');
    requireStatus(response, 401);
    assertNoPrivateData(response.body);
  });

  afterAll(async () => {
    await owned?.close();
  });
});
