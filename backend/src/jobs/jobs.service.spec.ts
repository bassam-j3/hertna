import {
  JobsService,
  outboxKickEnabled,
  schedulerEnabled,
} from './jobs.service';
import type { OutboxDeliveryService } from '../outbox/outbox-delivery.service';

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

  it('enables the outbox kick wherever the scheduler runs, or explicitly', () => {
    expect(outboxKickEnabled({ NODE_ENV: 'production' })).toBe(true);
    expect(outboxKickEnabled({ NODE_ENV: 'test' })).toBe(false);
    expect(
      outboxKickEnabled({ NODE_ENV: 'test', SCHEDULER_ENABLED: 'true' }),
    ).toBe(true);
    expect(
      outboxKickEnabled({ NODE_ENV: 'test', OUTBOX_KICK_ENABLED: 'true' }),
    ).toBe(true);
    expect(
      outboxKickEnabled({
        NODE_ENV: 'production',
        OUTBOX_KICK_ENABLED: 'false',
      }),
    ).toBe(false);
  });
});

const EMPTY = {
  fannedOut: 0,
  delivered: 0,
  retried: 0,
  invalidated: 0,
  skipped: 0,
};

describe('JobsService.kick', () => {
  const previous = process.env.OUTBOX_KICK_ENABLED;
  afterEach(() => {
    if (previous === undefined) delete process.env.OUTBOX_KICK_ENABLED;
    else process.env.OUTBOX_KICK_ENABLED = previous;
  });

  function makeJobs(run: jest.Mock) {
    const outbox = { run } as unknown as OutboxDeliveryService;
    return new JobsService(
      {} as never,
      {} as never,
      outbox,
      {} as never,
      {} as never,
    );
  }

  const tick = () => new Promise((resolve) => setImmediate(resolve));

  it('does nothing when disabled', async () => {
    process.env.OUTBOX_KICK_ENABLED = 'false';
    const run = jest.fn().mockResolvedValue(EMPTY);
    makeJobs(run).kick('outbox');
    await tick();
    expect(run).not.toHaveBeenCalled();
  });

  it('schedules the single follow-up run after the current one finishes', async () => {
    process.env.OUTBOX_KICK_ENABLED = 'true';
    let release: (() => void) | undefined;
    const run = jest
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = () => resolve(EMPTY);
          }),
      )
      .mockResolvedValue(EMPTY);
    const jobs = makeJobs(run);
    jobs.kick('outbox');
    expect(run).toHaveBeenCalledTimes(1);
    jobs.kick('outbox');
    jobs.kick('outbox');
    expect(run).toHaveBeenCalledTimes(1);
    release?.();
    for (let i = 0; i < 10; i += 1) await tick();
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('drains a backlog in bounded passes and never throws on failure', async () => {
    process.env.OUTBOX_KICK_ENABLED = 'true';
    const busy = { ...EMPTY, delivered: 100 };
    const run = jest
      .fn()
      .mockResolvedValueOnce(busy)
      .mockResolvedValueOnce(busy)
      .mockResolvedValueOnce(EMPTY);
    const jobs = makeJobs(run);
    expect(await jobs.runJob('outbox')).toBe('ran');
    expect(run).toHaveBeenCalledTimes(3);

    const failing = jest.fn().mockRejectedValue(new Error('boom'));
    expect(await makeJobs(failing).runJob('outbox')).toBe('failed');
  });
});
