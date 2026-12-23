import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { withDetail } from '../common/error-detail';
import { CreatePostDto } from './dto/create-post.dto';
import { UpdatePostDto } from './dto/update-post.dto';
import { PrismaService } from '../prisma/prisma.service';
import { ClockService } from '../common/clock.service';
import {
  AssistanceKind,
  PostType,
  Prisma,
  SwapStatus,
  RequestAvailability,
} from '@prisma/client';
import {
  ANONYMOUS_QUANTITY_MAX,
  ANONYMOUS_QUANTITY_MIN,
  isAnonymousCategoryCode,
  isAnonymousNeedCode,
  isFreeTextAnonymousPost,
  isStructurallySafeAnonymousPost,
  POST_AUDIENCE_SELECT,
  REQUEST_AUDIENCE_WHERE,
  serializeBrowsePost,
  type AnonymousCategoryCode,
  type AnonymousNeedCode,
  type PostAudienceRow,
} from '../common/projections/post.projections';
import {
  BROWSABLE_POST_NEIGHBORHOOD_WHERE,
  DETAIL_POST_NEIGHBORHOOD_WHERE,
  ENABLED_NEIGHBORHOOD_WHERE,
} from '../neighborhoods/neighborhood.projection';
import {
  computeDistanceBand,
  type CanonicalCentroid,
  type CanonicalNeighborhoodPoint,
  type DistanceBand,
} from '../neighborhoods/distance-band';

export interface FindPostsQuery {
  type?: unknown;
  category?: unknown;
  search?: unknown;
  lat?: unknown;
  lng?: unknown;
  distanceKm?: unknown;
  radiusKm?: unknown;
  originNeighborhoodId?: unknown;
  limit?: unknown;
  offset?: unknown;
  scope?: unknown;
}

/**
 * Browse scopes. The default (Home) feed holds only requests that can still
 * take applications (OPEN, or legacy rows without availability) authored by
 * someone other than the caller. `mine` is the caller's own requests in every
 * state except ARCHIVED.
 */
export const POST_SCOPES = ['mine'] as const;

export interface FindPostQuery {
  lat?: unknown;
  lng?: unknown;
  distanceKm?: unknown;
  radiusKm?: unknown;
  originNeighborhoodId?: unknown;
}

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
const MAX_CATEGORY_LENGTH = 64;
const MAX_SEARCH_LENGTH = 200;

/** Contract fields every API-created request is born with (PILOT_SPEC §5). */
const PILOT_OPEN_REQUEST = {
  recordContract: 'PILOT',
  availability: RequestAvailability.OPEN,
  version: 1,
} as const satisfies Pick<
  Prisma.PostUncheckedCreateInput,
  'recordContract' | 'availability' | 'version'
>;

type CreationPlacement =
  | { neighborhoodId: string | null }
  | ({ neighborhoodId: string } & typeof PILOT_OPEN_REQUEST);

interface MutablePost {
  id: string;
  userId: string | null;
  recordContract: 'PILOT' | 'QUARANTINED';
  availability: RequestAvailability | null;
  assistanceType?: AssistanceKind | null;
}

function prismaCode(error: unknown): unknown {
  return typeof error === 'object' && error !== null && 'code' in error
    ? (error as { code?: unknown }).code
    : undefined;
}

function optionalString(value: unknown, code: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length === 0) {
    throw new BadRequestException(code);
  }
  return value;
}

function boundedInteger(
  value: unknown,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^[0-9]+$/.test(value)) {
    throw new BadRequestException('POST_FILTER_UNAVAILABLE');
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new BadRequestException('POST_FILTER_UNAVAILABLE');
  }
  return parsed;
}

function centroidOf(point: {
  centroidLat: number | null;
  centroidLng: number | null;
}): CanonicalCentroid | null {
  if (point.centroidLat === null || point.centroidLng === null) return null;
  return { lat: point.centroidLat, lng: point.centroidLng };
}

function postNeighborhoodPoint(
  post: PostAudienceRow,
): CanonicalNeighborhoodPoint | null {
  if (!post.neighborhood) return null;
  return {
    id: post.neighborhood.id,
    centroid: centroidOf(post.neighborhood),
  };
}

@Injectable()
/**
 * خدمة الطلبات (Posts Service)
 *
 * W04: REQUEST-only publication, structured anonymity and coarse canonical
 * geography. Free text/photo anonymous rows are never rendered, and every
 * browse/detail query is audience-safe.
 */
export class PostsService {
  constructor(
    private prisma: PrismaService,
    private readonly clock: ClockService,
  ) {}

