import { setTheme, useTheme } from '../../utils/theme';
import { Icon } from './Icon';

/** Header button: switches between the light and dark theme. */
export function ThemeToggle() {
  const { dark } = useTheme();
  const label = dark ? 'تفعيل المظهر الفاتح' : 'تفعيل المظهر الداكن';
  return (
    <button
      type="button"
      data-testid="theme-toggle"
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      aria-label={label}
      title={label}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink-2 transition hover:bg-high"
    >
      <Icon name={dark ? 'light_mode' : 'dark_mode'} />
    </button>
  );
}
