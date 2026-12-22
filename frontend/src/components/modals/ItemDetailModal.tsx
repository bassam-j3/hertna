import { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { ItemService } from '../../services/itemService';
import { ExchangeService } from '../../services/exchangeService';
import { errorMessage } from '../../services/apiClient';
import type { RequestPost } from '../../types';
import { DISTANCE_BAND_LABELS, categoryLabel } from '../../types';

interface ItemDetailModalProps {
  postId: string | null;
  onClose: () => void;
  onApplied?: () => void;
}

export function ItemDetailModal({
  postId,
  onClose,
  onApplied,
}: ItemDetailModalProps) {
  const { currentUser, selectedNeighborhoodId, ensureCsrf } = useAuth();
  const [post, setPost] = useState<RequestPost | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [applyBusy, setApplyBusy] = useState(false);
  const [applied, setApplied] = useState(false);

  useEffect(() => {
    setPost(null);
    setApplied(false);
    setError(null);
    if (!postId) {
      setPost(null);
      return;
    }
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

  const isOwn = !post?.isAnonymous && post?.user?.id === currentUser?.id;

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

  return (
    <div
      className="fixed inset-0 z-50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="request-detail-heading"
    >
      <button
        type="button"
        aria-label="إغلاق تفاصيل الطلب"
        className="absolute inset-0 h-full w-full cursor-default bg-black/40"
        onClick={onClose}
      />
      <div className="relative mx-auto max-h-[90vh] w-[min(94vw,40rem)] overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-7">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 id="request-detail-heading" className="text-xl font-bold text-stone-900">
            تفاصيل الطلب
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100"
            aria-label="إغلاق"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {loading && <p className="py-10 text-center text-sm text-stone-500">جارٍ التحميل…</p>}

        {error && (
          <div role="alert" className="mb-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-900">
            {error}
          </div>
        )}

        {post && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-bold text-stone-700">
                {categoryLabel(post.category)}
              </span>
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
                {DISTANCE_BAND_LABELS[post.distanceBand]}
              </span>
              {post.urgent && (
                <span className="rounded-full bg-rose-600 px-3 py-1 text-xs font-bold text-white">
                  عاجل
                </span>
              )}
              {post.isAnonymous && (
                <span className="rounded-full bg-violet-50 px-3 py-1 text-xs font-bold text-violet-800">
                  طلب مجهول
                </span>
              )}
            </div>

            <div>
              <h3 className="text-2xl font-extrabold leading-9 text-stone-900">{post.title}</h3>
              <p className="mt-2 whitespace-pre-wrap text-[15px] leading-7 text-stone-700">
                {post.description || 'لم تُضف تفاصيل إضافية.'}
              </p>
            </div>

            <dl className="grid gap-2 rounded-2xl bg-stone-50 p-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-stone-500">الحي</dt>
                <dd className="font-semibold text-stone-800">
                  {post.neighborhood?.name ?? 'غير محدد'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-stone-500">المكان التقريبي</dt>
                <dd className="font-semibold text-stone-800">{post.location || 'غير مذكور'}</dd>
              </div>
              <div>
                <dt className="text-xs text-stone-500">صاحب الطلب</dt>
                <dd className="font-semibold text-stone-800">
                  {post.isAnonymous ? 'مخفي عن الجميع' : post.user?.name ?? 'جار / جارة'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-stone-500">تاريخ النشر</dt>
                <dd className="font-semibold text-stone-800">
                  {new Date(post.createdAt).toLocaleString('ar-SY')}
                </dd>
              </div>
              {post.isAnonymous && post.anonymousQuantity != null && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-stone-500">الكمية المطلوبة</dt>
                  <dd className="font-semibold text-stone-800">
                    {post.anonymousQuantity}
                  </dd>
                </div>
              )}
            </dl>

            {post.tags.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {post.tags.map((tag) => (
                  <span key={tag} className="rounded-full bg-sky-50 px-3 py-1 text-xs text-sky-800">
                    #{tag}
                  </span>
                ))}
              </div>
            )}

            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs leading-6 text-amber-900">
              لا تُعرض أرقام الهواتف هنا. أي مشاركة لبيانات التواصل تتم بموافقة
              صريحة ومحددة داخل التبادل، ويمكن سحبها لاحقاً.
            </div>

            {applied ? (
              <div className="rounded-2xl bg-emerald-50 p-4 text-sm leading-6 text-emerald-900" role="status">
                أُرسل عرض المساعدة. سيظهر التبادل في «تبادلاتي» بانتظار مقترح
                الشروط والموافقة. لا توجد موافقة تلقائية.
                <button
                  type="button"
                  onClick={onClose}
                  className="mt-3 block rounded-xl bg-emerald-800 px-4 py-2 font-bold text-white"
                >
                  حسناً
                </button>
              </div>
            ) : post.isAnonymous ? (
              // POST /swaps refuses anonymous requests (no anonymous graph
              // linkage), so never offer a dead-end apply button here.
              <div
                data-testid="anonymous-apply-unavailable"
                className="rounded-2xl bg-violet-50 p-4 text-sm leading-6 text-violet-900"
              >
                هذا طلب مجهول الهوية؛ لا يمكن التقدّم للمساعدة عليه حفاظاً على
                خصوصية صاحبه.
              </div>
            ) : isOwn ? (
              <div className="rounded-2xl bg-stone-100 p-4 text-sm text-stone-600">
                هذا طلبك؛ لا يمكنك التقدّم للمساعدة فيه.
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void apply()}
                disabled={applyBusy}
                className="w-full rounded-2xl bg-emerald-800 px-5 py-3.5 font-bold text-white transition hover:bg-emerald-900 disabled:opacity-60"
              >
                {applyBusy ? 'جارٍ الإرسال…' : 'تقدّم للمساعدة'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
