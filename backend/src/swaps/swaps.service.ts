import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { withDetail } from '../common/error-detail';
import { CreateSwapDto } from './dto/create-swap.dto';
import { PrismaService } from '../prisma/prisma.service';
import {
  Prisma,
  SwapStatus,
  AssistanceKind,
  ConfirmationPhase,
  RequestAvailability,
} from '@prisma/client';
import {
  swapHelperWhere,
  swapParticipantData,
  swapRequesterWhere,
} from './requester-helper.adapter';
import { OutboxService } from '../outbox/outbox.service';
import { ConsentsService } from './consents.service';
import { advanceAfterHandover, closeAsCompleted } from './exchange-completion';
import { ClockService } from '../common/clock.service';
import {
  REQUEST_AUDIENCE_WHERE,
  safeAnonymousContent,
  type AnonymousPostContentFields,
} from '../common/projections/post.projections';

const MAX_REASON_LENGTH = 200;

// The structured anonymous fields let a participant-facing title be rendered
// from the approved templates; persisted text is never echoed for an
// anonymous request (A16/A31/A41).
const PARTICIPANT_POST_CONTENT_SELECT = {
  recordContract: true,
  isAnonymous: true,
  category: true,
  anonymousCategoryCode: true,
  anonymousNeedCode: true,
  anonymousQuantity: true,
  title: true,
  description: true,
  location: true,
  image: true,
  tags: true,
} satisfies Prisma.PostSelect;

/**
 * Participant-facing request title. Ordinary requests show their title; an
 * anonymous request shows its public title (generated or author-written, A42),
 * and an unsafe historic anonymous row shows nothing.
 */
function participantRequestTitle(
  post: AnonymousPostContentFields | null | undefined,
): string | null {
  if (!post) return null;
  if (!post.isAnonymous) return post.title;
  return safeAnonymousContent(post)?.title ?? null;
}

const PARTICIPANT_SNAPSHOT_INCLUDE = {
  post: {
    select: {
      ...PARTICIPANT_POST_CONTENT_SELECT,
      availability: true,
      assistanceType: true,
      matchedSwapId: true,
    },
  },
  currentAcceptedTerms: true,
  terms: {
    orderBy: { version: 'asc' },
    include: { acknowledgments: { select: { participantId: true } } },
  },
  confirmations: true,
  termsAcknowledgments: true,
  obligations: { where: { status: 'OPEN' }, select: { id: true } },
  cases: { where: { held: true }, select: { id: true }, take: 1 },
  ratings: {
    where: { recordContract: 'PILOT', legacyFrozen: false },
    select: {
      rating: true,
      comment: true,
      createdAt: true,
      authorId: true,
      targetUserId: true,
    },
  },
} satisfies Prisma.SwapItemInclude;

type ParticipantSwap = Prisma.SwapItemGetPayload<{
  include: typeof PARTICIPANT_SNAPSHOT_INCLUDE;
}>;
type ParticipantTerms = ParticipantSwap['terms'][number];
type ParticipantRating = ParticipantSwap['ratings'][number];

