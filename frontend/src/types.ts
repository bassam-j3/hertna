/**
 * Wire types for the live Haretna pilot contracts.
 *
 * The web client deliberately models what the API returns, not the legacy
 * demo objects. In particular: there is no raw distance, no counterpart phone in exchange snapshots, and initiative status
 * is kept in its uppercase wire form until a presentation helper maps it.
 */

export type AccountRole = 'user' | 'committee' | 'super_admin';

export type DistanceBand =
  | 'SAME_NEIGHBORHOOD'
  | 'NEARBY'
  | 'FAR'
  | 'UNKNOWN';

export const DISTANCE_BAND_LABELS: Record<DistanceBand, string> = {
  SAME_NEIGHBORHOOD: 'نفس الحي',
  NEARBY: 'قريب',
  FAR: 'بعيد',
  UNKNOWN: 'غير محدد',
};

export interface Neighborhood {
  id: string;
  city: string;
  name: string;
  slug: string;
  centroidLat: number | null;
  centroidLng: number | null;
}

export interface PublicNeighborhood {
  id: string;
  city: string;
  name: string;
  slug: string;
}

export interface BrowseUser {
  id: string;
  name: string;
  avatar: string | null;
  neighborhood: string | null;
}

export type AnonymousCategoryCode =
  | 'FOOD'
  | 'CLOTHING'
  | 'HOUSEHOLD'
  | 'FURNITURE'
  | 'TOOLS'
  | 'TRANSPORT'
  | 'MEDICAL'
  | 'OTHER';

export type AnonymousNeedCode = 'ITEM' | 'SERVICE' | 'DELIVERY' | 'REPAIR';

export interface RequestPost {
  id: string;
  title: string;
  description: string;
  category: string;
  type: 'REQUEST';
  /** What the requester asked for (A46); null on requests from older apps. */
  assistanceType?: AssistanceKind | null;
  urgent: boolean;
  location: string;
  image: string | null;
  isAnonymous: boolean;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  user?: BrowseUser | null;
  neighborhood: PublicNeighborhood | null;
  distanceBand: DistanceBand;
  anonymousCategoryCode?: AnonymousCategoryCode | null;
  anonymousNeedCode?: AnonymousNeedCode | null;
  anonymousQuantity?: number | null;
  /** True only for the author; the one owner signal on anonymous requests. */
  viewerIsOwner?: boolean;
  availability?: string | null;
}

/**
 * One payload for named and anonymous requests (A42). An anonymous request
 * never carries `image`, and the API refuses tags or a location on it.
 */
export interface CreatePostInput {
  type: 'REQUEST';
  assistanceType: AssistanceKind;
  isAnonymous: boolean;
  title: string;
  category: string;
  urgent: boolean;
  neighborhoodId: string;
  description?: string;
  image?: string;
}

/** Committee decision on an account; invited residents are VERIFIED. */
export type VerificationStatus =
  | 'PENDING_VERIFICATION'
  | 'VERIFIED'
  | 'REJECTED';

