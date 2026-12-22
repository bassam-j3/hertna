// Applies the saved (or OS) theme before first paint, so dark mode never
// flashes light. Served as a same-origin file because the CSP blocks inline
// scripts. Keep the key and rule in sync with src/utils/theme.ts.
(function () {
  var saved = null;
  try {
    saved = window.localStorage.getItem('haretna-theme');
  } catch (error) {
    // Storage can be blocked; fall back to the OS preference.
  }
  var dark =
    saved === 'dark' ||
    (saved !== 'light' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#19261c' : '#f7fbf0');
})();
