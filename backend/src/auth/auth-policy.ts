export type ApprovedUserType = 'user' | 'committee' | 'super_admin';

export interface AuthenticatedActor {
  id: string;
  userId: string;
  userType: ApprovedUserType;
  status: 'active';
  sessionId?: string;
  /** ADR-0001: the identity authority for PILOT records. */
  recordContract?: 'PILOT' | 'QUARANTINED';
  role?: 'user' | 'committee' | 'super_admin' | null;
  accountStatus?: 'ACTIVE' | 'BLOCKED' | 'SUSPENDED' | 'ARCHIVED' | null;
  /** A49: only VERIFIED accounts may change anything. */
  verificationStatus?: 'PENDING_VERIFICATION' | 'VERIFIED' | 'REJECTED';
}

/**
 * ADR-0001: session-less ("legacy") tokens and header-less logins are never
 * honored in production, and never for a PILOT record anywhere. Only
 * pre-pilot QUARANTINED fixtures outside production keep the legacy path.
 */
export function legacyTransportAllowed(
  recordContract: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return env.NODE_ENV !== 'production' && recordContract !== 'PILOT';
}

/**
 * ADR-0001 effective role: PILOT records are decided only by `role` and
 * `accountStatus`; QUARANTINED legacy records keep `userType`/`status`.
 */
export function hasEffectiveRole(
  actor: Pick<
    AuthenticatedActor,
    'recordContract' | 'role' | 'accountStatus' | 'userType' | 'status'
  >,
  role: ApprovedUserType,
): boolean {
  if (actor.recordContract === 'PILOT') {
    return actor.role === role && actor.accountStatus === 'ACTIVE';
  }
  return actor.status === 'active' && actor.userType === role;
}

export interface AuthenticatedRequest {
  user: AuthenticatedActor;
}

export function isApprovedUserType(value: unknown): value is ApprovedUserType {
  return value === 'user' || value === 'committee' || value === 'super_admin';
}

export function requireJwtSecret(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error('JWT_SECRET_REQUIRED');
  }
  return value;
}
