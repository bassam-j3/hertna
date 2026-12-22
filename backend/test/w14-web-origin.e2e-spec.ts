import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import request from 'supertest';
import { createOwnedApp, type OwnedApp } from './helpers/owned-app';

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
});