  async create(createPostDto: CreatePostDto, userId: string) {
    this.rejectCallerAuthority(createPostDto);
    const placement = await this.resolveCreationPlacement(
      createPostDto.neighborhoodId,
      userId,
    );

    if (createPostDto.isAnonymous) {
      return this.createAnonymous(createPostDto, userId, placement);
    }
    return this.createOrdinary(createPostDto, userId, placement);
  }

  async findAll(query: FindPostsQuery, viewerId?: string) {
    this.rejectCoordinateQuery(query);
    const type = optionalString(query.type, 'POST_FILTER_UNAVAILABLE');
    if (type !== undefined && type !== PostType.REQUEST) {
      throw new BadRequestException('POST_FILTER_UNAVAILABLE');
    }
    const category = optionalString(query.category, 'POST_FILTER_UNAVAILABLE');
    if (category !== undefined && category.length > MAX_CATEGORY_LENGTH) {
      throw new BadRequestException('POST_FILTER_UNAVAILABLE');
    }
    const search = optionalString(
      query.search,
      'POST_FILTER_UNAVAILABLE',
    )?.trim();
    if (search !== undefined && search.length > MAX_SEARCH_LENGTH) {
      throw new BadRequestException('POST_FILTER_UNAVAILABLE');
    }
    const take = boundedInteger(query.limit, DEFAULT_LIMIT, 1, MAX_LIMIT);
    const skip = boundedInteger(query.offset, 0, 0, Number.MAX_SAFE_INTEGER);
    const origin = await this.resolveOrigin(query.originNeighborhoodId);

    const scope = optionalString(query.scope, 'POST_FILTER_UNAVAILABLE');
    if (
      scope !== undefined &&
      !(POST_SCOPES as readonly string[]).includes(scope)
    ) {
      throw new BadRequestException('POST_FILTER_UNAVAILABLE');
    }
    const mine = scope === 'mine';
    if (mine && !viewerId) {
      throw new BadRequestException('POST_FILTER_UNAVAILABLE');
    }

    const and: Prisma.PostWhereInput[] = [
      REQUEST_AUDIENCE_WHERE,
      BROWSABLE_POST_NEIGHBORHOOD_WHERE,
      mine
        ? // The caller's own requests in every state but ARCHIVED (legacy
          // rows without availability included).
          {
            userId: viewerId,
            OR: [
              { availability: null },
              { availability: { not: RequestAvailability.ARCHIVED } },
            ],
          }
        : // The default (Home) feed: only requests other neighbors can still
          // apply to — OPEN (or legacy rows without availability) and never
          // authored by the caller. Matched/closed/fulfilled/archived
          // requests leave it for everyone; the caller's own requests in any
          // state live under `scope=mine`.
          {
            OR: [
              { availability: RequestAvailability.OPEN },
              { availability: null },
            ],
          },
    ];
    if (!mine && viewerId) and.push({ userId: { not: viewerId } });
    if (category !== undefined) and.push({ category });
    if (search) {
      // Searches only publicly visible text: structured anonymous rows have
      // none persisted, and author fields are never searched.
      and.push({
        OR: [
          { title: { contains: search, mode: 'insensitive' } },
          { description: { contains: search, mode: 'insensitive' } },
        ],
      });
    }

    const rows = await this.prisma.post.findMany({
      where: { AND: and },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take,
      skip,
      select: POST_AUDIENCE_SELECT,
    });
    return rows.flatMap((row) => {
      const serialized = serializeBrowsePost(
        row,
        this.bandFor(row, origin),
        viewerId ?? null,
      );
      return serialized ? [serialized] : [];
    });
  }

  async findOne(id: string, query: FindPostQuery = {}, viewerId?: string) {
    this.rejectCoordinateQuery(query);
    const origin = await this.resolveOrigin(query.originNeighborhoodId);
    const row = await this.prisma.post.findFirst({
      where: {
        AND: [{ id }, REQUEST_AUDIENCE_WHERE, DETAIL_POST_NEIGHBORHOOD_WHERE],
      },
      select: POST_AUDIENCE_SELECT,
    });
    if (!row) throw new NotFoundException('POST_RESOURCE_UNAVAILABLE');

    const serialized = serializeBrowsePost(
      row,
      this.bandFor(row, origin),
      viewerId ?? null,
    );
    if (!serialized) throw new NotFoundException('POST_RESOURCE_UNAVAILABLE');
    return serialized;
  }

