import axios, { AxiosError } from 'axios';

/**
 * Base URL for the backend API. Vite injects it for the browser harness; the
 * relative fallback only makes local development friendlier.
 */
export const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    'X-Client-Class': 'web',
  },
});

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie
    .split('; ')
    .find((entry) => entry.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

const UNSAFE_METHODS = new Set(['post', 'put', 'patch', 'delete']);

apiClient.interceptors.request.use(
  (config) => {
    const method = (config.method || 'get').toLowerCase();
    if (UNSAFE_METHODS.has(method) && config.headers) {
      const csrf = readCookie('csrf_token');
      if (csrf) config.headers['X-CSRF-Token'] = csrf;
    }
    return config;
  },
  (error) => Promise.reject(error),
);

const NO_REFRESH_ROUTES = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/csrf',
  '/auth/recovery/request',
  '/auth/credentials/setup',
  '/auth/phone-change/complete',
];

let refreshFlight: Promise<unknown> | null = null;

function refreshSession(): Promise<unknown> {
  if (!refreshFlight) {
    refreshFlight = apiClient
      .post('/auth/refresh', {})
      .finally(() => {
        refreshFlight = null;
      });
  }
  return refreshFlight;
}

function shouldAttemptRefresh(url: string): boolean {
  return !NO_REFRESH_ROUTES.some((route) => url.includes(route));
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as
      | (typeof error.config & { _retried?: boolean })
      | undefined;
    const status = error.response?.status;
    const url = original?.url ?? '';

    if (
      status === 401 &&
      original &&
      !original._retried &&
      shouldAttemptRefresh(url)
    ) {
      original._retried = true;
      try {
        await refreshSession();
        return apiClient(original);
      } catch {
        // The session is genuinely unavailable; fall through to the reset.
      }
    }

    if (status === 401) {
      window.dispatchEvent(new Event('auth-unauthorized'));
    }
    return Promise.reject(error);
  },
);

export interface SafeApiError {
  status: number | null;
  code: string | null;
  /** Optional safe reason the API may send next to `code`. */
  detail: string | null;
  message: string;
}

const FRIENDLY_CODES: Record<string, string> = {
  AUTH_INVALID_CREDENTIALS: 'بيانات الدخول غير صحيحة.',
  AUTH_SESSION_UNAVAILABLE:
    'تعذر بدء الجلسة أو استمرارها. تحقق من بيانات الدخول أو تواصل مع لجنة الحي.',
  AUTH_ACCOUNT_UNAVAILABLE: 'الحساب غير متاح للدخول حالياً.',
  AUTH_REGISTRATION_UNAVAILABLE: 'تعذر إكمال التفعيل. تحقق من الدعوة والرمز.',
  ADMIN_FORBIDDEN: 'هذه العملية تتطلب صلاحية إدارية أعلى.',
  ADMIN_TARGET_FORBIDDEN: 'لا يمكن تنفيذ هذه العملية على الهدف المحدد.',
  ADMIN_RESOURCE_UNAVAILABLE: 'المورد الإداري غير متاح.',
  PROFILE_PHONE_CHANGE_UNAVAILABLE:
    'تغيير الهاتف يحتاج مساراً موثقاً ولا يتم من تعديل الملف.',
  POST_RESOURCE_UNAVAILABLE: 'الطلب غير متاح أو تغيّرت حالته.',
  POST_FILTER_UNAVAILABLE: 'معايير البحث غير صالحة.',
  POST_ANONYMOUS_UNAVAILABLE:
    'الطلب المجهول يقبل العنوان والتفاصيل والفئة والحي فقط، دون صورة أو موقع.',
  UPLOAD_TOO_LARGE: 'حجم الصورة أكبر من 5 ميغابايت. اختر صورة أصغر.',
  SWAP_RESOURCE_UNAVAILABLE: 'التبادل غير متاح أو تغيّرت حالته. أعد التحميل.',
  RATING_RESOURCE_UNAVAILABLE:
    'التقييم متاح فقط لطرفي تبادل مكتمل وموثّق ولم يُقيّم بعد.',
  NOTIFICATION_RESOURCE_UNAVAILABLE: 'الإشعار غير متاح.',
  DISPUTE_RESOURCE_UNAVAILABLE: 'ملف القضية غير متاح أو تغيّرت حالته.',
  INITIATIVE_RESOURCE_UNAVAILABLE: 'المبادرة غير متاحة أو تغيّرت حالتها.',
  INITIATIVE_CURATION_UNAVAILABLE: 'لا تملك صلاحية إدارة هذه المبادرة.',
  INITIATIVE_MATERIAL_LOCKED:
    'المادة الأساسية مقفلة بعد أول انضمام؛ يلزم إلغاء المبادرة وإنشاء غيرها.',
  INITIATIVE_VERSION_CONFLICT: 'تغيّرت المبادرة. أعد التحميل قبل المحاولة.',
  INITIATIVE_CANCEL_REASON_REQUIRED: 'سبب الإلغاء مطلوب.',
};

/**
 * Arabic text for the optional `detail` reason next to `code` in an API error.
 * It names the exact field or conflict, so it wins over the generic code text;
 * an unknown or missing detail falls back to that text.
 */
/** The creator's own initiative needs somebody else's decision. */
export const INITIATIVE_SELF_REVIEW_MESSAGE =
  'لا يمكنك الموافقة على مبادرة قمت بإنشائها بنفسك؛ يجب أن يوافق عليها عضو لجنة آخر أو مدير النظام';

