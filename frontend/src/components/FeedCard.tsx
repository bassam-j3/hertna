import type { RequestPost } from '../types';
import { DISTANCE_BAND_LABELS } from '../types';
import {
  availabilityOf,
  postCategoryIcon,
  postCategoryLabel,
  postTitle,
  relativeTime,
} from '../utils/requests';
import { AssistanceTypePill } from './ui/AssistanceTypePill';
import { Icon } from './ui/Icon';
import { Pill } from './ui/Pill';

interface FeedCardProps {
  post: RequestPost;
  onOpen: (post: RequestPost) => void;
  /** Lifecycle pill for the owner's list; the public feed is all open. */
  showAvailability?: boolean;
}

/**
 * Stitch v2 request card, same structure as the mobile PostCard. Anonymous
 * requests show their text but never a name, avatar or photo.
 */
export function FeedCard({ post, onOpen, showAvailability = false }: FeedCardProps) {
  const title = postTitle(post);
  const availability = showAvailability ? availabilityOf(post) : null;
  const avatar = post.isAnonymous ? null : post.user?.avatar;
  const photo = post.isAnonymous ? null : post.image;
  return (
    <article
      className={`h-full overflow-hidden rounded-2xl border transition-shadow hover:shadow-md ${
        post.urgent
          ? 'border-accent/45 bg-urgent-card'
          : 'border-line/60 bg-card dark:border-line'
      }`}
      data-testid="feed-card"
    >
      <button
        type="button"
        onClick={() => onOpen(post)}
        className="flex h-full w-full flex-col rounded-2xl text-start -outline-offset-2"
        aria-label={`فتح الطلب: ${title}`}
      >
        {photo && (
          <img
            src={photo}
            alt=""
            className="h-40 w-full bg-low object-cover"
            loading="lazy"
            onError={(event) => {
              event.currentTarget.hidden = true;
            }}
          />
        )}
        <div className="flex w-full flex-1 flex-col p-4 pb-3">
          <div className="flex flex-wrap gap-1.5">
            {availability && (
              <Pill tone={availability.tone} icon={availability.icon}>
                {availability.label}
              </Pill>
            )}
            {post.urgent && (
              <Pill tone="urgent" icon="priority_high">
                عاجل
              </Pill>
            )}
            <AssistanceTypePill type={post.assistanceType} />
            <Pill icon={postCategoryIcon(post)}>{postCategoryLabel(post)}</Pill>
            {post.isAnonymous && (
              <Pill tone="neutral" icon="visibility_off">
                مجهول
              </Pill>
            )}
          </div>
          <h3 className="mt-2.5 line-clamp-2 text-[1.03rem] font-bold leading-7 text-ink [overflow-wrap:anywhere]">
            {title}
          </h3>
          {post.description && (
            <p className="mt-1 line-clamp-2 text-[13.5px] leading-6 text-ink-2 [overflow-wrap:anywhere]">
              {post.description}
            </p>
          )}
          <div className="mt-auto pt-3">
            <div className="flex items-center gap-2.5 border-t border-line/60 pt-2.5">
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full ${
                  post.isAnonymous ? 'bg-high text-ink-2' : 'bg-primary-soft text-primary-deep'
                }`}
              >
                {avatar ? (
                  <img src={avatar} alt="" className="h-full w-full object-cover" loading="lazy" />
                ) : (
                  <Icon
                    name={post.isAnonymous ? 'visibility_off' : 'person'}
                    className="text-lg leading-none"
                  />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold text-ink">
                  {post.isAnonymous
                    ? 'هوية صاحب الطلب مخفية'
                    : post.user?.name || 'جار / جارة'}
                </span>
                <span className="flex items-center gap-1 text-xs text-ink-2">
                  <Icon name="location_on" className="text-[14px] leading-none" />
                  <span className="truncate">
                    {post.neighborhood
                      ? `${post.neighborhood.name}، ${post.neighborhood.city}`
                      : 'حي غير محدد'}{' '}
                    •{' '}
                    {DISTANCE_BAND_LABELS[post.distanceBand]}
                  </span>
                </span>
              </span>
              <span className="shrink-0 text-xs text-ink-2">{relativeTime(post.createdAt)}</span>
              <Icon name="chevron_left" className="shrink-0 text-xl leading-none text-ink-3" />
            </div>
          </div>
        </div>
      </button>
    </article>
  );
}