  async update(id: string, updatePostDto: UpdatePostDto, userId: string) {
    this.rejectCallerAuthority(updatePostDto);
    const existing = await this.prisma.post.findUnique({
      where: { id },
      select: {
        id: true,
        userId: true,
        recordContract: true,
        legacyFrozen: true,
        availability: true,
        type: true,
        assistanceType: true,
        isAnonymous: true,
        urgent: true,
        title: true,
        description: true,
        location: true,
        image: true,
        tags: true,
        lat: true,
        lng: true,
        category: true,
        anonymousCategoryCode: true,
        anonymousNeedCode: true,
        anonymousQuantity: true,
        neighborhoodId: true,
        neighborhood: {
          select: { pilotEnabled: true, archivedAt: true },
        },
      },
    });
    if (
      !existing ||
      existing.userId !== userId ||
      existing.type !== PostType.REQUEST
    ) {
      // Legacy OFFER rows are never editable or convertible into REQUEST.
      throw new NotFoundException('POST_RESOURCE_UNAVAILABLE');
    }
    // W02 legacy snapshots stay read-only. A PILOT request is editable by its
    // owner only while it is OPEN; matched/closed/fulfilled requests are
    // governed by their exchange and never edited here.
    if (existing.legacyFrozen) {
      throw new NotFoundException('POST_RESOURCE_UNAVAILABLE');
    }
    this.requireOwnerMutable(existing);
    if (
      existing.neighborhoodId !== null &&
      (!existing.neighborhood ||
        !existing.neighborhood.pilotEnabled ||
        existing.neighborhood.archivedAt !== null)
    ) {
      throw new NotFoundException('POST_RESOURCE_UNAVAILABLE');
    }

    if (existing.isAnonymous) {
      // Non-actionable unsafe historic anonymous rows stay quarantined.
      if (!isStructurallySafeAnonymousPost(existing)) {
        throw new NotFoundException('POST_RESOURCE_UNAVAILABLE');
      }
      if (updatePostDto.isAnonymous === false) {
        return this.toggleToOrdinary(existing, updatePostDto);
      }
      return isFreeTextAnonymousPost(existing)
        ? this.updateFreeTextAnonymous(existing, updatePostDto)
        : this.updateAnonymous(existing, updatePostDto);
    }

    if (updatePostDto.isAnonymous === true) {
      // Toggle-to-anonymous cannot silently retain free text or photos.
      throw new BadRequestException('POST_ANONYMOUS_UNAVAILABLE');
    }
    return this.updateOrdinary(existing, updatePostDto);
  }

  async remove(id: string, userId: string) {
    const post = await this.prisma.post.findUnique({
      where: { id },
      select: {
        id: true,
        userId: true,
        recordContract: true,
        legacyFrozen: true,
        availability: true,
        type: true,
      },
    });

    if (
      !post ||
      post.userId !== userId ||
      post.legacyFrozen ||
      post.type !== PostType.REQUEST
    ) {
      throw new NotFoundException('POST_RESOURCE_UNAVAILABLE');
    }
    this.requireOwnerMutable(post);
    if (post.recordContract === 'PILOT') {
      // PILOT history is never deleted (W02_PILOT_HISTORY_RESTRICTED): the
      // owner's delete archives the request (PILOT_SPEC §5 owner archival).
      return this.archiveOpenRequest(post.id);
    }

    try {
      return await this.prisma.post.delete({
        where: { id, ...this.mutableGuard(post) },
        select: { id: true },
      });
    } catch (error) {
      // Exchange history references requests with a restrictive FK, and a
      // concurrent delete can win the race. Refuse both without exposing
      // whether a swap/rating graph exists.
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? (error as { code?: unknown }).code
          : undefined;
      if (code === 'P2003' || code === 'P2025') {
        throw new NotFoundException('POST_RESOURCE_UNAVAILABLE');
      }
      throw error;
    }
  }

  private requireTitleAndCategory(title: string, category: string): void {
    if (!title) {
      throw new BadRequestException(
        withDetail('REQUEST_INVALID', 'TITLE_REQUIRED'),
      );
    }
    if (!category) {
      throw new BadRequestException(
        withDetail('REQUEST_INVALID', 'CATEGORY_REQUIRED'),
      );
    }
  }

  private hasAnonymousCodes(dto: CreatePostDto | UpdatePostDto): boolean {
    return (
      dto.anonymousCategoryCode !== undefined ||
      dto.anonymousNeedCode !== undefined ||
      dto.anonymousQuantity !== undefined
    );
  }

  // Photos, tags and location strings can identify the author, so neither
  // anonymous shape accepts them.
  private rejectAnonymousMedia(dto: CreatePostDto | UpdatePostDto): void {
    if (
      (dto.location !== undefined && dto.location !== '') ||
      dto.image !== undefined ||
      (Array.isArray(dto.tags) && dto.tags.length > 0)
    ) {
      throw new BadRequestException(
        withDetail('POST_ANONYMOUS_UNAVAILABLE', 'ANONYMOUS_MEDIA_NOT_ALLOWED'),
      );
    }
  }

