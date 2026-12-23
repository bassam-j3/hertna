import { useState } from 'react';
import { FeedFilters } from '../components/FeedFilters';
import { FeedResults } from '../components/FeedResults';
import { NeighborhoodMap } from '../components/NeighborhoodMap';
import { useAppOutlet } from '../components/layout/AppLayout';
import { ItemDetailModal } from '../components/modals/ItemDetailModal';
import { useAuth } from '../contexts/AuthContext';
import { useRequestFeed } from '../hooks/useRequestFeed';

/** Neighborhood map: the same filters as Home drive the pins and the results. */
export function SearchView() {
  const { openAdd, dataVersion } = useAppOutlet();
  const {
    neighborhoods,
    selectedNeighborhood,
    selectedNeighborhoodId,
    setSelectedNeighborhoodId,
  } = useAuth();
  const feed = useRequestFeed(dataVersion);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);

  return (
    <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-[21rem_minmax(0,1fr)] lg:items-start">
        <section className="panel min-w-0 space-y-4 p-4 sm:p-5">
          <div>
            <h1 className="text-xl font-extrabold text-ink">استكشاف الأحياء</h1>
            <p className="mt-1 text-[13px] leading-6 text-ink-2">
              اضغط على حي لعرض طلباته. المسافات محسوبة من{' '}
              <strong className="text-ink">{selectedNeighborhood?.name ?? 'حي غير محدد'}</strong>
              ، وهي نطاقات تقريبية وليست أرقاماً دقيقة.
            </p>
          </div>
          <FeedFilters feed={feed} />
        </section>
        <NeighborhoodMap
          neighborhoods={neighborhoods}
          posts={feed.posts}
          selectedNeighborhoodId={selectedNeighborhoodId}
          focusNeighborhoodId={feed.neighborhoodId || selectedNeighborhoodId}
          onSelectNeighborhood={setSelectedNeighborhoodId}
          onOpenPost={(post) => setSelectedPostId(post.id)}
        />
      </div>

      <section className="space-y-3" aria-labelledby="results-heading">
        <div className="flex items-center justify-between">
          <h2 id="results-heading" className="text-base font-bold text-ink">
            النتائج
          </h2>
          <span className="text-[13px] text-ink-2">
            {feed.loading ? 'جارٍ البحث…' : `${feed.posts.length} طلب`}
          </span>
        </div>
        <FeedResults
          feed={feed}
          onOpen={(post) => setSelectedPostId(post.id)}
          onAdd={openAdd}
          gridClassName="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
        />
      </section>

      <ItemDetailModal
        postId={selectedPostId}
        onClose={() => setSelectedPostId(null)}
        onApplied={feed.reload}
      />
    </div>
  );
}
