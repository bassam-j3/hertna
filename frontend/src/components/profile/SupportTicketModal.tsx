import type React from 'react';
import { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { TicketService } from '../../services/communityService';
import { errorMessage } from '../../services/apiClient';
import { Modal } from '../ui/Modal';

interface SupportTicketModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const inputClass = 'field';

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
    <Modal
      title="فتح تذكرة دعم"
      description="لا تُرفق كلمات مرور أو رموز دخول. الإشراف لا يرى محتوى التذكرة في قائمة الإشراف العامة."
      onClose={onClose}
      width="sm:max-w-lg"
    >
      {error && (
        <div role="alert" className="mb-3 rounded-2xl bg-error-soft px-4 py-3 text-sm text-on-error-soft">
          {error}
        </div>
      )}

      {done ? (
        <div className="rounded-2xl bg-primary-soft p-4 text-sm leading-6 text-primary-deep">
          سُجلت التذكرة. لا يوجد رد فوري مزعوم؛ ستظهر الحالة من الخادم عند
          معالجتها.
          <button
            type="button"
            onClick={onClose}
            className="mt-3 rounded-xl bg-primary-fill px-4 py-2 font-bold text-white"
          >
            حسناً
          </button>
        </div>
      ) : (
        <form className="space-y-3" onSubmit={submit}>
          <label className="flex flex-col gap-1 text-sm font-semibold text-ink-2">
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
          <label className="flex flex-col gap-1 text-sm font-semibold text-ink-2">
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
            className="w-full rounded-2xl bg-primary-fill px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
          >
            {busy ? 'جارٍ الإرسال…' : 'إرسال التذكرة'}
          </button>
        </form>
      )}
    </Modal>
  );
}
