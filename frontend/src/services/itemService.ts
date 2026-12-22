import apiClient, { apiFetch, detailMessage } from './apiClient';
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
  /** `mine` lists the viewer's own requests; the default feed never does. */
  scope?: 'mine';
}

function queryString(options: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(options)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const encoded = params.toString();
  return encoded ? `?${encoded}` : '';
}

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const PHOTO_ACCEPT = PHOTO_TYPES.join(',');

/** The server's own upload limits, checked early; null when the file is fine. */
export function photoProblem(file: File): string | null {
  if (!PHOTO_TYPES.includes(file.type)) {
    return detailMessage('PHOTO_TYPE_UNSUPPORTED');
  }
  if (file.size > PHOTO_MAX_BYTES) return detailMessage('PHOTO_TOO_LARGE');
  return null;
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
        scope: options.scope,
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

  /**
   * Uploads a named request's photo and returns its server media path, sent as
   * the post's `image`. Never used for anonymous requests.
   */
  uploadRequestImage: async (file: File): Promise<string> => {
    const form = new FormData();
    form.append('visibility', 'PUBLIC');
    form.append('purpose', 'REQUEST_IMAGE');
    form.append('file', file, file.name);
    // A multipart type stops axios serializing the form to its JSON default.
    const response = await apiClient.post<{ url?: unknown }>('/uploads', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    const url = response.data?.url;
    if (typeof url !== 'string' || !url) throw new Error('REQUEST_IMAGE_EMPTY');
    return url;
  },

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


export type { RequestPost } from '../types';
