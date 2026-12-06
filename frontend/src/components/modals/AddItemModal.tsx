import type React from 'react';
import { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { ItemService } from '../../services/itemService';
import { errorMessage } from '../../services/apiClient';
import type {
  AnonymousCategoryCode,
  AnonymousNeedCode,
  CreatePostInput,
  RequestPost,
} from '../../types';

interface AddItemModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (post: RequestPost) => void;
}

const inputClass =
  'w-full rounded-2xl border border-stone-300 bg-white px-4 py-2.5 text-sm text-stone-900 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100';

const ANONYMOUS_CATEGORIES: Array<{
  value: AnonymousCategoryCode;
  label: string;
}> = [
  { value: 'FOOD', label: 'طعام' },
  { value: 'CLOTHING', label: 'ملابس' },
  { value: 'HOUSEHOLD', label: 'مستلزمات منزلية' },
  { value: 'FURNITURE', label: 'أثاث' },
  { value: 'TOOLS', label: 'أدوات' },
  { value: 'TRANSPORT', label: 'نقل' },
  { value: 'MEDICAL', label: 'طبي' },
  { value: 'OTHER', label: 'أخرى' },
];

const ANONYMOUS_NEEDS: Array<{ value: AnonymousNeedCode; label: string }> = [
  { value: 'ITEM', label: 'عنصر / مادة' },
  { value: 'SERVICE', label: 'خدمة' },
  { value: 'DELIVERY', label: 'توصيل' },
  { value: 'REPAIR', label: 'إصلاح' },
];

