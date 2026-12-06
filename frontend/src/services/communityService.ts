import { apiFetch } from './apiClient';
import type {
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
    visibility: 'PARTIES' | 'RESTRICTED' = 'PARTIES',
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

  appeal: (id: string, reason: string) =>
    apiFetch<unknown>(`/disputes/${encodeURIComponent(id)}/appeal`, {
      method: 'POST',
      body: JSON.stringify({
        reason,
        statementReference: 'appeal',
      }),
    }),
};
