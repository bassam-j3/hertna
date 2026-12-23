import {
  BeforeApplicationShutdown,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { CasePhase } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ClockService } from '../common/clock.service';
import { OutboxDeliveryService } from '../outbox/outbox-delivery.service';
import { DisputesService } from '../disputes/disputes.service';
import { RetentionService } from '../retention/retention.service';
import { completePendingHandovers } from '../swaps/exchange-completion';

const SECOND = 1000;
const HOUR = 60 * 60 * SECOND;
const DAY = 24 * HOUR;

export const JOB_INTERVALS_MS = {
  outbox: 30 * SECOND,
  loanReminders: HOUR,
  handoverCompletion: HOUR,
  retention: DAY,
} as const;

export type JobName = keyof typeof JOB_INTERVALS_MS;

/** Upper bound of delivery passes per outbox job run (each ≤ 100 events). */
const OUTBOX_MAX_PASSES = 10;

/** A loggable code only: exception class and, for HTTP errors, status. */
function failureCode(error: unknown): string {
  if (!(error instanceof Error)) return 'Error';
  const status = (error as { status?: unknown }).status;
  return typeof status === 'number' ? `${error.name}:${status}` : error.name;
}

/**
 * W14 scheduler is in-process: exactly one Render instance (ADR-0002). It is
 * on in production, or when SCHEDULER_ENABLED=true; tests drive jobs directly.
 */
export function schedulerEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (env.SCHEDULER_ENABLED === 'false') return false;
  return env.NODE_ENV === 'production' || env.SCHEDULER_ENABLED === 'true';
}

/**
 * Immediate outbox delivery after a mutating request ("kick"). On wherever
 * the scheduler is on; OUTBOX_KICK_ENABLED=true turns on only the kick (used
 * by tests that must not start the timers), and =false turns it off.
 */
export function outboxKickEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (env.OUTBOX_KICK_ENABLED === 'false') return false;
  return env.OUTBOX_KICK_ENABLED === 'true' || schedulerEnabled(env);
}

/**
 * In-process scheduled jobs (W14 stage 3). Each job runs once at boot and
 * then on its interval. An in-memory flag prevents a job from overlapping
 * itself; cross-instance overlap during a redeploy is already safe through
 * outbox leases/dedup keys and idempotent purge receipts. Jobs are catch-up
 * by design, so a sleeping free-tier instance delays work but loses none.
 */