export function AddItemModal({
  isOpen,
  onClose,
  onCreated,
}: AddItemModalProps) {
  const {
    neighborhoods,
    selectedNeighborhoodId,
    ensureCsrf,
  } = useAuth();
  const [anonymous, setAnonymous] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('طعام');
  const [urgent, setUrgent] = useState(false);
  const [location, setLocation] = useState('');
  const [tags, setTags] = useState('');
  const [neighborhoodId, setNeighborhoodId] = useState(selectedNeighborhoodId);
  const [anonymousCategory, setAnonymousCategory] =
    useState<AnonymousCategoryCode>('FOOD');
  const [anonymousNeed, setAnonymousNeed] =
    useState<AnonymousNeedCode>('ITEM');
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setNeighborhoodId(selectedNeighborhoodId);
      setError(null);
    }
  }, [isOpen, selectedNeighborhoodId]);

  if (!isOpen) return null;

  const payload = (): CreatePostInput => {
    if (anonymous) {
      return {
        isAnonymous: true,
        urgent,
        neighborhoodId: neighborhoodId || undefined,
        anonymousCategoryCode: anonymousCategory,
        anonymousNeedCode: anonymousNeed,
        anonymousQuantity: Math.max(1, Math.min(100, Math.floor(quantity))),
      };
    }
    return {
      type: 'REQUEST',
      title: title.trim(),
      category: category.trim(),
      description: description.trim() || undefined,
      urgent,
      location: location.trim() || undefined,
      tags: tags
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean),
      neighborhoodId: neighborhoodId || undefined,
    };
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!anonymous && !title.trim()) {
      setError('عنوان الطلب مطلوب.');
      return;
    }
    if (!neighborhoodId) {
      setError('اختر حياً مرجعياً حتى يظهر الطلب ضمن نطاق صحيح.');
      return;
    }
    setBusy(true);
    try {
      await ensureCsrf();
      const created = await ItemService.createPost(payload());
      onCreated(created);
      setTitle('');
      setDescription('');
      setTags('');
      setLocation('');
      setUrgent(false);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="add-request-heading">
      <button
        type="button"
        aria-label="إغلاق نافذة الطلب"
        className="absolute inset-0 h-full w-full cursor-default bg-black/40"
        onClick={onClose}
      />
      <div className="relative mx-auto max-h-[90vh] w-[min(94vw,36rem)] overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 id="add-request-heading" className="text-xl font-bold text-stone-900">
              طلب مساعدة من الحي
            </h2>
            <p className="mt-1 text-sm leading-6 text-stone-500">
              كل المنشورات طلبات. لا توجد أزرار «إعارة/هدية»، ولا تُرسل إحداثيات
              شخصية.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100"
            aria-label="إغلاق"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-2 rounded-2xl bg-stone-100 p-1 text-sm font-semibold">
          <button
            type="button"
            onClick={() => setAnonymous(false)}
            className={`rounded-xl px-3 py-2 ${!anonymous ? 'bg-white text-emerald-800 shadow-sm' : 'text-stone-600'}`}
          >
            طلب عادي
          </button>
          <button
            type="button"
            onClick={() => setAnonymous(true)}
            className={`rounded-xl px-3 py-2 ${anonymous ? 'bg-white text-emerald-800 shadow-sm' : 'text-stone-600'}`}
          >
            طلب مجهول مهيكل
          </button>
        </div>

        {error && (
          <div role="alert" className="mb-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-900">
            {error}
          </div>
        )}

        <form className="space-y-3.5" onSubmit={submit}>
          {anonymous ? (
            <>
              <div className="rounded-2xl border border-emerald-100 bg-emerald-50/70 p-3 text-xs leading-5 text-emerald-900">
                الطلب المجهول يسمح فقط بالفئة والحاجة والكمية. لا عنوان حر، ولا
                وصف، ولا صورة، ولا موقع، ولا وسوم.
              </div>
              <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
                الفئة
                <select
                  className={inputClass}
                  value={anonymousCategory}
                  onChange={(event) =>
                    setAnonymousCategory(event.target.value as AnonymousCategoryCode)
                  }
                >
                  {ANONYMOUS_CATEGORIES.map((row) => (
                    <option key={row.value} value={row.value}>{row.label}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
                نوع الحاجة
                <select
                  className={inputClass}
                  value={anonymousNeed}
                  onChange={(event) =>
                    setAnonymousNeed(event.target.value as AnonymousNeedCode)
                  }
                >
                  {ANONYMOUS_NEEDS.map((row) => (
                    <option key={row.value} value={row.value}>{row.label}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
                الكمية
                <input
                  type="number"
                  min={1}
                  max={100}
                  className={inputClass}
                  value={quantity}
                  onChange={(event) => setQuantity(Number(event.target.value))}
                />
              </label>
            </>
          ) : (
            <>
              <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
                عنوان الطلب
                <input
                  className={inputClass}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  maxLength={120}
                  required
                />
              </label>
              <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
                الفئة
                <select
                  className={inputClass}
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                >
                  {['طعام', 'ملابس', 'أدوات', 'صيانة', 'نقل', 'طبية', 'أخرى'].map(
                    (row) => <option key={row} value={row}>{row}</option>,
                  )}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
                تفاصيل مفيدة
                <textarea
                  className={`${inputClass} min-h-24 resize-y`}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  maxLength={2000}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
                مكان تقريبي (وصف فقط، بلا إحداثيات)
                <input
                  className={inputClass}
                  value={location}
                  onChange={(event) => setLocation(event.target.value)}
                  placeholder="مثال: قرب حديقة الحي"
                />
              </label>
              <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
                وسوم مفصولة بفواصل (اختياري)
                <input
                  className={inputClass}
                  value={tags}
                  onChange={(event) => setTags(event.target.value)}
                  placeholder="كرسي متحرك, توصيل"
                />
              </label>
            </>
          )}

          <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
            الحي
            <select
              className={inputClass}
              value={neighborhoodId}
              onChange={(event) => setNeighborhoodId(event.target.value)}
              required
            >
              <option value="">اختر الحي</option>
              {neighborhoods.map((row) => (
                <option key={row.id} value={row.id}>{row.name} — {row.city}</option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-2 rounded-2xl border border-stone-200 px-3 py-2.5 text-sm font-semibold text-stone-700">
            <input
              type="checkbox"
              checked={urgent}
              onChange={(event) => setUrgent(event.target.checked)}
              className="h-4 w-4 rounded border-stone-300 text-emerald-700"
            />
            هذا الطلب عاجل
          </label>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-2xl border border-stone-300 px-4 py-3 text-sm font-bold text-stone-700 hover:bg-stone-50"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={busy}
              className="flex-[1.4] rounded-2xl bg-emerald-800 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
            >
              {busy ? 'جارٍ النشر…' : 'نشر الطلب'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
