import { NavLink } from 'react-router-dom';
import { Icon } from '../ui/Icon';
import { NAV_ITEMS } from './navigation';

function NavTab({ to, label, icon }: (typeof NAV_ITEMS)[number]) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      className={({ isActive }) =>
        `mx-auto flex w-full max-w-20 flex-col items-center rounded-full px-1 py-1.5 text-[11px] leading-4 transition ${
          isActive
            ? 'bg-primary-container font-bold text-on-primary-container'
            : 'font-semibold text-ink-2'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <Icon name={icon} className={`text-2xl leading-none ${isActive ? 'fill' : ''}`} />
          {label}
        </>
      )}
    </NavLink>
  );
}

/** Stitch v2 bottom bar with the raised add button (phones only). */
export function BottomNav({ onAdd }: { onAdd: () => void }) {
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 rounded-t-3xl border-t border-line/70 bg-surface pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgb(0_0_0/0.08)] md:hidden"
      aria-label="التنقل السفلي"
    >
      <div className="mx-auto grid max-w-md grid-cols-5 items-center gap-1 px-2 py-2">
        {NAV_ITEMS.slice(0, 2).map((item) => (
          <NavTab key={item.to} {...item} />
        ))}
        <button
          type="button"
          onClick={onAdd}
          className="mx-auto -mt-8 flex h-14 w-14 items-center justify-center rounded-full border-4 border-surface bg-primary-fill text-white shadow-lg transition active:scale-95"
          aria-label="إضافة طلب"
        >
          <Icon name="add" className="text-3xl leading-none" />
        </button>
        {NAV_ITEMS.slice(2).map((item) => (
          <NavTab key={item.to} {...item} />
        ))}
      </div>
    </nav>
  );
}
