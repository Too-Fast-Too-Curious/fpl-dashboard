import { DEFAULT_LOCALE, LOCALES, type Locale } from './translate';

export const LANG_STORAGE_KEY = 'fpl-lang';

const isLocale = (v: unknown): v is Locale => LOCALES.includes(v as Locale);

/** `?lang=` from a query string, or null when absent or unknown. */
export function parseLang(search: string): Locale | null {
  const v = new URLSearchParams(search).get('lang');
  return isLocale(v) ? v : null;
}

/** URL beats the remembered choice; th is the default. */
export function resolveLocale(search: string, stored: string | null): Locale {
  return parseLang(search) ?? (isLocale(stored) ? stored : DEFAULT_LOCALE);
}

/** Query string (without "?") with `lang=<code>` for a non-default locale (en, ja, zh) and no `lang` for the default Thai. */
export function applyLang(search: string, locale: Locale): string {
  const p = new URLSearchParams(search);
  if (locale === DEFAULT_LOCALE) p.delete('lang');
  else p.set('lang', locale);
  return p.toString();
}

/**
 * Resolve the locale and make the page agree with it before the first render: `<html lang>` is set and the
 * URL is normalized in place (`?lang=en`, `?lang=ja` or `?lang=zh` for a non-default locale, no `lang` for Thai, so an
 * unknown value is dropped).
 */
export function initLocale(): Locale {
  const locale = resolveLocale(window.location.search, readStoredLocale());
  document.documentElement.lang = locale;
  const qs = applyLang(window.location.search, locale);
  const current = window.location.search.replace(/^\?/, '');
  if (qs !== current) {
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`);
  }
  return locale;
}

export function readStoredLocale(): string | null {
  try {
    return window.localStorage.getItem(LANG_STORAGE_KEY);
  } catch {
    return null; // storage blocked
  }
}

export function storeLocale(locale: Locale): void {
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, locale);
  } catch {
    /* not persisted; still applies for this visit */
  }
}