  // A42: same title/description/category as an ordinary request; only the
  // author's identity is withheld by the projections.
  private async createFreeTextAnonymous(
    dto: CreatePostDto,
    userId: string,
    placement: CreationPlacement,
  ) {
    this.rejectAnonymousMedia(dto);
    const title = typeof dto.title === 'string' ? dto.title.trim() : '';
    const category =
      typeof dto.category === 'string' ? dto.category.trim() : '';
    this.requireTitleAndCategory(title, category);
    // Only PILOT rows are readable in this shape, so refuse other authors
    // instead of storing a request nobody can see.
    if (!('recordContract' in placement)) {
      throw new BadRequestException('POST_ANONYMOUS_UNAVAILABLE');
    }

    const row = await this.prisma.post.create({
      data: {
        title,
        description: dto.description || '',
        category,
        location: '',
        type: PostType.REQUEST,
        assistanceType: dto.assistanceType ?? null,
        urgent: dto.urgent ?? false,
        image: null,
        tags: [],
        lat: null,
        lng: null,
        distanceKm: null,
        isAnonymous: true,
        userId,
        ...placement,
      },
      select: POST_AUDIENCE_SELECT,
    });
    return this.requireSerialized(row, userId);
  }

  private async updateFreeTextAnonymous(
    existing: MutablePost,
    dto: UpdatePostDto,
  ) {
    if (this.hasAnonymousCodes(dto)) {
      throw new BadRequestException('POST_ANONYMOUS_UNAVAILABLE');
    }
    this.rejectAnonymousMedia(dto);
    return this.updateOrdinary(existing, dto);
  }

  private async createAnonymous(
    dto: CreatePostDto,
    userId: string,
    placement: CreationPlacement,
  ) {
    // Any controlled code selects the structured shape; otherwise the request
    // is written with the same free-text form as an ordinary one.
    if (!this.hasAnonymousCodes(dto)) {
      return this.createFreeTextAnonymous(dto, userId, placement);
    }
    this.rejectAnonymousFreeContent(dto);
    const categoryCode = this.requireAnonymousCategoryCode(
      dto.anonymousCategoryCode,
    );
    const needCode = this.requireAnonymousNeedCode(dto.anonymousNeedCode);
    const quantity = this.requireAnonymousQuantity(dto.anonymousQuantity);
    if (dto.category !== undefined && dto.category !== categoryCode) {
      throw new BadRequestException('POST_ANONYMOUS_UNAVAILABLE');
    }

    const row = await this.prisma.post.create({
      data: {
        // No free text/photo is ever persisted for a structured anonymous row.
        title: '',
        description: '',
        location: '',
        category: categoryCode,
        type: PostType.REQUEST,
        assistanceType: dto.assistanceType ?? null,
        urgent: dto.urgent ?? false,
        image: null,
        tags: [],
        lat: null,
        lng: null,
        distanceKm: null,
        isAnonymous: true,
        anonymousCategoryCode: categoryCode,
        anonymousNeedCode: needCode,
        anonymousQuantity: quantity,
        userId,
        ...placement,
      },
      select: POST_AUDIENCE_SELECT,
    });
    return this.requireSerialized(row, userId);
  }

  private async createOrdinary(
    dto: CreatePostDto,
    userId: string,
    placement: CreationPlacement,
  ) {
    if (
      dto.anonymousCategoryCode !== undefined ||
      dto.anonymousNeedCode !== undefined ||
      dto.anonymousQuantity !== undefined
    ) {
      throw new BadRequestException();
    }
    const title = typeof dto.title === 'string' ? dto.title.trim() : '';
    const category =
      typeof dto.category === 'string' ? dto.category.trim() : '';
    this.requireTitleAndCategory(title, category);

    const row = await this.prisma.post.create({
      data: {
        title,
        description: dto.description || '',
        category,
        type: PostType.REQUEST,
        assistanceType: dto.assistanceType ?? null,
        urgent: dto.urgent ?? false,
        location: dto.location || '',
        image: dto.image ?? null,
        tags: dto.tags ?? [],
        lat: null,
        lng: null,
        distanceKm: null,
        isAnonymous: false,
        userId,
        ...placement,
      },
      select: POST_AUDIENCE_SELECT,
    });
    return this.requireSerialized(row, userId);
  }

