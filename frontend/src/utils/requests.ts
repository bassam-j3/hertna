import type { RequestPost } from '../types';

/**
 * Request categories. The API stores `category` as free text and matches it
 * exactly, while live rows mix codes (`FOOD`), this client's older labels
 * (`طبية`) and the mobile labels (`طبي`). Filtering therefore happens here,
 * after folding every known spelling into one option, as the mobile app does.
 */
export const CATEGORIES = [
  { code: 'FOOD', label: 'طعام', icon: 'restaurant', aliases: ['غذاء', 'مواد غذائية'] },
  { code: 'CLOTHING', label: 'ملابس', icon: 'checkroom', aliases: ['clothes', 'ألبسة'] },
  {
    code: 'HOUSEHOLD',
    label: 'مستلزمات منزلية',
    icon: 'home_work',
    aliases: ['أدوات منزلية', 'منزلية'],
  },
  { code: 'FURNITURE', label: 'أثاث', icon: 'chair', aliases: ['اثاث'] },
  {
    code: 'TOOLS',
    label: 'أدوات',
    icon: 'handyman',
    aliases: ['tool', 'ادوات', 'عدد', 'إعارة أداة'],
  },
  {
    code: 'MAINTENANCE',
    label: 'صيانة',
    icon: 'build',
    aliases: ['repair', 'إصلاح', 'اصلاح'],
  },
  { code: 'TRANSPORT', label: 'نقل', icon: 'local_shipping', aliases: ['delivery', 'توصيل'] },
  {
    code: 'MEDICAL',
    label: 'طبي',
    icon: 'medical_services',
    aliases: ['طبية', 'صحي', 'صحة', 'أدوية'],
  },
  { code: 'OTHER', label: 'أخرى', icon: 'category', aliases: ['اخرى', 'متفرقات'] },
] as const;

export type CategoryCode = (typeof CATEGORIES)[number]['code'];

/** Offered when creating a request; same list as the mobile form. */
export const REQUEST_CATEGORIES = CATEGORIES.filter(
  (row) => row.code !== 'MAINTENANCE',
);

function findCategory(raw: string | null | undefined) {
  const value = raw?.trim().toLowerCase() ?? '';
  if (!value) return undefined;
  return CATEGORIES.find(
    (row) =>
      row.code.toLowerCase() === value ||
      row.label === value ||
      (row.aliases as readonly string[]).includes(value),
  );
}

function postCategory(post: RequestPost) {
  return findCategory(post.anonymousCategoryCode ?? post.category);
}

export function categoryCodeOf(post: RequestPost): CategoryCode | null {
  return postCategory(post)?.code ?? null;
}

export function postCategoryLabel(post: RequestPost): string {
  return postCategory(post)?.label ?? (post.category?.trim() || 'غير مصنف');
}

export function postCategoryIcon(post: RequestPost): string {
  return postCategory(post)?.icon ?? 'category';
}

const NEED_LABELS: Record<string, string> = {
  ITEM: 'عنصر / مادة',
  SERVICE: 'خدمة',
  DELIVERY: 'توصيل',
  REPAIR: 'إصلاح',
};

/** Older structured anonymous requests may have no text of their own. */
export function postTitle(post: RequestPost): string {
  if (post.title?.trim()) return post.title;
  if (!post.isAnonymous) return 'طلب بلا عنوان';
  const parts = [
    postCategory(post)?.label,
    post.anonymousNeedCode ? NEED_LABELS[post.anonymousNeedCode] : undefined,
    post.anonymousQuantity != null ? `الكمية: ${post.anonymousQuantity}` : undefined,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' • ') : 'طلب مساعدة مجهول';
}

export interface AvailabilityView {
  label: string;
  icon: string;
  tone: 'primary' | 'gold' | 'neutral';
}

/** Lifecycle pill; null when the API did not send a state. */
export function availabilityOf(post: RequestPost): AvailabilityView | null {
  switch (post.availability) {
    case undefined:
    case null:
    case '':
      return null;
    case 'OPEN':
      return { label: 'مفتوح', icon: 'lock_open', tone: 'primary' };
    case 'MATCHED':
      return { label: 'تمت المطابقة', icon: 'handshake', tone: 'gold' };
    case 'CLOSED_UNFULFILLED':
      return { label: 'مغلق', icon: 'lock', tone: 'neutral' };
    case 'FULFILLED':
      return { label: 'مكتمل', icon: 'check_circle', tone: 'primary' };
    default:
      return { label: 'حالة غير معروفة', icon: 'help', tone: 'neutral' };
  }
}

/** True only when the server says the request stopped taking offers. */
export function isKnownNotOpen(post: RequestPost): boolean {
  return (
    post.availability === 'MATCHED' ||
    post.availability === 'CLOSED_UNFULFILLED' ||
    post.availability === 'FULFILLED'
  );
}

export function relativeTime(value: string): string {
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return '—';
  const minutes = Math.floor((Date.now() - time) / 60_000);
  if (minutes < 1) return 'الآن';
  if (minutes < 60) return `منذ ${minutes} دقيقة`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `منذ ${hours} ساعة`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `منذ ${days} يوم`;
  return new Date(value).toLocaleDateString('ar-SY');
}
