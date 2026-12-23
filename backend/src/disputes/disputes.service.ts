import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@prisma/client';
import {
  CasePurpose,
  CaseVisibility,
  CaseOutcome,
  NoticeTransport,
  ObjectVariant,
  CasePhase,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { RetentionService } from '../retention/retention.service';
import { UploadService } from '../upload/upload.service';
import type { StrictUploadedFile } from '../upload/interfaces/uploaded-file.interface';
import { OutboxService } from '../outbox/outbox.service';
import { ClockService } from '../common/clock.service';
import { advanceAfterHandover } from '../swaps/exchange-completion';
import {
  AccountRole,
  AccountStatus,
  AdmissionStatus,
  RecordContract,
} from '@prisma/client';

function lockPost(tx: Prisma.TransactionClient, postId: string) {
  return tx.$queryRaw`SELECT id FROM posts WHERE id = ${postId} FOR UPDATE`;
}
function lockSwap(tx: Prisma.TransactionClient, swapId: string) {
  return tx.$queryRaw`SELECT id FROM swap_items WHERE id = ${swapId} FOR UPDATE`;
}
function lockCase(tx: Prisma.TransactionClient, caseId: string) {
  return tx.$queryRaw`SELECT id FROM dispute_cases WHERE id = ${caseId} FOR UPDATE`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Arabic recipient copy for a dispute decision notice (human text only).
export const DECISION_NOTICE_COPY = {
  title: 'إشعار بقرار النزاع',
  message: 'صدر قرار في النزاع وأصبح متاحًا للاطلاع.',
} as const;

function nowPlusDays(now: Date, days: number): Date {
  return new Date(now.getTime() + days * DAY_MS);
}

function omitFields(row: object, keys: string[]): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...row };
  for (const key of keys) delete copy[key];
  return copy;
}

/**
 * A41: a participant's view of a case on an anonymous request names both
 * parties only by exchange alias. Every string equal to a participant's
 * account ID, wherever it sits in the case graph (swap, opener, submission
 * author/speaker, evidence submitter/creator, notice party), is replaced.
 */
function aliasParticipantIds(
  value: unknown,
  aliases: ReadonlyMap<string, string>,
): unknown {
  if (typeof value === 'string') return aliases.get(value) ?? value;
  if (Array.isArray(value)) {
    return value.map((item) => aliasParticipantIds(item, aliases));
  }
  if (value === null || typeof value !== 'object') return value;
  const proto = Object.getPrototypeOf(value) as unknown;
  if (proto !== Object.prototype && proto !== null) return value;
  const copy: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    copy[key] = aliasParticipantIds(item, aliases);
  }
  return copy;
}

function asText(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return fallback;
}

function isCasePurpose(value: unknown): value is CasePurpose {
  return (
    typeof value === 'string' &&
    (Object.values(CasePurpose) as string[]).includes(value)
  );
}

function mapOutcome(value: unknown, fallback: CaseOutcome): CaseOutcome {
  const raw = asText(value).trim().toUpperCase();
  if (!raw) return fallback;
  if (raw === 'RESUME') return CaseOutcome.RESUME;
  if (raw === 'SETTLED' || raw === 'SETTLEMENT') return CaseOutcome.SETTLEMENT;
  if (raw === 'CANCELLED' || raw === 'CLOSE_UNFULFILLED')
    return CaseOutcome.CLOSE_UNFULFILLED;
  if (raw === 'ESCALATE') return CaseOutcome.ESCALATE;
  if (Object.values(CaseOutcome).includes(raw as CaseOutcome))
    return raw as CaseOutcome;
  return fallback;
}

function parseVisibility(value: unknown): CaseVisibility {
  const raw = asText(value, 'SHARED').toUpperCase();
  if (Object.values(CaseVisibility).includes(raw as CaseVisibility))
    return raw as CaseVisibility;
  return CaseVisibility.SHARED;
}

function parseSource(value: unknown): 'SELF' | 'SUPERVISED' {
  return value === 'SUPERVISED' ? 'SUPERVISED' : 'SELF';
}

