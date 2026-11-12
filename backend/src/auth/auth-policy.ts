export type ApprovedUserType = 'user' | 'committee' | 'super_admin';

export interface AuthenticatedActor {
  id: string;
  userId: string;
  userType: ApprovedUserType;
  status: 'active';
  sessionId?: string;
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
