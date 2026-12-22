import apiClient, { apiFetch } from './apiClient';
import type {
  CaseEvidence,
  DisputeCase,
  NotificationItem,
  Rating,
  Reputation,
} from '../types';

export const NotificationService = {
  list: () => apiFetch<NotificationItem[]>('/notifications'),

  markRead: (id: string) =>
    apiFetch<unknown>(`/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    }),

  markAllRead: () =>
    apiFetch<unknown>('/notifications/read-all', {
      method: 'PATCH',
      body: JSON.stringify({}),
    }),

  removeAll: () =>
    apiFetch<unknown>('/notifications/all', { method: 'DELETE' }),

  remove: (id: string) =>
    apiFetch<unknown>(`/notifications/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
};

export const RatingService = {
  create: (swapId: string, rating: number, comment?: string) =>
    apiFetch<Rating>('/ratings', {
      method: 'POST',
      body: JSON.stringify({
        swapId,
        rating,
        ...(comment?.trim() ? { comment: comment.trim() } : {}),
      }),
    }),

  reputation: (userId: string) =>
    apiFetch<Reputation>(
      `/ratings/users/${encodeURIComponent(userId)}/reputation`,
    ),
};

export const TicketService = {
  create: (type: string, message: string) =>
    apiFetch<unknown>('/tickets', {
      method: 'POST',
      body: JSON.stringify({ type, message }),
    }),
};

export const DisputeService = {
  get: (id: string) =>
    apiFetch<DisputeCase>(`/disputes/${encodeURIComponent(id)}`),

  submit: (
    id: string,
    redactedSummary: string,
    visibility: 'SHARED' | 'RESTRICTED' = 'SHARED',
    statementReference = 'party-statement',
  ) =>
    apiFetch<unknown>(`/disputes/${encodeURIComponent(id)}/submissions`, {
      method: 'POST',
      body: JSON.stringify({
        redactedSummary,
        visibility,
        statementReference,
      }),
    }),

  /**
   * Upload a private case-evidence object (mirrors the mobile client): the
   * file is stored PRIVATE with purpose CASE_EVIDENCE and only its id returns.
   */
  uploadEvidenceFile: async (file: File): Promise<string> => {
    const form = new FormData();
    form.append('visibility', 'PRIVATE');
    form.append('purpose', 'CASE_EVIDENCE');
    form.append('file', file, file.name);
    // The instance default is JSON; axios would serialize FormData to JSON
    // under that header. A multipart type lets the browser add the boundary.
    const response = await apiClient.post<{ storedObjectId?: unknown }>(
      '/uploads',
      form,
      { headers: { 'Content-Type': 'multipart/form-data' } },
    );
    const storedObjectId = response.data?.storedObjectId;
    if (typeof storedObjectId !== 'string' || !storedObjectId) {
      throw new Error('EVIDENCE_UPLOAD_EMPTY');
    }
    return storedObjectId;
  },

  linkEvidence: (id: string, storedObjectId: string) =>
    apiFetch<CaseEvidence>(`/disputes/${encodeURIComponent(id)}/evidence`, {
      method: 'POST',
      body: JSON.stringify({
        storedObjectId,
        variant: 'ORIGINAL',
        visibility: 'REDACTED',
        purpose: 'EVIDENCE_REVIEW',
        readPurpose: 'EVIDENCE_REVIEW',
      }),
    }),

  /**
   * Evidence bytes are served no-store through the API only. They are read
   * into memory and shown through a short-lived blob URL; never cached.
   */
  readEvidence: async (
    id: string,
    evidenceId: string,
  ): Promise<{ blob: Blob; mediaType: string }> => {
    const response = await apiClient.get<Blob>(
      `/disputes/${encodeURIComponent(id)}/evidence/${encodeURIComponent(evidenceId)}`,
      { responseType: 'blob' },
    );
    const header = response.headers['content-type'];
    const mediaType =
      typeof header === 'string' && header
        ? header.split(';')[0].trim()
        : response.data.type || 'application/octet-stream';
    return { blob: response.data, mediaType };
  },

  appeal: (id: string, reason: string) =>
    apiFetch<unknown>(`/disputes/${encodeURIComponent(id)}/appeal`, {
      method: 'POST',
      body: JSON.stringify({
        reason,
        statementReference: 'appeal',
      }),
    }),
};
