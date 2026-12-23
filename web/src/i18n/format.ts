import type { Locale } from './translate';

const TZ = 'Asia/Bangkok';
/** th-TH keeps the Thai month names; English uses en-GB (day first, 24 h); Japanese uses ja-JP; Chinese uses zh-CN. */
const INTL: Record<Locale, string> = { th: 'th-TH', en: 'en-GB', ja: 'ja-JP', zh: 'zh-CN' };

const cache = new Map<string, Intl.DateTimeFormat>();
function dtf(locale: Locale, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(opts)}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(INTL[locale], { timeZone: TZ, ...opts });
    cache.set(key, f);
  }
  return f;
}

/** Day, short month and 24 h time in Bangkok time, e.g. "12 Dec, 20:15" in English. */
export function formatUpdated(d: Date, locale: Locale): string {
  return dtf(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
}

/** Short weekday and date in Bangkok time, e.g. "Sat 12 Dec" in English. */
export function formatDayLabel(d: Date, locale: Locale): string {
  return dtf(locale, { weekday: 'short', day: 'numeric', month: 'short' }).format(d);
}

const nf = new Map<Locale, Intl.NumberFormat>();
export function formatNumber(n: number, locale: Locale): string {
  let f = nf.get(locale);
  if (!f) {
    f = new Intl.NumberFormat(INTL[locale], { numberingSystem: 'latn', useGrouping: false });
    nf.set(locale, f);
  }
  return f.format(n).replace(/−/g, '-');
}

/** Number with an explicit "+" when positive. */
export function formatSigned(n: number, locale: Locale): string {
  return `${n > 0 ? '+' : ''}${formatNumber(n, locale)}`;
}