@Injectable()
export class JobsService
  implements
    OnApplicationBootstrap,
    BeforeApplicationShutdown,
    OnApplicationShutdown
{
  private readonly logger = new Logger('W14Jobs');
  private readonly timers: NodeJS.Timeout[] = [];
  private readonly running = new Set<JobName>();
  /** Jobs kicked while running: exactly one follow-up run each. */
  private readonly followUp = new Set<JobName>();
  private readonly inFlight = new Set<Promise<unknown>>();
  private readonly kickEnabled = outboxKickEnabled();
  private closing = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly outbox: OutboxDeliveryService,
    private readonly disputes: DisputesService,
    private readonly retention: RetentionService,
  ) {}

  onApplicationBootstrap(): void {
    if (!schedulerEnabled()) return;
    for (const name of Object.keys(JOB_INTERVALS_MS) as JobName[]) {
      void this.runJob(name);
      const timer = setInterval(
        () => void this.runJob(name),
        JOB_INTERVALS_MS[name],
      );
      timer.unref();
      this.timers.push(timer);
    }
    this.logger.log('SCHEDULER_STARTED');
  }

  /** Lets an in-flight kicked run finish before Prisma disconnects. */
  async beforeApplicationShutdown(): Promise<void> {
    this.closing = true;
    this.followUp.clear();
    await Promise.allSettled([...this.inFlight]);
  }

  onApplicationShutdown(): void {
    this.closing = true;
    for (const timer of this.timers) clearInterval(timer);
    this.timers.length = 0;
  }

  /**
   * Best-effort immediate run, fire-and-forget: runs now or, if the job is
   * already running, schedules exactly one follow-up run when it finishes (so
   * events committed during the current run are not left for the timer). The
   * interval timer stays the safety net. Never throws.
   */
  kick(name: JobName = 'outbox'): void {
    if (!this.kickEnabled || this.closing) return;
    if (this.running.has(name)) {
      this.followUp.add(name);
      return;
    }
    this.track(this.runJob(name));
  }

  private async finishHandovers(): Promise<void> {
    const { completed, failed } = await completePendingHandovers(
      this.prisma,
      this.clock.now(),
    );
    if (completed || failed) {
      this.logger.log(
        `HANDOVER_COMPLETION completed=${completed} failed=${failed}`,
      );
    }
  }

  /** Runs one job unless it is already running. Never throws. */
  async runJob(name: JobName): Promise<'ran' | 'skipped' | 'failed'> {
    if (this.running.has(name)) return 'skipped';
    this.running.add(name);
    try {
      if (name === 'outbox') await this.drainOutbox();
      else if (name === 'loanReminders') await this.outbox.sweepLoanReminders();
      else if (name === 'handoverCompletion') await this.finishHandovers();
      else await this.sweepRetention();
      return 'ran';
    } catch (error) {
      // Codes only: no payloads, IDs or personal data in logs.
      this.logger.warn(`JOB_FAILED ${name} ${failureCode(error)}`);
      return 'failed';
    } finally {
      this.running.delete(name);
      if (this.followUp.delete(name) && !this.closing) {
        this.track(this.runJob(name));
      }
    }
  }

  /**
   * One delivery pass claims at most one batch; after a sleeping instance
   * wakes, a backlog could otherwise hold a fresh event behind older ones for
   * several ticks. Repeat passes until a pass finds nothing (bounded).
   */
  private async drainOutbox(): Promise<void> {
    for (let pass = 0; pass < OUTBOX_MAX_PASSES; pass += 1) {
      const s = await this.outbox.run();
      const activity =
        s.fannedOut + s.delivered + s.retried + s.invalidated + s.skipped;
      if (activity === 0) return;
    }
  }

  private track(run: Promise<unknown>): void {
    this.inFlight.add(run);
    void run.finally(() => this.inFlight.delete(run));
  }

  /**
   * Daily retention (PILOT_SPEC §8). Evidence purge (30 days after final
   * closure) and decision-history purge (180 days) always name an accountable
   * admitted Super Admin (W05/W07 invariant), so they run as the designated
   * retention officer `RETENTION_ACTOR_ID` through the same admin paths, with
   * every hold/obligation/eligibility check and audit record. Without that
   * officer the job only reports what is due. Ineligible or failed purges
   * stay pending, are retried next run, and are surfaced in the log.
   */
  async sweepRetention(
    officerId: string | undefined = process.env.RETENTION_ACTOR_ID?.trim() ||
      undefined,
  ): Promise<{
    evidenceCasesPurged: number;
    evidenceCasesPending: number;
    historiesPurged: number;
    historiesPending: number;
    submissionsMinimized: number;
  }> {
    const now = this.clock.now().getTime();
    const evidenceDue = await this.prisma.disputeCase.findMany({
      where: {
        phase: CasePhase.CLOSED,
        finalClosedAt: { lte: new Date(now - 30 * DAY) },
        evidence: { some: { storedObject: { deletedAt: null } } },
      },
      select: { id: true },
      orderBy: { finalClosedAt: 'asc' },
      take: 100,
    });
    const historyDue = await this.prisma.disputeCase.findMany({
      where: {
        phase: CasePhase.CLOSED,
        finalClosedAt: { lte: new Date(now - 180 * DAY) },
        decisions: { some: {} },
      },
      select: { id: true, version: true },
      orderBy: { finalClosedAt: 'asc' },
      take: 100,
    });

    let evidenceCasesPurged = 0;
    let historiesPurged = 0;
    if (officerId) {
      for (const { id } of evidenceDue) {
        try {
          await this.disputes.purgeEvidence(id, officerId);
          evidenceCasesPurged += 1;
        } catch (error) {
          // Held / obligation-open / provider failure: stays pending.
          this.logger.warn(`RETENTION_EVIDENCE_PENDING ${failureCode(error)}`);
        }
      }
      for (const { id, version } of historyDue) {
        try {
          await this.disputes.purgeDecisionHistory(id, officerId, version);
          historiesPurged += 1;
        } catch (error) {
          // Held or not yet eligible: stays pending.
          this.logger.warn(`RETENTION_HISTORY_PENDING ${failureCode(error)}`);
        }
      }
    }
    const submissionsMinimized =
      await this.retention.minimizeSubmissionBodies();
    const evidenceCasesPending = evidenceDue.length - evidenceCasesPurged;
    const historiesPending = historyDue.length - historiesPurged;
    if (evidenceCasesPending > 0 || historiesPending > 0) {
      this.logger.warn(
        `RETENTION_PENDING evidence=${evidenceCasesPending} histories=${historiesPending} officer=${officerId ? 'set' : 'missing'}`,
      );
    }
    return {
      evidenceCasesPurged,
      evidenceCasesPending,
      historiesPurged,
      historiesPending,
      submissionsMinimized,
    };
  }
}
