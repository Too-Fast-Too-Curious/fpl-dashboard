import { useLocale, useT } from './I18nProvider';
import { LOCALES, type Locale } from './translate';

/** TH / EN switch. The visible codes are language names, not translated text. */
export function LangToggle() {
  const t = useT();
  const { locale, setLocale } = useLocale();
  const name = (l: Locale) => t(l === 'th' ? 'header.lang_th' : 'header.lang_en');
  return (
    <div className="lang-toggle" role="group" aria-label={t('header.lang_group')}>
      {LOCALES.map((l) => (
        <button
          key={l}
          type="button"
          className="lang-btn"
          lang={l}
          aria-pressed={locale === l}
          aria-label={name(l)}
          title={name(l)}
          onClick={() => setLocale(l)}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
