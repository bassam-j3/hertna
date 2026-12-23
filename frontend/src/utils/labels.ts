import type { AssistanceKind } from '../types';

const STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'نشط',
  CONSUMED: 'مستهلك',
  REVOKED: 'ملغى',
  EXPIRED: 'منتهي',
  OPEN: 'مفتوح',
  VERIFIED: 'موثّق',
  AUTHORIZED: 'معتمد',
  RESOLVED: 'محلولة',
  PENDING: 'قيد الانتظار',
  FAILED: 'فاشل',
  active: 'نشط',
  blocked: 'محظور',
  resolved: 'محلولة',
  pending: 'قيد الانتظار',
  open: 'مفتوح',
};

const PURPOSE_LABELS: Record<string, string> = {
  ADMISSION: 'قبول دعوة',
  RECOVERY: 'استرداد حساب',
  PHONE_CHANGE: 'تغيير هاتف',
  PHONE_CHANGE_NEW: 'تغيير هاتف — تحقق جديد',
  PHONE_CHANGE_EXISTING: 'تغيير هاتف — تحقق قديم',
  ADJUDICATION: 'نزاع / تحكيم',
  SUPPORT: 'دعم',
  support: 'دعم',
};

const VISIBILITY_LABELS: Record<string, string> = {
  PARTIES: 'للأطراف',
  RESTRICTED: 'مقيّد للمراجعة',
  PUBLIC: 'عام',
};

const ASSISTANCE_LABELS: Record<string, string> = {
  LOAN: 'إعارة',
  DONATION: 'تبرع',
  SERVICE: 'خدمة',
};

/** In the order the request form offers them. */
export const ASSISTANCE_TYPES: AssistanceKind[] = ['DONATION', 'LOAN', 'SERVICE'];

export const ASSISTANCE_ICONS: Record<AssistanceKind, string> = {
  DONATION: 'redeem',
  LOAN: 'sync_alt',
  SERVICE: 'handshake',
};

const ACCOUNT_STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'نشط',
  BLOCKED: 'محظور',
  SUSPENDED: 'موقوف مؤقتاً',
  ARCHIVED: 'مؤرشف',
};

export function accountStatusLabel(value: string | null | undefined): string {
  if (!value) return 'غير متاح';
  return ACCOUNT_STATUS_LABELS[value] ?? ACCOUNT_STATUS_LABELS[value.toUpperCase()] ?? value;
}

export function statusLabel(value: string | null | undefined): string {
  if (!value) return 'غير متاح';
  return STATUS_LABELS[value] ?? STATUS_LABELS[value.toUpperCase()] ?? value;
}

export function purposeLabel(value: string | null | undefined): string {
  if (!value) return 'غير متاح';
  return PURPOSE_LABELS[value] ?? PURPOSE_LABELS[value.toUpperCase()] ?? value;
}

export function visibilityLabel(value: string | null | undefined): string {
  if (!value) return 'غير متاح';
  return VISIBILITY_LABELS[value] ?? VISIBILITY_LABELS[value.toUpperCase()] ?? value;
}

export function assistanceLabel(value: string | null | undefined): string {
  if (!value) return 'غير محدد';
  return (
    ASSISTANCE_LABELS[value] ?? ASSISTANCE_LABELS[value.toUpperCase()] ?? value
  );
}

const CLIENT_CLASS_LABELS: Record<string, string> = {
  WEB: 'متصفح',
  MOBILE: 'جوال',
};

const TRANSPORT_LABELS: Record<string, string> = {
  WEB_COOKIE: 'جلسة متصفح',
  MOBILE_BEARER: 'جلسة جوال',
};

export function clientClassLabel(value: string | null | undefined): string {
  if (!value) return 'غير متاح';
  return (
    CLIENT_CLASS_LABELS[value] ?? CLIENT_CLASS_LABELS[value.toUpperCase()] ?? value
  );
}

export function transportLabel(value: string | null | undefined): string {
  if (!value) return 'غير متاح';
  return (
    TRANSPORT_LABELS[value] ?? TRANSPORT_LABELS[value.toUpperCase()] ?? value
  );
}

// Dispute presentation. Wire values stay internal; unknown values fall back to
// a neutral Arabic label instead of leaking raw enum text into the UI.
const DISPUTE_PHASE_LABELS: Record<string, string> = {
  OPEN: 'مفتوحة',
  UNDER_REVIEW: 'قيد المراجعة',
  DECISION_PROVISIONAL: 'قرار مؤقت',
  APPEAL_REVIEW: 'مراجعة استئناف',
  CLOSED: 'مغلقة',
};

const DISPUTE_OUTCOME_LABELS: Record<string, string> = {
  RESUME: 'استئناف التبادل',
  SETTLEMENT: 'تسوية بين الطرفين',
  ESCALATE: 'إحالة لمراجعة أعلى',
  CLOSE_UNFULFILLED: 'إغلاق دون إتمام',
};

const CASE_VISIBILITY_LABELS: Record<string, string> = {
  SHARED: 'مشترك مع الأطراف',
  REDACTED: 'منقّح للأطراف',
  RESTRICTED: 'مقيّد للمراجعة المخولة',
  PARTIES: 'مشترك مع الأطراف',
};

const CASE_PURPOSE_LABELS: Record<string, string> = {
  ADJUDICATION: 'تحكيم',
  SUPERVISED_STATEMENT: 'إفادة بإشراف',
  EVIDENCE_REVIEW: 'مراجعة أدلة',
  APPEAL_REVIEW: 'مراجعة استئناف',
  RETURN_HANDLING: 'متابعة الإعادة',
};

const EVIDENCE_VARIANT_LABELS: Record<string, string> = {
  ORIGINAL: 'النسخة الأصلية',
  REDACTED: 'نسخة منقّحة',
  DERIVED: 'نسخة مشتقة',
};

const MEDIA_TYPE_LABELS: Record<string, string> = {
  'image/jpeg': 'صورة JPEG',
  'image/png': 'صورة PNG',
  'image/webp': 'صورة WebP',
};

function lookup(
  table: Record<string, string>,
  value: string | null | undefined,
  fallback: string,
): string {
  if (!value) return 'غير متاح';
  return table[value] ?? table[value.toUpperCase()] ?? fallback;
}

export function disputePhaseLabel(value: string | null | undefined): string {
  return lookup(DISPUTE_PHASE_LABELS, value, 'حالة غير معروفة');
}

export function disputeOutcomeLabel(value: string | null | undefined): string {
  return lookup(DISPUTE_OUTCOME_LABELS, value, 'نتيجة غير معروفة');
}

export function caseVisibilityLabel(value: string | null | undefined): string {
  return lookup(CASE_VISIBILITY_LABELS, value, 'ظهور غير معروف');
}

export function casePurposeLabel(value: string | null | undefined): string {
  return lookup(CASE_PURPOSE_LABELS, value, 'غرض غير معروف');
}

export function evidenceVariantLabel(value: string | null | undefined): string {
  return lookup(EVIDENCE_VARIANT_LABELS, value, 'نسخة غير معروفة');
}

export function mediaTypeLabel(value: string | null | undefined): string {
  if (!value) return 'ملف';
  return MEDIA_TYPE_LABELS[value.toLowerCase()] ?? 'ملف';
}
