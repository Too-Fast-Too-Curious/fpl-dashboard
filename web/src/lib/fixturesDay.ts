import type { TFn } from '../i18n/I18nProvider';
import { UNSCHEDULED_KEY, type FixtureDay } from './fixtures';
import { parseDayParam } from './urlParams';

export const ALL_DAYS = 'all';

export interface DayOption {
  value: string;
  label: string;
}

const datedKeys = (days: readonly Pick<FixtureDay, 'key'>[]) =>
  days.map((d) => d.key).filter((k) => k !== UNSCHEDULED_KEY);

/**
 * Day shown when nothing is chosen: today's Bangkok date if the GW has matches today, else the next match
 * day, else (GW over) the last one. A future GW opens on its first day. All days when nothing is dated.
 * `keys` are ascending Bangkok dates without the unscheduled block.
 */
export function defaultDayKey(keys: readonly string[], today: string, future: boolean): string {
  if (keys.length === 0) return ALL_DAYS;
  if (future) return keys[0]!;
  if (keys.includes(today)) return today;
  return keys.find((k) => k > today) ?? keys[keys.length - 1]!;
}

/** The selected day for a raw `?day=`; `drop` is true when it is unknown for this GW and should leave the URL. */
export function resolveDay(
  raw: string | null,
  days: readonly Pick<FixtureDay, 'key'>[],
  today: string,
  future: boolean,
): { selected: string; drop: boolean } {
  const fallback = defaultDayKey(datedKeys(days), today, future);
  if (raw === null) return { selected: fallback, drop: false };
  const parsed = parseDayParam(raw);
  if (parsed !== null && (parsed === ALL_DAYS || days.some((d) => d.key === parsed))) {
    return { selected: parsed, drop: false };
  }
  return { selected: fallback, drop: true };
}

export function filterDays<T extends Pick<FixtureDay, 'key'>>(days: readonly T[], selected: string): T[] {
  return selected === ALL_DAYS ? [...days] : days.filter((d) => d.key === selected);
}

/** Dropdown options: all days first, then each block with its match count. */
export function dayOptions(days: readonly FixtureDay[], t: TFn): DayOption[] {
  return [
    { value: ALL_DAYS, label: t('fx.day_all') },
    ...days.map((d) => ({
      value: d.key,
      label: t(d.fixtures.length === 1 ? 'fx.day_option_one' : 'fx.day_option', {
        day: d.label,
        count: d.fixtures.length,
      }),
    })),
  ];
}
