import { Injectable } from '@nestjs/common';
import { Prisma, AuditPurpose } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export type OutboxClient = Pick<PrismaService, 'outboxEvent'>;

@Injectable()
export class OutboxService {
  constructor(private readonly prisma: PrismaService) {}

  async write(
    tx: Prisma.TransactionClient,
    input: {
      dedupKey: string;
      eventType: string;
      aggregateType: string;
      aggregateId: string;
      aggregateVersion: number;
      purpose: string;
      safeMetadata?: Record<string, unknown>;
      availableAt?: Date;
      retainUntil?: Date;
    },
  ): Promise<void> {
    const existing = await tx.outboxEvent.findUnique({
      where: { dedupKey: input.dedupKey },
      select: { id: true },
    });
    if (existing) return;
    const now = new Date();
    await tx.outboxEvent.create({
      data: {
        dedupKey: input.dedupKey,
        eventType: input.eventType,
        aggregateType: input.aggregateType,
        aggregateId: input.aggregateId,
        aggregateVersion: input.aggregateVersion,
        purpose: input.purpose as AuditPurpose,
        safeMetadata: (() => {
          const allowed = new Set([
            'version',
            'attempt',
            'count',
            'overdue',
            'redacted',
          ]);
          const out: Record<string, number | boolean> = {};
          for (const [k, v] of Object.entries(input.safeMetadata ?? {})) {
            if (
              allowed.has(k) &&
              (typeof v === 'number' || typeof v === 'boolean')
            ) {
              out[k] = v;
            }
          }
          return out;
        })(),
        availableAt: input.availableAt ?? now,
        retainUntil:
          input.retainUntil ??
          new Date(now.getTime() + 180 * 24 * 60 * 60 * 1000),
      },
    });
  }
}
