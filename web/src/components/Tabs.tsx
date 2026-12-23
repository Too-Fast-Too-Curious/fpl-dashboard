import { useRef, type KeyboardEvent } from 'react';
import { useT, type StringKey } from '../i18n/I18nProvider';
import type { Tab } from '../lib/useUrlState';

export interface TabItem<T extends string> {
  id: T;
  label: string;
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
          aria-selected={value === it.id}
          aria-controls={`${idPrefix}panel-${it.id}`}
          tabIndex={value === it.id ? 0 : -1}
          onClick={() => onChange(it.id)}
          onKeyDown={(e) => onKeyDown(e, idx)}
        >
          <span>{it.label}</span>
        </button>
      ))}
    </div>
  );
}

const ITEMS: { id: Tab; label: StringKey }[] = [
  { id: 'week', label: 'tabs.week' },
  { id: 'fixtures', label: 'tabs.fixtures' },
  { id: 'season', label: 'tabs.season' },
  { id: 'chart', label: 'tabs.chart' },
  { id: 'bot', label: 'tabs.bot' },
];

export function Tabs({ value, onChange }: { value: Tab; onChange: (t: Tab) => void }) {
  const t = useT();
  const items = ITEMS.map((i) => ({ id: i.id, label: t(i.label) }));
  return <TabList items={items} value={value} onChange={onChange} label={t('tabs.label')} />;
}
