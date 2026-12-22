import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { NotificationService } from '../../services/communityService';
import { errorMessage } from '../../services/apiClient';
import type { NotificationItem } from '../../types';

interface NotificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUnreadChange?: () => void;
}

function notificationLink(deepLink: string | null): string | null {
  if (!deepLink) return null;
  if (deepLink.startsWith('/exchanges/')) {
    const id = deepLink.slice('/exchanges/'.length);
    return `/swaps?swap=${encodeURIComponent(id)}`;
  }
  if (deepLink === '/account') return '/profile';
  return deepLink;
}

export function NotificationModal({
  isOpen,
  onClose,
  onUnreadChange,
}: NotificationModalProps) {
  const navigate = useNavigate();
  const { ensureCsrf } = useAuth();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await NotificationService.list();
      setItems(rows);
      onUnreadChange?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [onUnreadChange]);

  useEffect(() => {
    if (isOpen) void load();
  }, [isOpen, load]);

  if (!isOpen) return null;

  const markAll = async () => {
    setError(null);
    try {
      await ensureCsrf();
      await NotificationService.markAllRead();
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const clearAll = async () => {
    if (!window.confirm('حذف كل الإشعارات؟')) return;
    setError(null);
    try {
      await ensureCsrf();
      await NotificationService.removeAll();
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const openItem = async (item: NotificationItem) => {
    setError(null);
    try {
      if (!item.read) {
        await ensureCsrf();
        await NotificationService.markRead(item.id);
      }
      const target = notificationLink(item.deepLink);
      onClose();
      if (target) navigate(target);
      else await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const removeItem = async (item: NotificationItem) => {
    setError(null);
    setBusyId(item.id);
    try {
      await ensureCsrf();
      await NotificationService.remove(item.id);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notifications-heading"
    >
      <button
        type="button"
        aria-label="إغلاق الإشعارات"
        className="absolute inset-0 h-full w-full cursor-default bg-black/40"
        onClick={onClose}
      />
      <div className="relative mx-auto flex max-h-[85vh] w-[min(94vw,36rem)] flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-stone-100 px-5 py-4">
          <div>
            <h2 id="notifications-heading" className="text-lg font-bold text-stone-900">
              الإشعارات
            </h2>
            <p className="text-xs text-stone-500">
              تُنشأ من أحداث خادمية موثّقة فقط.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100"
            aria-label="إغلاق"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 border-b border-stone-100 px-4 py-2 text-xs">
          <button
            type="button"
            onClick={markAll}
            className="rounded-full px-3 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-50"
          >
            تعليم الكل كمقروء
          </button>
          <button
            type="button"
            onClick={clearAll}
            className="rounded-full px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-50"
          >
            حذف الكل
          </button>
        </div>

        {error && (
          <div role="alert" className="m-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-900">
            {error}
          </div>
        )}

        <div className="min-h-32 overflow-y-auto p-3">
          {loading && (
            <p className="p-6 text-center text-sm text-stone-500">جارٍ التحميل…</p>
          )}
          {!loading && items.length === 0 && (
            <div className="p-8 text-center text-sm text-stone-500">
              <span className="material-symbols-outlined mb-2 block text-3xl text-stone-300">
                notifications_off
              </span>
              لا توجد إشعارات بعد. لن نخترع إشعارات تجريبية.
            </div>
          )}
          {!loading &&
            items.map((item) => (
              <div key={item.id} className="mb-2 flex items-start gap-1">
              <button
                type="button"
                onClick={() => void openItem(item)}
                className={`flex min-w-0 flex-1 items-start gap-3 rounded-2xl border p-3 text-right transition ${
                  item.read
                    ? 'border-stone-100 bg-white hover:bg-stone-50'
                    : 'border-emerald-100 bg-emerald-50/60 hover:bg-emerald-50'
                }`}
              >
                <span
                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                    item.read ? 'bg-stone-100 text-stone-500' : 'bg-emerald-700 text-white'
                  }`}
                >
                  <span className="material-symbols-outlined text-lg">
                    {item.type === 'CASE'
                      ? 'gavel'
                      : item.type === 'INITIATIVE'
                        ? 'groups'
                        : 'notifications'}
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-stone-900">{item.title}</span>
                    {!item.read && (
                      <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-emerald-600" />
                    )}
                  </span>
                  <span className="mt-0.5 block text-sm leading-6 text-stone-600">
                    {item.message}
                  </span>
                  <span className="mt-1 block text-[11px] text-stone-400">
                    {new Date(item.createdAt).toLocaleString('ar-SY')}
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => void removeItem(item)}
                disabled={busyId !== null}
                aria-label={`حذف الإشعار: ${item.title}`}
                className="mt-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-stone-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40"
              >
                <span className="material-symbols-outlined text-lg">delete</span>
              </button>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
