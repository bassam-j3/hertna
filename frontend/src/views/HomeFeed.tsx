import { useEffect, useState } from 'react';
import { CategoryFilter } from '../components/CategoryFilter';
import { FeedCard } from '../components/FeedCard';
import { CommunityInitiativesSection } from '../components/CommunityInitiativesSection';
import { ItemDetailModal } from '../components/modals/ItemDetailModal';
import { useAppOutlet } from '../components/layout/AppLayout';
import { useAuth } from '../contexts/AuthContext';
import { ItemService } from '../services/itemService';
import { errorMessage } from '../services/apiClient';
import type { RequestPost } from '../types';

export function HomeFeed() {
  const { openAdd, dataVersion } = useAppOutlet();
  const { currentUser, selectedNeighborhoodId, selectedNeighborhood } = useAuth();
  const [posts, setPosts] = useState<RequestPost[]>([]);
  const [category, setCategory] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const [localVersion, setLocalVersion] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    ItemService.posts({
      originNeighborhoodId: selectedNeighborhoodId || undefined,
      category: category || undefined,
      limit: 50,
    })
      .then((rows) => {
        if (active) setPosts(rows);
      })
      .catch((err) => {
        if (active) {
          setPosts([]);
          setError(errorMessage(err));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedNeighborhoodId, category, dataVersion, localVersion]);

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-[2rem] border border-emerald-100 bg-gradient-to-l from-emerald-800 via-emerald-700 to-lime-700 text-white shadow-sm">
        <div className="grid gap-5 p-5 sm:p-7 lg:grid-cols-[1.5fr_1fr] lg:items-center">
          <div>
            <p className="mb-2 inline-flex rounded-full bg-white/15 px-3 py-1 text-xs font-bold">
              مساحة تعاون موثّقة
            </p>
            <h1 className="text-2xl font-extrabold leading-tight sm:text-3xl">
              أهل الحي يسألون، والمساعدة تبدأ بموافقة واضحة.
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-emerald-50">
              اعرض طلبك كجار أو كطلب مجهول مهيكل. المسافة تقريبية بين مراكز
              الأحياء، ولا نكشف هاتفك أو عنوانك الشخصي.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={openAdd}
                className="rounded-2xl bg-white px-5 py-2.5 text-sm font-bold text-emerald-900 shadow-sm hover:bg-emerald-50"
              >
                اطلب مساعدة
              </button>
              <span className="rounded-2xl border border-white/25 px-4 py-2.5 text-xs font-semibold text-emerald-50">
                {selectedNeighborhood
                  ? `الحي المرجعي: ${selectedNeighborhood.name}`
                  : 'اختر حياً من الشريط العلوي'}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 rounded-3xl bg-white/10 p-3 text-center backdrop-blur">
            <div className="rounded-2xl bg-white/10 p-3">
              <span className="material-symbols-outlined text-2xl">visibility_off</span>
              <p className="mt-1 text-[11px] leading-4 text-emerald-50">خصوصية أولاً</p>
            </div>
            <div className="rounded-2xl bg-white/10 p-3">
              <span className="material-symbols-outlined text-2xl">contract</span>
              <p className="mt-1 text-[11px] leading-4 text-emerald-50">شروط متبادلة</p>
            </div>
            <div className="rounded-2xl bg-white/10 p-3">
              <span className="material-symbols-outlined text-2xl">verified</span>
              <p className="mt-1 text-[11px] leading-4 text-emerald-50">إتمام موثّق</p>
            </div>
          </div>
        </div>
      </section>

      <CommunityInitiativesSection />

      <section aria-labelledby="requests-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="requests-heading" className="text-xl font-bold text-stone-900">
              طلبات الحي
            </h2>
            <p className="mt-1 text-sm text-stone-500">
              {category ? `تصنيف: ${category}` : 'كل التصنيفات'} · مصدر المسافة هو مركز الحي المرجعي
            </p>
          </div>
          <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold text-stone-600">
            {loading ? 'جارٍ التحديث…' : `${posts.length} طلب`}
          </span>
        </div>

        <CategoryFilter value={category} onChange={setCategory} />

        {error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setLocalVersion((value) => value + 1)}
              className="rounded-full bg-white px-3 py-1.5 font-bold text-rose-800"
            >
              إعادة المحاولة
            </button>
          </div>
        )}

        {loading && posts.length === 0 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5].map((row) => (
              <div key={row} className="h-64 animate-pulse rounded-3xl bg-stone-200/70" />
            ))}
          </div>
        )}

        {!loading && !error && posts.length === 0 && (
          <div className="rounded-3xl border border-dashed border-stone-300 bg-white p-10 text-center">
            <span className="material-symbols-outlined mb-3 block text-4xl text-stone-300">
              inbox
            </span>
            <p className="font-semibold text-stone-700">لا توجد طلبات مطابقة الآن.</p>
            <p className="mt-1 text-sm text-stone-500">
              هذا فراغ حقيقي من الخادم، وليس بيانات عرض تجريبية.
            </p>
            <button
              type="button"
              onClick={openAdd}
              className="mt-4 rounded-2xl bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white"
            >
              كن أول من يطلب
            </button>
          </div>
        )}

        {posts.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((post) => (
              <FeedCard
                key={post.id}
                post={post}
                onOpen={(row) => setSelectedPostId(row.id)}
              />
            ))}
          </div>
        )}
      </section>

      {currentUser && (
        <p className="pb-2 text-center text-xs text-stone-400">
          لا توجد بيانات اتصال مباشرة في صفحات الطلبات العامة.
        </p>
      )}

      <ItemDetailModal
        postId={selectedPostId}
        onClose={() => setSelectedPostId(null)}
        onApplied={() => setLocalVersion((value) => value + 1)}
      />
    </div>
  );
}
