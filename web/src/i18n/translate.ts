export type Locale = 'th' | 'en' | 'ja' | 'zh';
export const LOCALES: readonly Locale[] = ['th', 'en', 'ja', 'zh'];
export const DEFAULT_LOCALE: Locale = 'th';

export type Vars = Readonly<Record<string, string | number>>;
export type Dict = Readonly<Record<string, string>>;
export type Dicts = Readonly<Record<Locale, Dict>>;

/** Replace `{slot}` with its value; a slot without a value is left as written. */
export function interpolate(template: string, vars?: Vars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
}

function devWarn(message: string): void {
  if (import.meta.env.DEV) console.warn(message);
}

/**
 * Translator for one locale. A key missing there falls back to th (the default locale), then to the key
 * itself. Each missing key is reported once through `warn` (console.warn in dev, silent in production).
 */
export function createT<K extends string = string>(
  locale: Locale,
  dicts: Dicts,
  warn: (message: string) => void = devWarn,
): (key: K, vars?: Vars) => string {
  const seen = new Set<string>();
  const report = (key: string, why: string) => {
    if (seen.has(key)) return;
    seen.add(key);
    warn(`[i18n] ${why}: "${key}" (${locale})`);
  };
  return (key, vars) => {
    const own = dicts[locale][key];
    if (own !== undefined) return interpolate(own, vars);
    const fallback = dicts[DEFAULT_LOCALE][key];
    if (fallback !== undefined) {
      report(key, 'missing key, using th');
      return interpolate(fallback, vars);
    }
    report(key, 'unknown key');
    return key;
  };
}
