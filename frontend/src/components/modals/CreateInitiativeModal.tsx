import type React from 'react';
import { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { InitiativeService } from '../../services/initiativeService';
import { errorMessage } from '../../services/apiClient';
import type {
  CommunityInitiative,
  InitiativeCategory,
  Neighborhood,
} from '../../types';

interface CreateInitiativeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (initiative: CommunityInitiative) => void;
}

const inputClass =
  'w-full rounded-2xl border border-stone-300 bg-white px-4 py-2.5 text-sm text-stone-900 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100';

const CATEGORIES: Array<{ value: InitiativeCategory; label: string }> = [
  { value: 'GENERAL', label: 'عامة' },
  { value: 'CLEANUP', label: 'تنظيف' },
  { value: 'FOOD', label: 'غذاء' },
  { value: 'MAINTENANCE', label: 'صيانة' },
  { value: 'CHARITY', label: 'خيرية' },
];

export function CreateInitiativeModal({
  isOpen,
  onClose,
  onCreated,
}: CreateInitiativeModalProps) {
  const { neighborhoods, selectedNeighborhoodId, currentUser, ensureCsrf } =
    useAuth();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<InitiativeCategory>('GENERAL');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [location, setLocation] = useState('');
  const [timeZone, setTimeZone] = useState('Asia/Damascus');
  const [maxParticipants, setMaxParticipants] = useState('');
  const [neighborhoodId, setNeighborhoodId] = useState(selectedNeighborhoodId);
  const [venueConsent, setVenueConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) setNeighborhoodId(selectedNeighborhoodId);
  }, [isOpen, selectedNeighborhoodId]);

  if (!isOpen) return null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!start || !end) {
      setError('حدد وقت البداية والنهاية.');
      return;
    }
    const startDate = new Date(start);
    const endDate = new Date(end);
    if (
      Number.isNaN(startDate.getTime()) ||
      Number.isNaN(endDate.getTime()) ||
      endDate <= startDate
    ) {
      setError('وقت النهاية يجب أن يكون بعد البداية.');
      return;
    }
    if (!neighborhoodId) {
      setError('اختر حياً.');
      return;
    }
    setBusy(true);
    try {
      await ensureCsrf();
      const created = await InitiativeService.create({
        title: title.trim(),
        description: description.trim(),
        category,
        date: start.slice(0, 10),
        time: start.slice(11, 16),
        location: location.trim(),
        timeZone: timeZone.trim(),
        scheduledStartAt: startDate.toISOString(),
        scheduledEndAt: endDate.toISOString(),
        neighborhoodId,
        ...(maxParticipants.trim()
          ? { maxParticipants: Number(maxParticipants) }
          : {}),
        venuePublicationConsent: venueConsent,
      });
      onCreated(created);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="create-initiative-heading">
      <button
        type="button"
        aria-label="إغلاق"
        className="absolute inset-0 h-full w-full cursor-default bg-black/40"
        onClick={onClose}
      />
      <div className="relative mx-auto max-h-[90vh] w-[min(94vw,40rem)] overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="create-initiative-heading" className="text-xl font-bold text-stone-900">
              مبادرة حي جديدة
            </h2>
            <p className="mt-1 text-sm leading-6 text-stone-500">
              تُنشأ كمسودة بانتظار مراجعة مستقلة. النشر لا يحدث تلقائياً.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100"
            aria-label="إغلاق"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {error && (
          <div role="alert" className="mb-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-900">
            {error}
          </div>
        )}

        <form className="space-y-3.5" onSubmit={submit}>
          <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
            عنوان المبادرة
            <input
              className={inputClass}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
            الوصف
            <textarea
              className={`${inputClass} min-h-24`}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              required
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
              الفئة
              <select
                className={inputClass}
                value={category}
                onChange={(event) => setCategory(event.target.value as InitiativeCategory)}
              >
                {CATEGORIES.map((row) => (
                  <option key={row.value} value={row.value}>{row.label}</option>
                ))}
              </select>
            </label>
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
            <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
              البداية
              <input
                type="datetime-local"
                className={inputClass}
                value={start}
                onChange={(event) => setStart(event.target.value)}
                required
              />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
              النهاية
              <input
                type="datetime-local"
                className={inputClass}
                value={end}
                onChange={(event) => setEnd(event.target.value)}
                required
              />
            </label>
          </div>
          <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
            المكان التفصيلي (لن يظهر للعامة إلا بموافقتك)
            <input
              className={inputClass}
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              placeholder="مثال: مدخل الحديقة الشمالي"
              required
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
              المنطقة الزمنية
              <input
                className={inputClass}
                value={timeZone}
                onChange={(event) => setTimeZone(event.target.value)}
                required
              />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
              الحد الأقصى للمشاركين (اختياري)
              <input
                type="number"
                min={1}
                className={inputClass}
                value={maxParticipants}
                onChange={(event) => setMaxParticipants(event.target.value)}
              />
            </label>
          </div>
          <label className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4"
              checked={venueConsent}
              onChange={(event) => setVenueConsent(event.target.checked)}
            />
            <span>
              أوافق على نشر اسم المكان للمشاركين المنضمين بعد الاعتماد. يمكن
              سحبه لاحقاً، ويظل الموقع العام محجوباً افتراضياً.
            </span>
          </label>
          <p className="text-[11px] text-stone-400">
            أنت مسجل باسم {currentUser?.name ?? 'مستخدم'}؛ لا يمكن اختيار دور
            أو حي غير موثّق من الواجهة.
          </p>
          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-2xl border border-stone-300 px-4 py-3 text-sm font-bold text-stone-700"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={busy}
              className="flex-[1.4] rounded-2xl bg-emerald-800 px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
            >
              {busy ? 'جارٍ الإرسال…' : 'إرسال للمراجعة'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export type { Neighborhood };
