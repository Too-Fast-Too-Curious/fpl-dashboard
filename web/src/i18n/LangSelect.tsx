import { ChevronDown } from 'lucide-react';
import { useLocale, useT, type StringKey } from './I18nProvider';
import { LOCALES, type Locale } from './translate';

/** Each language in its own name ("English", "日本語", ...); the same text in every locale file. */
const NAME: Record<Locale, StringKey> = { th: 'header.lang_th', en: 'header.lang_en', ja: 'header.lang_ja', zh: 'header.lang_zh' };

/** Language picker: a native <select> (system picker on phones), labelled from i18n. */
export function LangSelect() {
  const t = useT();
  const { locale, setLocale } = useLocale();
  return (
    <span className="lang-select">
      <select
        value={locale}
        lang={locale}
        aria-label={t('header.lang_group')}
        title={t('header.lang_group')}
        onChange={(e) => setLocale(e.target.value as Locale)}
      >
        {LOCALES.map((l) => (
          <option key={l} value={l} lang={l}>
            {t(NAME[l])}
          </option>
        ))}
      </select>
      <ChevronDown size={14} aria-hidden="true" />
    </span>
  );
}
