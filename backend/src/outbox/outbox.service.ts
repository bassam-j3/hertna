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
      createdAt?: Date;
      availableAt?: Date;
      retainUntil?: Date;
    },
  ): Promise<{ id: string; retainUntil: Date }> {
    const existing = await tx.outboxEvent.findUnique({
      where: { dedupKey: input.dedupKey },
      select: { id: true, retainUntil: true },
    });
    if (existing) return existing;
    const now = input.createdAt ?? new Date();
    const retainUntil =
      input.retainUntil ?? new Date(now.getTime() + 180 * 24 * 60 * 60 * 1000);
    return tx.outboxEvent.create({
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
        createdAt: now,
        availableAt: input.availableAt ?? now,
        retainUntil,
      },
      select: { id: true, retainUntil: true },
    });
  }
}
