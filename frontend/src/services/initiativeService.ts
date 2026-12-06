import { apiFetch } from './apiClient';
import type {
  CommunityInitiative,
  CreateInitiativeInput,
  InitiativeVenue,
} from '../types';

export const InitiativeService = {
  list: () => apiFetch<CommunityInitiative[]>('/initiatives'),

  get: (id: string) =>
    apiFetch<CommunityInitiative>(`/initiatives/${encodeURIComponent(id)}`),

  create: (input: CreateInitiativeInput) =>
    apiFetch<CommunityInitiative>('/initiatives', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  update: (id: string, body: Record<string, unknown>) =>
    apiFetch<CommunityInitiative>(`/initiatives/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  approve: (id: string, materialRevision: number, expectedVersion: number) =>
    apiFetch<CommunityInitiative>(
      `/initiatives/${encodeURIComponent(id)}/approve`,
      {
        method: 'POST',
        body: JSON.stringify({ materialRevision, expectedVersion }),
      },
    ),

  reject: (
    id: string,
    materialRevision: number,
    expectedVersion: number,
    reviewReference: string,
  ) =>
    apiFetch<CommunityInitiative>(
      `/initiatives/${encodeURIComponent(id)}/reject`,
      {
        method: 'POST',
        body: JSON.stringify({
          materialRevision,
          expectedVersion,
          reviewReference,
        }),
      },
    ),

  venue: (id: string) =>
    apiFetch<InitiativeVenue>(
      `/initiatives/${encodeURIComponent(id)}/venue`,
    ),

  join: (id: string) =>
    apiFetch<unknown>(`/initiatives/${encodeURIComponent(id)}/membership`, {
      method: 'PUT',
      body: JSON.stringify({}),
    }),

  leave: (id: string) =>
    apiFetch<unknown>(`/initiatives/${encodeURIComponent(id)}/membership`, {
      method: 'DELETE',
    }),

  start: (id: string) =>
    apiFetch<CommunityInitiative>(
      `/initiatives/${encodeURIComponent(id)}/start`,
      { method: 'POST', body: JSON.stringify({}) },
    ),

  complete: (id: string) =>
    apiFetch<CommunityInitiative>(
      `/initiatives/${encodeURIComponent(id)}/complete`,
      { method: 'POST', body: JSON.stringify({}) },
    ),

  cancel: (id: string, reason: string) =>
    apiFetch<CommunityInitiative>(
      `/initiatives/${encodeURIComponent(id)}/cancel`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      },
    ),
};
