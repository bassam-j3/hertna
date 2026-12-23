import { apiFetch } from './apiClient';
import type {
  AdminTicket,
  AdminUser,
  InvitationRecord,
  Neighborhood,
  NeighborhoodAssignment,
  RecoveryRecord,
  RecoveryWitness,
} from '../types';

interface AssignmentsResponse {
  userId: string;
  assignments: NeighborhoodAssignment[];
}

export const AdminService = {
  users: () => apiFetch<AdminUser[]>('/admin/users'),

  warn: (id: string) =>
    apiFetch<AdminUser>(`/admin/users/${id}/warn`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    }),

  block: (id: string) =>
    apiFetch<AdminUser>(`/admin/users/${id}/block`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    }),

  activate: (id: string) =>
    apiFetch<AdminUser>(`/admin/users/${id}/activate`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    }),

  changeRole: (id: string, role: 'user' | 'committee' | 'super_admin') =>
    apiFetch<unknown>(`/admin/users/${id}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),

  assignments: (id: string) =>
    apiFetch<AssignmentsResponse>(
      `/admin/users/${id}/neighborhood-assignments`,
    ),

  setAssignments: (id: string, neighborhoodIds: string[]) =>
    apiFetch<AssignmentsResponse>(
      `/admin/users/${id}/neighborhood-assignments`,
      {
        method: 'PUT',
        body: JSON.stringify({ neighborhoodIds }),
      },
    ),

  recoverySummary: () =>
    apiFetch<{ pending?: number }>('/admin/recoveries/summary'),

  tickets: () => apiFetch<AdminTicket[]>('/admin/tickets'),

  resolveTicket: (id: string) =>
    apiFetch<AdminTicket>(`/admin/tickets/${id}/resolve`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    }),

  neighborhoods: () => apiFetch<Neighborhood[]>('/neighborhoods'),

  invitations: () => apiFetch<InvitationRecord[]>('/admin/invitations'),

  recoveries: () => apiFetch<RecoveryRecord[]>('/admin/recoveries'),

  recoveryWitnesses: (id: string) =>
    apiFetch<RecoveryWitness[]>(`/admin/recoveries/${id}/witnesses`),

  phoneChanges: () => apiFetch<RecoveryRecord[]>('/admin/phone-changes'),
};
