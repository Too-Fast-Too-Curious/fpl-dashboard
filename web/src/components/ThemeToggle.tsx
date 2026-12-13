import { Sun, Moon, SunMoon } from 'lucide-react';
import { nextThemePref, type ThemePref } from '../lib/theme';

const META: Record<ThemePref, { label: string; Icon: typeof Sun }> = {
  auto: { label: 'อัตโนมัติ', Icon: SunMoon },
  light: { label: 'สว่าง', Icon: Sun },
  dark: { label: 'มืด', Icon: Moon },
};

/** Cycles auto -> light -> dark. */
export function ThemeToggle({ pref, onChange }: { pref: ThemePref; onChange: (p: ThemePref) => void }) {
  const { label, Icon } = META[pref];
  const next = META[nextThemePref(pref)].label;
  return (
    <button
      type="button"
      className="icon-btn"
      onClick={() => onChange(nextThemePref(pref))}
      aria-label={`ธีม: ${label} (แตะเพื่อเปลี่ยนเป็น${next})`}
      title={`ธีม: ${label}`}
    >
      <Icon size={20} aria-hidden="true" />
    </button>
  );
}
