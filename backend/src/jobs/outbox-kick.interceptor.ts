import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { Observable, tap } from 'rxjs';
import { JobsService } from './jobs.service';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * After a mutating HTTP request succeeds, kicks an immediate outbox run so the
 * counterpart sees its notification without waiting for the 30s timer.
 *
 * Every outbox event is written inside the handler's own transaction, so when
 * the handler has produced its result the events are committed. One global
 * seam covers every module that writes events (exchanges, disputes,
 * initiatives, consent, accounts) without each service having to remember to
 * kick. The kick is deferred, fire-and-forget and overlap-guarded by
 * JobsService; it can never delay or fail the response. Failed requests do not
 * kick (their transaction rolled back).
 */
@Injectable()
export class OutboxKickInterceptor implements NestInterceptor {
  constructor(private readonly jobs: JobsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const method = context.switchToHttp().getRequest<Request>().method;
    if (!MUTATING_METHODS.has(method)) return next.handle();
    return next.handle().pipe(
      tap(() => {
        setImmediate(() => this.jobs.kick('outbox'));
      }),
    );
  }
}
