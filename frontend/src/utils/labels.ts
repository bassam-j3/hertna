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
  LOAN: 'استعارة',
  DONATION: 'تبرع',
  SERVICE: 'خدمة',
};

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
