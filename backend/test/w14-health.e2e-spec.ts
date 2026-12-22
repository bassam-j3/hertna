import request from 'supertest';
import { createOwnedApp, type OwnedApp } from './helpers/owned-app';

describe('W14 health endpoint', () => {
  let owned: OwnedApp;
  beforeAll(async () => {
    owned = await createOwnedApp();
  });
  afterAll(async () => {
    await owned?.close();
  });

  it('answers liveness without authentication, caching, or data', async () => {
    const response = await request(owned.app.getHttpServer()).get(
      '/api/health',
    );
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
    expect(response.headers['cache-control']).toContain('no-store');
  });
});
