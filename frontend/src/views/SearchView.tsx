import { useEffect, useMemo, useState } from 'react';
import { FeedCard } from '../components/FeedCard';
import { ItemDetailModal } from '../components/modals/ItemDetailModal';
import { useAuth } from '../contexts/AuthContext';
import { DISTANCE_BAND_ORDER, ItemService } from '../services/itemService';
import { errorMessage } from '../services/apiClient';
import type { Neighborhood, RequestPost } from '../types';
import { DISTANCE_BAND_LABELS } from '../types';

function CoarseNeighborhoodMap({
  neighborhoods,
  selectedId,
  onSelect,
}: {
  neighborhoods: Neighborhood[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const positioned = useMemo(() => {
    const withPoint = neighborhoods.filter(
      (row) => row.centroidLat !== null && row.centroidLng !== null,
    );
    if (withPoint.length === 0) return [];
    const lats = withPoint.map((row) => row.centroidLat as number);
    const lngs = withPoint.map((row) => row.centroidLng as number);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    return withPoint.map((row) => {
      const lat = row.centroidLat as number;
      const lng = row.centroidLng as number;
      return {
        row,
        x: maxLng === minLng ? 50 : 12 + ((lng - minLng) / (maxLng - minLng)) * 76,
        y: maxLat === minLat ? 50 : 12 + ((maxLat - lat) / (maxLat - minLat)) * 76,
      };
    });
  }, [neighborhoods]);

  if (positioned.length === 0) {
    return (
      <div className="rounded-3xl border border-dashed border-stone-300 bg-white p-6 text-center text-sm text-stone-500">
        لا توجد إحداثيات مركزية منشورة لهذه الأحياء؛ لا نرسم مواقع تخمينية.
      </div>
    );
  }

  return (
    <div
      className="relative h-64 overflow-hidden rounded-3xl border border-stone-200 bg-[radial-gradient(circle_at_30%_20%,#ecfdf5,transparent_45%),radial-gradient(circle_at_80%_70%,#fef3c7,transparent_45%)] sm:h-72"
      role="img"
      aria-label="خريطة تقريبية لمراكز الأحياء دون مواقع المستخدمين"
    >
      <div className="absolute inset-0 opacity-60 [background-image:linear-gradient(to_right,#d6d3d1_1px,transparent_1px),linear-gradient(to_bottom,#d6d3d1_1px,transparent_1px)] [background-size:48px_48px]" />
      {positioned.map(({ row, x, y }) => {
        const selected = row.id === selectedId;
        return (
          <button
            key={row.id}
            type="button"
            onClick={() => onSelect(row.id)}
            style={{ left: `${x}%`, top: `${y}%` }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border px-2.5 py-1.5 text-[11px] font-bold shadow-sm transition ${
              selected
                ? 'z-10 scale-110 border-emerald-800 bg-emerald-800 text-white'
                : 'border-white bg-white/95 text-stone-700 hover:bg-emerald-50'
            }`}
            title={`مركز ${row.name} التقريبي`}
          >
            <span className="material-symbols-outlined mr-0.5 align-middle text-sm">
              location_on
            </span>
            {row.name}
          </button>
        );
      })}
      <div className="absolute bottom-2 right-3 rounded-full bg-white/90 px-3 py-1 text-[10px] text-stone-500">
        مراكز الأحياء فقط · ليست مواقع أشخاص
      </div>
    </div>
  );
}

export function SearchView() {
  const {
    neighborhoods,
    selectedNeighborhoodId,
    setSelectedNeighborhoodId,
    selectedNeighborhood,
  } = useAuth();
  const [query, setQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [category, setCategory] = useState('');
  const [posts, setPosts] = useState<RequestPost[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    ItemService.posts({
      originNeighborhoodId: selectedNeighborhoodId || undefined,
      search: appliedQuery || undefined,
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
  }, [selectedNeighborhoodId, appliedQuery, category]);

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const band of DISTANCE_BAND_ORDER) map[band] = 0;
    for (const post of posts) map[post.distanceBand] += 1;
    return map;
  }, [posts]);

  return (
    <div className="space-y-5">
      <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-stone-900">استكشاف الطلبات</h1>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-stone-500">
              اختر الحي المرجعي وابحث نصياً. تصنيفات المسافة هي نفس الحي، قريب،
              بعيد، غير محدد — ولا تُعاد مسافة رقمية دقيقة.
            </p>
          </div>
          <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800">
            {selectedNeighborhood?.name ?? 'لا يوجد حي مرجعي'}
          </span>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-[1.5fr_1fr_auto]">
          <label className="flex flex-col gap-1 text-xs font-semibold text-stone-600">
            بحث
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') setAppliedQuery(query.trim());
              }}
              placeholder="مثال: كرسي، توصيل، دواء"
              className="rounded-2xl border border-stone-300 px-4 py-2.5 text-sm outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-stone-600">
            التصنيف
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className="rounded-2xl border border-stone-300 px-4 py-2.5 text-sm outline-none focus:border-emerald-700"
            >
              <option value="">كل التصنيفات</option>
              {['طعام', 'ملابس', 'أدوات', 'صيانة', 'نقل', 'طبية', 'أخرى'].map((row) => (
                <option key={row} value={row}>{row}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => setAppliedQuery(query.trim())}
            className="self-end rounded-2xl bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-900"
          >
            بحث
          </button>
        </div>
        <p className="mt-2 text-[11px] leading-5 text-stone-400">
          الطلبات المجهولة تُصنّف برموز مهيكلة وقد لا تظهر ضمن تصفية نصية؛ هذا
          قيد بحث شفاف وليس إخفاءً مقصوداً.
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
        <section className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm" aria-labelledby="map-heading">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="map-heading" className="text-base font-bold text-stone-900">
              مراكز الأحياء التقريبية
            </h2>
            <span className="text-[11px] text-stone-400">اختيار النقطة يغيّر المرجع</span>
          </div>
          <CoarseNeighborhoodMap
            neighborhoods={neighborhoods}
            selectedId={selectedNeighborhoodId}
            onSelect={setSelectedNeighborhoodId}
          />
        </section>

        <section className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm" aria-labelledby="bands-heading">
          <h2 id="bands-heading" className="mb-3 text-base font-bold text-stone-900">
            توزيع النتائج حسب القرب
          </h2>
          <div className="grid grid-cols-2 gap-2">
            {DISTANCE_BAND_ORDER.map((band) => (
              <div key={band} className="rounded-2xl bg-stone-50 p-3">
                <p className="text-xs text-stone-500">{DISTANCE_BAND_LABELS[band]}</p>
                <p className="mt-1 text-2xl font-extrabold text-stone-900">{counts[band] ?? 0}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[11px] leading-5 text-stone-400">
            «غير محدد» تعني أن الخادم لم يجد تقديراً مركزياً موثوقاً، وليس صفر
            كيلومتر. لا تُعرض أي إحداثيات شخصية.
          </p>
        </section>
      </div>

      {error && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
          {error}
        </div>
      )}

      <section className="space-y-3" aria-labelledby="results-heading">
        <div className="flex items-center justify-between">
          <h2 id="results-heading" className="text-lg font-bold text-stone-900">
            النتائج
          </h2>
          <span className="text-xs text-stone-500">
            {loading ? 'جارٍ البحث…' : `${posts.length} نتيجة`}
          </span>
        </div>
        {!loading && posts.length === 0 && (
          <div className="rounded-3xl border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-500">
            لا توجد نتائج مطابقة. جرّب كلمة أعم أو حياً آخر.
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {posts.map((post) => (
            <FeedCard key={post.id} post={post} onOpen={(row) => setSelectedPostId(row.id)} />
          ))}
        </div>
      </section>

      <ItemDetailModal
        postId={selectedPostId}
        onClose={() => setSelectedPostId(null)}
      />
    </div>
  );
}
