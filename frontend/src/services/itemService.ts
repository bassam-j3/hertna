import { apiFetch } from './apiClient';
import type {
  CreatePostInput,
  DistanceBand,
  Neighborhood,
  RequestPost,
} from '../types';

export interface FetchPostsOptions {
  originNeighborhoodId?: string;
  category?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

function queryString(options: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(options)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const encoded = params.toString();
  return encoded ? `?${encoded}` : '';
}

export const ItemService = {
  neighborhoods: () => apiFetch<Neighborhood[]>('/neighborhoods'),

  posts: (options: FetchPostsOptions = {}) =>
    apiFetch<RequestPost[]>(
      `/posts${queryString({
        originNeighborhoodId: options.originNeighborhoodId,
        category: options.category,
        search: options.search,
        limit: options.limit ?? 50,
        offset: options.offset ?? 0,
      })}`,
    ),

  post: (id: string, originNeighborhoodId?: string) =>
    apiFetch<RequestPost>(
      `/posts/${encodeURIComponent(id)}${queryString({
        originNeighborhoodId,
      })}`,
    ),

  createPost: (input: CreatePostInput) =>
    apiFetch<RequestPost>('/posts', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  reopenPost: (
    postId: string,
    cancelledSwapId: string,
    expectedVersion?: number,
  ) =>
    apiFetch<RequestPost>(`/posts/${encodeURIComponent(postId)}/reopen`, {
      method: 'POST',
      body: JSON.stringify({
        cancelledSwapId,
        ...(expectedVersion !== undefined ? { expectedVersion } : {}),
      }),
    }),
};

export const DISTANCE_BAND_ORDER: DistanceBand[] = [
  'SAME_NEIGHBORHOOD',
  'NEARBY',
  'FAR',
  'UNKNOWN',
];

export type { RequestPost } from '../types';
