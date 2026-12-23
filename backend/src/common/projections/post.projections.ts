import { PostType } from '@prisma/client';
import type { Prisma } from '@prisma/client';
import { BROWSE_USER_SELECT } from './user.projections';
import { ENABLED_NEIGHBORHOOD_SELECT } from '../../neighborhoods/neighborhood.projection';
import type { DistanceBand } from '../../neighborhoods/distance-band';

// Controlled vocabulary of the structured anonymous shape. A42 adds a second
// shape carrying the author's own title/description and no codes. Neither shape
// ever holds photos, tags, a location string or coordinates.
export const ANONYMOUS_CATEGORY_CODES = [
  'FOOD',
  'CLOTHING',
  'HOUSEHOLD',
  'FURNITURE',
  'TOOLS',
  'TRANSPORT',
  'MEDICAL',
  'OTHER',
] as const;

export const ANONYMOUS_NEED_CODES = [
  'ITEM',
  'SERVICE',
  'DELIVERY',
  'REPAIR',
] as const;

export const ANONYMOUS_QUANTITY_MIN = 1;
export const ANONYMOUS_QUANTITY_MAX = 100;

export type AnonymousCategoryCode = (typeof ANONYMOUS_CATEGORY_CODES)[number];
export type AnonymousNeedCode = (typeof ANONYMOUS_NEED_CODES)[number];

const ANONYMOUS_CATEGORY_LABELS: Record<AnonymousCategoryCode, string> = {
  FOOD: 'طعام',
  CLOTHING: 'ملابس',
  HOUSEHOLD: 'مستلزمات منزلية',
  FURNITURE: 'أثاث',
  TOOLS: 'أدوات',
  TRANSPORT: 'نقل',
  MEDICAL: 'مستلزمات طبية',
  OTHER: 'حاجة أخرى',
};

const ANONYMOUS_NEED_LABELS: Record<AnonymousNeedCode, string> = {
  ITEM: 'عنصر',
  SERVICE: 'خدمة',
  DELIVERY: 'توصيل',
  REPAIR: 'إصلاح',
};

export function isAnonymousCategoryCode(
  value: unknown,
): value is AnonymousCategoryCode {
  return (
    typeof value === 'string' &&
    (ANONYMOUS_CATEGORY_CODES as readonly string[]).includes(value)
  );
}

export function isAnonymousNeedCode(
  value: unknown,
): value is AnonymousNeedCode {
  return (
    typeof value === 'string' &&
    (ANONYMOUS_NEED_CODES as readonly string[]).includes(value)
  );
}

// Approved server-side templates. Title/description are generated from
// controlled labels and a bounded integer; caller text can never reach them.
export function anonymousPostContent(
  categoryCode: AnonymousCategoryCode,
  needCode: AnonymousNeedCode,
  quantity: number,
): { title: string; description: string } {
  const categoryLabel = ANONYMOUS_CATEGORY_LABELS[categoryCode];
  const needLabel = ANONYMOUS_NEED_LABELS[needCode];
  return {
    title: `طلب ${categoryLabel} (${needLabel})`,
    description: `طلب مجهول منظم: ${categoryLabel} — ${needLabel} — الكمية: ${quantity}.`,
  };
}

export interface AnonymousPostContentFields {
  isAnonymous: boolean;
  recordContract: string;
  category: string;
  anonymousCategoryCode: string | null;
  anonymousNeedCode: string | null;
  anonymousQuantity: number | null;
  title: string;
  description: string;
  location: string;
  image: string | null;
  tags: string[];
}

export interface AnonymousPostStructuralFields extends AnonymousPostContentFields {
  lat: number | null;
  lng: number | null;
}

/**
 * The structured shape: controlled vocabulary, a positive bounded quantity and
 * empty text/photo/tag fields. Shared with the W02 SQL check.
 */
function isStructuredAnonymousPost(
  post: AnonymousPostContentFields,
): post is AnonymousPostContentFields & {
  anonymousCategoryCode: AnonymousCategoryCode;
  anonymousNeedCode: AnonymousNeedCode;
  anonymousQuantity: number;
} {
  return (
    isAnonymousCategoryCode(post.anonymousCategoryCode) &&
    isAnonymousNeedCode(post.anonymousNeedCode) &&
    typeof post.anonymousQuantity === 'number' &&
    Number.isInteger(post.anonymousQuantity) &&
    post.anonymousQuantity >= ANONYMOUS_QUANTITY_MIN &&
    post.anonymousQuantity <= ANONYMOUS_QUANTITY_MAX &&
    // The public category mirrors the controlled code. A historic row whose
    // category still holds free text is quarantined, never rendered.
    post.category === post.anonymousCategoryCode &&
    post.title === '' &&
    post.description === ''
  );
}

/**
 * The free-text shape (A42): the author knowingly published this title and
 * description anonymously. Only PILOT rows qualify. Before A42 the database
 * refused any text on a PILOT anonymous row, so historic anonymous free text
 * (never PILOT) stays quarantined.
 */
export function isFreeTextAnonymousPost(
  post: AnonymousPostContentFields,
): boolean {
  return (
    post.isAnonymous &&
    post.recordContract === 'PILOT' &&
    post.anonymousCategoryCode === null &&
    post.anonymousNeedCode === null &&
    post.anonymousQuantity === null &&
    post.title.trim() !== '' &&
    post.category.trim() !== ''
  );
}

/**
 * Public content of an anonymous request, or null when the row satisfies
 * neither safe shape and must stay quarantined from every read.
 */
