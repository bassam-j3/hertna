import type { Prisma } from '@prisma/client';

// Internal account checks never need profile/contact fields.
export const CURRENT_ACTOR_SELECT = {
  id: true,
  status: true,
  userType: true,
  accountStatus: true,
  admission: true,
  neighborhoodId: true,
  role: true,
  recordContract: true,
  legacyFrozen: true,
  authVersion: true,
  verificationStatus: true,
} as const satisfies Prisma.UserSelect;

// Only a PILOT exchange completed through bilateral fulfillment proof may feed
// reputation. Legacy, quarantined and unverified terminal rows never count.
export const VERIFIED_PILOT_COMPLETION: Prisma.SwapItemWhereInput = {
  recordContract: 'PILOT',
  legacyFrozen: false,
  status: 'COMPLETED',
  verifiedCompletedAt: { not: null },
};

// Only ratings authored against a verified completion are eligible evidence.
export const VERIFIED_PILOT_RATING: Prisma.RatingWhereInput = {
  recordContract: 'PILOT',
  legacyFrozen: false,
  swapItem: VERIFIED_PILOT_COMPLETION,
};

// Phone is intentionally limited to this authenticated owner's projection.
// Synthetic trust/help defaults are never selected: reputation is derived from
// the eligible rating and completion rows below.
export const OWNER_PROFILE_SELECT = {
  id: true,
  name: true,
  avatar: true,
  city: true,
  neighborhood: true,
  phone: true,
  bio: true,
  isVerified: true,
  joinedDate: true,
  phoneVerifiedAt: true,
  status: true,
  warnings: true,
  userType: true,
  verificationStatus: true,
  verificationReason: true,
  receivedRatings: {
    where: VERIFIED_PILOT_RATING,
    select: {
      rating: true,
      targetUserId: true,
      swapItem: {
        select: { lenderId: true, post: { select: { isAnonymous: true } } },
      },
    },
  },
  asLenderSwaps: {
    where: VERIFIED_PILOT_COMPLETION,
    select: { id: true },
  },
} as const satisfies Prisma.UserSelect;

export const BROWSE_USER_SELECT = {
  id: true,
  name: true,
  avatar: true,
  neighborhood: true,
} as const satisfies Prisma.UserSelect;

export const MODERATOR_USER_SELECT = {
  id: true,
  name: true,
  avatar: true,
  city: true,
  neighborhood: true,
  status: true,
  warnings: true,
  userType: true,
  // ADR-0001: the authoritative pilot identity fields.
  role: true,
  accountStatus: true,
} as const satisfies Prisma.UserSelect;

type OwnerProfile = Prisma.UserGetPayload<{
  select: typeof OWNER_PROFILE_SELECT;
}>;

export interface ReputationSummary {
  ratingAverage: number | null;
  ratingCount: number;
  completedHelpCount: number;
}

/**
 * Evidence-based reputation. Empty activity is honest emptiness: a null mean
 * and zero counts, never a seeded trust score or a fabricated help total.
 */
export function reputationSummary(rows: {
  receivedRatings: {
    rating: number;
    targetUserId: string;
    swapItem: {
      lenderId: string;
      post: { isAnonymous: boolean } | null;
    } | null;
  }[];
  asLenderSwaps: { id: string }[];
}): ReputationSummary {
  // The same rule as the public aggregate (`RatingsService.reputationFor`):
  // what an anonymous requester received counts nowhere (A41).
  const counted = rows.receivedRatings.filter(
    (row) =>
      row.swapItem?.post?.isAnonymous === false ||
      row.swapItem?.lenderId === row.targetUserId,
  );
  const ratingCount = counted.length;
  const total = counted.reduce((sum, row) => sum + row.rating, 0);
  return {
    ratingAverage:
      ratingCount === 0 ? null : Math.round((total / ratingCount) * 100) / 100,
    ratingCount,
    completedHelpCount: rows.asLenderSwaps.length,
  };
}

export function ownerProfile(user: OwnerProfile) {
  return {
    id: user.id,
    name: user.name,
    avatar: user.avatar,
    city: user.city,
    neighborhood: user.neighborhood,
    phone: user.phone,
    bio: user.bio,
    isVerified: user.isVerified,
    joinedDate: user.joinedDate,
    // Verification is an account fact, not a trustworthiness claim.
    phoneVerified: user.phoneVerifiedAt !== null,
    status: user.status,
    warnings: user.warnings,
    userType: user.userType,
    // A49: anything but VERIFIED may read but not act.
    verificationStatus: user.verificationStatus,
    verificationReason:
      user.verificationStatus === 'REJECTED' ? user.verificationReason : null,
    ...reputationSummary(user),
  };
}
