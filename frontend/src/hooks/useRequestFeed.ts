import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ItemService } from '../services/itemService';
import { errorMessage } from '../services/apiClient';
import { useAuth } from '../contexts/AuthContext';
import { categoryCodeOf, type CategoryCode } from '../utils/requests';
import type { DistanceBand, RequestPost } from '../types';

export type FeedScope = 'all' | 'mine';

const PAGE_SIZE = 50;
/** While a filter hides most rows, fetch on until this many are visible... */
const MIN_VISIBLE = 8;
/** ...but never more than this many pages without a click. */
const MAX_AUTO_PAGES = 5;

/**
 * Request list shared by Home and the neighborhood map. Search and scope are
 * server queries; category, neighborhood and distance narrow the loaded rows
 * (see `CATEGORIES` for why). Distance bands are always the server's.
 */
export function useRequestFeed(reloadKey: number = 0) {
  const {
    selectedNeighborhoodId,
    feedNeighborhoodId: neighborhoodId,
    setFeedNeighborhoodId: setNeighborhoodId,
    switchNeighborhood,
  } = useAuth();
  const [scope, setScopeState] = useState<FeedScope>('all');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<CategoryCode | null>(null);
  const [band, setBand] = useState<DistanceBand | null>(null);

  const [posts, setPosts] = useState<RequestPost[]>([]);
  const [offset, setOffset] = useState(0);
  const [pages, setPages] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  // Only the newest query may write state; older responses are dropped.
  const query = useRef(0);
  /** The query (its `fetchPage`) that `offset` and `hasMore` belong to. */
  const loadedBy = useRef<unknown>(null);

  const fetchPage = useCallback(
    async function page(from: number) {
      const ticket = ++query.current;
      setLoading(true);
      setError(null);
      try {
        const rows = await ItemService.posts({
          originNeighborhoodId: selectedNeighborhoodId || undefined,
          search: search || undefined,
          scope: scope === 'mine' ? 'mine' : undefined,
          limit: PAGE_SIZE,
          offset: from,
        });
        if (ticket !== query.current) return;
        setPosts((current) => {
          if (from === 0) return rows;
          const seen = new Set(current.map((row) => row.id));
          return [...current, ...rows.filter((row) => !seen.has(row.id))];
        });
        loadedBy.current = page;
        setOffset(from + rows.length);
        setPages((current) => (from === 0 ? 1 : current + 1));
        setHasMore(rows.length === PAGE_SIZE);
      } catch (err) {
        if (ticket !== query.current) return;
        if (from === 0) setPosts([]);
        setHasMore(false);
        setError(errorMessage(err));
      } finally {
        if (ticket === query.current) setLoading(false);
      }
    },
    [scope, search, selectedNeighborhoodId],
  );

  useEffect(() => {
    void fetchPage(0);
    return () => {
      query.current += 1;
    };
  }, [fetchPage, reloadKey, version]);

  const filtering = category !== null || neighborhoodId !== '' || band !== null;
  const visible = useMemo(
    () =>
      posts.filter(
        (post) =>
          (category === null || categoryCodeOf(post) === category) &&
          (neighborhoodId === '' || post.neighborhood?.id === neighborhoodId) &&
          (band === null || post.distanceBand === band),
      ),
    [posts, category, neighborhoodId, band],
  );

  useEffect(() => {
    if (
      filtering &&
      loadedBy.current === fetchPage &&
      hasMore &&
      !loading &&
      visible.length < MIN_VISIBLE &&
      pages < MAX_AUTO_PAGES
    ) {
      void fetchPage(offset);
    }
  }, [filtering, hasMore, loading, visible.length, pages, offset, fetchPage]);

  // The header can pick a neighborhood while 'طلباتي' is open; that choice is
  // about other people's requests, so it leaves that list.
  useEffect(() => {
    if (neighborhoodId === '') return;
    setScopeState('all');
    // Seen from itself, a neighborhood has only one band.
    if (neighborhoodId === selectedNeighborhoodId) setBand(null);
  }, [neighborhoodId, selectedNeighborhoodId]);

  const setScope = (next: FeedScope) => {
    if (next === scope) return;
    setPosts([]);
    setLoading(true);
    setScopeState(next);
    if (next === 'mine') {
      // These describe other people's requests.
      setNeighborhoodId('');
      setBand(null);
    }
  };

  return {
    scope,
    setScope,
    search,
    setSearch,
    category,
    setCategory,
    neighborhoodId,
    setNeighborhoodId,
    band,
    setBand,
    resetFilters: () => {
      setScope('all');
      setSearch('');
      setCategory(null);
      switchNeighborhood('');
      setBand(null);
    },
    hasActiveFilters: filtering || search !== '' || scope === 'mine',
    posts: visible,
    loading,
    error,
    hasMore,
    loadMore: () => void fetchPage(offset),
    reload: () => setVersion((value) => value + 1),
  };
}

export type RequestFeed = ReturnType<typeof useRequestFeed>;
