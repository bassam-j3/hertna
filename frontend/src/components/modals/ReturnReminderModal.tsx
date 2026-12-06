import type { SwapSnapshot } from '../../types';

interface ReturnReminderModalProps {
  isOpen: boolean;
  swap: SwapSnapshot | null;
  onClose: () => void;
}

export function ReturnReminderModal({
  isOpen,
  swap,
  onClose,
}: ReturnReminderModalProps) {
  if (!isOpen || !swap) return null;
  const dueAt = swap.terms?.dueAt ? new Date(swap.terms.dueAt) : null;
  const days = dueAt
    ? Math.ceil((dueAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000))
    : null;

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="reminder-heading">
      <button
        type="button"
        aria-label="إغلاق"
        className="absolute inset-0 h-full w-full cursor-default bg-black/40"
        onClick={onClose}
      />
      <div className="relative mx-auto w-[min(94vw,28rem)] rounded-3xl bg-white p-5 shadow-2xl">
        <h2 id="reminder-heading" className="text-lg font-bold text-stone-900">
          تذكير موعد الإعادة
        </h2>
        <p className="mt-2 text-sm leading-7 text-stone-600">
          {dueAt
            ? `الموعد المتفق عليه: ${dueAt.toLocaleString('ar-SY')}`
            : 'لا يوجد موعد إعادة مثبت في الشروط الحالية.'}
        </p>
        {days !== null && (
          <p className="mt-1 text-sm font-semibold text-emerald-800">
            {days > 0
              ? `متبقٍ ${days} يوماً تقريباً`
              : days === 0
                ? 'الموعد اليوم'
                : `فات الموعد بـ ${Math.abs(days)} يوماً`}
          </p>
        )}
        <p className="mt-3 rounded-2xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">
          هذا تذكير للقراءة فقط. لا يغيّر حالة التبادل ولا يكتمل بدلاً عنكما؛
          الإتمام يحتاج تأكيداً ثنائياً.
        </p>
        <button
          type="button"
          onClick={onClose}
          className="mt-4 w-full rounded-2xl bg-stone-800 px-4 py-2.5 text-sm font-bold text-white"
        >
          إغلاق
        </button>
      </div>
    </div>
  );
}
