import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import en from '../../../locales/web/en.json';
import th from '../../../locales/web/th.json';
import { applyLang, readStoredLocale, resolveLocale, storeLocale } from './locale';
import { createT, DEFAULT_LOCALE, type Dicts, type Locale, type Vars } from './translate';

export type StringKey = keyof typeof th.strings;
export type TFn = (key: StringKey, vars?: Vars) => string;

const DICTS: Dicts = { th: th.strings, en: en.strings };

const translators = new Map<Locale, TFn>();
/** Translator for a locale (cached, so the missing-key warning fires once per key). */
export function tFor(locale: Locale): TFn {
  let t = translators.get(locale);
  if (!t) {
    t = createT<StringKey>(locale, DICTS);
    translators.set(locale, t);
  }
  return t;
}

interface Ctx {
  locale: Locale;
  t: TFn;
  setLocale: (l: Locale) => void;
}

// Outside a provider the default locale (th) applies, so isolated component tests need no wrapper.
const I18nContext = createContext<Ctx>({ locale: DEFAULT_LOCALE, t: tFor(DEFAULT_LOCALE), setLocale: () => {} });

function initialLocale(): Locale {
  return resolveLocale(window.location.search, readStoredLocale());
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    storeLocale(next);
    const qs = applyLang(window.location.search, next);
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`);
    setLocaleState(next);
  }, []);

  const value = useMemo<Ctx>(() => ({ locale, t: tFor(locale), setLocale }), [locale, setLocale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useT(): TFn {
  return useContext(I18nContext).t;
}

export function useLocale(): { locale: Locale; setLocale: (l: Locale) => void } {
  const { locale, setLocale } = useContext(I18nContext);
  return { locale, setLocale };
}
