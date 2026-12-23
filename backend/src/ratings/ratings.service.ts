import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ConfirmationPhase,
  Prisma,
  RecordContract,
  SwapStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { OutboxService } from '../outbox/outbox.service';
import { CreateRatingDto } from './dto/create-rating.dto';
import { RATING_BROWSE_SELECT } from '../common/projections/resource.projections';
import { isStructurallySafeAnonymousPost } from '../common/projections/post.projections';
import {
  VERIFIED_PILOT_COMPLETION,
  VERIFIED_PILOT_RATING,
} from '../common/projections/user.projections';

export interface ReputationResult {
  userId: string;
  ratingAverage: number | null;
  ratingCount: number;
  completedHelpCount: number;
  phoneVerified: boolean;
}

const NOT_AVAILABLE = 'RATING_RESOURCE_UNAVAILABLE';

function isUniqueViolation(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') return true;
  }
  const message = error instanceof Error ? error.message : '';
  return (
    message.includes('w02_rating_author_exchange') ||
    message.includes('23505') ||
    message.includes('Unique constraint')
  );
}

@Injectable()
export class RatingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
  ) {}

  /**
   * One rating per author per verified completed exchange. Author and target
   * are derived from the exchange, never from the request body.
   */
  async create(createRatingDto: CreateRatingDto, authorId: string) {
    // Caller-supplied associations are legacy shape, not authority.
    if (
      createRatingDto.swapItemId !== undefined ||
      createRatingDto.targetUserId !== undefined ||
      createRatingDto.authorId !== undefined
    ) {
      throw new NotFoundException(NOT_AVAILABLE);
    }
    const swapId =
      typeof createRatingDto.swapId === 'string' &&
      createRatingDto.swapId.trim().length > 0
        ? createRatingDto.swapId
        : null;
    if (!swapId) throw new BadRequestException(NOT_AVAILABLE);
    if (
      !Number.isInteger(createRatingDto.rating) ||
      createRatingDto.rating < 1 ||
      createRatingDto.rating > 5
    ) {
      throw new BadRequestException(NOT_AVAILABLE);
    }

    return this.prisma.$transaction(async (tx) => {
      // Shared W06 lock order: parent request first, then the exchange row.
      const context = await tx.swapItem.findUnique({
        where: { id: swapId },
        select: { id: true, postId: true },
      });
      if (!context) throw new NotFoundException(NOT_AVAILABLE);
      if (context.postId) {
        await tx.$queryRaw`SELECT id FROM posts WHERE id = ${context.postId} FOR UPDATE`;
      }
      await tx.$queryRaw`SELECT id FROM swap_items WHERE id = ${swapId} FOR UPDATE`;

      const swap = await tx.swapItem.findUnique({
        where: { id: swapId },
        select: {
          id: true,
          status: true,
          recordContract: true,
          legacyFrozen: true,
          borrowerId: true,
          lenderId: true,
          verifiedCompletedAt: true,
          currentAcceptedTermsId: true,
          post: {
            select: {
              isAnonymous: true,
              recordContract: true,
              category: true,
              anonymousCategoryCode: true,
              anonymousNeedCode: true,
              anonymousQuantity: true,
              title: true,
              description: true,
              location: true,
              image: true,
              tags: true,
              lat: true,
              lng: true,
            },
          },
        },
      });
      // A41: a completed exchange on a safe anonymous request may be rated.
      // The rating is stored but never surfaces in a projection that could
      // tie it to the anonymous request (see findAll and reputationFor).
      // Unsafe historic anonymous rows stay quarantined.
      if (
        !swap ||
        swap.legacyFrozen ||
        (swap.post?.isAnonymous === true &&
          !isStructurallySafeAnonymousPost(swap.post)) ||
        swap.borrowerId === swap.lenderId
      ) {
        throw new NotFoundException(NOT_AVAILABLE);
      }

      const counterpartId =
        swap.borrowerId === authorId
          ? swap.lenderId
          : swap.lenderId === authorId
            ? swap.borrowerId
            : null;
      // Self and unrelated authors are refused before any exchange detail.
      if (!counterpartId) throw new ForbiddenException(NOT_AVAILABLE);

      if (
        swap.recordContract !== RecordContract.PILOT ||
        swap.status !== SwapStatus.COMPLETED ||
        swap.verifiedCompletedAt === null ||
        swap.currentAcceptedTermsId === null
      ) {
        throw new ConflictException(NOT_AVAILABLE);
      }

      const terms = await tx.exchangeTerms.findUnique({
        where: { id: swap.currentAcceptedTermsId },
        select: { version: true },
      });
      if (!terms) throw new ConflictException(NOT_AVAILABLE);

      // Verified bilateral fulfillment on the accepted version is the proof of
      // completion; a legacy unilateral COMPLETED status never qualifies.
      const fulfillments = await tx.exchangeConfirmation.findMany({
        where: {
          swapId,
          phase: ConfirmationPhase.FULFILLMENT,
          termsVersion: terms.version,
        },
        select: { participantId: true },
      });
      const proven = new Set(fulfillments.map((row) => row.participantId));
      if (!proven.has(swap.borrowerId) || !proven.has(swap.lenderId)) {
        throw new ConflictException(NOT_AVAILABLE);
      }

      const duplicate = await tx.rating.findFirst({
        where: { swapItemId: swapId, authorId },
        select: { id: true },
      });
      if (duplicate) throw new ConflictException(NOT_AVAILABLE);

      try {
        const { id, ...rating } = await tx.rating.create({
          data: {
            rating: createRatingDto.rating,
            comment: createRatingDto.comment,
            swapItemId: swapId,
            authorId,
            targetUserId: counterpartId,
            recordContract: RecordContract.PILOT,
          },
          select: RATING_BROWSE_SELECT,
        });
        // Only the rated participant is told (A48).
        await this.outbox.write(tx, {
          dedupKey: `rating:received:${id}`,
          eventType: 'RATING_RECEIVED',
          aggregateType: 'RATING',
          aggregateId: id,
          aggregateVersion: 1,
          purpose: 'EXCHANGE',
        });
        return { id, ...rating };
      } catch (error) {
        // The partial unique index is the second defense for concurrent posts.
        if (isUniqueViolation(error)) {
          throw new ConflictException(NOT_AVAILABLE);
        }
        throw error;
      }
    });
  }

  /**
   * Only eligible evidence is listable; anonymous-linked history is absent in
   * both directions, because a listed rating carries its author's name and
   * avatar and could tie the anonymous requester to the exchange.
   */
  findAll() {
    return this.prisma.rating.findMany({
      where: {
        ...VERIFIED_PILOT_RATING,
        swapItem: {
          ...VERIFIED_PILOT_COMPLETION,
          post: { isAnonymous: false },
        },
      },
      orderBy: { createdAt: 'desc' },
      select: RATING_BROWSE_SELECT,
    });
  }

  /**
   * Evidence-based metrics. A user with no verified activity gets a null mean
   * and zero counts, never a seeded trust score.
   */
  async reputationFor(userId: string): Promise<ReputationResult> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, phoneVerifiedAt: true },
    });
    if (!user) throw new NotFoundException(NOT_AVAILABLE);

    const [aggregate, completedHelpCount] = await Promise.all([
      this.prisma.rating.aggregate({
        where: {
          ...VERIFIED_PILOT_RATING,
          targetUserId: userId,
          // A41: a rating received as the anonymous requester never moves
          // that requester's public aggregates (an observer could otherwise
          // diff them to re-identify the author). A rating the helper
          // received on an anonymous exchange counts for the helper, who is
          // not anonymous; it reveals nothing about the requester.
          swapItem: {
            ...VERIFIED_PILOT_COMPLETION,
            OR: [{ post: { isAnonymous: false } }, { lenderId: userId }],
          },
        },
        _avg: { rating: true },
        _count: { _all: true },
      }),
      this.prisma.swapItem.count({
        where: { ...VERIFIED_PILOT_COMPLETION, lenderId: userId },
      }),
    ]);

    const average = aggregate._avg.rating;
    return {
      userId: user.id,
      ratingAverage: average === null ? null : Math.round(average * 100) / 100,
      ratingCount: aggregate._count._all,
      completedHelpCount,
      // Phone verification is stated as itself, never as trustworthiness.
      phoneVerified: user.phoneVerifiedAt !== null,
    };
  }
}
