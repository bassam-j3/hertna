import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet, { type HelmetOptions } from 'helmet';
import { json, urlencoded } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { applyWebApp } from './web-app';

export const JSON_BODY_LIMIT = '1mb';
export const URLENCODED_BODY_LIMIT = '1mb';

/**
 * W13 API-hardening headers.
 *
 * The API never serves HTML or executes scripts; CSP is deliberately
 * default-deny so a JSON error page or an uploaded asset cannot become a
 * document origin. HSTS is emitted only in production (where TLS terminates
 * at the platform edge); local HTTP development/test must stay usable.
 */
export function buildHelmetOptions(
  env: NodeJS.ProcessEnv = process.env,
): HelmetOptions {
  const production = env.NODE_ENV === 'production';
  return {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin' },
    crossOriginResourcePolicy: { policy: 'same-site' },
    hidePoweredBy: true,
    noSniff: true,
    frameguard: { action: 'deny' },
    strictTransportSecurity: production
      ? { maxAge: 15552000, includeSubDomains: true, preload: false }
      : false,
    referrerPolicy: { policy: 'no-referrer' },
  };
}

/**
 * Applies the body-size caps, trusted-proxy hop, and security headers used by
 * both the production bootstrap and the owned E2E application factory.
 * Callers must create the Nest application with `bodyParser: false` so these
 * explicit limits are the only JSON/urlencoded parsers.
 */
export function applyRuntimeHardening(app: NestExpressApplication): void {
  const production = process.env.NODE_ENV === 'production';
  if (production) {
    // Exactly one trusted hop (the platform edge proxy). A numeric hop count
    // prevents attackers from selecting arbitrary X-Forwarded-For entries.
    app.set('trust proxy', 1);
  }
  app.use(json({ limit: JSON_BODY_LIMIT }));
  app.use(urlencoded({ extended: true, limit: URLENCODED_BODY_LIMIT }));
}

/**
 * W14 (ADR-0002) page-only policy for the single-origin web app. Everything
 * comes from our own origin: bundled scripts, styles, fonts and icons. Inline
 * style attributes (React `style=`) need 'unsafe-inline' for styles only;
 * scripts stay 'self'. Evidence previews use blob: images.
 */
export function buildPageHelmetOptions(
  env: NodeJS.ProcessEnv = process.env,
): HelmetOptions {
  const api = buildHelmetOptions(env);
  return {
    ...api,
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
  };
}

export function isApiPath(path: string): boolean {
  return path === '/api' || path.startsWith('/api/');
}

/**
 * `/api/*` keeps the default-deny API policy; every other path (the web app)
 * gets the page policy. The split is by path, so no API response can ever be
 * served under the looser page policy.
 */
export function applySecurityHeaders(app: NestExpressApplication): void {
  const apiHeaders = helmet(buildHelmetOptions());
  const pageHeaders = helmet(buildPageHelmetOptions());
  app.use((req: Request, res: Response, next: NextFunction) =>
    isApiPath(req.path)
      ? apiHeaders(req, res, next)
      : pageHeaders(req, res, next),
  );
}

export function applyHttpHardening(app: NestExpressApplication): void {
  applySecurityHeaders(app);
  applyRuntimeHardening(app);
  applyWebApp(app);
}
