import { Sun, Moon, SunMoon } from 'lucide-react';
import { useT, type StringKey } from '../i18n/I18nProvider';
import { nextThemePref, type ThemePref } from '../lib/theme';

const META: Record<ThemePref, { label: StringKey; Icon: typeof Sun }> = {
  auto: { label: 'theme.auto', Icon: SunMoon },
  light: { label: 'theme.light', Icon: Sun },
  dark: { label: 'theme.dark', Icon: Moon },
};

/** Cycles auto -> light -> dark. */
export function ThemeToggle({ pref, onChange }: { pref: ThemePref; onChange: (p: ThemePref) => void }) {
  const t = useT();
  const { Icon } = META[pref];
  const label = t(META[pref].label);
  const next = t(META[nextThemePref(pref)].label);
  return (
    <button
      type="button"
      className="icon-btn"
      onClick={() => onChange(nextThemePref(pref))}
      aria-label={t('theme.aria', { label, next })}
      title={t('theme.title', { label })}
    >
      <Icon size={20} aria-hidden="true" />
    </button>
  );
}
