import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { NotificationService } from '../../services/communityService';
import { errorMessage } from '../../services/apiClient';
import type { NotificationItem } from '../../types';
import { relativeTime } from '../../utils/requests';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { Notice } from '../ui/Notice';

interface NotificationModalProps {
  onClose: () => void;
  onUnreadChange: (unread: number) => void;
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

/** Mounted only while open. */
export function NotificationModal({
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
      onUnreadChange(rows.filter((row) => !row.read).length);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [onUnreadChange]);

  useEffect(() => {
    void load();
  }, [load]);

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
    <Modal title="الإشعارات" onClose={onClose}>
      {items.length > 0 && (
        <div className="-mt-1 mb-2 flex items-center justify-between gap-2 text-[13px]">
          <button
            type="button"
            onClick={() => void markAll()}
            className="min-h-9 rounded-full px-3 font-bold text-primary hover:bg-primary/10"
          >
            تعليم الكل كمقروء
          </button>
          <button
            type="button"
            onClick={() => void clearAll()}
            className="min-h-9 rounded-full px-3 font-bold text-error hover:bg-error/10"
          >
            حذف الكل
          </button>
        </div>
      )}

      {error && (
        <Notice tone="error" role="alert" className="mb-3">
          {error}
        </Notice>
      )}

      {loading && items.length === 0 && (
        <p className="p-6 text-center text-sm text-ink-2">جارٍ التحميل…</p>
      )}
      {!loading && !error && items.length === 0 && (
        <div className="p-8 text-center text-sm text-ink-2">
          <Icon name="notifications_off" className="mb-2 !block text-4xl text-ink-3" />
          لا توجد إشعارات بعد.
        </div>
      )}
      <ul className="space-y-2">
        {items.map((item) => (
          <li
            key={item.id}
            className={`flex items-start rounded-2xl border ${
              item.read
                ? 'border-line/70 bg-card'
                : 'border-primary/40 bg-primary-soft/45'
            }`}
          >
            <button
              type="button"
              onClick={() => void openItem(item)}
              className="flex min-w-0 flex-1 items-start gap-3 rounded-2xl p-3 text-start"
            >
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  item.read ? 'bg-high text-ink-2' : 'bg-primary-fill text-white'
                }`}
              >
                <Icon
                  name={
                    item.type === 'CASE'
                      ? 'gavel'
                      : item.type === 'INITIATIVE'
                        ? 'groups'
                        : 'notifications'
                  }
                  className="text-xl leading-none"
                />
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={`block text-sm text-ink ${item.read ? 'font-semibold' : 'font-bold'}`}
                >
                  {item.title}
                  {!item.read && <span className="sr-only"> (غير مقروء)</span>}
                </span>
                <span className="mt-0.5 block text-[13px] leading-6 text-ink-2">
                  {item.message}
                </span>
                <span className="mt-0.5 block text-xs text-ink-2">
                  {relativeTime(item.createdAt)}
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => void removeItem(item)}
              disabled={busyId !== null}
              aria-label={`حذف الإشعار: ${item.title}`}
              className="m-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-2 hover:bg-error/10 hover:text-error disabled:opacity-40"
            >
              <Icon name="delete" className="text-lg leading-none" />
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