@Injectable()
export class SwapsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly consents: ConsentsService,
    private readonly clock: ClockService,
  ) {}

  // ---------- helpers ----------
  private async lockPost(tx: Prisma.TransactionClient, postId: string) {
    await tx.$queryRaw`SELECT id FROM posts WHERE id = ${postId} FOR UPDATE`;
  }
  private async lockSwap(tx: Prisma.TransactionClient, swapId: string) {
    await tx.$queryRaw`SELECT id FROM swap_items WHERE id = ${swapId} FOR UPDATE`;
  }

  // Parent request lock precedes the swap row so competing accepts,
  // cancellations, handovers and completions serialize without deadlock.
  private async lockSwapWithPost(tx: Prisma.TransactionClient, swapId: string) {
    const context = await tx.swapItem.findUnique({
      where: { id: swapId },
      select: { id: true, postId: true },
    });
    if (!context) throw new NotFoundException('SWAP_RESOURCE_UNAVAILABLE');
    if (context.postId) await this.lockPost(tx, context.postId);
    await this.lockSwap(tx, swapId);
    const swap = await tx.swapItem.findUnique({ where: { id: swapId } });
    if (!swap) throw new NotFoundException('SWAP_RESOURCE_UNAVAILABLE');
    return swap;
  }

  private expectedVersion(body: Record<string, unknown>) {
    return body?.expectedVersion !== undefined
      ? Number(body.expectedVersion)
      : undefined;
  }

  private assertExpectedVersion(
    swap: { version: number | null },
    expected: number | undefined,
  ) {
    if (expected !== undefined && swap.version !== expected) {
      throw new ConflictException(
        withDetail('SWAP_RESOURCE_UNAVAILABLE', 'VERSION_CHANGED'),
      );
    }
  }

  /** An open dispute freezes every ordinary step until it is resolved (A48). */
  private assertNotHeld(swap: { caseHeld: boolean }) {
    if (swap.caseHeld) {
      throw new ConflictException(
        withDetail('SWAP_RESOURCE_UNAVAILABLE', 'CASE_OPEN'),
      );
    }
  }

  private async getUser(userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!u) throw new NotFoundException('SWAP_RESOURCE_UNAVAILABLE');
    return u;
  }

  private roleOf(
    swap: { borrowerId: string; lenderId: string },
    userId: string,
  ): 'requester' | 'helper' | null {
    if (swap.borrowerId === userId) return 'requester';
    if (swap.lenderId === userId) return 'helper';
    return null;
  }

  private participantSnapshot(
    swap: ParticipantSwap,
    role: 'requester' | 'helper',
    userId: string,
  ) {
    const aliasOf = (participantId: string) =>
      participantId === swap.borrowerId ? 'requester' : 'helper';
    const currentVersion = swap.currentAcceptedTerms?.version;
    const currentConfirmations = (swap.confirmations ?? []).filter(
      (c) => !currentVersion || c.termsVersion === currentVersion,
    );
    const ownHandover = currentConfirmations.some(
      (c) => c.phase === 'HANDOVER' && c.participantId === userId,
    );
    const ownFulfillment = currentConfirmations.some(
      (c) => c.phase === 'FULFILLMENT' && c.participantId === userId,
    );
    const anyHandover = (swap.confirmations ?? []).some(
      (c) => c.phase === 'HANDOVER',
    );
    const allowedActions: string[] = [];
    if (
      swap.status !== SwapStatus.COMPLETED &&
      swap.status !== SwapStatus.CANCELLED
    ) {
      if (swap.status === SwapStatus.PENDING) {
        if (!swap.caseHeld) {
          allowedActions.push(
            ...(role === 'requester'
              ? ['accept', 'decline']
              : ['proposeTerms', 'withdraw']),
          );
        }
      } else {
        if (role === 'helper' && !swap.caseHeld) {
          allowedActions.push('proposeTerms');
        }
        const latestVersion =
          swap.terms && swap.terms.length > 0
            ? swap.terms[swap.terms.length - 1].version
            : 0;
        if (
          !swap.caseHeld &&
          currentVersion &&
          latestVersion > currentVersion
        ) {
          const ownAck = (swap.termsAcknowledgments ?? []).some(
            (a) =>
              a.participantId === userId && a.termsVersion === latestVersion,
          );
          if (!ownAck) allowedActions.push('acknowledgeTerms');
        }
        if (
          swap.status === SwapStatus.ACCEPTED &&
          !swap.caseHeld &&
          !ownHandover
        ) {
          allowedActions.push('handover');
        }
        // Only a loan has a step after the handover: the confirmed return.
        if (
          swap.status === SwapStatus.ACTIVE &&
          !swap.caseHeld &&
          !ownFulfillment &&
          (swap.currentAcceptedTerms?.returnRequired ||
            (swap.obligations?.length ?? 0) > 0)
        ) {
          allowedActions.push('fulfillment');
        }
        if (
          swap.status === SwapStatus.ACCEPTED &&
          !swap.caseHeld &&
          !anyHandover
        ) {
          allowedActions.push('cancel');
        }
        allowedActions.push(
          'disclose',
          'grantConsent',
          'revokeConsent',
          'readCounterpartDisclosures',
        );
      }
    }

    if (
      swap.status === SwapStatus.CANCELLED &&
      role === 'requester' &&
      !anyHandover &&
      !swap.caseHeld &&
      !swap.obligationHeld &&
      swap.post?.availability === RequestAvailability.CLOSED_UNFULFILLED &&
      swap.post?.matchedSwapId === swap.id &&
      (swap.obligations?.length ?? 0) === 0
    ) {
      allowedActions.push('reopen');
    }

    const latestTerms =
      swap.terms && swap.terms.length > 0
        ? swap.terms[swap.terms.length - 1]
        : null;

    const mapTerms = (
      t:
        | ParticipantTerms
        | NonNullable<ParticipantSwap['currentAcceptedTerms']>
        | null,
    ) =>
      t
        ? {
            version: t.version,
            assistanceKind: t.assistanceKind,
            returnRequired: t.returnRequired,
            plannedStartAt: t.plannedStartAt,
            dueAt: t.dueAt,
            conditions: t.conditions,
          }
        : null;

    const mapTermsFull = (t: ParticipantTerms | null) =>
      t
        ? {
            version: t.version,
            assistanceKind: t.assistanceKind,
            returnRequired: t.returnRequired,
            plannedStartAt: t.plannedStartAt,
            dueAt: t.dueAt,
            conditions: t.conditions,
            proposerAlias:
              t.proposerId === swap.borrowerId ? 'requester' : 'helper',
            createdAt: t.proposedAt,
            acknowledgedBy: (t.acknowledgments ?? []).map((a) =>
              a.participantId === swap.borrowerId ? 'requester' : 'helper',
            ),
          }
        : null;

    const proposedTerms = mapTermsFull(latestTerms);

    // Shown to the two participants only, and by role, never by name: this is
    // how an anonymous requester sees a rating that stays out of every public
    // list and average (A41).
    const ratingWhere = (match: (r: ParticipantRating) => boolean) => {
      const row = (swap.ratings ?? []).find(match);
      return row
        ? {
            rating: row.rating,
            comment: row.comment,
            createdAt: row.createdAt,
          }
        : null;
    };

    const termsHistory = (swap.terms ?? []).map((t) => ({
      version: t.version,
      assistanceKind: t.assistanceKind,
      returnRequired: t.returnRequired,
      plannedStartAt: t.plannedStartAt,
      dueAt: t.dueAt,
      conditions: t.conditions,
      proposerAlias: t.proposerId === swap.borrowerId ? 'requester' : 'helper',
      createdAt: t.proposedAt,
      acknowledgedBy: (t.acknowledgments ?? []).map((a) =>
        a.participantId === swap.borrowerId ? 'requester' : 'helper',
      ),
    }));

    return {
      id: swap.id,
      // Only the requester owns the request; the helper's view stays
      // request-ID free (W10 reopen no longer needs a title lookup).
      ...(role === 'requester' ? { postId: swap.postId } : {}),
      title: participantRequestTitle(swap.post),
      // The type the requester chose; the helper's terms inherit it (A46).
      assistanceType: swap.post?.assistanceType ?? null,
      status: swap.status,
      version: swap.version,
      myRole: role,
      counterpart: { alias: role === 'requester' ? 'helper' : 'requester' },
      terms: mapTerms(swap.currentAcceptedTerms),
      proposedTerms,
      confirmationState: {
        handover: currentConfirmations
          .filter((c) => c.phase === 'HANDOVER')
          .map((c) => aliasOf(c.participantId)),
        fulfillment: currentConfirmations
          .filter((c) => c.phase === 'FULFILLMENT')
          .map((c) => aliasOf(c.participantId)),
      },
      caseHold: swap.caseHeld,
      openCaseId: swap.caseHeld ? (swap.cases?.[0]?.id ?? null) : null,
      ratings: {
        received: ratingWhere((r) => r.targetUserId === userId),
        given: ratingWhere((r) => r.authorId === userId),
      },
      allowedActions,
      termsHistory,
      createdAt: swap.createdAt,
      updatedAt: swap.updatedAt,
    };
  }

  /**
   * The requester chose the kind of help (A46): terms inherit it and naming
   * another one is refused. Only a request that never stated a type (written
   * by an older app) still takes the kind from the helper.
   */
  private inheritAssistanceType(
    body: Record<string, unknown>,
    requested: AssistanceKind | null,
  ): Record<string, unknown> {
    if (!requested) return body;
    const { assistanceKind: named, returnRequired } = body ?? {};
    if (named !== undefined && named !== null && named !== requested) {
      throw new BadRequestException(
        withDetail('SWAP_RESOURCE_UNAVAILABLE', 'ASSISTANCE_TYPE_MISMATCH'),
      );
    }
    return {
      ...body,
      assistanceKind: requested,
      returnRequired: returnRequired ?? requested === AssistanceKind.LOAN,
    };
  }

  private validateTermsInput(body: Record<string, unknown>): {
    assistanceKind: AssistanceKind;
    returnRequired: boolean;
    plannedStartAt: Date | null;
    dueAt: Date | null;
    conditions: string;
  } {
    const kind = body?.assistanceKind;
    if (kind !== 'LOAN' && kind !== 'DONATION' && kind !== 'SERVICE') {
      throw new BadRequestException('SWAP_RESOURCE_UNAVAILABLE');
    }
    const returnRequired = body?.returnRequired === true;
    if (kind === 'LOAN' && !returnRequired) {
      throw new BadRequestException('SWAP_RESOURCE_UNAVAILABLE');
    }
    if (kind !== 'LOAN' && returnRequired) {
      throw new BadRequestException('SWAP_RESOURCE_UNAVAILABLE');
    }
    const parseDate = (value: unknown): Date | null => {
      if (value === undefined || value === null || value === '') return null;
      if (typeof value !== 'string') {
        throw new BadRequestException('SWAP_RESOURCE_UNAVAILABLE');
      }
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) {
        throw new BadRequestException('SWAP_RESOURCE_UNAVAILABLE');
      }
      return date;
    };
    const plannedStartAt = parseDate(body?.plannedStartAt);
    const dueAt = parseDate(body?.dueAt);
    if (kind === 'LOAN' && !dueAt) {
      throw new BadRequestException('SWAP_RESOURCE_UNAVAILABLE');
    }
    if (kind !== 'LOAN' && dueAt) {
      throw new BadRequestException('SWAP_RESOURCE_UNAVAILABLE');
    }
    if (plannedStartAt && dueAt && dueAt <= plannedStartAt) {
      throw new BadRequestException('SWAP_RESOURCE_UNAVAILABLE');
    }
    // The free-text terms description is optional: omitted, null or blank
    // input is stored as ''. A present value keeps its existing storage and
    // the 4000-character ceiling; any non-string value is refused.
    const rawConditions = body?.conditions;
    if (
      rawConditions !== undefined &&
      rawConditions !== null &&
      typeof rawConditions !== 'string'
    ) {
      throw new BadRequestException('SWAP_RESOURCE_UNAVAILABLE');
    }
    const trimmed = (rawConditions ?? '').trim();
    if (trimmed.length > 4000) {
      throw new BadRequestException('SWAP_RESOURCE_UNAVAILABLE');
    }
    const conditions = trimmed.length === 0 ? '' : (rawConditions as string);
    return {
      assistanceKind: kind,
      returnRequired,
      plannedStartAt,
      dueAt,
      conditions,
    };
  }

  // ---------- create application ----------
  async create(createSwapDto: CreateSwapDto, currentUserId: string) {
    if (!createSwapDto.postId)
      throw new NotFoundException('SWAP_RESOURCE_UNAVAILABLE');
    return this.prisma.$transaction(async (tx) => {
      await this.lockPost(tx, createSwapDto.postId!);
      // A41: helpers may apply to ordinary and structurally safe anonymous
      // requests. The exchange links the accounts server-side only; every
      // participant projection stays alias-only, and an anonymous request is
      // shown only through its public title.
      const post = await tx.post.findFirst({
        where: {
          id: createSwapDto.postId,
          ...REQUEST_AUDIENCE_WHERE,
        },
        select: {
          ...PARTICIPANT_POST_CONTENT_SELECT,
          id: true,
          userId: true,
          availability: true,
          neighborhoodId: true,
        },
      });
      if (!post) throw new NotFoundException('SWAP_RESOURCE_UNAVAILABLE');
      const requestTitle = participantRequestTitle(post);
      if (requestTitle === null)
        throw new NotFoundException('SWAP_RESOURCE_UNAVAILABLE');
      if (post.userId === currentUserId)
        throw new ForbiddenException('SWAP_RESOURCE_UNAVAILABLE');
      if (post.availability && post.availability !== 'OPEN') {
        throw new ConflictException(
          withDetail('SWAP_RESOURCE_UNAVAILABLE', 'REQUEST_NOT_OPEN'),
        );
      }
      const existing = await tx.swapItem.findFirst({
        where: {
          postId: post.id,
          lenderId: currentUserId,
          status: {
            in: [SwapStatus.PENDING, SwapStatus.ACCEPTED, SwapStatus.ACTIVE],
          },
        },
      });
      // Only a live application blocks: a withdrawn, declined or cancelled one
      // is terminal, so the helper may apply again while the request is open.
      if (existing) {
        throw new ConflictException(
          withDetail('SWAP_RESOURCE_UNAVAILABLE', 'APPLICATION_ALREADY_ACTIVE'),
        );
      }

      const swap = await tx.swapItem.create({
        data: {
          title: requestTitle,
          startDate: createSwapDto.startDate
            ? new Date(createSwapDto.startDate)
            : null,
          dueDate: createSwapDto.dueDate
            ? new Date(createSwapDto.dueDate)
            : null,
          status: SwapStatus.PENDING,
          actionType: createSwapDto.actionType,
          postId: post.id,
          ...swapParticipantData({
            requesterId: post.userId,
            helperId: currentUserId,
          }),
          recordContract: post.recordContract,
          neighborhoodId: post.neighborhoodId,
          requestSnapshot:
            post.recordContract === 'PILOT'
              ? { title: requestTitle }
              : Prisma.JsonNull,
          requesterAlias: 'requester',
          helperAlias: 'helper',
          version: 1,
        },
        include: PARTICIPANT_SNAPSHOT_INCLUDE,
      });

      await this.outbox.write(tx, {
        dedupKey: `swap:created:${swap.id}`,
        eventType: 'SWAP_APPLICATION_CREATED',
        aggregateType: 'SWAP_ITEM',
        aggregateId: swap.id,
        aggregateVersion: 1,
        purpose: 'EXCHANGE',
        safeMetadata: { postId: post.id },
      });

      return this.participantSnapshot(swap, 'helper', currentUserId);
    });
  }

  async findMySwaps(userId: string) {
    const include = PARTICIPANT_SNAPSHOT_INCLUDE;
    const asRequester = await this.prisma.swapItem.findMany({
      where: {
        ...swapRequesterWhere(userId),
        post: REQUEST_AUDIENCE_WHERE,
      },
      include,
      orderBy: { createdAt: 'desc' },
    });
    const asHelper = await this.prisma.swapItem.findMany({
      where: {
        ...swapHelperWhere(userId),
        post: REQUEST_AUDIENCE_WHERE,
      },
      include,
      orderBy: { createdAt: 'desc' },
    });
    return {
      asBorrower: asRequester.map((swap) =>
        this.participantSnapshot(swap, 'requester', userId),
      ),
      asLender: asHelper.map((swap) =>
        this.participantSnapshot(swap, 'helper', userId),
      ),
    };
  }

  async findOne(swapId: string, userId: string) {
    const swap = await this.prisma.swapItem.findUnique({
      where: { id: swapId },
      include: PARTICIPANT_SNAPSHOT_INCLUDE,
    });
    if (!swap) throw new NotFoundException('SWAP_RESOURCE_UNAVAILABLE');
    const role = this.roleOf(swap, userId);
    if (!role) throw new NotFoundException('SWAP_RESOURCE_UNAVAILABLE');
    return this.participantSnapshot(swap, role, userId);
  }

  // ---------- terms proposal ----------
  async proposeTerms(
    swapId: string,
    userId: string,
    body: Record<string, unknown>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const swap = await this.lockSwapWithPost(tx, swapId);
      const role = this.roleOf(swap, userId);
      if (role !== 'helper')
        throw new ForbiddenException('SWAP_RESOURCE_UNAVAILABLE');
      this.assertNotHeld(swap);
      this.assertExpectedVersion(swap, this.expectedVersion(body));
      if (
        swap.status === SwapStatus.COMPLETED ||
        swap.status === SwapStatus.CANCELLED
      ) {
        throw new ConflictException('SWAP_RESOURCE_UNAVAILABLE');
      }
      const request = swap.postId
        ? await tx.post.findUnique({
            where: { id: swap.postId },
            select: { assistanceType: true },
          })
        : null;
      const termsInput = this.validateTermsInput(
        this.inheritAssistanceType(body, request?.assistanceType ?? null),
      );
      const last = await tx.exchangeTerms.findFirst({
        where: { swapId },
        orderBy: { version: 'desc' },
      });
      const version = (last?.version ?? 0) + 1;
      const terms = await tx.exchangeTerms.create({
        data: {
          swapId,
          version,
          proposerId: userId,
          assistanceKind: termsInput.assistanceKind,
          returnRequired: termsInput.returnRequired,
          plannedStartAt: termsInput.plannedStartAt,
          dueAt: termsInput.dueAt,
          conditions: termsInput.conditions,
        },
      });
      // Helper acknowledges their own proposal so bilateral count can be reached.
      await tx.termsAcknowledgment.create({
        data: {
          swapId,
          termsVersion: version,
          participantId: userId,
          speakerId: userId,
          recordedById: userId,
          source: 'SELF',
          statementReference: 'proposal',
          statedAt: this.clock.now(),
        },
      });
      await this.outbox.write(tx, {
        dedupKey: `swap:terms:${swapId}:${version}`,
        eventType: 'TERMS_PROPOSED',
        aggregateType: 'EXCHANGE_TERMS',
        aggregateId: terms.id,
        aggregateVersion: version,
        purpose: 'EXCHANGE',
        safeMetadata: { swapId, version },
      });
      return {
        id: terms.id,
        version: terms.version,
        assistanceKind: terms.assistanceKind,
      };
    });
  }

  // ---------- accept ----------
  async accept(swapId: string, userId: string, body: Record<string, unknown>) {
    const termsVersion = Number(body?.termsVersion);
    const expectedVersion =
      body?.expectedVersion !== undefined
        ? Number(body.expectedVersion)
        : undefined;
    if (!Number.isInteger(termsVersion))
      throw new BadRequestException('SWAP_RESOURCE_UNAVAILABLE');

    return this.prisma.$transaction(async (tx) => {
      const swap = await this.lockSwapWithPost(tx, swapId);
      if (swap.borrowerId !== userId)
        throw new ForbiddenException('SWAP_RESOURCE_UNAVAILABLE');
      // idempotent replay
      if (swap.status === SwapStatus.ACCEPTED && swap.currentAcceptedTermsId) {
        const cur = await tx.exchangeTerms.findUnique({
          where: { id: swap.currentAcceptedTermsId },
        });
        if (cur && cur.version === termsVersion) {
          const reloaded = await tx.swapItem.findUnique({
            where: { id: swapId },
            include: PARTICIPANT_SNAPSHOT_INCLUDE,
          });
          if (!reloaded)
            throw new NotFoundException('SWAP_RESOURCE_UNAVAILABLE');
          return this.participantSnapshot(reloaded, 'requester', userId);
        }
      }
      if (swap.status !== SwapStatus.PENDING)
        throw new ConflictException('SWAP_RESOURCE_UNAVAILABLE');
      this.assertNotHeld(swap);
      if (expectedVersion !== undefined && swap.version !== expectedVersion) {
        throw new ConflictException('SWAP_RESOURCE_UNAVAILABLE');
      }

      // lock post
      if (swap.postId) await this.lockPost(tx, swap.postId);
      const post = swap.postId
        ? await tx.post.findUnique({
            where: { id: swap.postId },
            select: {
              id: true,
              availability: true,
              userId: true,
              version: true,
            },
          })
        : null;
      if (!post) throw new NotFoundException('SWAP_RESOURCE_UNAVAILABLE');
      if (post.availability !== 'OPEN')
        throw new ConflictException('SWAP_RESOURCE_UNAVAILABLE');

      const terms = await tx.exchangeTerms.findFirst({
        where: { swapId, version: termsVersion },
      });
      if (!terms) throw new NotFoundException('SWAP_RESOURCE_UNAVAILABLE');
      if (terms.proposerId !== swap.lenderId)
        throw new ConflictException('SWAP_RESOURCE_UNAVAILABLE');

      // validate terms
      if (terms.assistanceKind === AssistanceKind.LOAN) {
        if (!terms.returnRequired || !terms.dueAt)
          throw new BadRequestException('SWAP_RESOURCE_UNAVAILABLE');
      } else {
        if (terms.returnRequired || terms.dueAt)
          throw new BadRequestException('SWAP_RESOURCE_UNAVAILABLE');
      }

      // requester acknowledges accepted terms
      const existingReqAck = await tx.termsAcknowledgment.findUnique({
        where: {
          swapId_termsVersion_participantId: {
            swapId,
            termsVersion,
            participantId: userId,
          },
        },
      });
      if (!existingReqAck) {
        await tx.termsAcknowledgment.create({
          data: {
            swapId,
            termsVersion,
            participantId: userId,
            speakerId: userId,
            recordedById: userId,
            source: 'SELF',
            statementReference: 'accept',
            statedAt: this.clock.now(),
          },
        });
      }

      // update swap
      const updated = await tx.swapItem.update({
        where: { id: swapId },
        data: {
          status: SwapStatus.ACCEPTED,
          currentAcceptedTermsId: terms.id,
          version: (swap.version ?? 1) + 1,
        },
        include: PARTICIPANT_SNAPSHOT_INCLUDE,
      });

      // post availability
      await tx.post.update({
        where: { id: post.id },
        data: {
          availability: RequestAvailability.MATCHED,
          matchedSwapId: swapId,
          version: (post.version ?? 0) + 1,
        },
      });

      // close competitors
      await tx.swapItem.updateMany({
        where: {
          postId: post.id,
          id: { not: swapId },
          status: SwapStatus.PENDING,
        },
        data: {
          status: SwapStatus.CANCELLED,
          terminalReason: 'NOT_SELECTED',
          terminalAt: this.clock.now(),
          version: { increment: 1 },
        },
      });

      // obligation for loan
      if (
        terms.assistanceKind === AssistanceKind.LOAN &&
        terms.returnRequired &&
        terms.dueAt
      ) {
        await tx.exchangeObligation.create({
          data: {
            swapId,
            termsVersion: terms.version,
            obligorId: swap.borrowerId, // requester borrows? Actually helper lends; requester returns. Obligor = requester (borrower)
            recipientId: swap.lenderId,
            status: 'OPEN',
            dueAt: terms.dueAt,
            openedAt: this.clock.now(),
          },
        });
      }

      await this.outbox.write(tx, {
        dedupKey: `swap:accepted:${swapId}:${termsVersion}`,
        eventType: 'SWAP_ACCEPTED',
        aggregateType: 'SWAP_ITEM',
        aggregateId: swapId,
        aggregateVersion: updated ? (swap.version ?? 1) + 1 : 1,
        purpose: 'EXCHANGE',
        safeMetadata: { postId: post.id, termsVersion },
      });

      return this.participantSnapshot(updated, 'requester', userId);
    });
  }

  // ---------- acknowledgments ----------
  async acknowledgeTerms(
    swapId: string,
    userId: string,
    version: number,
    body: Record<string, unknown>,
  ) {
    if (!Number.isInteger(version))
      throw new BadRequestException('SWAP_RESOURCE_UNAVAILABLE');
    return this.prisma.$transaction(async (tx) => {
      const swap = await this.lockSwapWithPost(tx, swapId);
      const role = this.roleOf(swap, userId);
      if (!role) throw new NotFoundException('SWAP_RESOURCE_UNAVAILABLE');
      this.assertNotHeld(swap);
      this.assertExpectedVersion(swap, this.expectedVersion(body));
      if (
        swap.status !== SwapStatus.ACCEPTED &&
        swap.status !== SwapStatus.ACTIVE
      ) {
        throw new ConflictException('SWAP_RESOURCE_UNAVAILABLE');
      }
      const terms = await tx.exchangeTerms.findFirst({
        where: { swapId, version },
      });
      if (!terms) throw new NotFoundException('SWAP_RESOURCE_UNAVAILABLE');

      // create acknowledgment for this participant (unique)
      const existingAck = await tx.termsAcknowledgment.findUnique({
        where: {
          swapId_termsVersion_participantId: {
            swapId,
            termsVersion: version,
            participantId: userId,
          },
        },
      });
      if (!existingAck) {
        await tx.termsAcknowledgment.create({
          data: {
            swapId,
            termsVersion: version,
            participantId: userId,
            speakerId: userId,
            recordedById: userId,
            source: 'SELF',
            statementReference: (body?.statementReference ?? 'ack') as string,
            statedAt: this.clock.now(),
          },
        });
      }

      // if both acknowledged and version != current, make it current (amendment)
      const acks = await tx.termsAcknowledgment.findMany({
        where: { swapId, termsVersion: version },
      });
      const both = acks.length >= 2; // requester + helper
      if (both && swap.currentAcceptedTermsId !== terms.id) {
        await tx.swapItem.update({
          where: { id: swapId },
          data: {
            currentAcceptedTermsId: terms.id,
            version: (swap.version ?? 1) + 1,
          },
        });
        // obligation if loan
        if (
          terms.assistanceKind === AssistanceKind.LOAN &&
          terms.returnRequired &&
          terms.dueAt
        ) {
          const existingObl = await tx.exchangeObligation.findUnique({
            where: { swapId_termsVersion: { swapId, termsVersion: version } },
          });
          if (!existingObl) {
            await tx.exchangeObligation.create({
              data: {
                swapId,
                termsVersion: version,
                obligorId: swap.borrowerId,
                recipientId: swap.lenderId,
                status: 'OPEN',
                dueAt: terms.dueAt,
                openedAt: this.clock.now(),
              },
            });
          }
        }
        await this.outbox.write(tx, {
          dedupKey: `swap:terms-ack:${swapId}:${version}`,
          eventType: 'TERMS_ACKNOWLEDGED',
          aggregateType: 'EXCHANGE_TERMS',
          aggregateId: terms.id,
          aggregateVersion: version,
          purpose: 'EXCHANGE',
          safeMetadata: { swapId, version },
        });
      }

      return { acknowledged: true, version, bothAcknowledged: both };
    });
  }

  // ---------- handover ----------
  async handover(
    swapId: string,
    userId: string,
    body: Record<string, unknown>,
  ) {
    const termsVersion =
      body?.termsVersion !== undefined ? Number(body.termsVersion) : null;
    return this.prisma.$transaction(async (tx) => {
      const swap = await this.lockSwapWithPost(tx, swapId);
      const role = this.roleOf(swap, userId);
      if (!role) throw new NotFoundException('SWAP_RESOURCE_UNAVAILABLE');
      this.assertNotHeld(swap);
      this.assertExpectedVersion(swap, this.expectedVersion(body));
      if (
        swap.status !== SwapStatus.ACCEPTED &&
        swap.status !== SwapStatus.ACTIVE
      ) {
        throw new ConflictException('SWAP_RESOURCE_UNAVAILABLE');
      }
      const currentTerms = swap.currentAcceptedTermsId
        ? await tx.exchangeTerms.findUnique({
            where: { id: swap.currentAcceptedTermsId },
          })
        : null;
      const tv = termsVersion ?? currentTerms?.version;
      if (!tv || currentTerms?.version !== tv)
        throw new ConflictException('SWAP_RESOURCE_UNAVAILABLE');

      // existing confirmation for this participant?
      const existing = await tx.exchangeConfirmation.findUnique({
        where: {
          swapId_phase_participantId_termsVersion: {
            swapId,
            phase: ConfirmationPhase.HANDOVER,
            participantId: userId,
            termsVersion: tv,
          },
        },
      });
      if (!existing) {
        await tx.exchangeConfirmation.create({
          data: {
            swapId,
            phase: ConfirmationPhase.HANDOVER,
            termsVersion: tv,
            participantId: userId,
            speakerId: userId,
            recordedById: userId,
            source: body?.source === 'SUPERVISED' ? 'SUPERVISED' : 'SELF',
            statementReference: (body?.statementReference ??
              'handover') as string,
            statedAt: this.clock.now(),
          },
        });
      }

      const handovers = await tx.exchangeConfirmation.findMany({
        where: { swapId, phase: ConfirmationPhase.HANDOVER, termsVersion: tv },
      });
      const both = handovers.length >= 2;
      const progress = await advanceAfterHandover(tx, swapId, this.clock.now());

      await this.outbox.write(tx, {
        dedupKey: `swap:handover:${swapId}:${userId}:${tv}`,
        eventType: 'HANDOVER_REPORTED',
        aggregateType: 'SWAP_ITEM',
        aggregateId: swapId,
        aggregateVersion: swap.version ?? 1,
        purpose: 'EXCHANGE',
        safeMetadata: { swapId, phase: 'HANDOVER' },
      });

      return {
        recorded: true,
        phase: 'HANDOVER',
        bothConfirmed: both,
        blockedCancellation: true,
        completed: progress.status === SwapStatus.COMPLETED,
      };
    });
  }

  /** A repeated confirmation of a finished exchange succeeds without effect. */
  private alreadyCompleted() {
    return {
      recorded: true,
      phase: 'FULFILLMENT',
      bothConfirmed: true,
      completed: true,
    };
  }

  // ---------- return of a loan ----------
  /**
   * Confirms that a loan was returned. Donations and services complete at the
   * two-sided handover (A45); older apps may still call this for them, which
   * finishes the exchange if needed and otherwise changes nothing.
   */
  async fulfillment(
    swapId: string,
    userId: string,
    body: Record<string, unknown>,
  ) {
    const termsVersion =
      body?.termsVersion !== undefined ? Number(body.termsVersion) : null;
    return this.prisma.$transaction(async (tx) => {
      const swap = await this.lockSwapWithPost(tx, swapId);
      const role = this.roleOf(swap, userId);
      if (!role) throw new NotFoundException('SWAP_RESOURCE_UNAVAILABLE');
      if (swap.status === SwapStatus.COMPLETED) {
        return this.alreadyCompleted();
      }
      this.assertNotHeld(swap);
      this.assertExpectedVersion(swap, this.expectedVersion(body));
      if (swap.status !== SwapStatus.ACTIVE) {
        throw new ConflictException('SWAP_RESOURCE_UNAVAILABLE');
      }
      const currentTerms = swap.currentAcceptedTermsId
        ? await tx.exchangeTerms.findUnique({
            where: { id: swap.currentAcceptedTermsId },
          })
        : null;
      const tv = termsVersion ?? currentTerms?.version;
      if (!tv || currentTerms?.version !== tv)
        throw new ConflictException('SWAP_RESOURCE_UNAVAILABLE');

      const progress = await advanceAfterHandover(tx, swapId, this.clock.now());
      if (progress.status === SwapStatus.COMPLETED) {
        return this.alreadyCompleted();
      }

      // ensure handover happened? Spec ordered stages. We'll require at least one handover confirmation exists.
      const handovers = await tx.exchangeConfirmation.count({
        where: { swapId, phase: ConfirmationPhase.HANDOVER },
      });
      if (handovers < 2) {
        // allow? Spec says fulfillment before bilateral start not implicit; but can record. We'll require both handovers.
        throw new ConflictException('SWAP_RESOURCE_UNAVAILABLE');
      }

      const existing = await tx.exchangeConfirmation.findUnique({
        where: {
          swapId_phase_participantId_termsVersion: {
            swapId,
            phase: ConfirmationPhase.FULFILLMENT,
            participantId: userId,
            termsVersion: tv,
          },
        },
      });
      if (!existing) {
        await tx.exchangeConfirmation.create({
          data: {
            swapId,
            phase: ConfirmationPhase.FULFILLMENT,
            termsVersion: tv,
            participantId: userId,
            speakerId: userId,
            recordedById: userId,
            source: body?.source === 'SUPERVISED' ? 'SUPERVISED' : 'SELF',
            statementReference: (body?.statementReference ??
              'fulfillment') as string,
            statedAt: this.clock.now(),
          },
        });
      }

      const fulfills = await tx.exchangeConfirmation.findMany({
        where: {
          swapId,
          phase: ConfirmationPhase.FULFILLMENT,
          termsVersion: tv,
        },
      });
      const both = fulfills.length >= 2;
      if (both) {
        // satisfy all open obligations for this swap first
        const borrowerFulfillment = fulfills.find(
          (f) => f.participantId === swap.borrowerId,
        );
        const lenderFulfillment = fulfills.find(
          (f) => f.participantId === swap.lenderId,
        );
        // W02's loan self-path requires returnedAt to fall between the
        // obligation opening and every bilateral fulfillment statement.
        // Using the earliest statement keeps completion order-independent.
        const returnedAt = fulfills.reduce(
          (earliest, f) => (f.statedAt < earliest ? f.statedAt : earliest),
          fulfills[0].statedAt,
        );
        const openObligations = await tx.exchangeObligation.findMany({
          where: { swapId, status: 'OPEN' },
        });
        for (const obl of openObligations) {
          await tx.exchangeObligation.update({
            where: { id: obl.id },
            data: {
              status: 'SATISFIED',
              returnedAt,
              returnConfirmationId: borrowerFulfillment?.id,
              verifiedById: swap.lenderId,
              verificationReference:
                lenderFulfillment?.statementReference ?? 'fulfillment',
            },
          });
        }
        await closeAsCompleted(
          tx,
          { ...swap, version: swap.version ?? 1 },
          this.clock.now(),
          'fulfillment',
        );
      }

      await this.outbox.write(tx, {
        dedupKey: `swap:fulfillment:${swapId}:${userId}:${tv}`,
        eventType: 'FULFILLMENT_REPORTED',
        aggregateType: 'SWAP_ITEM',
        aggregateId: swapId,
        aggregateVersion: swap.version ?? 1,
        purpose: 'EXCHANGE',
        safeMetadata: { swapId, phase: 'FULFILLMENT' },
      });

      return {
        recorded: true,
        phase: 'FULFILLMENT',
        bothConfirmed: both,
        completed: both,
      };
    });
  }

  /**
   * `terminalReason` is a fixed server code per command, never caller text.
   * A caller-supplied free-text `reason` must be a short string (validated
   * for shape) but is not persisted into the exchange record.
   */
  private terminalReason(
    body: Record<string, unknown> | undefined,
    code: 'WITHDRAWN' | 'DECLINED' | 'CANCELLED',
  ): string {
    const reason = body?.reason;
    if (
      reason !== undefined &&
      (typeof reason !== 'string' || reason.length > MAX_REASON_LENGTH)
    ) {
      throw new BadRequestException('SWAP_RESOURCE_UNAVAILABLE');
    }
    return code;
  }

  // ---------- withdraw / decline / cancel ----------
  async withdraw(
    swapId: string,
    userId: string,
    body: Record<string, unknown>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const swap = await this.lockSwapWithPost(tx, swapId);
      if (swap.lenderId !== userId)
        throw new ForbiddenException('SWAP_RESOURCE_UNAVAILABLE');
      this.assertNotHeld(swap);
      this.assertExpectedVersion(swap, this.expectedVersion(body));
      if (swap.status !== SwapStatus.PENDING)
        throw new ConflictException('SWAP_RESOURCE_UNAVAILABLE');
      await tx.swapItem.update({
        where: { id: swapId },
        data: {
          status: SwapStatus.CANCELLED,
          terminalReason: this.terminalReason(body, 'WITHDRAWN'),
          terminalAt: this.clock.now(),
          version: (swap.version ?? 1) + 1,
        },
      });
      await this.outbox.write(tx, {
        dedupKey: `swap:withdrawn:${swapId}`,
        eventType: 'SWAP_WITHDRAWN',
        aggregateType: 'SWAP_ITEM',
        aggregateId: swapId,
        aggregateVersion: (swap.version ?? 1) + 1,
        purpose: 'EXCHANGE',
        safeMetadata: { swapId },
      });
      return { cancelled: true };
    });
  }

  async decline(swapId: string, userId: string, body: Record<string, unknown>) {
    return this.prisma.$transaction(async (tx) => {
      const swap = await this.lockSwapWithPost(tx, swapId);
      if (swap.borrowerId !== userId)
        throw new ForbiddenException('SWAP_RESOURCE_UNAVAILABLE');
      this.assertNotHeld(swap);
      this.assertExpectedVersion(swap, this.expectedVersion(body));
      if (swap.status !== SwapStatus.PENDING)
        throw new ConflictException('SWAP_RESOURCE_UNAVAILABLE');
      await tx.swapItem.update({
        where: { id: swapId },
        data: {
          status: SwapStatus.CANCELLED,
          terminalReason: this.terminalReason(body, 'DECLINED'),
          terminalAt: this.clock.now(),
          version: (swap.version ?? 1) + 1,
        },
      });
      await this.outbox.write(tx, {
        dedupKey: `swap:declined:${swapId}`,
        eventType: 'SWAP_DECLINED',
        aggregateType: 'SWAP_ITEM',
        aggregateId: swapId,
        aggregateVersion: (swap.version ?? 1) + 1,
        purpose: 'EXCHANGE',
        safeMetadata: { swapId },
      });
      return { cancelled: true };
    });
  }

  async cancel(swapId: string, userId: string, body: Record<string, unknown>) {
    return this.prisma.$transaction(async (tx) => {
      const swap = await this.lockSwapWithPost(tx, swapId);
      const role = this.roleOf(swap, userId);
      if (!role) throw new NotFoundException('SWAP_RESOURCE_UNAVAILABLE');
      this.assertNotHeld(swap);
      this.assertExpectedVersion(swap, this.expectedVersion(body));
      if (swap.status !== SwapStatus.ACCEPTED)
        throw new ConflictException('SWAP_RESOURCE_UNAVAILABLE');
      // first handover claim blocks
      const handoverCount = await tx.exchangeConfirmation.count({
        where: { swapId, phase: ConfirmationPhase.HANDOVER },
      });
      if (handoverCount > 0)
        throw new ConflictException('SWAP_RESOURCE_UNAVAILABLE');

      await tx.swapItem.update({
        where: { id: swapId },
        data: {
          status: SwapStatus.CANCELLED,
          terminalReason: this.terminalReason(body, 'CANCELLED'),
          terminalAt: this.clock.now(),
          version: (swap.version ?? 1) + 1,
        },
      });
      if (swap.postId) {
        const post = await tx.post.findUnique({
          where: { id: swap.postId },
          select: { version: true },
        });
        await tx.post.update({
          where: { id: swap.postId },
          data: {
            availability: RequestAvailability.CLOSED_UNFULFILLED,
            version: (post?.version ?? 0) + 1,
          },
        });
      }
      await this.outbox.write(tx, {
        dedupKey: `swap:cancelled:${swapId}`,
        eventType: 'SWAP_CANCELLED',
        aggregateType: 'SWAP_ITEM',
        aggregateId: swapId,
        aggregateVersion: (swap.version ?? 1) + 1,
        purpose: 'EXCHANGE',
        safeMetadata: { swapId },
      });
      return { cancelled: true };
    });
  }

  updateStatus(): never {
    throw new ForbiddenException('SWAP_STATUS_CHANGE_UNAVAILABLE');
  }
}