  private async updateAnonymous(
    existing: MutablePost & { urgent: boolean },
    dto: UpdatePostDto,
  ) {
    if (
      dto.title !== undefined ||
      dto.category !== undefined ||
      (dto.description !== undefined && dto.description !== '') ||
      (dto.location !== undefined && dto.location !== '') ||
      dto.image !== undefined ||
      (Array.isArray(dto.tags) && dto.tags.length > 0)
    ) {
      throw new BadRequestException('POST_ANONYMOUS_UNAVAILABLE');
    }

    const data: Prisma.PostUpdateInput = {};
    if (dto.anonymousCategoryCode !== undefined) {
      const categoryCode = this.requireAnonymousCategoryCode(
        dto.anonymousCategoryCode,
      );
      data.anonymousCategoryCode = categoryCode;
      // `category` mirrors the controlled anonymous category so existing
      // category filters cannot silently diverge.
      data.category = categoryCode;
    }
    if (dto.anonymousNeedCode !== undefined) {
      data.anonymousNeedCode = this.requireAnonymousNeedCode(
        dto.anonymousNeedCode,
      );
    }
    if (dto.anonymousQuantity !== undefined) {
      data.anonymousQuantity = this.requireAnonymousQuantity(
        dto.anonymousQuantity,
      );
    }
    if (dto.urgent !== undefined) {
      if (typeof dto.urgent !== 'boolean') throw new BadRequestException();
      data.urgent = dto.urgent;
    }
    if (dto.neighborhoodId !== undefined) {
      const neighborhoodId = await this.resolveEnabledNeighborhoodId(
        dto.neighborhoodId,
      );
      if (neighborhoodId !== null) {
        data.neighborhood = { connect: { id: neighborhoodId } };
      }
    }
    this.applyAssistanceType(data, dto);
    if (Object.keys(data).length === 0) {
      throw new BadRequestException();
    }

    return this.persistOwnerUpdate(existing, data);
  }

