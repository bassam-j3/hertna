import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import * as crypto from 'crypto';
import { AuditPurpose, Prisma } from '@prisma/client';

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(params: {
    actorId?: string | null;
    purpose: AuditPurpose;
    subjectType: string;
    subjectId: string;
    resultCode: string;
    safeMetadata?: Record<string, unknown>;
    /** Joins the caller's transaction so audit facts commit atomically. */
    tx?: Pick<Prisma.TransactionClient, 'auditEvent'>;
    /** Explicit logical time for historical replay scenarios. */
    occurredAt?: Date;
  }): Promise<void> {
    const now = params.occurredAt ?? new Date();
    const client: Pick<Prisma.TransactionClient, 'auditEvent'> =
      params.tx ?? this.prisma;
    await client.auditEvent.create({
      data: {
        actorId: params.actorId ?? null,
        actorReferenceHash: params.actorId ? sha256(params.actorId) : null,
        purpose: params.purpose,
        subjectType: params.subjectType,
        subjectReferenceHash: sha256(params.subjectId),
        resultCode: params.resultCode,
        safeMetadata: (() => {
          const allowed = new Set([
            'version',
            'attempt',
            'count',
            'overdue',
            'redacted',
          ]);
          const out: Record<string, number | boolean> = {};
          for (const [k, v] of Object.entries(params.safeMetadata ?? {})) {
            if (
              allowed.has(k) &&
              (typeof v === 'number' || typeof v === 'boolean')
            ) {
              out[k] = v;
            }
          }
          return out;
        })(),
        occurredAt: now,
        retainUntil: new Date(now.getTime() + 180 * 24 * 60 * 60 * 1000),
      },
    });
  }
}
