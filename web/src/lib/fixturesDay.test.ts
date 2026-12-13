import { describe, expect, it } from 'vitest';
import { tFor } from '../i18n/I18nProvider';
import { bangkokDayKey, fixtureDays, UNSCHEDULED_KEY, type FixtureDay } from './fixtures';
import { ALL_DAYS, dayOptions, defaultDayKey, filterDays, resolveDay } from './fixturesDay';
import { gwSample } from './testdata/gwSample';

const th = tFor('th');
const en = tFor('en');
const owners = new Map([[1001, { short: 'Aom' }]]);
// gwSample match days (Bangkok): 12 (501), 13 (502 at 00:30 BKK, 503), 15 (505)
const days = fixtureDays(gwSample, owners, th, 'th');
const keys = ['2026-12-12', '2026-12-13', '2026-12-15'];

describe('day list from fixtures', () => {
  it('groups a 00:30 Bangkok kickoff under the Bangkok date, not the UTC date', () => {
    expect(bangkokDayKey(new Date('2026-12-12T17:30:00Z'))).toBe('2026-12-13');
    expect(days.map((d) => d.key)).toEqual(keys);
    expect(days[1]!.fixtures.map((f) => f.id)).toEqual([502, 503]);
  });
  it('builds option labels with the match count and a first all-days option', () => {
    const opts = dayOptions(days, th);
    expect(opts[0]).toEqual({ value: ALL_DAYS, label: 'ทุกวัน' });
    expect(opts.slice(1).map((o) => o.value)).toEqual(keys);
    expect(opts[2]!.label).toBe(`${days[1]!.label} · 2 คู่`);
    expect(dayOptions(fixtureDays(gwSample, owners, en, 'en'), en)[2]!.label).toMatch(/ · 2 matches$/);
    expect(dayOptions(fixtureDays(gwSample, owners, en, 'en'), en)[1]!.label).toMatch(/ · 1 match$/);
  });
});

describe('defaultDayKey', () => {
  it('picks today when the GW has matches today', () => {
    expect(defaultDayKey(keys, '2026-12-13', false)).toBe('2026-12-13');
  });
  it('picks the next upcoming day when there is no match today', () => {
    expect(defaultDayKey(keys, '2026-12-14', false)).toBe('2026-12-15');
    expect(defaultDayKey(keys, '2026-12-01', false)).toBe('2026-12-12');
  });
  it('picks the last day once the GW is over', () => {
    expect(defaultDayKey(keys, '2026-12-20', false)).toBe('2026-12-15');
  });
  it('picks the first day for a future GW', () => {
    expect(defaultDayKey(keys, '2026-12-13', true)).toBe('2026-12-12');
  });
  it('is all days when there are no dated days', () => {
    expect(defaultDayKey([], '2026-12-13', false)).toBe(ALL_DAYS);
  });
  it('rolls over at Bangkok midnight', () => {
    const before = bangkokDayKey(new Date('2026-12-12T16:59:00Z')); // 23:59 BKK
    const after = bangkokDayKey(new Date('2026-12-12T17:00:00Z')); // 00:00 BKK next day
    expect([before, after]).toEqual(['2026-12-12', '2026-12-13']);
    expect(defaultDayKey(keys, before, false)).toBe('2026-12-12');
    expect(defaultDayKey(keys, after, false)).toBe('2026-12-13');
  });
});

describe('resolveDay', () => {
  it('uses the default and does not drop anything when no day is in the URL', () => {
    expect(resolveDay(null, days, '2026-12-14', false)).toEqual({ selected: '2026-12-15', drop: false });
  });
  it('keeps an explicit day of this GW', () => {
    expect(resolveDay('2026-12-12', days, '2026-12-14', false)).toEqual({ selected: '2026-12-12', drop: false });
  });
  it('keeps all', () => {
    expect(resolveDay('all', days, '2026-12-14', false)).toEqual({ selected: ALL_DAYS, drop: false });
  });
  it.each(['2026-12-31', 'abc', '2026-1-1', ''])('falls back to the default and drops %j', (raw) => {
    expect(resolveDay(raw, days, '2026-12-13', false)).toEqual({ selected: '2026-12-13', drop: true });
  });
  it('an explicit choice survives a day rollover', () => {
    expect(resolveDay('2026-12-12', days, '2026-12-13', false).selected).toBe('2026-12-12');
  });
});

describe('filterDays', () => {
  it('shows only the chosen day block', () => {
    expect(filterDays(days, '2026-12-13').map((d) => d.key)).toEqual(['2026-12-13']);
  });
  it('shows every block for all', () => {
    expect(filterDays(days, ALL_DAYS)).toHaveLength(3);
  });
  it('the unscheduled block is never a default and sorts last in the options', () => {
    const withTbd: FixtureDay[] = [...days, { key: UNSCHEDULED_KEY, label: 'x', fixtures: days[0]!.fixtures }];
    expect(resolveDay(null, withTbd, '2026-12-20', false).selected).toBe('2026-12-15');
    expect(dayOptions(withTbd, th).at(-1)!.value).toBe(UNSCHEDULED_KEY);
    expect(resolveDay(UNSCHEDULED_KEY, withTbd, '2026-12-20', false).drop).toBe(false);
    expect(resolveDay(null, [withTbd.at(-1)!], '2026-12-20', false).selected).toBe(ALL_DAYS);
  });
});
