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
  POST_ANONYMOUS_UNAVAILABLE: 'الطلب المجهول يقبل فقط الحقول المهيكلة المسموحة.',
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

export function toSafeApiError(error: unknown): SafeApiError {
  if (axios.isAxiosError(error)) {
    const body = error.response?.data as
      | { message?: unknown; error?: unknown }
      | undefined;
    const raw =
      typeof body?.message === 'string'
        ? body.message
        : Array.isArray(body?.message) && typeof body.message[0] === 'string'
          ? body.message[0]
          : typeof body?.error === 'string'
            ? body.error
            : null;
    return {
      status: error.response?.status ?? null,
      code: raw,
      message:
        (raw && FRIENDLY_CODES[raw]) ||
        (error.response
          ? 'تعذر إكمال العملية. حاول مرة أخرى.'
          : 'تعذر الاتصال بالخادم. تحقق من الشبكة.'),
    };
  }
  return {
    status: null,
    code: null,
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
