import apiClient, { apiFetch } from './apiClient';
import type {
  AuthSession,
  IssuedSecretResponse,
  Neighborhood,
  OwnerProfile,
} from '../types';

export interface LoginDto {
  phone: string;
  password: string;
}

export interface LoginResponse {
  user: OwnerProfile;
  sessionId: string;
}

export interface ActivateAdmissionDto {
  phone: string;
  password: string;
  token: string;
}

export interface SignupDto {
  name: string;
  phone: string;
  neighborhoodId: string;
  password: string;
}

export interface RequestRecoveryDto {
  phone: string;
  mode: 'REGISTERED_PHONE' | 'LOST_PHONE' | 'PHONE_CHANGE';
  newPhone?: string;
}

/**
 * W03 cookie auth adapter.
 *
 * Credentials are never returned to app state, never written to
 * localStorage/sessionStorage, and never put in an Authorization header.
 * The only readable cookie is the CSRF token required by the server guard.
 */
export const AuthService = {
  issueCsrf: () => apiFetch<{ csrfToken: string }>('/auth/csrf'),

  login: (dto: LoginDto) =>
    apiFetch<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(dto),
    }),

  activateAdmission: (dto: ActivateAdmissionDto) =>
    apiFetch<LoginResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(dto),
    }),

  signup: (dto: SignupDto) =>
    apiFetch<LoginResponse>('/auth/signup', {
      method: 'POST',
      body: JSON.stringify(dto),
    }),

  /** Readable signed out: names only, no centroids. */
  signupNeighborhoods: async (): Promise<Neighborhood[]> => {
    const rows = await apiFetch<
      Array<Pick<Neighborhood, 'id' | 'city' | 'name' | 'slug'>>
    >('/auth/signup/neighborhoods');
    return rows.map((row) => ({ ...row, centroidLat: null, centroidLng: null }));
  },

  me: () => apiFetch<OwnerProfile>('/auth/me'),

  updateProfile: (input: {
    name?: string;
    city?: string;
    neighborhood?: string;
    bio?: string;
    avatar?: string;
  }) =>
    apiFetch<unknown>('/users/me', {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),

  sessions: () => apiFetch<AuthSession[]>('/auth/sessions'),

  logout: async () => {
    try {
      await apiClient.post('/auth/logout', {});
    } catch {
      // Local state is cleared regardless; the server clears cookies when it
      // is reachable. We do not queue a protected mutation offline.
    }
    return { loggedOut: true };
  },

  logoutAll: () => apiFetch<{ loggedOut: boolean }>('/auth/logout-all', {
    method: 'POST',
    body: JSON.stringify({}),
  }),

  requestRecovery: (dto: RequestRecoveryDto) =>
    apiFetch<{ requested: true }>('/auth/recovery/request', {
      method: 'POST',
      body: JSON.stringify(dto),
    }),

  setupCredentials: (setupToken: string, password: string) =>
    apiFetch<unknown>('/auth/credentials/setup', {
      method: 'POST',
      body: JSON.stringify({ setupToken, password }),
    }),

  completePhoneChange: (setupToken: string, password: string) =>
    apiFetch<unknown>('/auth/phone-change/complete', {
      method: 'POST',
      body: JSON.stringify({ setupToken, password }),
    }),

  issueInvitation: (phone: string, neighborhoodId: string) =>
    apiFetch<IssuedSecretResponse>('/admin/invitations', {
      method: 'POST',
      body: JSON.stringify({ phone, neighborhoodId, purpose: 'ADMISSION' }),
    }),

  invitations: () => apiFetch<unknown[]>('/admin/invitations'),

  issueInvitationSetup: (invitationId: string) =>
    apiFetch<IssuedSecretResponse>(
      `/admin/invitations/${invitationId}/setup`,
      { method: 'POST', body: JSON.stringify({}) },
    ),

  issueChallenge: (body: Record<string, unknown>) =>
    apiFetch<{
      id: string;
      purpose: string;
      normalizedPhone: string;
      neighborhoodId: string;
      expiresAt: string;
      maxAttempts: number;
      challengeToken: string;
    }>('/admin/phone-challenges', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  verifyChallenge: (id: string, code: string, verificationReference: string) =>
    apiFetch<unknown>(`/admin/phone-challenges/${id}/verify`, {
      method: 'POST',
      body: JSON.stringify({ code, verificationReference }),
    }),

  recoveries: () => apiFetch<unknown[]>('/admin/recoveries'),

  authorizeRecovery: (id: string, body: Record<string, unknown>) =>
    apiFetch<unknown>(`/admin/recoveries/${id}/authorize`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  phoneChanges: () => apiFetch<unknown[]>('/admin/phone-changes'),

  authorizePhoneChange: (id: string, body: Record<string, unknown>) =>
    apiFetch<unknown>(`/admin/phone-changes/${id}/authorize`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
};

export type { OwnerProfile } from '../types';
