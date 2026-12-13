import { useCallback, useEffect, useState } from 'react';
import { useMediaQuery } from './useMediaQuery';

/** User choice. 'auto' follows prefers-color-scheme. */
export type ThemePref = 'auto' | 'light' | 'dark';
export type Theme = 'light' | 'dark';

const KEY = 'fpl-theme';
const PREFS: readonly ThemePref[] = ['auto', 'light', 'dark'];
// Must match --board in styles.css (the sticky scoreboard is the top of the page).
const THEME_COLOR: Record<Theme, string> = { light: '#0B1F33', dark: '#0E2A1C' };

export function readThemePref(): ThemePref {
  try {
    const v = window.localStorage.getItem(KEY);
    return PREFS.includes(v as ThemePref) ? (v as ThemePref) : 'auto';
  } catch {
    return 'auto'; // storage blocked (private mode, policy)
  }
}

/** Set data-theme on <html> ('auto' removes it so the CSS media query decides). */
export function applyThemePref(pref: ThemePref): void {
  const root = document.documentElement;
  if (pref === 'auto') delete root.dataset.theme;
  else root.dataset.theme = pref;
}

function syncThemeColor(theme: Theme): void {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme]);
}

export function nextThemePref(p: ThemePref): ThemePref {
  return PREFS[(PREFS.indexOf(p) + 1) % PREFS.length]!;
}

/**
 * Theme preference persisted in localStorage. The attribute is applied synchronously in the
 * setter (not in an effect) so components that read CSS variables during render, like the chart,
 * see the new values on the same render.
 */
export function useTheme(): { pref: ThemePref; theme: Theme; setPref: (p: ThemePref) => void } {
  const [pref, setPrefState] = useState<ThemePref>(readThemePref);
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)');
  const theme: Theme = pref === 'auto' ? (systemDark ? 'dark' : 'light') : pref;
  useEffect(() => syncThemeColor(theme), [theme]);

  const setPref = useCallback((p: ThemePref) => {
    applyThemePref(p);
    try {
      if (p === 'auto') window.localStorage.removeItem(KEY);
      else window.localStorage.setItem(KEY, p);
    } catch {
      /* not persisted; still applies for this visit */
    }
    setPrefState(p);
  }, []);

  return { pref, theme, setPref };
}
