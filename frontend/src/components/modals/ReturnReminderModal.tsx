import type { SwapSnapshot } from '../../types';
import { Modal } from '../ui/Modal';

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
    <Modal
      title="تذكير موعد الإعادة"
      onClose={onClose}
      width="sm:max-w-md"
    >
      <p className="mt-2 text-sm leading-7 text-ink-2">
        {dueAt
          ? `الموعد المتفق عليه: ${dueAt.toLocaleString('ar-SY')}`
          : 'لا يوجد موعد إعادة مثبت في الشروط الحالية.'}
      </p>
      {days !== null && (
        <p className="mt-1 text-sm font-semibold text-primary-deep">
          {days > 0
            ? `متبقٍ ${days} يوماً تقريباً`
            : days === 0
              ? 'الموعد اليوم'
              : `فات الموعد بـ ${Math.abs(days)} يوماً`}
        </p>
      )}
      <p className="mt-3 rounded-2xl bg-warn-soft p-3 text-xs leading-5 text-on-warn-soft">
        هذا تذكير للقراءة فقط. لا يغيّر حالة التبادل ولا يكتمل بدلاً عنكما؛
        الإتمام يحتاج تأكيداً ثنائياً.
      </p>
      <button
        type="button"
        onClick={onClose}
        className="mt-4 w-full rounded-2xl bg-high px-4 py-2.5 text-sm font-bold text-ink"
      >
        إغلاق
      </button>
    </Modal>
  );
}