  private async toggleToOrdinary(existing: MutablePost, dto: UpdatePostDto) {
    const title = typeof dto.title === 'string' ? dto.title.trim() : '';
    const category =
      typeof dto.category === 'string' ? dto.category.trim() : '';
    this.requireTitleAndCategory(title, category);
    if (
      dto.anonymousCategoryCode !== undefined ||
      dto.anonymousNeedCode !== undefined ||
      dto.anonymousQuantity !== undefined
    ) {
      throw new BadRequestException('POST_ANONYMOUS_UNAVAILABLE');
    }
    if (dto.urgent !== undefined && typeof dto.urgent !== 'boolean') {
      throw new BadRequestException();
    }

    const data: Prisma.PostUpdateInput = {
      isAnonymous: false,
      title,
      category,
      description: typeof dto.description === 'string' ? dto.description : '',
      location: typeof dto.location === 'string' ? dto.location : '',
      image: typeof dto.image === 'string' ? dto.image : null,
      tags: Array.isArray(dto.tags) ? dto.tags : [],
      ...(dto.urgent !== undefined && { urgent: dto.urgent }),
      anonymousCategoryCode: null,
      anonymousNeedCode: null,
      anonymousQuantity: null,
    };
    if (dto.neighborhoodId !== undefined) {
      const neighborhoodId = await this.resolveEnabledNeighborhoodId(
        dto.neighborhoodId,
      );
      if (neighborhoodId !== null) {
        data.neighborhood = { connect: { id: neighborhoodId } };
      }
    }

    this.applyAssistanceType(data, dto);

    // A41: once any helper has applied, the anonymous request is tied to an
    // exchange; publishing its author would disclose the requester to that
    // helper without a consent grant. The parent lock serializes this check
    // with a concurrent application.
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM posts WHERE id = ${existing.id} FOR UPDATE`;
      const linked = await tx.swapItem.count({
        where: { postId: existing.id },
      });
      if (linked > 0) throw new ConflictException('POST_ANONYMOUS_UNAVAILABLE');
      return this.persistOwnerUpdate(existing, data, tx);
    });
  }

  private async updateOrdinary(existing: MutablePost, dto: UpdatePostDto) {
    if (
      dto.anonymousCategoryCode !== undefined ||
      dto.anonymousNeedCode !== undefined ||
      dto.anonymousQuantity !== undefined
    ) {
      throw new BadRequestException();
    }

    const data: Prisma.PostUpdateInput = {};
    if (dto.title !== undefined) {
      if (typeof dto.title !== 'string') throw new BadRequestException();
      const title = dto.title.trim();
      if (!title) throw new BadRequestException();
      data.title = title;
    }
    if (dto.category !== undefined) {
      if (typeof dto.category !== 'string') throw new BadRequestException();
      const category = dto.category.trim();
      if (!category) throw new BadRequestException();
      data.category = category;
    }
    if (dto.description !== undefined) {
      if (typeof dto.description !== 'string') throw new BadRequestException();
      data.description = dto.description;
    }
    if (dto.location !== undefined) {
      if (typeof dto.location !== 'string') throw new BadRequestException();
      data.location = dto.location;
    }
    if (dto.image !== undefined) {
      if (typeof dto.image !== 'string') throw new BadRequestException();
      data.image = dto.image;
    }
    if (dto.tags !== undefined) {
      if (!Array.isArray(dto.tags)) throw new BadRequestException();
      data.tags = dto.tags;
    }
    if (dto.urgent !== undefined) {
      if (typeof dto.urgent !== 'boolean') throw new BadRequestException();
      data.urgent = dto.urgent;
    }
    if (dto.neighborhoodId !== undefined) {
      const neighborhoodId = await this.resolveEnabledNeighborhoodId(
        dto.neighborhoodId,
      );
      if (neighborhoodId !== null) {
        data.neighborhood = { connect: { id: neighborhoodId } };
      }
    }
    this.applyAssistanceType(data, dto);
    if (Object.keys(data).length === 0) {
      throw new BadRequestException();
    }

    return this.persistOwnerUpdate(existing, data);
  }

  /**
   * A PILOT request can be edited or deleted by its owner only while OPEN.
   * QUARANTINED rows keep their pre-W14 owner behavior.
   */
  private requireOwnerMutable(post: MutablePost): void {
    if (
      post.recordContract === 'PILOT' &&
      post.availability !== RequestAvailability.OPEN
    ) {
      throw new ConflictException('POST_RESOURCE_UNAVAILABLE');
    }
  }

  /**
   * OPEN -> ARCHIVED. Refused while any application is still PENDING so no
   * helper is left waiting on a request that can no longer match; the owner
   * declines those first.
   */
  private async archiveOpenRequest(postId: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM posts WHERE id = ${postId} FOR UPDATE`;
      const current = await tx.post.findUnique({
        where: { id: postId },
        select: { availability: true, version: true },
      });
      if (
        !current ||
        current.availability !== RequestAvailability.OPEN ||
        current.version === null
      ) {
        throw new ConflictException('POST_RESOURCE_UNAVAILABLE');
      }
      const pending = await tx.swapItem.count({
        where: { postId, status: SwapStatus.PENDING },
      });
      if (pending > 0) throw new ConflictException('POST_RESOURCE_UNAVAILABLE');
      return tx.post.update({
        where: { id: postId },
        data: {
          availability: RequestAvailability.ARCHIVED,
          archivedAt: this.clock.now(),
          version: current.version + 1,
        },
        select: { id: true },
      });
    });
  }

  private applyAssistanceType(
    data: Prisma.PostUpdateInput,
    dto: UpdatePostDto,
  ): void {
    if (dto.assistanceType === undefined) return;
    if (dto.assistanceType === null) {
      throw new BadRequestException(
        withDetail('REQUEST_INVALID', 'ASSISTANCE_TYPE_INVALID'),
      );
    }
    data.assistanceType = dto.assistanceType;
  }

  /** Row-level guard so a concurrent accept cannot be overwritten. */
  private mutableGuard(post: MutablePost): {
    recordContract: 'PILOT' | 'QUARANTINED';
    availability?: RequestAvailability;
    legacyFrozen: false;
  } {
    return post.recordContract === 'PILOT'
      ? {
          recordContract: 'PILOT',
          availability: RequestAvailability.OPEN,
          legacyFrozen: false,
        }
      : { recordContract: 'QUARANTINED', legacyFrozen: false };
  }

  private async persistOwnerUpdate(
    existing: MutablePost,
    data: Prisma.PostUpdateInput,
    tx?: Prisma.TransactionClient,
  ): Promise<Record<string, unknown>> {
    if (
      !tx &&
      data.assistanceType !== undefined &&
      data.assistanceType !== existing.assistanceType
    ) {
      // A46: proposed terms carry the request's type, so it cannot change
      // under a waiting helper. The parent lock serializes this with a new
      // application or proposal.
      return this.prisma.$transaction(async (locked) => {
        await locked.$queryRaw`SELECT id FROM posts WHERE id = ${existing.id} FOR UPDATE`;
        const pending = await locked.swapItem.count({
          where: { postId: existing.id, status: SwapStatus.PENDING },
        });
        if (pending > 0) {
          throw new ConflictException(
            withDetail('POST_RESOURCE_UNAVAILABLE', 'ASSISTANCE_TYPE_LOCKED'),
          );
        }
        return this.persistOwnerUpdate(existing, data, locked);
      });
    }
    const db = tx ?? this.prisma;
    try {
      const versioned: Prisma.PostUpdateInput =
        existing.recordContract === 'PILOT'
          ? { ...data, version: { increment: 1 } }
          : data;
      const row = await db.post.update({
        where: { id: existing.id, ...this.mutableGuard(existing) },
        data: versioned,
        select: POST_AUDIENCE_SELECT,
      });
      return this.requireSerialized(row, existing.userId ?? '');
    } catch (error) {
      if (prismaCode(error) === 'P2025') {
        // The request left OPEN (or was removed) between read and write.
        throw new ConflictException('POST_RESOURCE_UNAVAILABLE');
      }
      throw error;
    }
  }

  /**
   * A PILOT author's request is born under the PILOT contract (OPEN, v1) in a
   * canonical pilot-enabled neighborhood: the one they picked, otherwise their
   * own admitted neighborhood; none is refused. Non-PILOT (legacy) authors
   * keep the pre-W14 QUARANTINED behavior until the legacy transport is
   * removed (W14 Stage 2).
   */
  private async resolveCreationPlacement(
    value: string | undefined,
    userId: string,
  ): Promise<CreationPlacement> {
    const explicit = await this.resolveEnabledNeighborhoodId(value);
    const author = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { recordContract: true, neighborhoodId: true },
    });
    if (author?.recordContract !== 'PILOT') {
      return { neighborhoodId: explicit };
    }
    if (explicit !== null) {
      return { neighborhoodId: explicit, ...PILOT_OPEN_REQUEST };
    }
    const own = author.neighborhoodId
      ? await this.prisma.neighborhood.findFirst({
          where: { id: author.neighborhoodId, ...ENABLED_NEIGHBORHOOD_WHERE },
          select: { id: true },
        })
      : null;
    if (!own) {
      throw new BadRequestException(
        withDetail('POST_NEIGHBORHOOD_UNAVAILABLE', 'NEIGHBORHOOD_INVALID'),
      );
    }
    return { neighborhoodId: own.id, ...PILOT_OPEN_REQUEST };
  }

  private rejectCallerAuthority(dto: CreatePostDto | UpdatePostDto): void {
    if (dto.distanceKm !== undefined) {
      throw new BadRequestException('POST_DISTANCE_UNAVAILABLE');
    }
    if (dto.lat !== undefined || dto.lng !== undefined) {
      throw new BadRequestException('POST_ORIGIN_UNAVAILABLE');
    }
    if (dto.type !== undefined && dto.type !== PostType.REQUEST) {
      throw new BadRequestException();
    }
  }

  private rejectCoordinateQuery(query: {
    lat?: unknown;
    lng?: unknown;
    distanceKm?: unknown;
    radiusKm?: unknown;
  }): void {
    // Caller-authored distance/radius is never honored, even if the query also
    // carries an otherwise-valid canonical origin.
    if (query.distanceKm !== undefined || query.radiusKm !== undefined) {
      throw new BadRequestException('POST_DISTANCE_UNAVAILABLE');
    }
    if (query.lat !== undefined || query.lng !== undefined) {
      throw new BadRequestException('POST_ORIGIN_UNAVAILABLE');
    }
  }

  private rejectAnonymousFreeContent(dto: CreatePostDto): void {
    if (
      dto.title !== undefined ||
      (dto.description !== undefined && dto.description !== '') ||
      (dto.location !== undefined && dto.location !== '') ||
      dto.image !== undefined ||
      (Array.isArray(dto.tags) && dto.tags.length > 0)
    ) {
      throw new BadRequestException('POST_ANONYMOUS_UNAVAILABLE');
    }
  }

  private requireAnonymousCategoryCode(
    value: string | undefined,
  ): AnonymousCategoryCode {
    if (!isAnonymousCategoryCode(value)) {
      throw new BadRequestException();
    }
    return value;
  }

  private requireAnonymousNeedCode(
    value: string | undefined,
  ): AnonymousNeedCode {
    if (!isAnonymousNeedCode(value)) {
      throw new BadRequestException();
    }
    return value;
  }

  private requireAnonymousQuantity(value: number | undefined): number {
    if (
      typeof value !== 'number' ||
      !Number.isInteger(value) ||
      value < ANONYMOUS_QUANTITY_MIN ||
      value > ANONYMOUS_QUANTITY_MAX
    ) {
      throw new BadRequestException();
    }
    return value;
  }

  private async resolveEnabledNeighborhoodId(
    value: string | undefined,
  ): Promise<string | null> {
    if (value === undefined) return null;
    if (typeof value !== 'string' || value.length === 0) {
      throw new BadRequestException(
        withDetail('REQUEST_INVALID', 'NEIGHBORHOOD_INVALID'),
      );
    }
    const neighborhood = await this.prisma.neighborhood.findFirst({
      where: { id: value, ...ENABLED_NEIGHBORHOOD_WHERE },
      select: { id: true },
    });
    if (!neighborhood) {
      throw new BadRequestException(
        withDetail('REQUEST_INVALID', 'NEIGHBORHOOD_INVALID'),
      );
    }
    return neighborhood.id;
  }

  private async resolveOrigin(
    value: unknown,
  ): Promise<CanonicalNeighborhoodPoint | null> {
    const id = optionalString(value, 'POST_ORIGIN_UNAVAILABLE');
    if (id === undefined) return null;
    const neighborhood = await this.prisma.neighborhood.findFirst({
      where: { id, ...ENABLED_NEIGHBORHOOD_WHERE },
      select: { id: true, centroidLat: true, centroidLng: true },
    });
    if (!neighborhood) {
      throw new BadRequestException('POST_ORIGIN_UNAVAILABLE');
    }
    return {
      id: neighborhood.id,
      centroid: centroidOf(neighborhood),
    };
  }

  private bandFor(
    post: PostAudienceRow,
    origin: CanonicalNeighborhoodPoint | null,
  ): DistanceBand {
    if (!origin) return 'UNKNOWN';
    return computeDistanceBand(origin, postNeighborhoodPoint(post));
  }

  // Owner mutations (create/update): the caller is computed against the row,
  // never assumed.
  private requireSerialized(
    row: PostAudienceRow,
    viewerId: string,
  ): Record<string, unknown> {
    const serialized = serializeBrowsePost(row, 'UNKNOWN', viewerId);
    if (!serialized) {
      // A row that cannot satisfy the audience contract must never be returned.
      throw new NotFoundException('POST_RESOURCE_UNAVAILABLE');
    }
    return serialized;
  }

  async reopen(postId: string, userId: string, body: Record<string, unknown>) {
    return this.prisma.$transaction(async (tx) => {
      // Parent request lock precedes the swap row; the reopening trigger
      // takes the same order, so concurrent reopen/accept races serialize.
      await tx.$queryRaw`SELECT id FROM posts WHERE id = ${postId} FOR UPDATE`;
      const post = await tx.post.findUnique({ where: { id: postId } });
      if (!post || post.userId !== userId)
        throw new NotFoundException('POST_RESOURCE_UNAVAILABLE');
      const expectedVersion =
        body?.expectedVersion !== undefined
          ? Number(body.expectedVersion)
          : undefined;
      if (expectedVersion !== undefined && post.version !== expectedVersion) {
        throw new ConflictException('POST_RESOURCE_UNAVAILABLE');
      }
      const cancelledSwapId = (body?.cancelledSwapId ?? '') as string;
      if (!cancelledSwapId)
        throw new BadRequestException('POST_RESOURCE_UNAVAILABLE');

      await tx.$queryRaw`SELECT id FROM swap_items WHERE id = ${cancelledSwapId} FOR UPDATE`;
      const swap = await tx.swapItem.findUnique({
        where: { id: cancelledSwapId },
      });
      if (!swap || swap.postId !== postId)
        throw new NotFoundException('POST_RESOURCE_UNAVAILABLE');
      if (swap.status !== SwapStatus.CANCELLED)
        throw new ConflictException('POST_RESOURCE_UNAVAILABLE');
      if (swap.caseHeld || swap.obligationHeld)
        throw new ConflictException('POST_RESOURCE_UNAVAILABLE');
      // first handover claim blocks reopening
      const handoverCount = await tx.exchangeConfirmation.count({
        where: { swapId: cancelledSwapId, phase: 'HANDOVER' },
      });
      if (handoverCount > 0)
        throw new ConflictException('POST_RESOURCE_UNAVAILABLE');
      // terminal fulfilled cannot reopen
      if (
        post.availability === RequestAvailability.FULFILLED ||
        post.availability === RequestAvailability.ARCHIVED ||
        post.availability !== RequestAvailability.CLOSED_UNFULFILLED ||
        post.matchedSwapId !== cancelledSwapId
      ) {
        throw new ConflictException('POST_RESOURCE_UNAVAILABLE');
      }
      const openObligation = await tx.exchangeObligation.findFirst({
        where: { status: 'OPEN', swap: { postId } },
      });
      if (openObligation)
        throw new ConflictException('POST_RESOURCE_UNAVAILABLE');

      // create reopening record
      await tx.requestReopening.create({
        data: {
          postId,
          cancelledSwapId,
          actorId: userId,
          fromVersion: post.version ?? 1,
          toVersion: (post.version ?? 1) + 1,
          reasonCode: (body?.reasonCode ?? 'REOPENED') as string,
          verificationReference: (body?.verificationReference ??
            'reopen') as string,
          reopenedAt: new Date(),
        },
      });

      const updated = await tx.post.update({
        where: { id: postId },
        data: {
          availability: RequestAvailability.OPEN,
          version: (post.version ?? 1) + 1,
        },
      });
      return {
        id: updated.id,
        availability: updated.availability,
        version: updated.version,
        // Only the author can reopen (checked above).
        viewerIsOwner: true,
      };
    });
  }
}
