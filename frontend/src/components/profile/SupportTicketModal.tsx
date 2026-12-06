import type React from 'react';
import { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { TicketService } from '../../services/communityService';
import { errorMessage } from '../../services/apiClient';

interface SupportTicketModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const inputClass =
  'w-full rounded-2xl border border-stone-300 bg-white px-4 py-2.5 text-sm text-stone-900 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100';

export function SupportTicketModal({
  isOpen,
  onClose,
}: SupportTicketModalProps) {
  const { ensureCsrf } = useAuth();
  const [type, setType] = useState('general');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setError(null);
      setDone(false);
      setMessage('');
      setType('general');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await ensureCsrf();
      await TicketService.create(type, message.trim());
      setDone(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="support-heading"
    >
      <button
        type="button"
        aria-label="إغلاق"
        className="absolute inset-0 h-full w-full cursor-default bg-black/40"
        onClick={onClose}
      />
      <div className="relative mx-auto w-[min(94vw,32rem)] rounded-3xl bg-white p-5 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="support-heading" className="text-xl font-bold text-stone-900">
              فتح تذكرة دعم
            </h2>
            <p className="mt-1 text-xs leading-5 text-stone-500">
              لا تُرفق كلمات مرور أو رموز دخول. الإشراف لا يرى محتوى التذكرة في
              قائمة الإشراف العامة.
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
          <div role="alert" className="mb-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-900">
            {error}
          </div>
        )}

        {done ? (
          <div className="rounded-2xl bg-emerald-50 p-4 text-sm leading-6 text-emerald-900">
            سُجلت التذكرة. لا يوجد رد فوري مزعوم؛ ستظهر الحالة من الخادم عند
            معالجتها.
            <button
              type="button"
              onClick={onClose}
              className="mt-3 rounded-xl bg-emerald-800 px-4 py-2 font-bold text-white"
            >
              حسناً
            </button>
          </div>
        ) : (
          <form className="space-y-3" onSubmit={submit}>
            <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
              النوع
              <select
                value={type}
                onChange={(event) => setType(event.target.value)}
                className={inputClass}
              >
                <option value="general">استفسار عام</option>
                <option value="account">مشكلة في الحساب</option>
                <option value="safety">بلاغ سلامة</option>
                <option value="privacy">خصوصية أو بيانات</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold text-stone-700">
              التفاصيل
              <textarea
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                required
                maxLength={4000}
                className={`${inputClass} min-h-28`}
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-2xl bg-emerald-800 px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
            >
              {busy ? 'جارٍ الإرسال…' : 'إرسال التذكرة'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
