import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { NotificationService } from '../../services/communityService';
import { NotificationModal } from '../modals/NotificationModal';

const navItems = [
  { to: '/', label: 'الرئيسية', icon: 'home' },
  { to: '/search', label: 'استكشاف', icon: 'travel_explore' },
  { to: '/swaps', label: 'تبادلاتي', icon: 'handshake' },
  { to: '/profile', label: 'ملفي', icon: 'person' },
];

export function TopAppBar() {
  const {
    currentUser,
    neighborhoods,
    selectedNeighborhoodId,
    setSelectedNeighborhoodId,
    selectedNeighborhood,
    isSuperAdmin,
    isCommittee,
  } = useAuth();
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [unread, setUnread] = useState(0);

  const loadUnread = useCallback(async () => {
    try {
      const rows = await NotificationService.list();
      setUnread(rows.filter((row) => !row.read).length);
    } catch {
      setUnread(0);
    }
  }, []);

  useEffect(() => {
    void loadUnread();
  }, [loadUnread, currentUser?.id]);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-stone-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
          <Link
            to="/"
            className="flex shrink-0 items-center gap-2.5"
            aria-label="حارتنا - الصفحة الرئيسية"
          >
            <span className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-2xl bg-emerald-800">
              <img
                src="/haretna_logo.png"
                alt=""
                className="h-10 w-10 object-contain"
                onError={(event) => {
                  event.currentTarget.style.display = 'none';
                }}
              />
              <span className="material-symbols-outlined text-white">diversity_3</span>
            </span>
            <span className="hidden text-xl font-extrabold tracking-tight text-emerald-900 sm:block">
              حارتنا
            </span>
          </Link>

          <nav className="hidden flex-1 items-center justify-center gap-1 md:flex" aria-label="التنقل الرئيسي">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `rounded-full px-4 py-2 text-sm font-semibold transition ${
                    isActive
                      ? 'bg-emerald-50 text-emerald-900'
                      : 'text-stone-600 hover:bg-stone-50 hover:text-stone-900'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
            {isCommittee && (
              <NavLink
                to="/admin"
                className={({ isActive }) =>
                  `rounded-full px-4 py-2 text-sm font-semibold transition ${
                    isActive
                      ? 'bg-amber-50 text-amber-900'
                      : 'text-stone-600 hover:bg-stone-50 hover:text-stone-900'
                  }`
                }
              >
                {isSuperAdmin ? 'الإدارة' : 'لجنة الحي'}
              </NavLink>
            )}
          </nav>

          <div className="flex flex-1 items-center justify-end gap-2 md:flex-none">
            <label className="sr-only" htmlFor="origin-neighborhood">
              الحي المرجعي
            </label>
            <select
              id="origin-neighborhood"
              data-testid="neighborhood-select"
              value={selectedNeighborhoodId}
              onChange={(event) => setSelectedNeighborhoodId(event.target.value)}
              className="max-w-[9.5rem] rounded-full border border-stone-200 bg-stone-50 px-3 py-2 text-sm font-semibold text-stone-800 outline-none focus:border-emerald-600 sm:max-w-none"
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

            <button
              type="button"
              onClick={() => setNotificationsOpen(true)}
              className="relative flex h-11 w-11 items-center justify-center rounded-full text-stone-600 transition hover:bg-stone-100"
              aria-label="فتح الإشعارات"
            >
              <span className="material-symbols-outlined">notifications</span>
              {unread > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </button>

            <Link
              to="/profile"
              className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full border border-stone-200 bg-stone-100 text-stone-700"
              aria-label="الملف الشخصي"
            >
              {currentUser?.avatar ? (
                <img src={currentUser.avatar} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="material-symbols-outlined">person</span>
              )}
            </Link>
          </div>
        </div>

        <div className="border-t border-stone-100 bg-stone-50/70 px-4 py-1.5 text-center text-[11px] leading-5 text-stone-500 sm:px-6 md:text-right">
          الحي المرجعي: <strong className="font-semibold text-stone-700">{selectedNeighborhood?.name ?? 'غير محدد'}</strong>
          {' · '}المسافات تقريبية بين مراكز الأحياء ولا تمثل موقع أي شخص.
        </div>
      </header>

      <NotificationModal
        isOpen={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        onUnreadChange={loadUnread}
      />
    </>
  );
}
