import { apiFetch } from './apiClient';
import type {
  AssistanceKind,
  DisputeCase,
  ExchangeTerms,
  MySwapsResponse,
  SwapSnapshot,
} from '../types';

export type DisclosureScope = 'IDENTITY' | 'PHONE' | 'MEETING_POINT';

export interface DisclosedValues {
  IDENTITY?: { name?: string; avatar?: string | null };
  PHONE?: { phone?: string };
  MEETING_POINT?: { meetingPoint?: string };
}

export interface TermsInput {
  assistanceKind: AssistanceKind;
  returnRequired: boolean;
  plannedStartAt: string | null;
  dueAt: string | null;
  conditions: string;
}

export const ExchangeService = {
  create: (postId: string) =>
    apiFetch<SwapSnapshot>('/swaps', {
      method: 'POST',
      body: JSON.stringify({ postId }),
    }),

  mySwaps: () => apiFetch<MySwapsResponse>('/swaps/my-swaps'),

  get: (id: string) => apiFetch<SwapSnapshot>(`/swaps/${id}`),

  proposeTerms: (id: string, terms: TermsInput, expectedVersion: number) =>
    apiFetch<ExchangeTerms>(`/swaps/${id}/terms`, {
      method: 'POST',
      body: JSON.stringify({ ...terms, expectedVersion }),
    }),

  accept: (id: string, termsVersion: number, expectedVersion: number) =>
    apiFetch<unknown>(`/swaps/${id}/accept`, {
      method: 'POST',
      body: JSON.stringify({ termsVersion, expectedVersion }),
    }),

  acknowledge: (id: string, version: number, expectedVersion: number) =>
    apiFetch<unknown>(`/swaps/${id}/terms/${version}/acknowledgments`, {
      method: 'POST',
      body: JSON.stringify({ expectedVersion }),
    }),

  handover: (id: string, termsVersion: number, expectedVersion: number) =>
    apiFetch<unknown>(`/swaps/${id}/handover`, {
      method: 'POST',
      body: JSON.stringify({ termsVersion, expectedVersion }),
    }),

  fulfillment: (id: string, termsVersion: number, expectedVersion: number) =>
    apiFetch<unknown>(`/swaps/${id}/fulfillment`, {
      method: 'POST',
      body: JSON.stringify({ termsVersion, expectedVersion }),
    }),

  withdraw: (id: string, expectedVersion: number, reason?: string) =>
    apiFetch<unknown>(`/swaps/${id}/withdraw`, {
      method: 'POST',
      body: JSON.stringify({
        expectedVersion,
        ...(reason ? { reason } : {}),
      }),
    }),

  decline: (id: string, expectedVersion: number, reason?: string) =>
    apiFetch<unknown>(`/swaps/${id}/decline`, {
      method: 'POST',
      body: JSON.stringify({
        expectedVersion,
        ...(reason ? { reason } : {}),
      }),
    }),

  cancel: (id: string, expectedVersion: number, reason?: string) =>
    apiFetch<unknown>(`/swaps/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({
        expectedVersion,
        ...(reason ? { reason } : {}),
      }),
    }),

  // A disclosure snapshot must exist before a consent grant can reference it.
  upsertDisclosure: (
    swapId: string,
    scope: DisclosureScope,
    meetingPoint?: string,
  ) =>
    apiFetch<{ id: string; version: number; scope: DisclosureScope }>(
      `/swaps/${swapId}/disclosures/${scope}`,
      {
        method: 'PUT',
        body: JSON.stringify(
          scope === 'MEETING_POINT' ? { snapshot: meetingPoint } : {},
        ),
      },
    ),

  grantConsent: (swapId: string, scope: DisclosureScope) =>
    apiFetch<unknown>(`/swaps/${swapId}/consents/${scope}`, {
      method: 'PUT',
      body: JSON.stringify({}),
    }),

  revokeConsent: (swapId: string, scope: DisclosureScope) =>
    apiFetch<unknown>(`/swaps/${swapId}/consents/${scope}`, {
      method: 'DELETE',
    }),

  counterpartDisclosures: (swapId: string) =>
    apiFetch<DisclosedValues>(`/swaps/${swapId}/counterpart-disclosures`),

  openDispute: (swapId: string, purpose = 'ADJUDICATION') =>
    apiFetch<DisputeCase>(`/swaps/${swapId}/disputes`, {
      method: 'POST',
      body: JSON.stringify({ purpose }),
    }),
};
