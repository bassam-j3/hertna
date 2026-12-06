import type React from 'react';
import { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { RatingService } from '../../services/communityService';
import { errorMessage } from '../../services/apiClient';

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
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="rating-heading">
      <button
        type="button"
        aria-label="إغلاق"
        className="absolute inset-0 h-full w-full cursor-default bg-black/40"
        onClick={onClose}
      />
      <div className="relative mx-auto w-[min(94vw,30rem)] rounded-3xl bg-white p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="rating-heading" className="text-xl font-bold text-stone-900">
              تقييم الطرف الآخر
            </h2>
            <p className="mt-1 text-xs leading-5 text-stone-500">
              متاح فقط بعد إتمام موثّق ثنائي لتبادل مكتمل، مرة واحدة لكل طرف.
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
          <div role="alert" className="mt-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-900">
            {error}
          </div>
        )}

        {done ? (
          <div className="mt-4 rounded-2xl bg-emerald-50 p-4 text-sm leading-6 text-emerald-900">
            تم حفظ التقييم. لا نعرض متوسطاً وهمياً؛ سيظهر المتوسط فقط عندما
            توجد تقييمات موثّقة فعلية.
            <button
              type="button"
              onClick={onClose}
              className="mt-3 rounded-xl bg-emerald-800 px-4 py-2 font-bold text-white"
            >
              حسناً
            </button>
          </div>
        ) : (
          <form className="mt-4 space-y-4" onSubmit={submit}>
            <p className="text-sm text-stone-600">
              الطرف الآخر: <strong>{counterpartAlias}</strong>
            </p>
            <fieldset>
              <legend className="mb-2 text-sm font-semibold text-stone-700">التقييم</legend>
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map((value) => (
                  <label
                    key={value}
                    className={`flex flex-1 cursor-pointer flex-col items-center rounded-2xl border p-2 text-sm font-bold ${
                      rating === value
                        ? 'border-amber-500 bg-amber-50 text-amber-800'
                        : 'border-stone-200 text-stone-500'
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
            <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
              تعليق (اختياري)
              <textarea
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                maxLength={1000}
                className="min-h-20 rounded-2xl border border-stone-300 px-4 py-2.5 text-sm"
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-2xl bg-emerald-800 px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
            >
              {busy ? 'جارٍ الحفظ…' : 'حفظ التقييم'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
