import { useRef, type KeyboardEvent } from 'react';
import { Bot, CalendarDays, ChartLine, ListOrdered, Trophy, type LucideIcon } from 'lucide-react';
import { useT, type StringKey } from '../i18n/I18nProvider';
import type { Tab } from '../lib/useUrlState';

export interface TabItem<T extends string> {
  id: T;
  label: string;
  /** Shown instead of the label while the tab is not selected. The label stays the accessible name. */
  icon?: LucideIcon;
}

interface TabListProps<T extends string> {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (t: T) => void;
  label: string;
  /** Prefix for the tab and panel ids: `${idPrefix}tab-x` controls `${idPrefix}panel-x`. */
  idPrefix?: string;
  className?: string;
}

/** Skewed segmented ARIA tabs with arrow-key navigation (44px tall). */
export function TabList<T extends string>({ items, value, onChange, label, idPrefix = '', className = '' }: TabListProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(e: KeyboardEvent, idx: number) {
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const next = (idx + dir + items.length) % items.length;
    onChange(items[next]!.id);
    refs.current[next]?.focus();
  }

  return (
    <div className={`segmented skew ${className}`.trim()} role="tablist" aria-label={label}>
      {items.map((it, idx) => (
        <button
          key={it.id}
          ref={(el) => {
            refs.current[idx] = el;
          }}
          type="button"
          role="tab"
          id={`${idPrefix}tab-${it.id}`}
          aria-label={it.label}
          aria-selected={value === it.id}
          aria-controls={`${idPrefix}panel-${it.id}`}
          tabIndex={value === it.id ? 0 : -1}
          onClick={() => onChange(it.id)}
          onKeyDown={(e) => onKeyDown(e, idx)}
        >
          <span>{it.icon && value !== it.id ? <it.icon size={20} aria-hidden="true" /> : it.label}</span>
        </button>
      ))}
    </div>
  );
}

const ITEMS: { id: Tab; label: StringKey; icon: LucideIcon }[] = [
  { id: 'week', label: 'tabs.week', icon: ListOrdered },
  { id: 'fixtures', label: 'tabs.fixtures', icon: CalendarDays },
  { id: 'season', label: 'tabs.season', icon: Trophy },
  { id: 'chart', label: 'tabs.chart', icon: ChartLine },
  { id: 'bot', label: 'tabs.bot', icon: Bot },
];

export function Tabs({ value, onChange }: { value: Tab; onChange: (t: Tab) => void }) {
  const t = useT();
  const items = ITEMS.map((i) => ({ ...i, label: t(i.label) }));
  return <TabList items={items} value={value} onChange={onChange} label={t('tabs.label')} className="icon-tabs" />;
}
