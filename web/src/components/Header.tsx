import { RefreshCw } from 'lucide-react';
import { formatUpdated } from '../lib/format';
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
  return (
    <div className="header-top">
      <h1 className="title">{title}</h1>
      <div className="header-actions">
        <button type="button" className="icon-btn updated" onClick={onReload} aria-label="โหลดข้อมูลใหม่">
          <RefreshCw size={15} aria-hidden="true" />
          {updatedAt && (
            <time dateTime={updatedAt.toISOString()} className="num">
              {formatUpdated(updatedAt)}
            </time>
          )}
        </button>
        <ThemeToggle pref={themePref} onChange={onTheme} />
      </div>
    </div>
  );
}
