import apiClient from './apiClient';

export interface UserProfile {
  id?: string;
  name: string;
  phone: string;
  city: string;
  neighborhood: string;
  userType?: string;
  avatar?: string;
  isLoggedIn?: boolean;
}

export interface LoginDto {
  phone: string;
  password: string;
}

export interface RegisterDto {
  name: string;
  phone: string;
  password: string;
  city?: string;
  neighborhood?: string;
  userType?: string;
  lat?: number;
  lng?: number;
  avatar?: string;
}

export interface AuthResponse {
  user: UserProfile;
  sessionId?: string;
}

/**
 * محوّل المصادقة للويب (W03 — الحد الأدنى).
 *
 * لا تُخزَّن الشفرات في الـ localStorage إطلاقاً: الاعتمادات الصادرة من
 * الخادم كوكيز HttpOnly Secure، وتجديد الحامل يتمّ على الخادم من كوكي
 * سلالة التحديث. كل الطلب غير الآمن يرفع رأس X-CSRF-Token من كوكي
 * csrf_token المقروء (مقارنة خادمية ثابتة-Zaman ضد الأصل الحرفي).
 */
export const AuthService = {
  register: async (data: RegisterDto): Promise<AuthResponse> => {
    const res = await apiClient.post<AuthResponse>('/auth/register', data);
    return res.data;
  },

  login: async (data: LoginDto): Promise<AuthResponse> => {
    const res = await apiClient.post<AuthResponse>('/auth/login', data);
    return res.data;
  },

  /** رمز ما قبل المصادقة: كوكي csrf_token مقروء قبل أول طلب غير آمن. */
  fetchCsrf: async (): Promise<{ csrfToken: string }> => {
    const res = await apiClient.get<{ csrfToken: string }>('/auth/csrf');
    return res.data;
  },

  refresh: async (): Promise<AuthResponse> => {
    const res = await apiClient.post<AuthResponse>('/auth/refresh', {});
    return res.data;
  },

  logout: async (): Promise<void> => {
    await apiClient.post('/auth/logout', {});
  },

  logoutAllDevices: async (): Promise<number> => {
    const res = await apiClient.post<{ revokedFamilies: number }>(
      '/auth/logout-all',
      {},
    );
    return res.data.revokedFamilies;
  },

  getProfile: async (): Promise<UserProfile> => {
    const res = await apiClient.get<UserProfile>('/auth/me');
    return res.data;
  },
};
