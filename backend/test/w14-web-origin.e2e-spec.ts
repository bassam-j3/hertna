import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import request from 'supertest';
import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import {
  makeAdmittedActor,
  makePilotAuthorizer,
  makeW06Fixture,
} from './helpers/w06-fixtures';

/**
 * W14 (ADR-0002): one origin serves the web app and /api/*, with a page-only
 * CSP for documents and the default-deny CSP kept for every API response.
 */
describe('W14 single-origin web app and dual CSP', () => {
  let owned: OwnedApp;
  let dist: string;
  const savedDist = process.env.WEB_DIST_DIR;

  beforeAll(async () => {
    dist = fs.mkdtempSync(path.join(os.tmpdir(), 'haretna-w14-dist-'));
    fs.mkdirSync(path.join(dist, 'assets'));
    fs.writeFileSync(
      path.join(dist, 'index.html'),
      '<!doctype html><html lang="ar"><body><div id="root">W14 shell</div></body></html>',
    );
    fs.writeFileSync(path.join(dist, 'assets', 'app-1a2b3c.js'), 'void 0;');
    fs.writeFileSync(path.join(dist, '.env'), 'W14_SHOULD_NEVER_BE_SERVED=1');
    process.env.WEB_DIST_DIR = dist;
    owned = await createOwnedApp();
  });
  afterAll(async () => {
    await owned?.close();
    if (savedDist === undefined) delete process.env.WEB_DIST_DIR;
    else process.env.WEB_DIST_DIR = savedDist;
    fs.rmSync(dist, { recursive: true, force: true });
  });

  const http = () => request(owned.app.getHttpServer());
  const csp = (res: request.Response) =>
    String(res.headers['content-security-policy'] ?? '');

  it('serves the app shell with the page policy at / and on client routes', async () => {
    for (const route of ['/', '/swaps', '/disputes/abc']) {
      const res = await http().get(route);
      expect(res.status).toBe(200);
      expect(res.text).toContain('W14 shell');
      expect(res.headers['cache-control']).toBe('no-cache');
      expect(csp(res)).toContain("default-src 'self'");
      expect(csp(res)).toContain("script-src 'self'");
      expect(csp(res)).toContain("frame-ancestors 'none'");
      expect(csp(res)).not.toContain('unsafe-eval');
    }
  });

  it('serves hashed assets as immutable', async () => {
    const res = await http().get('/assets/app-1a2b3c.js');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toContain('immutable');
  });

  it('keeps default-deny CSP and JSON 404 for unknown API paths', async () => {
    for (const route of [
      '/api/does-not-exist',
      '/api/swaps/x/unknown-command',
    ]) {
      const res = await http().get(route);
      expect(res.status).toBe(404);
      expect(String(res.headers['content-type'])).toContain('application/json');
      expect(res.text).not.toContain('W14 shell');
      expect(csp(res)).toContain("default-src 'none'");
    }
    const health = await http().get('/api/health');
    expect(health.status).toBe(200);
    expect(csp(health)).toContain("default-src 'none'");
  });

  it('never serves dotfiles or answers non-GET page requests with the shell', async () => {
    const dot = await http().get('/.env');
    expect(dot.text).not.toContain('W14_SHOULD_NEVER_BE_SERVED');
    const post = await http().post('/swaps').send({});
    expect(post.text).not.toContain('W14 shell');
  });

  it('serves the API under mixed-case paths with the API policy, never the shell', async () => {
    const res = await http().get('/API/does-not-exist');
    expect(res.text).not.toContain('W14 shell');
    expect(csp(res)).toContain("default-src 'none'");
  });

  it('lets a web cookie session make same-origin GETs without an Origin header', async () => {
    // Browsers omit Origin on same-origin GET/HEAD. This drives the
    // Nest-served app exactly like a real browser would after login.
    const fx = await makeW06Fixture(owned.prisma, owned.app.getHttpServer());
    const admin = await makePilotAuthorizer(owned.prisma, fx.neighborhoodId);
    const user = await makeAdmittedActor(
      owned.prisma,
      fx.neighborhoodId,
      'w14-cookie-get',
      admin.id,
    );
    const login = await http()
      .post('/api/auth/login')
      .set('X-Client-Class', 'web')
      .set('Origin', 'http://localhost:5173')
      .send({ phone: user.phone, password: user.password });
    expect(login.status).toBe(201);
    const raw = login.headers['set-cookie'] as unknown;
    const cookie = (Array.isArray(raw) ? raw : [raw])
      .map((c) => String(c).split(';')[0])
      .join('; ');

    for (const route of ['/api/auth/me', '/api/posts', '/api/swaps/my-swaps']) {
      const plain = await http().get(route).set('Cookie', cookie);
      expect(plain.status).toBe(200);
      const fetchMeta = await http()
        .get(route)
        .set('Cookie', cookie)
        .set('Sec-Fetch-Site', 'same-origin');
      expect(fetchMeta.status).toBe(200);
    }

    // Cross-site signals are still refused on safe methods.
    const crossSite = await http()
      .get('/api/auth/me')
      .set('Cookie', cookie)
      .set('Sec-Fetch-Site', 'cross-site');
    expect(crossSite.status).toBe(403);
    const foreignOrigin = await http()
      .get('/api/auth/me')
      .set('Cookie', cookie)
      .set('Origin', 'https://evil.example');
    expect(foreignOrigin.status).toBe(403);

    // Unsafe methods still require the exact Origin AND the CSRF token.
    const noOriginWrite = await http()
      .patch('/api/users/me')
      .set('Cookie', cookie)
      .send({ name: 'W14 no origin write' });
    expect(noOriginWrite.status).toBe(403);
    expect((noOriginWrite.body as { code?: string }).code).toBe(
      'AUTH_ORIGIN_REQUIRED',
    );
  });
});
