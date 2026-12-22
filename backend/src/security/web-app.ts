import * as fs from 'fs';
import * as path from 'path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';

/**
 * W14 (ADR-0002): serve the built React app from the same origin as the API.
 * Enabled only when WEB_DIST_DIR points at a build containing index.html.
 * `/api/*` is never answered here: unknown API paths fall through to Nest and
 * return its JSON 404, never index.html.
 */
export function resolveWebDist(
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const configured = env.WEB_DIST_DIR?.trim();
  if (!configured) return null;
  const root = path.resolve(configured);
  return fs.existsSync(path.join(root, 'index.html')) ? root : null;
}

export function applyWebApp(app: NestExpressApplication): void {
  const root = resolveWebDist();
  if (!root) return;
  const indexHtml = path.join(root, 'index.html');
  const isApi = (p: string) => p === '/api' || p.startsWith('/api/');

  const assets = express.static(root, {
    index: false,
    dotfiles: 'deny',
    fallthrough: true,
    setHeaders: (res, filePath) => {
      // Vite emits content-hashed files under /assets; everything else
      // (index.html, logo) must be revalidated.
      const hashed = filePath.includes(`${path.sep}assets${path.sep}`);
      res.setHeader(
        'Cache-Control',
        hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
      );
    },
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (isApi(req.path)) return next();
    return assets(req, res, next);
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (isApi(req.path)) return next();
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    // Client-side routes (/swaps, /disputes/:id, ...) load the app shell.
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(indexHtml);
  });
}
