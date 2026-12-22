import type { RequestFeed } from '../hooks/useRequestFeed';
import type { RequestPost } from '../types';
import { FeedCard } from './FeedCard';
import { Icon } from './ui/Icon';
import { Notice } from './ui/Notice';

/** Cards plus the loading, error, empty and load-more states of a feed. */
export function FeedResults({
  feed,
  onOpen,
  onAdd,
  gridClassName,
}: {
  feed: RequestFeed;
  onOpen: (post: RequestPost) => void;
  onAdd: () => void;
  gridClassName: string;
}) {
  const { posts, loading, error, scope } = feed;
  const mine = scope === 'mine';
  const nothingPublished =
    mine && feed.search === '' && feed.category === null;

  return (
    <div className="space-y-4">
      {error && (
        <Notice tone="error" role="alert">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <button
              type="button"
              onClick={feed.reload}
              className="rounded-full border border-current px-3 py-1 text-xs font-bold"
            >
              إعادة المحاولة
            </button>
          </div>
        </Notice>
      )}

      {loading && posts.length === 0 && (
        <div className={gridClassName} aria-hidden="true">
          {[0, 1, 2, 3].map((row) => (
            <div
              key={row}
              className="animate-pulse space-y-3 rounded-2xl border border-line/60 bg-card p-4"
            >
              <div className="h-5 w-1/3 rounded-lg bg-high" />
              <div className="h-4 w-4/5 rounded-lg bg-high" />
              <div className="h-3 w-3/5 rounded-lg bg-high" />
              <div className="h-9 w-1/2 rounded-lg bg-high" />
            </div>
          ))}
        </div>
      )}

      {!loading && !error && posts.length === 0 && (
        <div className="flex flex-col items-center px-6 py-10 text-center">
          <span className="flex h-18 w-18 items-center justify-center rounded-full bg-primary-soft/60 text-primary-deep">
            <Icon name={nothingPublished ? 'post_add' : 'inbox'} className="text-4xl leading-none" />
          </span>
          <p className="mt-4 font-bold text-ink">
            {nothingPublished ? 'لم تنشر أي طلب بعد.' : 'لا توجد طلبات مطابقة حالياً.'}
          </p>
          <p className="mt-1 max-w-sm text-sm leading-6 text-ink-2">
            {nothingPublished
              ? 'طلباتك المفتوحة والمطابَقة والمكتملة تظهر هنا.'
              : 'غيّر الفلاتر أو أضف طلب مساعدة جديداً.'}
          </p>
          <button type="button" onClick={onAdd} className="btn btn-outline mt-4">
            <Icon name="add" className="text-xl leading-none" />
            أضف طلب مساعدة
          </button>
        </div>
      )}

      {posts.length > 0 && (
        <div className={gridClassName}>
          {posts.map((post) => (
            <FeedCard key={post.id} post={post} onOpen={onOpen} showAvailability={mine} />
          ))}
        </div>
      )}

      {feed.hasMore && posts.length > 0 && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={feed.loadMore}
            disabled={loading}
            className="btn btn-outline"
          >
            {loading ? 'جارٍ التحميل…' : 'تحميل المزيد'}
          </button>
        </div>
      )}
    </div>
  );
}