/** A resident who created the account without an invitation. */
export interface RegistrationRecord {
  id: string;
  name: string;
  phone: string;
  neighborhoodId: string;
  neighborhoodName: string | null;
  city: string | null;
  verificationStatus: VerificationStatus;
  reason: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface OwnerProfile {
  id: string;
  name: string;
  avatar: string | null;
  city: string | null;
  neighborhood: string | null;
  phone: string | null;
  bio: string | null;
  isVerified: boolean | null;
  joinedDate: string;
  phoneVerified: boolean;
  status: string;
  warnings: number;
  userType: string;
  ratingAverage: number | null;
  ratingCount: number;
  completedHelpCount: number;
  role: AccountRole | null;
  accountStatus: string | null;
  admission: string | null;
  /** Missing only from an older server, which has verified accounts only. */
  verificationStatus?: VerificationStatus;
  verificationReason?: string | null;
  neighborhoodId: string | null;
  capabilities: {
    role: AccountRole | null;
    isSuperAdmin: boolean;
    isCommittee: boolean;
    committeeNeighborhoodIds: string[];
  };
  committeeAssignments: Array<{
    neighborhoodId: string;
    grantPurpose: string;
    grantedAt: string;
  }>;
  _count: {
    posts: number;
    givenRatings: number;
    receivedRatings: number;
  };
}

export interface AuthSession {
  id: string;
  transport: string;
  clientClass: string;
  authenticatedAt: string;
  absoluteExpiresAt: string;
  lastSeenAt: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
  active: boolean;
  current: boolean;
}

export type AssistanceKind = 'LOAN' | 'DONATION' | 'SERVICE';
export type SwapStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'ACTIVE'
  | 'COMPLETED'
  | 'CANCELLED';

export const SWAP_STATUS_LABELS: Record<SwapStatus, string> = {
  PENDING: 'بانتظار القبول',
  ACCEPTED: 'مقبول',
  ACTIVE: 'تم التسليم — لم يكتمل بعد',
  COMPLETED: 'مكتمل موثّق',
  CANCELLED: 'ملغى',
};

export interface ExchangeTerms {
  version: number;
  assistanceKind: AssistanceKind;
  returnRequired: boolean;
  plannedStartAt: string | null;
  dueAt: string | null;
  conditions: string;
}

export interface ProposedTerms extends ExchangeTerms {
  proposerAlias: 'requester' | 'helper';
  createdAt: string;
  acknowledgedBy: Array<'requester' | 'helper'>;
}

export interface SwapRating {
  rating: number;
  comment: string | null;
  createdAt: string;
}

export interface SwapSnapshot {
  id: string;
  /** Present only in the requester's own view; helper views never carry it. */
  postId?: string | null;
  title: string | null;
  /** The request's own type, which the terms inherit; null if never stated. */
  assistanceType?: AssistanceKind | null;
  status: SwapStatus;
  version: number;
  myRole: 'requester' | 'helper';
  counterpart: { alias: 'requester' | 'helper' };
  terms: ExchangeTerms | null;
  proposedTerms: ProposedTerms | null;
  confirmationState: {
    handover: Array<'requester' | 'helper'>;
    fulfillment: Array<'requester' | 'helper'>;
  };
  caseHold: boolean;
  /** The open dispute behind `caseHold`. */
  openCaseId?: string | null;
  /** Between the two participants of this exchange only. */
  ratings?: { received: SwapRating | null; given: SwapRating | null };
  allowedActions: string[];
  termsHistory: ProposedTerms[];
  createdAt: string;
  updatedAt: string;
}

export interface MySwapsResponse {
  asBorrower: SwapSnapshot[];
  asLender: SwapSnapshot[];
}

export type DisputePhase =
  | 'OPEN'
  | 'UNDER_REVIEW'
  | 'DECISION_PROVISIONAL'
  | 'APPEAL_REVIEW'
  | 'CLOSED';

export interface DisputeCase {
  id: string;
  swapId: string;
  neighborhoodId: string;
  openedById: string;
  purpose: string;
  phase: DisputePhase;
  held: boolean;
  version: number;
  openedAt: string;
  closedAt?: string | null;
  finalOutcome?: string | null;
  swap?: { borrowerId?: string; lenderId?: string } | null;
  submissions?: CaseSubmission[];
  decisions?: DisputeDecision[];
  evidence?: CaseEvidence[];
}

export interface CaseSubmission {
  id: string;
  caseId: string;
  authorId: string;
  source: string;
  purpose: string;
  visibility: string;
  redactedSummary: string | null;
  statementReference: string;
  verificationReference: string | null;
  submittedAt: string;
  recordedAt: string;
}

export interface DisputeDecision {
  id: string;
  version: number;
  phase: string;
  reason: string;
  outcome: string;
  decidedAt: string;
  notices?: Array<{
    id: string;
    partyId: string;
    deadlineAt: string;
    notifiedAt: string | null;
  }>;
}

export interface StoredObjectProjection {
  id: string;
  provider?: string;
  visibility?: string;
  mediaType: string;
  checksum?: string;
  variant?: string;
  purpose?: string;
  createdAt?: string;
  durableWrittenAt?: string;
}

export interface CaseEvidence {
  id: string;
  caseId: string;
  variant: string;
  visibility: string;
  submittedById?: string;
  purpose?: string;
  submittedAt?: string;
  storedObject: StoredObjectProjection;
}

export interface Rating {
  id: string;
  rating: number;
  comment: string | null;
  category: string | null;
  createdAt: string;
  author: { name: string; avatar: string | null };
}

export interface Reputation {
  ratingAverage: number | null;
  ratingCount: number;
  completedHelpCount: number;
  userId?: string;
  phoneVerified?: boolean;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  read: boolean;
  type: string;
  createdAt: string;
  deepLink: string | null;
}

export type InitiativeStatus =
  | 'UPCOMING'
  | 'ACTIVE'
  | 'COMPLETED'
  | 'CANCELLED';

export type ModerationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export const INITIATIVE_STATUS_LABELS: Record<InitiativeStatus, string> = {
  UPCOMING: 'قادمة',
  ACTIVE: 'جارية',
  COMPLETED: 'مكتملة',
  CANCELLED: 'ملغاة',
};

export const MODERATION_STATUS_LABELS: Record<ModerationStatus, string> = {
  PENDING: 'بانتظار المراجعة',
  APPROVED: 'معتمدة',
  REJECTED: 'مرفوضة',
};

export type InitiativeCategory =
  | 'CLEANUP'
  | 'FOOD'
  | 'MAINTENANCE'
  | 'CHARITY'
  | 'GENERAL';

export interface CommunityInitiative {
  id: string;
  title: string;
  description: string;
  category: InitiativeCategory;
  categoryLabel: string;
  date: string;
  time: string;
  status: InitiativeStatus;
  moderationStatus?: ModerationStatus;
  /** The signed-in account created it, so somebody else must review it. */
  organizedByMe?: boolean;
  version?: number;
  materialRevision?: number;
  maxParticipants: number | null;
  capacity: number | null;
  neighborhoodId: string | null;
  neighborhood: Neighborhood | null;
  participantCount: number;
  myMembership: 'JOINED' | 'NONE' | 'LEFT' | null;
  scheduledStartAt: string | null;
  scheduledEndAt: string | null;
  timeZone: string | null;
  createdAt: string;
  updatedAt: string;
  materialLockedAt: string | null;
  cancelReason: string | null;
}

export interface InitiativeVenue {
  location: string | null;
  venueVersion: number;
}

export interface CreateInitiativeInput {
  title: string;
  description: string;
  category: InitiativeCategory;
  date: string;
  time: string;
  location: string;
  timeZone: string;
  scheduledStartAt: string;
  scheduledEndAt: string;
  neighborhoodId: string;
  maxParticipants?: number;
  venuePublicationConsent: boolean;
}

export interface AdminUser {
  id: string;
  name: string;
  avatar: string | null;
  city: string | null;
  neighborhood: string | null;
  /** Legacy free-text status; only meaningful when accountStatus is null. */
  status: string;
  warnings: number;
  /** Legacy free-text role; only meaningful when role is null. */
  userType: string;
  /** ADR-0001 authority for PILOT users (null for legacy rows). */
  role?: AccountRole | null;
  accountStatus?: 'ACTIVE' | 'BLOCKED' | 'SUSPENDED' | 'ARCHIVED' | null;
}

export interface AdminTicket {
  id: string;
  type: string;
  status: string;
  createdAt?: string;
  updatedAt?: string;
  // The moderator projection deliberately omits the private message body.
  message?: string | null;
  user?: AdminUser | null;
}

export interface InvitationRecord {
  id: string;
  purpose: string;
  normalizedPhone: string;
  neighborhoodId: string;
  subjectUserId: string | null;
  createdAt: string;
  authorizedAt: string;
  expiresAt: string;
  consumedAt: string | null;
  consumedById: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
  verificationReference: string | null;
  status: string;
}

export interface IssuedSecretResponse {
  id: string;
  purpose?: string;
  normalizedPhone?: string;
  neighborhoodId?: string;
  createdAt?: string;
  expiresAt: string;
  invitationToken?: string;
  challengeToken?: string;
  setupToken?: string;
}

export interface PhoneChallengeRecord {
  id: string;
  purpose: string;
  normalizedPhone: string;
  neighborhoodId: string;
  expiresAt: string;
  maxAttempts: number;
  challengeToken: string;
}

export interface RecoveryRecord {
  id: string;
  purpose: string;
  mode: string;
  status: string;
  subjectUserId: string;
  /** Super admins only. */
  subjectName?: string;
  subjectAuthVersion: number;
  normalizedPhone: string;
  newNormalizedPhone: string | null;
  /** Super admins only: the requested number already belongs to an account. */
  newPhoneInUse?: boolean;
  neighborhoodId: string;
  createdAt: string;
  expiresAt: string;
  authorizedAt: string | null;
  verifiedAt: string | null;
  consumedAt: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
}

/** A resident the server accepts as witness for one recovery case. */
export interface RecoveryWitness {
  id: string;
  name: string;
  phone: string;
  relationshipFrom: string;
}

export interface NeighborhoodAssignment {
  id: string;
  userId: string;
  neighborhoodId: string;
  grantedAt: string;
  grantPurpose: string;
  revokedAt: string | null;
  neighborhood?: { id: string; name: string; city: string; slug: string };
}

export interface ItemAlert {
  id: string;
  query: string;
  category: string | null;
  createdAt: string;
}

export type ActiveTab = 'home' | 'search' | 'add' | 'swaps' | 'profile';