@Injectable()
export class DisputesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly retention: RetentionService,
    private readonly upload: UploadService,
    private readonly outbox: OutboxService,
    private readonly clock: ClockService,
  ) {}

  private roleOf(
    swap: { borrowerId: string; lenderId: string },
    userId: string,
  ) {
    if (swap.borrowerId === userId) return 'requester';
    if (swap.lenderId === userId) return 'helper';
    return null;
  }

  private isParticipant(
    swap: { borrowerId: string; lenderId: string },
    userId: string,
  ) {
    return swap.borrowerId === userId || swap.lenderId === userId;
  }

  private async loadStaff(db: Prisma.TransactionClient, actorId: string) {
    return db.user.findUnique({
      where: { id: actorId },
      select: {
        id: true,
        role: true,
        admission: true,
        accountStatus: true,
        recordContract: true,
        legacyFrozen: true,
        archivedAt: true,
        neighborhoodId: true,
      },
    });
  }

  private async assertAdmin(db: Prisma.TransactionClient, actorId: string) {
    const actor = await this.loadStaff(db, actorId);
    if (
      !actor ||
      actor.role !== AccountRole.super_admin ||
      actor.admission !== AdmissionStatus.ADMITTED ||
      actor.accountStatus !== AccountStatus.ACTIVE ||
      actor.recordContract !== RecordContract.PILOT ||
      actor.legacyFrozen ||
      actor.archivedAt
    ) {
      throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');
    }
    return actor;
  }

  private async assertStaffJurisdiction(
    db: Prisma.TransactionClient,
    actorId: string,
    neighborhoodId: string,
  ) {
    const actor = await this.loadStaff(db, actorId);
    if (
      !actor ||
      actor.accountStatus !== AccountStatus.ACTIVE ||
      actor.recordContract !== RecordContract.PILOT ||
      actor.legacyFrozen ||
      actor.archivedAt
    ) {
      throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');
    }
    if (actor.role === AccountRole.super_admin) return actor;
    if (actor.role === AccountRole.committee) {
      const ca = await db.committeeAssignment.findFirst({
        where: { userId: actorId, neighborhoodId, revokedAt: null },
      });
      if (!ca) throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');
      return actor;
    }
    throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');
  }

  private async liveAssignment(
    db: Prisma.TransactionClient,
    caseId: string,
    userId: string,
    purposes?: CasePurpose[],
  ) {
    return db.caseAssignment.findFirst({
      where: {
        caseId,
        userId,
        revokedAt: null,
        ...(purposes ? { purpose: { in: purposes } } : {}),
      },
      orderBy: { grantedAt: 'desc' },
    });
  }

  async openCase(
    swapId: string,
    userId: string,
    body: Record<string, unknown>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const swap = await tx.swapItem.findUnique({
        where: { id: swapId },
        include: { post: true },
      });
      if (!swap) throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');
      const role = this.roleOf(swap, userId);
      if (!role) throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');
      if (swap.postId) await lockPost(tx, swap.postId);
      await lockSwap(tx, swapId);
      const current = await tx.swapItem.findUnique({
        where: { id: swapId },
        include: { post: true },
      });
      if (!current) throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');
      const neighborhoodId =
        current.neighborhoodId || current.post?.neighborhoodId;
      if (!neighborhoodId)
        throw new BadRequestException('DISPUTE_RESOURCE_UNAVAILABLE');

      const existing = await tx.disputeCase.findFirst({
        where: { swapId },
      });
      if (existing) throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');

      const purpose: CasePurpose = isCasePurpose(body?.purpose)
        ? body.purpose
        : CasePurpose.ADJUDICATION;

      const now = this.clock.now();
      const dispute = await tx.disputeCase.create({
        data: {
          swapId,
          neighborhoodId,
          openedById: userId,
          purpose,
          phase: 'OPEN',
          held: true,
          version: 1,
          openedAt: now,
        },
      });
      await tx.swapItem.update({
        where: { id: swapId },
        data: { caseHeld: true, version: (current.version ?? 1) + 1 },
      });
      await this.audit.record({
        tx,
        actorId: userId,
        purpose: 'CASE_REVIEW',
        subjectType: 'DISPUTE_CASE',
        subjectId: dispute.id,
        resultCode: 'CASE_OPENED',
        safeMetadata: {},
        occurredAt: now,
      });
      return dispute;
    });
  }

  async getCase(caseId: string, userId: string) {
    const c = await this.prisma.disputeCase.findUnique({
      where: { id: caseId },
      include: {
        assignments: true,
        submissions: true,
        decisions: { include: { notices: true } },
        evidence: { include: { storedObject: true } },
        swap: true,
      },
    });
    if (!c) throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');
    const swap = c.swap;
    if (!swap) throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');
    const isParticipant = this.isParticipant(swap, userId);
    const assignment = isParticipant
      ? null
      : await this.prisma.caseAssignment.findFirst({
          where: { caseId, userId, revokedAt: null },
        });
    let isAdmin = false;
    if (!isParticipant && !assignment) {
      const staff = await this.loadStaff(this.prisma, userId);
      isAdmin =
        !!staff &&
        staff.role === AccountRole.super_admin &&
        staff.admission === AdmissionStatus.ADMITTED &&
        staff.accountStatus === AccountStatus.ACTIVE &&
        staff.recordContract === RecordContract.PILOT &&
        !staff.legacyFrozen &&
        !staff.archivedAt;
    }
    if (!isParticipant && !assignment && !isAdmin)
      throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');

    const privileged = !!assignment || isAdmin;
    const submissions = c.submissions
      .filter((s) => {
        if (privileged) return true;
        if (s.authorId === userId) return true;
        return s.visibility !== CaseVisibility.RESTRICTED;
      })
      .map((s) => omitFields(s, ['protectedBody', 'encryptionKeyRef']));

    const evidence = c.evidence.map((e) => {
      const so = e.storedObject;
      const safeSo = omitFields(so, ['key', 'bucket', 'size']);
      return { ...omitFields(e, []), storedObject: safeSo };
    });

    const safeCase = omitFields(c, []);
    const view = {
      ...safeCase,
      submissions,
      evidence,
    };
    if (!isParticipant || !swap.postId) return view;
    const post = await this.prisma.post.findUnique({
      where: { id: swap.postId },
      select: { isAnonymous: true },
    });
    if (!post?.isAnonymous) return view;
    return aliasParticipantIds(
      view,
      new Map([
        [swap.borrowerId, 'requester'],
        [swap.lenderId, 'helper'],
      ]),
    ) as typeof view;
  }

  async addSubmission(
    caseId: string,
    userId: string,
    body: Record<string, unknown>,
  ) {
    return this.createSubmission(caseId, userId, body, 'SELF', userId);
  }

  async supervisedStatement(
    caseId: string,
    actorId: string,
    body: Record<string, unknown>,
  ) {
    return this.createSubmission(
      caseId,
      actorId,
      body,
      'SUPERVISED',
      asText(body?.subjectUserId),
    );
  }

  private async createSubmission(
    caseId: string,
    actorId: string,
    body: Record<string, unknown>,
    requestedSource: 'SELF' | 'SUPERVISED',
    requestedAuthorId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.disputeCase.findUnique({
        where: { id: caseId },
        include: { swap: true },
      });
      if (!c) throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');
      const swap = c.swap;
      if (!swap) throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');
      if (c.phase === CasePhase.CLOSED)
        throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');

      const isParticipant = this.isParticipant(swap, actorId);
      const source =
        requestedSource === 'SUPERVISED'
          ? 'SUPERVISED'
          : parseSource(body?.source);

      let assignmentId: string | null = null;
      let authorId = requestedAuthorId;

      if (source === 'SUPERVISED') {
        const assignment = await this.liveAssignment(tx, caseId, actorId, [
          CasePurpose.SUPERVISED_STATEMENT,
        ]);
        if (!assignment)
          throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');
        assignmentId = assignment.id;
        if (!this.isParticipant(swap, authorId))
          throw new BadRequestException('DISPUTE_RESOURCE_UNAVAILABLE');
      } else {
        if (isParticipant) {
          authorId = actorId;
          assignmentId = null;
        } else {
          const purpose: CasePurpose = isCasePurpose(body?.purpose)
            ? body.purpose
            : CasePurpose.ADJUDICATION;
          const assignment = await this.liveAssignment(tx, caseId, actorId, [
            purpose,
          ]);
          if (!assignment)
            throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');
          assignmentId = assignment.id;
        }
      }

      const purpose: CasePurpose = isCasePurpose(body?.purpose)
        ? body.purpose
        : CasePurpose.ADJUDICATION;
      const visibility = parseVisibility(body?.visibility);
      const protectedBody =
        body?.protectedBody !== undefined && body?.protectedBody !== null
          ? Buffer.from(asText(body.protectedBody))
          : null;
      const encryptionKeyRef =
        body?.encryptionKeyRef !== undefined && body?.encryptionKeyRef !== null
          ? asText(body.encryptionKeyRef)
          : null;
      const redactedSummary =
        body?.redactedSummary !== undefined && body?.redactedSummary !== null
          ? asText(body.redactedSummary)
          : null;
      const statementReference = asText(body?.statementReference, 'submission');
      const verificationReference =
        body?.verificationReference !== undefined &&
        body?.verificationReference !== null
          ? asText(body.verificationReference)
          : null;

      const now = this.clock.now();
      let purgeAfter: Date | null = null;
      if (body?.purgeAfter !== undefined && body?.purgeAfter !== null) {
        const d = new Date(asText(body.purgeAfter));
        if (!Number.isNaN(d.getTime())) purgeAfter = d;
      }

      const returnObligationId =
        purpose === CasePurpose.RETURN_HANDLING &&
        body?.returnObligationId !== undefined &&
        body?.returnObligationId !== null
          ? asText(body.returnObligationId)
          : null;

      if (returnObligationId) {
        const obl = await tx.exchangeObligation.findUnique({
          where: { id: returnObligationId },
        });
        if (!obl || obl.swapId !== swap.id)
          throw new BadRequestException('DISPUTE_RESOURCE_UNAVAILABLE');
      }

      const submission = await tx.caseSubmission.create({
        data: {
          caseId,
          authorId,
          recordedById: actorId,
          assignmentId,
          source,
          purpose,
          visibility,
          protectedBody,
          encryptionKeyRef,
          redactedSummary,
          statementReference,
          verificationReference,
          submittedAt: now,
          recordedAt: now,
          purgeAfter,
          returnObligationId,
        },
      });

      // Satisfy an open return obligation via an independent supervised proof.
      if (purpose === CasePurpose.RETURN_HANDLING && returnObligationId) {
        const obl = await tx.exchangeObligation.findUnique({
          where: { id: returnObligationId },
        });
        if (obl && obl.status !== 'SATISFIED') {
          if (source !== 'SUPERVISED')
            throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');
          if (!verificationReference || !verificationReference.trim())
            throw new BadRequestException('DISPUTE_RESOURCE_UNAVAILABLE');
          if (authorId !== obl.obligorId)
            throw new BadRequestException('DISPUTE_RESOURCE_UNAVAILABLE');
          const returnAssignment = await this.liveAssignment(
            tx,
            caseId,
            actorId,
            [CasePurpose.RETURN_HANDLING],
          );
          if (!returnAssignment)
            throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');
          await tx.exchangeObligation.update({
            where: { id: obl.id },
            data: {
              status: 'SATISFIED',
              returnedAt: submission.submittedAt,
              returnConfirmationId: null,
              verifiedById: submission.recordedById,
              verificationReference: submission.verificationReference,
            },
          });
        }
      }

      await this.audit.record({
        tx,
        actorId,
        purpose: 'CASE_REVIEW',
        subjectType: 'CASE_SUBMISSION',
        subjectId: submission.id,
        resultCode: 'SUBMISSION_RECORDED',
        safeMetadata: {},
        occurredAt: now,
      });
      return submission;
    });
  }

  async linkEvidence(
    caseId: string,
    userId: string,
    body: Record<string, unknown>,
    file?: StrictUploadedFile,
  ) {
    let storedObjectId: string | undefined =
      body?.storedObjectId !== undefined && body?.storedObjectId !== null
        ? asText(body.storedObjectId)
        : undefined;
    if (file) {
      const result = await this.upload.uploadFile(
        file,
        'case-evidence',
        `${caseId}`,
        'PRIVATE',
        'CASE_EVIDENCE',
        userId,
      );
      storedObjectId = result.storedObjectId;
    }
    if (!storedObjectId)
      throw new BadRequestException('DISPUTE_RESOURCE_UNAVAILABLE');

    return this.prisma.$transaction(async (tx) => {
      const c = await tx.disputeCase.findUnique({
        where: { id: caseId },
        include: { swap: true },
      });
      if (!c) throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');
      const swap = c.swap;
      if (!swap) throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');
      const isParticipant = this.isParticipant(swap, userId);
      const assignment = isParticipant
        ? null
        : await this.liveAssignment(tx, caseId, userId, [
            isCasePurpose(body?.purpose)
              ? body.purpose
              : CasePurpose.EVIDENCE_REVIEW,
          ]);
      if (!isParticipant && !assignment)
        throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');

      const so = await tx.storedObject.findUnique({
        where: { id: storedObjectId },
      });
      if (!so) throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');

      const variant: ObjectVariant = Object.values(ObjectVariant).includes(
        asText(body?.variant, 'ORIGINAL') as ObjectVariant,
      )
        ? (asText(body?.variant, 'ORIGINAL') as ObjectVariant)
        : ObjectVariant.ORIGINAL;
      const visibility = parseVisibility(body?.visibility);
      const purpose: CasePurpose = isCasePurpose(body?.purpose)
        ? body.purpose
        : CasePurpose.EVIDENCE_REVIEW;
      const readPurpose: CasePurpose = isCasePurpose(body?.readPurpose)
        ? body.readPurpose
        : purpose;

      if (assignment && assignment.purpose !== purpose)
        throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');

      if (
        so.visibility !== 'PRIVATE' ||
        so.purpose !== 'CASE_EVIDENCE' ||
        so.deletedAt ||
        so.createdById !== userId ||
        so.variant !== variant
      ) {
        throw new BadRequestException('DISPUTE_RESOURCE_UNAVAILABLE');
      }

      let originalEvidenceId: string | null = null;
      if (variant !== ObjectVariant.ORIGINAL) {
        if (
          body?.originalEvidenceId === undefined ||
          body?.originalEvidenceId === null
        )
          throw new BadRequestException('DISPUTE_RESOURCE_UNAVAILABLE');
        originalEvidenceId = asText(body.originalEvidenceId);
        const originalEv = await tx.caseEvidence.findUnique({
          where: { id: originalEvidenceId },
        });
        if (
          !originalEv ||
          originalEv.caseId !== caseId ||
          originalEv.variant !== ObjectVariant.ORIGINAL
        )
          throw new BadRequestException('DISPUTE_RESOURCE_UNAVAILABLE');
        if (so.originalId !== originalEv.storedObjectId)
          throw new BadRequestException('DISPUTE_RESOURCE_UNAVAILABLE');
      }

      if (body?.submissionId !== undefined && body?.submissionId !== null) {
        const sub = await tx.caseSubmission.findUnique({
          where: { id: asText(body.submissionId) },
        });
        if (!sub || sub.caseId !== caseId || sub.authorId !== userId)
          throw new BadRequestException('DISPUTE_RESOURCE_UNAVAILABLE');
      }

      const now = this.clock.now();
      const ev = await tx.caseEvidence.create({
        data: {
          caseId,
          submissionId:
            body?.submissionId !== undefined && body?.submissionId !== null
              ? asText(body.submissionId)
              : null,
          storedObjectId,
          variant,
          visibility,
          submittedById: userId,
          assignmentId: assignment?.id ?? null,
          purpose,
          readPurpose,
          originalEvidenceId,
          submittedAt: now,
        },
      });

      await this.audit.record({
        tx,
        actorId: userId,
        purpose: 'CASE_REVIEW',
        subjectType: 'CASE_EVIDENCE',
        subjectId: ev.id,
        resultCode: 'EVIDENCE_LINKED',
        safeMetadata: {},
        occurredAt: now,
      });
      return ev;
    });
  }

  async readEvidence(caseId: string, evidenceId: string, userId: string) {
    const ev = await this.prisma.caseEvidence.findUnique({
      where: { id: evidenceId },
      include: { storedObject: true, case: { include: { swap: true } } },
    });
    if (!ev || ev.caseId !== caseId)
      throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');
    const c = ev.case;
    const swap = c.swap;
    if (!swap) throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');
    const isParticipant = this.isParticipant(swap, userId);
    const so = ev.storedObject;
    if (so.deletedAt)
      throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');

    const assignment = isParticipant
      ? null
      : await this.prisma.caseAssignment.findFirst({
          where: { caseId, userId, revokedAt: null },
        });

    if (isParticipant) {
      const own = ev.submittedById === userId;
      if (!own) {
        if (
          (ev.visibility !== CaseVisibility.SHARED &&
            ev.visibility !== CaseVisibility.REDACTED) ||
          ev.variant === ObjectVariant.ORIGINAL
        ) {
          throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');
        }
      }
    } else if (assignment) {
      if (assignment.purpose !== ev.readPurpose)
        throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');
    } else {
      throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');
    }

    const now = this.clock.now();
    await this.audit.record({
      actorId: userId,
      purpose: 'EVIDENCE_READ',
      subjectType: 'CASE_EVIDENCE',
      subjectId: evidenceId,
      resultCode: 'EVIDENCE_READ',
      safeMetadata: {},
      occurredAt: now,
    });

    const buffer = await this.upload.readObject(
      ev.storedObjectId,
      userId,
      undefined,
      true,
    );
    return { buffer, mediaType: buffer.mediaType, filename: buffer.filename };
  }

  async assignStaff(
    caseId: string,
    actorId: string,
    body: Record<string, unknown>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.assertAdmin(tx, actorId);
      const c = await tx.disputeCase.findUnique({
        where: { id: caseId },
        include: { swap: true },
      });
      if (!c) throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');
      const swap = c.swap;
      if (!swap) throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');

      const assigneeId = asText(body?.userId);
      if (!assigneeId)
        throw new BadRequestException('DISPUTE_RESOURCE_UNAVAILABLE');
      if (assigneeId === swap.borrowerId || assigneeId === swap.lenderId)
        throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');

      const purpose: CasePurpose = isCasePurpose(body?.purpose)
        ? body.purpose
        : CasePurpose.ADJUDICATION;

      const assignee = await tx.user.findUnique({ where: { id: assigneeId } });
      if (
        !assignee ||
        assignee.recordContract !== RecordContract.PILOT ||
        assignee.legacyFrozen ||
        assignee.accountStatus !== AccountStatus.ACTIVE ||
        assignee.archivedAt ||
        (assignee.role !== AccountRole.committee &&
          assignee.role !== AccountRole.super_admin)
      ) {
        throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');
      }
      if (assignee.admission !== AdmissionStatus.ADMITTED) {
        throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');
      }

      if (
        purpose === CasePurpose.APPEAL_REVIEW &&
        assignee.role !== AccountRole.super_admin
      ) {
        throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');
      }

      if (assignee.role === AccountRole.committee) {
        const ca = await tx.committeeAssignment.findFirst({
          where: {
            userId: assigneeId,
            neighborhoodId: c.neighborhoodId,
            revokedAt: null,
          },
        });
        if (!ca) throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');
      }

      const conflictCheckedById = asText(body?.conflictCheckedById, actorId);
      const conflictReference = asText(body?.conflictReference).trim();
      if (!conflictReference)
        throw new BadRequestException('DISPUTE_RESOURCE_UNAVAILABLE');

      await this.assertStaffJurisdiction(
        tx,
        conflictCheckedById,
        c.neighborhoodId,
      );
      const conflictChecker = await this.loadStaff(tx, conflictCheckedById);
      if (
        !conflictChecker ||
        conflictCheckedById === assigneeId ||
        conflictCheckedById === swap.borrowerId ||
        conflictCheckedById === swap.lenderId
      ) {
        throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');
      }

      const dup = await tx.caseAssignment.findFirst({
        where: { caseId, userId: assigneeId, purpose, revokedAt: null },
      });
      if (dup) throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');

      if (purpose === CasePurpose.APPEAL_REVIEW) {
        const prior = await tx.disputeDecision.count({
          where: { caseId, decidedById: assigneeId },
        });
        if (prior > 0)
          throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');
      }

      const now = this.clock.now();
      const assignment = await tx.caseAssignment.create({
        data: {
          caseId,
          userId: assigneeId,
          purpose,
          grantedById: actorId,
          grantedAt: now,
          conflictCheckedById,
          conflictCheckedAt: now,
          conflictReference,
        },
      });

      await this.audit.record({
        tx,
        actorId,
        purpose: 'CASE_REVIEW',
        subjectType: 'CASE_ASSIGNMENT',
        subjectId: assignment.id,
        resultCode: 'ASSIGNMENT_GRANTED',
        safeMetadata: {},
        occurredAt: now,
      });
      return assignment;
    });
  }

  async revokeAssignment(
    caseId: string,
    assignmentId: string,
    actorId: string,
    reason?: string,
  ) {
    await this.assertAdmin(this.prisma, actorId);
    return this.prisma.$transaction(async (tx) => {
      await this.assertAdmin(tx, actorId);
      await lockCase(tx, caseId);
      const a = await tx.caseAssignment.findUnique({
        where: { id: assignmentId },
      });
      if (!a || a.caseId !== caseId)
        throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');
      if (a.revokedAt) return { revoked: true };
      const now = this.clock.now();
      await tx.caseAssignment.update({
        where: { id: assignmentId },
        data: {
          revokedById: actorId,
          revokedAt: now,
          revocationReason: reason ?? null,
        },
      });
      await this.audit.record({
        tx,
        actorId,
        purpose: 'CASE_REVIEW',
        subjectType: 'CASE_ASSIGNMENT',
        subjectId: assignmentId,
        resultCode: 'ASSIGNMENT_REVOKED',
        safeMetadata: {},
        occurredAt: now,
      });
      return { revoked: true };
    });
  }

  async recordDecision(
    caseId: string,
    actorId: string,
    body: Record<string, unknown>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.disputeCase.findUnique({
        where: { id: caseId },
        include: { swap: true },
      });
      if (!c) throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');
      if (c.phase === CasePhase.CLOSED)
        throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');
      const assignment = await this.liveAssignment(tx, caseId, actorId, [
        CasePurpose.ADJUDICATION,
      ]);
      if (!assignment)
        throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');

      const reason = asText(body?.reason).trim();
      if (!reason)
        throw new BadRequestException('DISPUTE_RESOURCE_UNAVAILABLE');

      const fallback: CaseOutcome = CaseOutcome.RESUME;
      const outcome = mapOutcome(body?.outcome, fallback);

      const version =
        (await tx.disputeDecision.count({ where: { caseId } })) + 1;
      const now = this.clock.now();
      const decision = await tx.disputeDecision.create({
        data: {
          caseId,
          version,
          assignmentId: assignment.id,
          decidedById: actorId,
          reason,
          outcome,
          decidedAt: now,
        },
      });
      await tx.disputeCase.update({
        where: { id: caseId },
        data: {
          phase: CasePhase.DECISION_PROVISIONAL,
          version: (c.version ?? 1) + 1,
        },
      });
      await this.audit.record({
        tx,
        actorId,
        purpose: 'CASE_REVIEW',
        subjectType: 'DISPUTE_DECISION',
        subjectId: decision.id,
        resultCode: 'DECISION_RECORDED',
        safeMetadata: {},
        occurredAt: now,
      });
      return decision;
    });
  }

  async recordNotice(
    caseId: string,
    decisionId: string,
    actorId: string,
    body: Record<string, unknown>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.disputeCase.findUnique({
        where: { id: caseId },
        include: { swap: true },
      });
      if (!c) throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');
      if (c.phase === CasePhase.CLOSED)
        throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');
      const decision = await tx.disputeDecision.findUnique({
        where: { id: decisionId },
      });
      if (!decision || decision.caseId !== caseId)
        throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');

      const partyId = asText(body?.partyId);
      if (!partyId)
        throw new BadRequestException('DISPUTE_RESOURCE_UNAVAILABLE');
      const swap = c.swap;
      if (!swap || (partyId !== swap.borrowerId && partyId !== swap.lenderId))
        throw new BadRequestException('DISPUTE_RESOURCE_UNAVAILABLE');

      const existingNotice = await tx.decisionNotice.findUnique({
        where: { decisionId_partyId: { decisionId, partyId } },
      });
      if (existingNotice)
        throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');

      const transport: NoticeTransport =
        body?.transport === 'SUPERVISED'
          ? NoticeTransport.SUPERVISED
          : NoticeTransport.APP;

      const now = this.clock.now();
      let notifiedAt = now;
      let deliveryId: string | null = null;
      let assignmentId: string | null = null;

      if (transport === NoticeTransport.APP) {
        let allowed = false;
        try {
          await this.assertAdmin(tx, actorId);
          allowed = true;
        } catch {
          const a = await this.liveAssignment(tx, caseId, actorId, [
            CasePurpose.ADJUDICATION,
          ]);
          if (a) allowed = true;
        }
        if (!allowed)
          throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');

        if (body?.deliveryId) {
          const delivery = await tx.notificationDelivery.findUnique({
            where: { id: asText(body.deliveryId) },
            include: { notification: true },
          });
          if (
            !delivery ||
            delivery.recipientId !== partyId ||
            delivery.status !== 'DELIVERED' ||
            !delivery.deliveredAt
          ) {
            throw new BadRequestException('DISPUTE_RESOURCE_UNAVAILABLE');
          }
          if (
            delivery.notification &&
            delivery.notification.userId !== partyId
          ) {
            throw new BadRequestException('DISPUTE_RESOURCE_UNAVAILABLE');
          }
          notifiedAt = delivery.deliveredAt;
          deliveryId = delivery.id;
        } else {
          const event = await this.outbox.write(tx, {
            dedupKey: `decision-notice:${decision.id}:${partyId}`,
            eventType: 'DECISION_NOTICE',
            aggregateType: 'DECISION',
            aggregateId: decision.id,
            aggregateVersion: decision.version,
            purpose: 'CASE_REVIEW',
            createdAt: now,
            availableAt: now,
            retainUntil: nowPlusDays(now, 180),
          });
          const notification = await tx.notification.create({
            data: {
              userId: partyId,
              ...DECISION_NOTICE_COPY,
              type: 'SYSTEM',
              createdAt: now,
            },
          });
          const delivery = await tx.notificationDelivery.create({
            data: {
              eventId: event.id,
              recipientId: partyId,
              notificationId: notification.id,
              dedupKey: `decision-notice-delivery:${decision.id}:${partyId}`,
              eventVersion: decision.version,
              purpose: 'CASE_REVIEW',
              status: 'PENDING',
              attempts: 0,
              createdAt: now,
              retainUntil: event.retainUntil,
            },
          });
          await tx.notificationDelivery.update({
            where: { id: delivery.id },
            data: {
              status: 'DELIVERED',
              attempts: 1,
              lastAttemptAt: now,
              deliveredAt: now,
            },
          });
          deliveryId = delivery.id;
          notifiedAt = now;
        }
      } else {
        const staffAssign = await this.liveAssignment(tx, caseId, actorId, [
          CasePurpose.SUPERVISED_STATEMENT,
        ]);
        if (!staffAssign)
          throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');
        assignmentId = staffAssign.id;
      }

      const recordedAt =
        notifiedAt.getTime() > now.getTime() ? notifiedAt : now;
      const deadlineAt = new Date(notifiedAt.getTime() + 7 * DAY_MS);

      const notice = await tx.decisionNotice.create({
        data: {
          decisionId,
          partyId,
          transport,
          deliveryId,
          recordedById: actorId,
          assignmentId,
          verificationReference: asText(
            body?.verificationReference,
            'decision-notice',
          ),
          notifiedAt,
          deadlineAt,
          recordedAt,
        },
      });

      await this.audit.record({
        tx,
        actorId,
        purpose: 'CASE_REVIEW',
        subjectType: 'DECISION_NOTICE',
        subjectId: notice.id,
        resultCode: 'NOTICE_RECORDED',
        safeMetadata: {},
        occurredAt: now,
      });
      return notice;
    });
  }

  async appeal(caseId: string, userId: string, body: Record<string, unknown>) {
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.disputeCase.findUnique({
        where: { id: caseId },
        include: { swap: true, decisions: { orderBy: { version: 'desc' } } },
      });
      if (!c) throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');
      if (c.phase === CasePhase.CLOSED)
        throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');
      const decision = c.decisions[0];
      if (!decision)
        throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');
      const swap = c.swap;
      if (!swap) throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');

      const source = parseSource(body?.source);
      const partyId = source === 'SUPERVISED' ? asText(body?.partyId) : userId;
      if (!partyId || !this.isParticipant(swap, partyId))
        throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');

      let assignmentId: string | null = null;
      if (source === 'SUPERVISED') {
        const staffAssign = await this.liveAssignment(tx, caseId, userId, [
          CasePurpose.SUPERVISED_STATEMENT,
        ]);
        if (!staffAssign)
          throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');
        assignmentId = staffAssign.id;
      }

      const notice = await tx.decisionNotice.findUnique({
        where: { decisionId_partyId: { decisionId: decision.id, partyId } },
      });
      if (!notice) throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');

      const now = this.clock.now();
      if (now > notice.deadlineAt)
        throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');

      const existing = await tx.appealSubmission.findUnique({
        where: { decisionId_partyId: { decisionId: decision.id, partyId } },
      });
      if (existing) throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');

      const appeal = await tx.appealSubmission.create({
        data: {
          decisionId: decision.id,
          partyId,
          noticeId: notice.id,
          round: 1,
          recordedById: userId,
          assignmentId,
          source,
          reason: asText(body?.reason),
          statementReference: asText(body?.statementReference, 'appeal'),
          verificationReference:
            body?.verificationReference !== undefined &&
            body?.verificationReference !== null
              ? asText(body.verificationReference)
              : null,
          submittedAt: now,
          recordedAt: now,
        },
      });
      await tx.disputeCase.update({
        where: { id: caseId },
        data: { phase: CasePhase.APPEAL_REVIEW, version: (c.version ?? 1) + 1 },
      });
      await this.audit.record({
        tx,
        actorId: userId,
        purpose: 'APPEAL_REVIEW',
        subjectType: 'APPEAL_SUBMISSION',
        subjectId: appeal.id,
        resultCode: 'APPEAL_SUBMITTED',
        safeMetadata: {},
        occurredAt: now,
      });
      return appeal;
    });
  }

  async appealReview(
    caseId: string,
    actorId: string,
    body: Record<string, unknown>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.disputeCase.findUnique({
        where: { id: caseId },
        include: { swap: true, decisions: { orderBy: { version: 'desc' } } },
      });
      if (!c) throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');
      const decision = c.decisions[0];
      if (!decision)
        throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');
      const swap = c.swap;
      if (!swap) throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');

      const assignment = await this.liveAssignment(tx, caseId, actorId, [
        CasePurpose.APPEAL_REVIEW,
      ]);
      if (!assignment)
        throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');

      if (
        actorId === decision.decidedById ||
        actorId === swap.borrowerId ||
        actorId === swap.lenderId
      ) {
        throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');
      }

      const notices = await tx.decisionNotice.findMany({
        where: { decisionId: decision.id },
      });
      if (notices.length !== 2)
        throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');

      const now = this.clock.now();
      const windowClosedAt = notices.reduce(
        (max: Date, n: { deadlineAt: Date }) =>
          n.deadlineAt > max ? n.deadlineAt : max,
        notices[0].deadlineAt,
      );
      if (now < windowClosedAt)
        throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');

      const appeals = await tx.appealSubmission.count({
        where: { decisionId: decision.id },
      });
      if (appeals < 1)
        throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');

      const existing = await tx.appealReview.findUnique({
        where: { decisionId: decision.id },
      });
      if (existing) throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');

      const reviewOutcome = mapOutcome(body?.outcome, decision.outcome);

      const review = await tx.appealReview.create({
        data: {
          decisionId: decision.id,
          assignmentId: assignment.id,
          reviewerId: actorId,
          round: 1,
          findings: asText(body?.findings, 'Reviewed'),
          outcome: reviewOutcome,
          windowClosedAt,
          finalizedAt: now,
          verificationReference: asText(
            body?.verificationReference,
            'appeal-review',
          ),
        },
      });
      await this.audit.record({
        tx,
        actorId,
        purpose: 'APPEAL_REVIEW',
        subjectType: 'APPEAL_REVIEW',
        subjectId: review.id,
        resultCode: 'APPEAL_REVIEWED',
        safeMetadata: {},
        occurredAt: now,
      });
      return review;
    });
  }

  async finalize(caseId: string, actorId: string) {
    await this.assertAdmin(this.prisma, actorId);
    return this.prisma.$transaction(async (tx) => {
      await this.assertAdmin(tx, actorId);
      const c = await tx.disputeCase.findUnique({
        where: { id: caseId },
        include: {
          swap: { include: { post: true } },
          decisions: { orderBy: { version: 'desc' } },
        },
      });
      if (!c) throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');
      const swap = c.swap;
      if (!swap) throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');
      const post = swap.post;
      if (!post) throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');
      const decision = c.decisions[0];
      if (!decision)
        throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');
      if (c.phase === CasePhase.CLOSED)
        throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');

      const notices = await tx.decisionNotice.findMany({
        where: { decisionId: decision.id },
      });
      if (notices.length !== 2)
        throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');
      const now = this.clock.now();
      const windowClosedAt = notices.reduce(
        (max: Date, n: { deadlineAt: Date }) =>
          n.deadlineAt > max ? n.deadlineAt : max,
        notices[0].deadlineAt,
      );
      if (now < windowClosedAt)
        throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');

      const appeals = await tx.appealSubmission.findMany({
        where: { decisionId: decision.id },
      });
      const review = await tx.appealReview.findUnique({
        where: { decisionId: decision.id },
      });
      if (appeals.length > 0 && !review)
        throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');
      if (review && now < review.finalizedAt)
        throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');

      const finalOutcome: CaseOutcome = review
        ? review.outcome
        : decision.outcome;

      const finalClosedAt = now;
      if (finalClosedAt < windowClosedAt)
        throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');
      if (review && finalClosedAt < review.finalizedAt)
        throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');

      await lockPost(tx, post.id);
      await lockSwap(tx, swap.id);
      await lockCase(tx, caseId);

      await tx.disputeCase.update({
        where: { id: caseId },
        data: {
          phase: CasePhase.CLOSED,
          held: false,
          finalClosedAt,
          finalOutcome,
          version: (c.version ?? 1) + 1,
        },
      });

      const terminal =
        finalOutcome === CaseOutcome.SETTLEMENT ||
        finalOutcome === CaseOutcome.CLOSE_UNFULFILLED;
      const swapVersion = (swap.version ?? 1) + 1;
      if (
        terminal &&
        swap.status !== 'COMPLETED' &&
        swap.status !== 'CANCELLED'
      ) {
        await tx.swapItem.update({
          where: { id: swap.id },
          data: {
            status: 'CANCELLED',
            terminalReason:
              finalOutcome === CaseOutcome.CLOSE_UNFULFILLED
                ? 'DISPUTE_CLOSED_UNFULFILLED'
                : 'DISPUTE_SETTLED',
            terminalAt: finalClosedAt,
            caseHeld: false,
            version: swapVersion,
          },
        });
      } else {
        await tx.swapItem.update({
          where: { id: swap.id },
          data: { caseHeld: false, version: swapVersion },
        });
        // Both sides may have confirmed the handover while the case was open.
        await advanceAfterHandover(tx, swap.id, now);
      }

      if (terminal) {
        const postTerminal =
          post.availability !== 'FULFILLED' &&
          post.availability !== 'ARCHIVED' &&
          post.availability !== 'CLOSED_UNFULFILLED';
        if (postTerminal) {
          await tx.post.update({
            where: { id: post.id },
            data: {
              availability: 'CLOSED_UNFULFILLED',
              version: (post.version ?? 0) + 1,
            },
          });
        }
      }

      await this.audit.record({
        tx,
        actorId,
        purpose: 'CASE_REVIEW',
        subjectType: 'DISPUTE_CASE',
        subjectId: caseId,
        resultCode: 'CASE_FINALIZED',
        safeMetadata: {},
        occurredAt: now,
      });
      return { finalized: true, outcome: finalOutcome, finalClosedAt };
    });
  }

  async purgeEvidence(caseId: string, actorId: string) {
    await this.assertAdmin(this.prisma, actorId);
    const c = await this.prisma.disputeCase.findUnique({
      where: { id: caseId },
      include: { swap: true },
    });
    if (!c || c.phase !== CasePhase.CLOSED || !c.finalClosedAt)
      throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');
    const swap = c.swap;
    if (!swap) throw new NotFoundException('DISPUTE_RESOURCE_UNAVAILABLE');

    const now = this.clock.now();
    if (c.finalClosedAt.getTime() + 30 * DAY_MS > now.getTime())
      throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');

    if (swap.caseHeld || swap.obligationHeld)
      throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');

    if (await this.retention.hasActiveHold({ caseId }))
      throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');
    if (await this.retention.hasActiveHold({ swapId: swap.id }))
      throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');

    const openObligations = await this.prisma.exchangeObligation.count({
      where: { swapId: swap.id, status: 'OPEN' },
    });
    if (openObligations > 0)
      throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');

    const relatedCases = await this.prisma.disputeCase.findMany({
      where: { swapId: swap.id },
    });
    for (const rc of relatedCases) {
      if (rc.phase !== CasePhase.CLOSED || rc.held || !rc.finalClosedAt)
        throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');
      if (rc.finalClosedAt.getTime() + 30 * DAY_MS > now.getTime())
        throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');
      if (await this.retention.hasActiveHold({ caseId: rc.id }))
        throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');
    }

    const evs = await this.prisma.caseEvidence.findMany({
      where: { caseId },
      include: { storedObject: true },
    });

    const families = new Map<string, typeof evs>();
    for (const ev of evs) {
      const so = ev.storedObject;
      if (!so || so.deletedAt) continue;
      const key = so.originalId ?? so.id;
      if (!families.has(key)) families.set(key, []);
      families.get(key)!.push(ev);
    }
    const ordered: typeof evs = [];
    for (const group of families.values()) {
      const nonOriginal = group.filter(
        (e) => e.storedObject.variant !== ObjectVariant.ORIGINAL,
      );
      const original = group.filter(
        (e) => e.storedObject.variant === ObjectVariant.ORIGINAL,
      );
      ordered.push(...nonOriginal, ...original);
    }

    // Set the evidence retention ledger before tombstoning objects.
    for (const rc of relatedCases) {
      if (!rc.finalClosedAt) continue;
      const purgeAfter = new Date(rc.finalClosedAt.getTime() + 30 * DAY_MS);
      await this.prisma.caseEvidence.updateMany({
        where: { caseId: rc.id },
        data: {
          finalClosedAt: rc.finalClosedAt,
          purgeAfter,
          retainUntil: purgeAfter,
        },
      });
    }

    let purged = 0;
    for (const ev of ordered) {
      const so = ev.storedObject;
      if (await this.retention.hasActiveHold({ storedObjectId: so.id }))
        throw new ConflictException('DISPUTE_RESOURCE_UNAVAILABLE');
      await this.retention.purgeStoredObjectFamily(so.id, actorId);
      purged += 1;
    }

    for (const rc of relatedCases) {
      await this.retention.minimizeSubmissionBodies(rc.id);
    }

    await this.audit.record({
      actorId,
      purpose: 'RETENTION',
      subjectType: 'DISPUTE_CASE',
      subjectId: caseId,
      resultCode: 'EVIDENCE_PURGE_REQUESTED',
      safeMetadata: { count: purged },
      occurredAt: now,
    });

    return { purged };
  }

  async purgeDecisionHistory(
    caseId: string,
    actorId: string,
    expectedVersion: number,
  ) {
    await this.assertAdmin(this.prisma, actorId);
    try {
      const rows = await this.retention.purgeDecisionHistory(
        caseId,
        actorId,
        expectedVersion,
      );
      return rows;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        const meta = error.meta as
          { code?: unknown; message?: unknown } | undefined;
        const code = meta?.code !== undefined ? asText(meta.code) : '';
        const message =
          meta?.message !== undefined ? asText(meta.message) : error.message;
        if (code === '42501')
          throw new ForbiddenException('DISPUTE_RESOURCE_UNAVAILABLE');
        if (code === '23514' || code === '40001')
          throw new ConflictException(
            message || 'DISPUTE_RESOURCE_UNAVAILABLE',
          );
      }
      throw error;
    }
  }
}
