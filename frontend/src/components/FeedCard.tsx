import type { DistanceBand, RequestPost } from '../types';
import { DISTANCE_BAND_LABELS, categoryLabel } from '../types';

interface FeedCardProps {
  post: RequestPost;
  onOpen: (post: RequestPost) => void;
}

const categoryTone: Record<string, string> = {
  طعام: 'bg-amber-50 text-amber-800 border-amber-200',
  ملابس: 'bg-sky-50 text-sky-800 border-sky-200',
  أدوات: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  صيانة: 'bg-orange-50 text-orange-800 border-orange-200',
  نقل: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  طبية: 'bg-rose-50 text-rose-800 border-rose-200',
};

function distanceTone(band: DistanceBand) {
  if (band === 'SAME_NEIGHBORHOOD') return 'bg-emerald-600 text-white';
  if (band === 'NEARBY') return 'bg-sky-100 text-sky-800';
  if (band === 'FAR') return 'bg-stone-200 text-stone-700';
  return 'bg-stone-100 text-stone-600';
}

export function FeedCard({ post, onOpen }: FeedCardProps) {
  const ownerName = post.isAnonymous ? 'طلب مجهول الهوية' : post.user?.name;
  const displayCategory = categoryLabel(post.category);
  return (
    <article
      className="group flex h-full flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
      data-testid="feed-card"
    >
      <button
        type="button"
        onClick={() => onOpen(post)}
        className="flex h-full flex-col text-right focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
        aria-label={`فتح الطلب: ${post.title}`}
      >
        {post.image ? (
          <img
            src={post.image}
            alt=""
            className="h-44 w-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="flex h-28 w-full items-center justify-center bg-gradient-to-l from-emerald-50 via-lime-50 to-amber-50">
            <span className="material-symbols-outlined text-4xl text-emerald-800/70">
              {post.isAnonymous ? 'shield_person' : 'volunteer_activism'}
            </span>
          </div>
        )}
        <div className="flex flex-1 flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                categoryTone[displayCategory] ??
                'border-stone-200 bg-stone-50 text-stone-700'
              }`}
            >
              {displayCategory}
            </span>
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${distanceTone(
                post.distanceBand,
              )}`}
              title="المسافة التقريبية بين مراكز الأحياء"
            >
              {DISTANCE_BAND_LABELS[post.distanceBand]}
            </span>
          </div>
          <div>
            <h3 className="line-clamp-2 text-lg font-bold leading-7 text-stone-900">
              {post.title}
            </h3>
            <p className="mt-1 line-clamp-2 min-h-10 text-sm leading-6 text-stone-600">
              {post.description || 'لم تُضف تفاصيل إضافية.'}
            </p>
          </div>
          {post.urgent && (
            <span className="w-fit rounded-full bg-rose-600 px-3 py-1 text-xs font-bold text-white">
              عاجل
            </span>
          )}
          <div className="mt-auto flex items-center justify-between gap-3 border-t border-stone-100 pt-3 text-xs text-stone-500">
            <span className="flex min-w-0 items-center gap-2">
              {!post.isAnonymous && post.user?.avatar ? (
                <img
                  src={post.user.avatar}
                  alt=""
                  className="h-7 w-7 rounded-full object-cover"
                  loading="lazy"
                />
              ) : (
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-stone-100 text-stone-500">
                  <span className="material-symbols-outlined text-base">
                    {post.isAnonymous ? 'visibility_off' : 'person'}
                  </span>
                </span>
              )}
              <span className="truncate">{ownerName || 'جار / جارة'}</span>
            </span>
            <span className="shrink-0">
              {post.neighborhood?.name || 'الحي غير محدد'}
            </span>
          </div>
        </div>
      </button>
    </article>
  );
}
