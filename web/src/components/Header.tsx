import { RefreshCw } from 'lucide-react';
import { LangToggle } from '../i18n/LangToggle';
import { useLocale, useT } from '../i18n/I18nProvider';
import { formatUpdated } from '../i18n/format';
import type { ThemePref } from '../lib/theme';
import { ThemeToggle } from './ThemeToggle';

interface Props {
  title: string;
  updatedAt: Date | null;
  onReload: () => void;
  themePref: ThemePref;
  onTheme: (p: ThemePref) => void;
}

export function Header({ title, updatedAt, onReload, themePref, onTheme }: Props) {
  const t = useT();
  const { locale } = useLocale();
  return (
    <div className="header-top">
      <h1 className="title">{title}</h1>
      <div className="header-actions">
        <button type="button" className="icon-btn updated" onClick={onReload} aria-label={t('header.reload')}>
          <RefreshCw size={15} aria-hidden="true" />
          {updatedAt && (
            <time dateTime={updatedAt.toISOString()} className="num">
              {formatUpdated(updatedAt, locale)}
            </time>
          )}
        </button>
        <LangToggle />
        <ThemeToggle pref={themePref} onChange={onTheme} />
      </div>
    </div>
  );
}
