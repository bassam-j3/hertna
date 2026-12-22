/** A positive integer from the environment, or the fallback when unset/invalid. */
export function positiveIntEnv(
  name: string,
  fallback: number,
  env: NodeJS.ProcessEnv = process.env,
): number {
  const raw = env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export const DEFAULT_POOL_MAX = 5;
// Neon free tier: a cold-woken compute plus TLS over WAN can take ~3s to hand
// out the first connection, above Prisma's default maxWait (2s); multi-query
// interactive transactions can approach the default timeout (5s).
export const DEFAULT_TX_MAX_WAIT_MS = 15_000;
export const DEFAULT_TX_TIMEOUT_MS = 20_000;

export function databasePoolMax(env: NodeJS.ProcessEnv = process.env): number {
  return positiveIntEnv('DATABASE_POOL_MAX', DEFAULT_POOL_MAX, env);
}

/** Interactive-transaction limits applied to every `$transaction` call. */
export function transactionOptions(env: NodeJS.ProcessEnv = process.env): {
  maxWait: number;
  timeout: number;
} {
  return {
    maxWait: positiveIntEnv(
      'DATABASE_TX_MAX_WAIT_MS',
      DEFAULT_TX_MAX_WAIT_MS,
      env,
    ),
    timeout: positiveIntEnv(
      'DATABASE_TX_TIMEOUT_MS',
      DEFAULT_TX_TIMEOUT_MS,
      env,
    ),
  };
}
