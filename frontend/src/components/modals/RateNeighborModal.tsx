import type React from 'react';
import { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { RatingService } from '../../services/communityService';
import { errorMessage } from '../../services/apiClient';
import { Modal } from '../ui/Modal';

interface RateNeighborModalProps {
  isOpen: boolean;
  swapId: string | null;
  counterpartAlias: string;
  onClose: () => void;
  onRated?: () => void;
}

export function RateNeighborModal({
  isOpen,
  swapId,
  counterpartAlias,
  onClose,
  onRated,
}: RateNeighborModalProps) {
  const { ensureCsrf } = useAuth();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setRating(5);
      setComment('');
      setError(null);
      setDone(false);
    }
  }, [isOpen]);

  if (!isOpen || !swapId) return null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await ensureCsrf();
      await RatingService.create(swapId, rating, comment);
      setDone(true);
      onRated?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="تقييم الطرف الآخر"
      description="متاح فقط بعد إتمام موثّق ثنائي لتبادل مكتمل، مرة واحدة لكل طرف."
      onClose={onClose}
      width="sm:max-w-md"
    >
      {error && (
        <div role="alert" className="mt-3 rounded-2xl bg-error-soft px-4 py-3 text-sm text-on-error-soft">
          {error}
        </div>
      )}

      {done ? (
        <div className="mt-4 rounded-2xl bg-primary-soft p-4 text-sm leading-6 text-primary-deep">
          تم حفظ التقييم. لا نعرض متوسطاً وهمياً؛ سيظهر المتوسط فقط عندما
          توجد تقييمات موثّقة فعلية.
          <button
            type="button"
            onClick={onClose}
            className="mt-3 rounded-xl bg-primary-fill px-4 py-2 font-bold text-white"
          >
            حسناً
          </button>
        </div>
      ) : (
        <form className="mt-4 space-y-4" onSubmit={submit}>
          <p className="text-sm text-ink-2">
            الطرف الآخر: <strong>{counterpartAlias}</strong>
          </p>
          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-ink-2">التقييم</legend>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((value) => (
                <label
                  key={value}
                  className={`flex flex-1 cursor-pointer flex-col items-center rounded-2xl border p-2 text-sm font-bold ${
                    rating === value
                      ? 'border-accent bg-warn-soft text-on-warn-soft'
                      : 'border-line text-ink-2'
                  }`}
                >
                  <input
                    type="radio"
                    name="rating"
                    value={value}
                    checked={rating === value}
                    onChange={() => setRating(value)}
                    className="sr-only"
                  />
                  <span className="material-symbols-outlined">star</span>
                  {value}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex flex-col gap-1 text-sm font-semibold text-ink-2">
            تعليق (اختياري)
            <textarea
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              maxLength={1000}
              className="min-h-20 rounded-2xl border border-field-line px-4 py-2.5 text-sm"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-2xl bg-primary-fill px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
          >
            {busy ? 'جارٍ الحفظ…' : 'حفظ التقييم'}
          </button>
        </form>
      )}
    </Modal>
  );
}
