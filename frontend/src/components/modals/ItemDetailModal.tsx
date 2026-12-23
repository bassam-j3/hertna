import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { ItemService } from '../../services/itemService';
import { ExchangeService } from '../../services/exchangeService';
import { errorMessage } from '../../services/apiClient';
import type { RequestPost } from '../../types';
import { DISTANCE_BAND_LABELS } from '../../types';
import {
  availabilityOf,
  isKnownNotOpen,
  postCategoryIcon,
  postCategoryLabel,
  postTitle,
} from '../../utils/requests';
import { AssistanceTypePill } from '../ui/AssistanceTypePill';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { Notice } from '../ui/Notice';
import { Pill } from '../ui/Pill';

interface ItemDetailModalProps {
  postId: string | null;
  onClose: () => void;
  onApplied?: () => void;
}

function Fact({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon name={icon} className="mt-0.5 text-xl leading-none text-primary" />
      <div className="min-w-0">
        <dt className="text-xs text-ink-2">{label}</dt>
        <dd className="text-sm font-semibold text-ink [overflow-wrap:anywhere]">{value}</dd>
      </div>
    </div>
  );
}

export function ItemDetailModal({ postId, onClose, onApplied }: ItemDetailModalProps) {
  const { currentUser, selectedNeighborhoodId, ensureCsrf, restriction } =
    useAuth();
  const [post, setPost] = useState<RequestPost | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [applyBusy, setApplyBusy] = useState(false);
  const [applied, setApplied] = useState(false);

  useEffect(() => {
    setPost(null);
    setApplied(false);
    setError(null);
    if (!postId) return;
    let active = true;
    setLoading(true);
    ItemService.post(postId, selectedNeighborhoodId || undefined)
      .then((row) => {
        if (active) setPost(row);
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [postId, selectedNeighborhoodId]);

  if (!postId) return null;

  const isOwn =
    post?.viewerIsOwner === true ||
    (!post?.isAnonymous && !!post?.user && post.user.id === currentUser?.id);
  const availability = post ? availabilityOf(post) : null;

  const apply = async () => {
    if (!post || post.isAnonymous) return;
    setApplyBusy(true);
    setError(null);
    try {
      await ensureCsrf();
      await ExchangeService.create(post.id);
      setApplied(true);
      onApplied?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setApplyBusy(false);
    }
  };

  const action = () => {
    if (!post) return undefined;
    if (applied) {
      return (
        <Notice role="status" icon="check_circle">
          أُرسل عرض المساعدة. سيظهر التبادل في «تبادلاتي» بانتظار مقترح الشروط
          والموافقة. لا توجد موافقة تلقائية.
          <span className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={onClose} className="btn btn-primary">
              حسناً
            </button>
            <Link to="/swaps" onClick={onClose} className="btn btn-outline">
              فتح تبادلاتي
            </Link>
          </span>
        </Notice>
      );
    }
    if (isOwn) {
      return (
        <Notice tone="neutral" icon="person">
          هذا طلبك؛ لا يمكنك التقدّم للمساعدة فيه.
        </Notice>
      );
    }
    if (post.isAnonymous) {
      return (
        <div data-testid="anonymous-apply-unavailable">
          <Notice tone="neutral" icon="visibility_off">
            هذا طلب مجهول الهوية؛ لا يمكن التقدّم للمساعدة عليه حفاظاً على خصوصية
            صاحبه.
          </Notice>
        </div>
      );
    }
    if (isKnownNotOpen(post)) {
      return (
        <Notice tone="neutral" icon="lock">
          لم يعد هذا الطلب مفتوحاً لاستقبال عروض المساعدة.
        </Notice>
      );
    }
    return (
      <div className="space-y-2">
        {restriction && (
          <Notice tone="warning" icon="lock">
            {restriction}
          </Notice>
        )}
        <button
          type="button"
          onClick={() => void apply()}
          disabled={applyBusy || restriction !== null}
          className="btn btn-primary w-full !min-h-12 text-base"
        >
          <Icon name="volunteer_activism" className="text-xl leading-none" />
          {applyBusy ? 'جارٍ الإرسال…' : 'تقدّم للمساعدة'}
        </button>
      </div>
    );
  };

  return (
    <Modal
      title="تفاصيل الطلب"
      onClose={onClose}
      width="sm:max-w-2xl"
      footer={
        error || post ? (
          <div className="space-y-3">
            {error && (
              <Notice tone="error" role="alert">
                {error}
              </Notice>
            )}
            {action()}
          </div>
        ) : undefined
      }
    >
      {loading && <p className="py-10 text-center text-sm text-ink-2">جارٍ التحميل…</p>}

      {post && (
        <div className="space-y-5">
          {!post.isAnonymous && post.image && (
            <img
              src={post.image}
              alt=""
              className="max-h-80 w-full rounded-2xl bg-low object-cover"
              onError={(event) => {
                event.currentTarget.hidden = true;
              }}
            />
          )}
          <div>
            <div className="flex flex-wrap gap-1.5">
              {availability && post.availability !== 'OPEN' && (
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
                  طلب مجهول
                </Pill>
              )}
            </div>
            <h3 className="mt-3 text-xl font-extrabold leading-8 text-ink [overflow-wrap:anywhere]">
              {postTitle(post)}
            </h3>
            <p className="mt-2 whitespace-pre-wrap text-[15px] leading-7 text-ink-2 [overflow-wrap:anywhere]">
              {post.description || 'لم تُضف تفاصيل إضافية.'}
            </p>
          </div>

          <dl className="grid gap-4 rounded-2xl bg-low p-4 sm:grid-cols-2">
            <Fact
              icon="person"
              label="صاحب الطلب"
              value={
                post.isAnonymous
                  ? 'هوية صاحب الطلب مخفية'
                  : (post.user?.name ?? 'جار / جارة')
              }
            />
            <Fact
              icon="location_on"
              label="الحي والمسافة التقريبية"
              value={`${post.neighborhood ? `${post.neighborhood.name}، ${post.neighborhood.city}` : 'حي غير محدد'} • ${DISTANCE_BAND_LABELS[post.distanceBand]}`}
            />
            <Fact
              icon="schedule"
              label="تاريخ النشر"
              value={new Date(post.createdAt).toLocaleString('ar-SY')}
            />
            {!post.isAnonymous && post.location && (
              <Fact icon="near_me" label="المكان التقريبي" value={post.location} />
            )}
            {post.isAnonymous && post.anonymousQuantity != null && (
              <Fact
                icon="tag"
                label="الكمية المطلوبة"
                value={String(post.anonymousQuantity)}
              />
            )}
          </dl>

          {post.tags.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {post.tags.map((tag) => (
                <Pill key={tag} tone="neutral">
                  #{tag}
                </Pill>
              ))}
            </div>
          )}

          <p className="flex items-start gap-2 text-xs leading-5 text-ink-2">
            <Icon name="shield" className="text-base leading-5 text-primary" />
            لا تُعرض أرقام الهواتف هنا. مشاركة بيانات التواصل تتم داخل التبادل
            بموافقة صريحة يمكن سحبها لاحقاً.
          </p>
        </div>
      )}
    </Modal>
  );
}
