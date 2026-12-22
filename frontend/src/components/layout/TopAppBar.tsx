import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useVisibleRefresh } from '../../hooks/useVisibleRefresh';
import { NotificationService } from '../../services/communityService';
import { NotificationModal } from '../modals/NotificationModal';
import { Icon } from '../ui/Icon';
import { ThemeToggle } from '../ui/ThemeToggle';
import { NAV_ITEMS } from './navigation';

export function TopAppBar({ onAdd }: { onAdd: () => void }) {
  const {
    currentUser,
    neighborhoods,
    selectedNeighborhoodId,
    setSelectedNeighborhoodId,
    isSuperAdmin,
    isCommittee,
  } = useAuth();
  const { pathname } = useLocation();
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [unread, setUnread] = useState(0);

  const loadUnread = useCallback(async () => {
    try {
      const rows = await NotificationService.list();
      setUnread(rows.filter((row) => !row.read).length);
    } catch {
      // Keep the last known count; the next refresh corrects it.
    }
  }, []);

  useEffect(() => {
    void loadUnread();
  }, [loadUnread, pathname]);

  useVisibleRefresh(loadUnread);

  const navItems = isCommittee
    ? [
        ...NAV_ITEMS,
        { to: '/admin', label: isSuperAdmin ? 'الإدارة' : 'لجنة الحي', icon: '' },
      ]
    : NAV_ITEMS;

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-line/70 bg-surface">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-3 sm:gap-3 sm:px-6">
          <Link
            to="/"
            className="flex shrink-0 items-center gap-2"
            aria-label="حارتنا - الصفحة الرئيسية"
          >
            <img src="/haretna_emblem.png" alt="" width={38} height={38} className="h-9.5 w-9.5 rounded-full dark:bg-white dark:p-0.5" />
            <span className="hidden text-[22px] font-extrabold text-primary min-[400px]:block">
              حارتنا
            </span>
          </Link>

          <label className="flex h-9 min-w-0 items-center gap-1 rounded-full bg-low ps-2.5 focus-within:outline-2 focus-within:outline-primary dark:bg-container">
            <Icon name="location_on" className="fill shrink-0 text-base leading-none text-primary" />
            <span className="sr-only">الحي المرجعي</span>
            <select
              id="origin-neighborhood"
              data-testid="neighborhood-select"
              value={selectedNeighborhoodId}
              onChange={(event) => setSelectedNeighborhoodId(event.target.value)}
              className="h-9 w-36 min-w-0 truncate rounded-full !bg-transparent pe-1 text-[13px] font-semibold text-ink outline-none md:w-auto sm:max-w-44"
              title="المسافة تُحسب من مركز هذا الحي، وليس من موقعك الشخصي"
            >
              {neighborhoods.length === 0 && (
                <option value="">لا توجد أحياء متاحة</option>
              )}
              {neighborhoods.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name} — {row.city}
                </option>
              ))}
            </select>
          </label>

          <nav
            className="hidden flex-1 items-center justify-center gap-1 md:flex"
            aria-label="التنقل الرئيسي"
          >
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `whitespace-nowrap rounded-full px-3 py-2 text-sm font-semibold transition lg:px-4 ${
                    isActive
                      ? 'bg-primary-container text-on-primary-container'
                      : 'text-ink-2 hover:bg-high hover:text-ink'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="ms-auto flex shrink-0 items-center gap-0.5 sm:gap-1.5">
            <button
              type="button"
              onClick={onAdd}
              className="btn btn-primary !hidden !min-h-10 whitespace-nowrap !rounded-full lg:!inline-flex"
            >
              <Icon name="add" className="text-xl leading-none" />
              طلب جديد
            </button>
            <ThemeToggle />
            <button
              type="button"
              onClick={() => setNotificationsOpen(true)}
              className={`relative flex h-10 w-10 items-center justify-center rounded-full transition hover:bg-high ${
                unread > 0 ? 'text-primary' : 'text-ink-2'
              }`}
              aria-label={unread > 0 ? `فتح الإشعارات، ${unread} غير مقروء` : 'فتح الإشعارات'}
            >
              <Icon name="notifications" className={unread > 0 ? 'fill' : ''} />
              {unread > 0 && (
                <span
                  data-testid="unread-badge"
                  className="absolute end-0 top-0 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-surface bg-accent px-1 text-[10px] font-bold leading-none text-on-accent"
                >
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </button>
            <Link
              to="/profile"
              className="hidden h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-primary-soft text-primary-deep sm:flex"
              aria-label="الملف الشخصي"
            >
              {currentUser?.avatar ? (
                <img src={currentUser.avatar} alt="" className="h-full w-full object-cover" />
              ) : (
                <Icon name="person" />
              )}
            </Link>
          </div>
        </div>
      </header>

      {notificationsOpen && (
        <NotificationModal
          onClose={() => setNotificationsOpen(false)}
          onUnreadChange={setUnread}
        />
      )}
    </>
  );
}
