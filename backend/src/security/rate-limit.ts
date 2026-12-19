import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

export const THROTTLE_TTL_MS = 60_000;

function envInt(
  name: string,
  fallback: number,
  min = 1,
  max = 100_000,
): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    return fallback;
  }
  return parsed;
}

// Production defaults: 10/min on sensitive auth routes, 20/min refresh,
// 20/min uploads, and 300/min globally. Overrides are validated integers.
export const THROTTLE_GLOBAL_LIMIT = envInt('THROTTLE_GLOBAL_LIMIT', 300);
export const THROTTLE_AUTH_LIMIT = envInt('THROTTLE_AUTH_LIMIT', 10);
export const THROTTLE_REFRESH_LIMIT = envInt('THROTTLE_REFRESH_LIMIT', 20);
export const THROTTLE_UPLOAD_LIMIT = envInt('THROTTLE_UPLOAD_LIMIT', 20);

/**
 * Fail-closed throttle policy:
 * - production: ALWAYS enabled; THROTTLE_ENABLED=false is ignored;
 * - test: disabled by default so the existing E2E baseline is unchanged,
 *   enabled only when THROTTLE_ENABLED=true;
 * - development/other: enabled unless explicitly disabled.
 */
export function isThrottlingEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (env.NODE_ENV === 'production') {
    return true;
  }
  if (env.THROTTLE_ENABLED === 'true') {
    return true;
  }
  if (env.THROTTLE_ENABLED === 'false') {
    return false;
  }
  return env.NODE_ENV !== 'test';
}

@Injectable()
export class SecurityThrottlerGuard extends ThrottlerGuard {
  protected async shouldSkip(_context: ExecutionContext): Promise<boolean> {
    return !isThrottlingEnabled();
  }

  /**
   * Throttle by Express's trust-proxy-aware `req.ip` (never the left-most
   * forwarded list entry, which can be attacker-controlled when
   * X-Forwarded-For is appended by a chain of proxies).
   */
  protected async getTracker(
    req: Record<string, unknown>,
  ): Promise<string> {
    const ip = req.ip;
    if (typeof ip === 'string' && ip.length > 0) return ip;
    const socket = req.socket as { remoteAddress?: unknown } | undefined;
    if (socket && typeof socket.remoteAddress === 'string') {
      return socket.remoteAddress;
    }
    return 'unknown';
  }
}
