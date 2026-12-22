import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CommunityInitiativesSection } from '../components/CommunityInitiativesSection';
import { FeedFilters } from '../components/FeedFilters';
import { FeedResults } from '../components/FeedResults';
import { useAppOutlet } from '../components/layout/AppLayout';
import { ItemDetailModal } from '../components/modals/ItemDetailModal';
import { Icon } from '../components/ui/Icon';
import { useRequestFeed } from '../hooks/useRequestFeed';

/**
 * Stitch v2 Home: the warm support banner, the shared filters and the request
 * feed. Initiatives sit beside the feed on wide screens and under it on phones.
 */
export function HomeFeed() {
  const { openAdd, dataVersion } = useAppOutlet();
  const feed = useRequestFeed(dataVersion);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);

  return (
    <div className="space-y-5">
      <section className="flex items-start gap-4 rounded-2xl border border-s-8 border-accent bg-warn-soft p-4 sm:p-5">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-card text-on-warn-soft">
          <Icon name="volunteer_activism" className="text-2xl leading-none" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-bold leading-8 text-on-warn-soft sm:text-xl">
            جارك أقرب مما تظن
          </h1>
          <p className="max-w-2xl text-sm leading-6 text-ink-2">
            انشر طلبك باسمك أو دون كشف هويتك. لا نعرض هاتفك أو عنوانك، وتبدأ
            المساعدة بشروط يوافق عليها الطرفان.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={openAdd}
              className="btn bg-accent text-on-accent hover:brightness-95"
            >
              اطلب مساعدة
            </button>
            <Link to="/initiatives" className="btn text-on-warn-soft hover:bg-accent/15">
              مبادرات الحي
            </Link>
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <section aria-labelledby="requests-heading" className="min-w-0 space-y-4">
          <FeedFilters feed={feed} showScope />
          <div className="flex items-center justify-between gap-3">
            <h2 id="requests-heading" className="text-base font-bold text-ink">
              {feed.scope === 'mine' ? 'طلباتي' : 'طلبات الجيران'}
            </h2>
            <span className="text-[13px] text-ink-2" aria-live="polite">
              {feed.loading ? 'جارٍ التحديث…' : `${feed.posts.length} طلب`}
            </span>
          </div>
          <FeedResults
            feed={feed}
            onOpen={(post) => setSelectedPostId(post.id)}
            onAdd={openAdd}
            gridClassName="grid gap-3 sm:grid-cols-2"
          />
        </section>

        <aside>
          <CommunityInitiativesSection />
        </aside>
      </div>

      <ItemDetailModal
        postId={selectedPostId}
        onClose={() => setSelectedPostId(null)}
        onApplied={feed.reload}
      />
    </div>
  );
}