/** An open dispute freezes the exchange until the committee decides. */
export const SWAP_FROZEN_MESSAGE =
  'التبادل مجمّد مؤقتاً لوجود نزاع مفتوح بانتظار قرار اللجنة';

/** The committee has not verified this self-registered account yet. */
export const PENDING_VERIFICATION_MESSAGE =
  'حسابك بانتظار توثيق لجنة الحي. ستُفتح لك صلاحية النشر والمساعدة بعد الموافقة.';

const DETAIL_MESSAGES: Record<string, string> = {
  ACCOUNT_PENDING_VERIFICATION: PENDING_VERIFICATION_MESSAGE,
  NAME_INVALID: 'أدخل اسمك الكامل (حرفان على الأقل).',
  PHONE_INVALID: 'رقم الهاتف غير صالح. مثال: 09xxxxxxxx',
  PASSWORD_INVALID: 'كلمة المرور قصيرة أو أطول من المسموح.',
  PHONE_ALREADY_REGISTERED:
    'هذا الرقم مسجّل من قبل. سجّل الدخول، أو استخدم استرداد الحساب.',
  INVITATION_PENDING:
    'لهذا الرقم دعوة قائمة. اطلب رمز الإعداد من لجنة الحي وفعّل حسابك به.',
  REGISTRATION_ALREADY_DECIDED: 'سبق أن بُتّ في هذا الطلب. حُدّثت القائمة.',
  TITLE_REQUIRED: 'اكتب عنوان الطلب.',
  CATEGORY_REQUIRED: 'اختر فئة الطلب.',
  DESCRIPTION_INVALID: 'تفاصيل الطلب غير صالحة. راجع النص وأعد المحاولة.',
  NEIGHBORHOOD_INVALID: 'الحي المختار غير متاح. اختر حياً من القائمة.',
  ASSISTANCE_TYPE_INVALID: 'اختر نوع المساعدة المطلوبة.',
  ASSISTANCE_TYPE_LOCKED:
    'لا يمكن تغيير نوع المساعدة وهناك عروض بانتظار ردك.',
  ASSISTANCE_TYPE_MISMATCH:
    'صاحب الطلب هو من يحدد نوع المساعدة. أعد تحميل الصفحة ثم أرسل الشروط.',
  ANONYMOUS_MEDIA_NOT_ALLOWED:
    'لا يمكن إرفاق صورة أو وسوم أو موقع بطلب مجهول، لأنها قد تكشف هويتك.',
  PHOTO_TYPE_UNSUPPORTED: 'نوع الصورة غير مدعوم. استخدم JPG أو PNG أو WEBP.',
  PHOTO_TOO_LARGE: 'حجم الصورة أكبر من 5 ميغابايت. اختر صورة أصغر.',
  APPLICATION_ALREADY_ACTIVE:
    'لديك عرض مساعدة قائم على هذا الطلب. تجده في «تبادلاتي».',
  REQUEST_NOT_OPEN: 'لم يعد هذا الطلب مفتوحاً لاستقبال عروض المساعدة.',
  NEW_PHONE_IN_USE:
    'رقم الهاتف الجديد مرتبط بحساب آخر، فلا يمكن اعتماد الطلب بهذا الرقم.',
  INITIATIVE_SELF_REVIEW: INITIATIVE_SELF_REVIEW_MESSAGE,
  CASE_OPEN: SWAP_FROZEN_MESSAGE,
  WITNESS_NOT_ELIGIBLE:
    'هذا الشاهد غير مؤهل. اختر ساكناً نشطاً من الحي نفسه انضم قبل تقديم الطلب.',
  RELATIONSHIP_DATE_INVALID:
    'تاريخ العلاقة السابقة غير مقبول. اختر تاريخاً ضمن المدة المبيّنة أسفل الحقل.',
  VERSION_CHANGED:
    'تغيّرت البيانات على الخادم. أعد تحميل الحالة قبل المحاولة مجدداً.',
};

export function detailMessage(detail: string | null): string | null {
  return (detail && DETAIL_MESSAGES[detail]) || null;
}

export function toSafeApiError(error: unknown): SafeApiError {
  if (axios.isAxiosError(error)) {
    const body = error.response?.data as
      | { message?: unknown; error?: unknown; detail?: unknown }
      | undefined;
    const raw =
      typeof body?.message === 'string'
        ? body.message
        : Array.isArray(body?.message) && typeof body.message[0] === 'string'
          ? body.message[0]
          : typeof body?.error === 'string'
            ? body.error
            : null;
    const detail = typeof body?.detail === 'string' ? body.detail : null;
    return {
      status: error.response?.status ?? null,
      code: raw,
      detail,
      message:
        detailMessage(detail) ||
        (raw && FRIENDLY_CODES[raw]) ||
        (error.response
          ? 'تعذر إكمال العملية. حاول مرة أخرى.'
          : 'تعذر الاتصال بالخادم. تحقق من الشبكة.'),
    };
  }
  return {
    status: null,
    code: null,
    detail: null,
    message: 'تعذر إكمال العملية. حاول مرة أخرى.',
  };
}

export function errorMessage(error: unknown): string {
  return toSafeApiError(error).message;
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  let data: unknown;
  if (options.body) {
    try {
      data =
        typeof options.body === 'string'
          ? JSON.parse(options.body as string)
          : options.body;
    } catch {
      data = options.body;
    }
  }
  const response = await apiClient({
    url,
    method: options.method || 'GET',
    data,
    headers: options.headers as Record<string, string>,
  });
  return response.data as T;
}

export default apiClient;
