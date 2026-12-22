import { useSyncExternalStore } from 'react';

/**
 * Light/dark theme. The choice is the only thing this app keeps in
 * localStorage, and only after the user picks one; until then the OS
 * preference applies. `public/theme-init.js` applies the same rule before the
 * first paint.
 */
export type ThemeChoice = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'haretna-theme';
const osDark = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

function readChoice(): ThemeChoice {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'system';
  } catch {
    return 'system';
  }
}

let choice = readChoice();

function isDark(): boolean {
  return choice === 'dark' || (choice === 'system' && osDark.matches);
}

function apply() {
  const dark = isDark();
  document.documentElement.classList.toggle('dark', dark);
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', dark ? '#19261c' : '#f7fbf0');
  listeners.forEach((listener) => listener());
}

osDark.addEventListener('change', apply);
window.addEventListener('storage', (event) => {
  if (event.key !== STORAGE_KEY && event.key !== null) return;
  choice = readChoice();
  apply();
});

export function setTheme(next: ThemeChoice) {
  choice = next;
  try {
    if (next === 'system') window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Storage blocked: the choice still applies to this page view.
  }
  apply();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useTheme() {
  return {
    choice: useSyncExternalStore(subscribe, () => choice),
    dark: useSyncExternalStore(subscribe, isDark),
  };
}
