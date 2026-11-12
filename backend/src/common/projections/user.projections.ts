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
} as const satisfies Prisma.UserSelect;

// Phone is intentionally limited to this authenticated owner's projection.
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
  trustPoints: true,
  helpsGiven: true,
  status: true,
  warnings: true,
  userType: true,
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
} as const satisfies Prisma.UserSelect;

type OwnerProfile = Prisma.UserGetPayload<{
  select: typeof OWNER_PROFILE_SELECT;
}>;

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
    trustPoints: user.trustPoints,
    helpsGiven: user.helpsGiven,
    status: user.status,
    warnings: user.warnings,
    userType: user.userType,
  };
}
