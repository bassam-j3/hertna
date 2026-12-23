// Safe, closed vocabulary that tells the client WHICH input or state was
// refused. It is sent next to the generic `code`, never contains caller input
// or record data, and anything outside this list is dropped by the filter.
export const ERROR_DETAILS = [
  'TITLE_REQUIRED',
  'CATEGORY_REQUIRED',
  'DESCRIPTION_INVALID',
  'NEIGHBORHOOD_INVALID',
  'ANONYMOUS_MEDIA_NOT_ALLOWED',
  'ASSISTANCE_TYPE_INVALID',
  'ASSISTANCE_TYPE_LOCKED',
  'ASSISTANCE_TYPE_MISMATCH',
  'PHOTO_TYPE_UNSUPPORTED',
  'PHOTO_TOO_LARGE',
  'APPLICATION_ALREADY_ACTIVE',
  'REQUEST_NOT_OPEN',
  'VERSION_CHANGED',
  'NEW_PHONE_INVALID',
  'NEW_PHONE_IN_USE',
  'STAFF_ACCOUNT_RECOVERY',
  'INITIATIVE_FULL',
  'INITIATIVE_CLOSED',
  'INITIATIVE_SELF_REVIEW',
  'CASE_OPEN',
  'ACCOUNT_PENDING_VERIFICATION',
  'NAME_INVALID',
  'PHONE_INVALID',
  'PHONE_ALREADY_REGISTERED',
  'INVITATION_PENDING',
  'PASSWORD_INVALID',
  'REGISTRATION_ALREADY_DECIDED',
  'WITNESS_NOT_ELIGIBLE',
  'RELATIONSHIP_DATE_INVALID',
] as const;

export type ErrorDetail = (typeof ERROR_DETAILS)[number];

const KNOWN = new Set<string>(ERROR_DETAILS);

// ValidationPipe messages start with the DTO property name.
const DETAIL_BY_FIELD = new Map<string, ErrorDetail>([
  ['title', 'TITLE_REQUIRED'],
  ['category', 'CATEGORY_REQUIRED'],
  ['description', 'DESCRIPTION_INVALID'],
  ['neighborhoodId', 'NEIGHBORHOOD_INVALID'],
  ['assistanceType', 'ASSISTANCE_TYPE_INVALID'],
]);

/** Exception body carrying a safe code plus a safe detail. */
export function withDetail(message: string, detail: ErrorDetail) {
  return { message, detail };
}

export function safeErrorDetail(response: unknown): ErrorDetail | undefined {
  if (!response || typeof response !== 'object') return undefined;
  const { detail, message } = response as {
    detail?: unknown;
    message?: unknown;
  };
  if (typeof detail === 'string' && KNOWN.has(detail)) {
    return detail as ErrorDetail;
  }
  if (Array.isArray(message)) {
    for (const entry of message) {
      const field = typeof entry === 'string' ? entry.split(' ')[0] : '';
      const mapped = DETAIL_BY_FIELD.get(field);
      if (mapped) return mapped;
    }
  }
  return undefined;
}
