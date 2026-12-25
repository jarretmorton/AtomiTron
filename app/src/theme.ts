// Light/dark mode with three settings: Light, Dark, System (follow the iPad).
// It is chosen on the Settings page. A saved Light or Dark choice is applied
// before first paint by the inline script in index.html; System is the
// default and stores nothing.

export type ThemeSetting = 'system' | 'light' | 'dark';
const KEY = 'atomitron.theme';

/** The choices, in the order the Settings page shows them. */
export const THEME_OPTIONS: readonly { value: ThemeSetting; name: string }[] = [
  { value: 'light', name: 'Light' },
  { value: 'dark', name: 'Dark' },
  { value: 'system', name: 'System' },
];

export function currentTheme(): ThemeSetting {
  const set = document.documentElement.dataset.theme;
  return set === 'light' || set === 'dark' ? set : 'system';
}

export function setTheme(s: ThemeSetting): void {
  if (s === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = s;
  try {
    if (s === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, s);
  } catch {
    // Storage blocked (e.g. private browsing): the choice lasts this visit only.
  }
}
