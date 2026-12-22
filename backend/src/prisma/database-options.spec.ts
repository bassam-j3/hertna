import {
  databasePoolMax,
  DEFAULT_POOL_MAX,
  DEFAULT_TX_MAX_WAIT_MS,
  DEFAULT_TX_TIMEOUT_MS,
  transactionOptions,
} from './database-options';

describe('database options (Neon cold wake)', () => {
  it('defaults to Neon-safe transaction limits and a small pool', () => {
    expect(transactionOptions({})).toEqual({
      maxWait: DEFAULT_TX_MAX_WAIT_MS,
      timeout: DEFAULT_TX_TIMEOUT_MS,
    });
    expect(DEFAULT_TX_MAX_WAIT_MS).toBeGreaterThan(2_000);
    expect(DEFAULT_TX_TIMEOUT_MS).toBeGreaterThan(5_000);
    expect(databasePoolMax({})).toBe(DEFAULT_POOL_MAX);
  });

  it('honors valid positive integers from the environment', () => {
    expect(
      transactionOptions({
        DATABASE_TX_MAX_WAIT_MS: '30000',
        DATABASE_TX_TIMEOUT_MS: '45000',
      }),
    ).toEqual({ maxWait: 30_000, timeout: 45_000 });
    expect(databasePoolMax({ DATABASE_POOL_MAX: '8' })).toBe(8);
  });

  it('falls back on empty, zero, negative, fractional or non-numeric values', () => {
    for (const bad of ['', '  ', '0', '-5', '1.5', 'abc', '1e3x']) {
      expect(
        transactionOptions({
          DATABASE_TX_MAX_WAIT_MS: bad,
          DATABASE_TX_TIMEOUT_MS: bad,
        }),
      ).toEqual({
        maxWait: DEFAULT_TX_MAX_WAIT_MS,
        timeout: DEFAULT_TX_TIMEOUT_MS,
      });
      expect(databasePoolMax({ DATABASE_POOL_MAX: bad })).toBe(
        DEFAULT_POOL_MAX,
      );
    }
  });
});
