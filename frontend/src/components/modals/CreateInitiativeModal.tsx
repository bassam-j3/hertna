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
import { Modal } from '../ui/Modal';

interface CreateInitiativeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (initiative: CommunityInitiative) => void;
}

const inputClass = 'field';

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
    <Modal
      title="مبادرة حي جديدة"
      description="تُنشأ كمسودة بانتظار مراجعة مستقلة. النشر لا يحدث تلقائياً."
      onClose={onClose}
      width="sm:max-w-2xl"
    >
      {error && (
        <div role="alert" className="mb-4 rounded-2xl bg-error-soft px-4 py-3 text-sm text-on-error-soft">
          {error}
        </div>
      )}

      <form className="space-y-3.5" onSubmit={submit}>
        <label className="flex flex-col gap-1 text-sm font-semibold text-ink-2">
          عنوان المبادرة
          <input
            className={inputClass}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            required
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold text-ink-2">
          الوصف
          <textarea
            className={`${inputClass} min-h-24`}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            required
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm font-semibold text-ink-2">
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
          <label className="flex flex-col gap-1 text-sm font-semibold text-ink-2">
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
          <label className="flex flex-col gap-1 text-sm font-semibold text-ink-2">
            البداية
            <input
              type="datetime-local"
              className={inputClass}
              value={start}
              onChange={(event) => setStart(event.target.value)}
              required
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold text-ink-2">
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
        <label className="flex flex-col gap-1 text-sm font-semibold text-ink-2">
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
          <label className="flex flex-col gap-1 text-sm font-semibold text-ink-2">
            المنطقة الزمنية
            <input
              className={inputClass}
              value={timeZone}
              onChange={(event) => setTimeZone(event.target.value)}
              required
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold text-ink-2">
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
        <label className="flex items-start gap-2 rounded-2xl border border-accent/40 bg-warn-soft p-3 text-xs leading-5 text-on-warn-soft">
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
        <p className="text-[11px] text-ink-2">
          أنت مسجل باسم {currentUser?.name ?? 'مستخدم'}؛ لا يمكن اختيار دور
          أو حي غير موثّق من الواجهة.
        </p>
        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-2xl border border-field-line px-4 py-3 text-sm font-bold text-ink-2"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={busy}
            className="flex-[1.4] rounded-2xl bg-primary-fill px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
          >
            {busy ? 'جارٍ الإرسال…' : 'إرسال للمراجعة'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export type { Neighborhood };
