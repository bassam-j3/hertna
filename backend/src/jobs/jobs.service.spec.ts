import { schedulerEnabled } from './jobs.service';

describe('W14 scheduler switch', () => {
  it('runs in production and when explicitly enabled, never in tests by default', () => {
    expect(schedulerEnabled({ NODE_ENV: 'production' })).toBe(true);
    expect(schedulerEnabled({ NODE_ENV: 'test' })).toBe(false);
    expect(
      schedulerEnabled({ NODE_ENV: 'test', SCHEDULER_ENABLED: 'true' }),
    ).toBe(true);
    expect(
      schedulerEnabled({ NODE_ENV: 'production', SCHEDULER_ENABLED: 'false' }),
    ).toBe(false);
  });
});
