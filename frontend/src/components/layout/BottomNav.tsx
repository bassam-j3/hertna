import { NavLink, useLocation } from 'react-router-dom';

const items = [
  { to: '/', label: 'الرئيسية', icon: 'home' },
  { to: '/search', label: 'استكشاف', icon: 'travel_explore' },
  { to: '/swaps', label: 'تبادلاتي', icon: 'handshake' },
  { to: '/profile', label: 'ملفي', icon: 'person' },
];

export function BottomNav({ onAdd }: { onAdd: () => void }) {
  const location = useLocation();
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-stone-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      aria-label="التنقل السفلي"
    >
      <div className="mx-auto grid max-w-md grid-cols-5 items-end px-2 py-1.5">
        {items.slice(0, 2).map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-semibold ${
                isActive ? 'text-emerald-800' : 'text-stone-500'
              }`
            }
          >
            <span className="material-symbols-outlined text-2xl">{item.icon}</span>
            {item.label}
          </NavLink>
        ))}
        <button
          type="button"
          onClick={onAdd}
          className="mx-auto -mt-5 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-800 text-white shadow-lg shadow-emerald-900/20 transition active:scale-95"
          aria-label="إضافة طلب"
        >
          <span className="material-symbols-outlined text-3xl">add</span>
        </button>
        {items.slice(2).map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-semibold ${
                isActive ? 'text-emerald-800' : 'text-stone-500'
              } ${
                location.pathname === '/swaps' && item.to === '/swaps'
                  ? ''
                  : ''
              }`
            }
          >
            <span className="material-symbols-outlined text-2xl">{item.icon}</span>
            {item.label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
