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

/**
 * The live my-swaps snapshot intentionally omits postId. Reopen still needs
 * the cancelled request's post id. Resolve only the caller's own request by
 * its snapshot title through the authenticated browse endpoint; never guess a
 * foreign post and never expose another user's row.
 */
export async function findOwnRequestForReopen(
  title: string,
  userId: string,
  originNeighborhoodId?: string,
): Promise<RequestPost | null> {
  const matches: RequestPost[] = [];
  for (const offset of [0, 50, 100]) {
    const page = await ItemService.posts({
      originNeighborhoodId,
      limit: 50,
      offset,
    });
    for (const post of page) {
      if (!post.isAnonymous && post.user?.id === userId && post.title === title) {
        matches.push(post);
      }
    }
    if (page.length < 50) break;
  }
  if (matches.length === 0) return null;
  matches.sort(
    (a, b) =>
      new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
  return matches[0];
}

export const DISTANCE_BAND_ORDER: DistanceBand[] = [
  'SAME_NEIGHBORHOOD',
  'NEARBY',
  'FAR',
  'UNKNOWN',
];

export type { RequestPost } from '../types';
