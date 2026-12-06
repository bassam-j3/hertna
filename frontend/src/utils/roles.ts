import type { AccountRole, OwnerProfile } from '../types';

export const ROLES: Record<'USER' | 'COMMITTEE' | 'SUPER_ADMIN', AccountRole> = {
  USER: 'user',
  COMMITTEE: 'committee',
  SUPER_ADMIN: 'super_admin',
};

export const ROLE_LABELS: Record<AccountRole, string> = {
  user: 'جار / جارة',
  committee: 'لجنة الحي',
  super_admin: 'إدارة النظام',
};

export function roleLabel(role: AccountRole | null | undefined): string {
  return role ? ROLE_LABELS[role] : 'جار / جارة';
}

export function isSuperAdmin(user: OwnerProfile | null): boolean {
  return user?.capabilities?.isSuperAdmin === true;
}

export function isCommittee(user: OwnerProfile | null): boolean {
  return (
    isSuperAdmin(user) || user?.capabilities?.isCommittee === true
  );
}

/**
 * Committee jurisdiction comes only from current server assignments. A global
 * role label is never used to infer a neighborhood the server did not grant.
 */
export function canReviewNeighborhood(
  user: OwnerProfile | null,
  neighborhoodId: string | null | undefined,
): boolean {
  if (isSuperAdmin(user)) return true;
  if (!neighborhoodId) return false;
  return (
    user?.capabilities?.committeeNeighborhoodIds?.includes(neighborhoodId) ===
    true
  );
}
