import request from 'supertest';
import type { App } from 'supertest/types';

/**
 * W14 (ADR-0001): PILOT accounts only receive real sessions, so fixtures log
 * in with an explicit mobile client class first. Only pre-pilot QUARANTINED
 * fixtures (never present in production) fall back to the legacy session-less
 * path, which the backend still refuses for every PILOT record.
 */
export async function fixtureLogin(
  server: App,
  credentials: { phone: string; password: string },
): Promise<request.Response> {
  const session = await request(server)
    .post('/api/auth/login')
    .set('X-Client-Class', 'mobile')
    .send(credentials);
  if (session.status !== 401) return session;
  return request(server).post('/api/auth/login').send(credentials);
}
