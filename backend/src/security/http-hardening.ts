import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet, { type HelmetOptions } from 'helmet';
import { json, urlencoded } from 'express';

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

export function applyHttpHardening(app: NestExpressApplication): void {
  app.use(helmet(buildHelmetOptions()));
  applyRuntimeHardening(app);
}