export function safeAnonymousContent(
  post: AnonymousPostContentFields,
): { title: string; description: string; category: string } | null {
  if (
    !post.isAnonymous ||
    post.location !== '' ||
    post.image !== null ||
    post.tags.length > 0
  ) {
    return null;
  }
  if (isStructuredAnonymousPost(post)) {
    return {
      ...anonymousPostContent(
        post.anonymousCategoryCode,
        post.anonymousNeedCode,
        post.anonymousQuantity,
      ),
      category: post.anonymousCategoryCode,
    };
  }
  if (isFreeTextAnonymousPost(post)) {
    return {
      title: post.title,
      description: post.description,
      category: post.category,
    };
  }
  return null;
}

export function isStructurallySafeAnonymousPost(
  post: AnonymousPostStructuralFields,
): boolean {
  return (
    safeAnonymousContent(post) !== null &&
    post.lat === null &&
    post.lng === null
  );
}

// Query-side counterpart of the predicate. This excludes unsafe historic
// anonymous rows instead of stripping only the author and leaking their text.
export const SAFE_ANONYMOUS_POST_WHERE = {
  isAnonymous: true,
  location: '',
  image: null,
  tags: { equals: [] },
  lat: null,
  lng: null,
  OR: [
    {
      anonymousCategoryCode: { in: [...ANONYMOUS_CATEGORY_CODES] },
      anonymousNeedCode: { in: [...ANONYMOUS_NEED_CODES] },
      anonymousQuantity: {
        gte: ANONYMOUS_QUANTITY_MIN,
        lte: ANONYMOUS_QUANTITY_MAX,
      },
      category: { in: [...ANONYMOUS_CATEGORY_CODES] },
      title: '',
      description: '',
    },
    {
      recordContract: 'PILOT',
      anonymousCategoryCode: null,
      anonymousNeedCode: null,
      anonymousQuantity: null,
      title: { not: '' },
    },
  ],
} satisfies Prisma.PostWhereInput;

// Every browse/detail query is REQUEST-only and audience-safe.
export const REQUEST_AUDIENCE_WHERE = {
  type: PostType.REQUEST,
  OR: [{ isAnonymous: false }, SAFE_ANONYMOUS_POST_WHERE],
} satisfies Prisma.PostWhereInput;

export const POST_AUDIENCE_SELECT = {
  id: true,
  // Classifies anonymous rows only; never serialized.
  recordContract: true,
  title: true,
  description: true,
  category: true,
  type: true,
  assistanceType: true,
  urgent: true,
  location: true,
  image: true,
  isAnonymous: true,
  tags: true,
  createdAt: true,
  updatedAt: true,
  anonymousCategoryCode: true,
  anonymousNeedCode: true,
  anonymousQuantity: true,
  availability: true,
  neighborhood: { select: ENABLED_NEIGHBORHOOD_SELECT },
  user: { select: BROWSE_USER_SELECT },
} satisfies Prisma.PostSelect;

export type PostAudienceRow = Prisma.PostGetPayload<{
  select: typeof POST_AUDIENCE_SELECT;
}>;

export interface PublicNeighborhood {
  id: string;
  city: string;
  name: string;
  slug: string;
}

function publicNeighborhood(
  neighborhood: PostAudienceRow['neighborhood'],
): PublicNeighborhood | null {
  if (!neighborhood) return null;
  return {
    id: neighborhood.id,
    city: neighborhood.city,
    name: neighborhood.name,
    slug: neighborhood.slug,
  };
}

/**
 * Audience-safe serialization. Anonymous rows never serialize `user`,
 * `userId`, `authorId`, photos, tags or coordinates; owner and non-owner
 * audiences receive the same shape. Returns null when a row satisfies neither
 * safe anonymous shape so callers can answer 404.
 *
 * `viewerIsOwner` answers only "is this mine?" for the authenticated caller:
 * it is true solely for the author and false for every other viewer, so it
 * reveals nothing about who the author is.
 */
export function serializeBrowsePost(
  post: PostAudienceRow,
  distanceBand: DistanceBand,
  viewerId: string | null,
): Record<string, unknown> | null {
  const neighborhood = publicNeighborhood(post.neighborhood);
  const viewerIsOwner =
    typeof viewerId === 'string' &&
    viewerId.length > 0 &&
    post.user?.id === viewerId;

  if (post.isAnonymous) {
    const content = safeAnonymousContent(post);
    if (!content) return null;
    return {
      id: post.id,
      title: content.title,
      description: content.description,
      category: content.category,
      type: post.type,
      assistanceType: post.assistanceType,
      urgent: post.urgent,
      location: '',
      image: null,
      isAnonymous: true,
      tags: [],
      createdAt: post.createdAt,
      updatedAt: post.updatedAt,
      anonymousCategoryCode: post.anonymousCategoryCode,
      anonymousNeedCode: post.anonymousNeedCode,
      anonymousQuantity: post.anonymousQuantity,
      // Lifecycle state is not identifying; null only for legacy rows.
      availability: post.availability,
      neighborhood,
      distanceBand,
      viewerIsOwner,
    };
  }

  return {
    id: post.id,
    title: post.title,
    description: post.description,
    category: post.category,
    type: post.type,
    assistanceType: post.assistanceType,
    urgent: post.urgent,
    location: post.location,
    image: post.image,
    isAnonymous: false,
    tags: post.tags,
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
    user: post.user
      ? {
          id: post.user.id,
          name: post.user.name,
          avatar: post.user.avatar,
          neighborhood: post.user.neighborhood,
        }
      : null,
    availability: post.availability,
    neighborhood,
    distanceBand,
    viewerIsOwner,
  };
}
