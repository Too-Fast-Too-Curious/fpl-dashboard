import { describe, expect, it } from 'vitest';
import { tFor } from '../i18n/I18nProvider';
import { UNSCHEDULED_KEY } from './fixtures';
import { calendarDays, parseSeasonCalendar } from './fixturesSeason';
import { hasOwners, statusView } from './fixtureUi';

const fixturesJson = {
  schema_version: 1,
  season: '2026-27',
  fixtures: [
    { id: 1, gw: 16, ko: '2026-12-19T12:30:00Z', home: 1, away: 2, fdr_home: 2, fdr_away: 3 },
    { id: 2, gw: 16, ko: '2026-12-19T17:30:00Z', home: 3, away: 4, fdr_home: 2, fdr_away: 3 }, // 00:30 BKK on the 20th
    { id: 3, gw: 16, ko: '2026-12-20T14:00:00Z', home: 2, away: 3, fdr_home: 2, fdr_away: 3 },
    { id: 4, gw: 16, ko: null, home: 1, away: 4, fdr_home: 2, fdr_away: 3 },
    { id: 5, gw: 17, ko: '2026-12-26T15:00:00Z', home: 1, away: 3, fdr_home: 2, fdr_away: 3 },
    { id: 6, gw: 38, ko: '2027-05-23T15:00:00Z', home: 2, away: 4, fdr_home: 2, fdr_away: 3 },
  ],
};
const teamsJson = {
  schema_version: 1,
  season: '2026-27',
  teams: [
    { id: 1, short: 'ARS', name: 'Arsenal', code: 3 },
    { id: 2, short: 'AVL', name: 'Aston Villa', code: 7 },
    { id: 3, short: 'BOU', name: 'Bournemouth', code: 91 },
    { id: 4, short: 'BRE', name: 'Brentford', code: 94 },
  ],
};
const th = tFor('th');
const cal = parseSeasonCalendar(fixturesJson, teamsJson)!;

describe('parseSeasonCalendar', () => {
  it('reads fixtures and teams and finds the last GW', () => {
    expect(cal.lastGw).toBe(38);
    expect(cal.teams.get(1)).toMatchObject({ short: 'ARS', code: 3 });
  });
  it.each([
    [null, teamsJson],
    [{ ...fixturesJson, schema_version: 2 }, teamsJson],
    [{ ...fixturesJson, fixtures: 'x' }, teamsJson],
    [fixturesJson, { teams: 5 }],
    [{ ...fixturesJson, fixtures: [] }, teamsJson],
  ])('rejects a malformed file', (f, t) => {
    expect(parseSeasonCalendar(f, t)).toBeNull();
  });
  it('drops malformed rows instead of failing', () => {
    const c = parseSeasonCalendar({ ...fixturesJson, fixtures: [...fixturesJson.fixtures, { id: 'x' }, null] }, teamsJson)!;
    expect(c.fixtures).toHaveLength(6);
  });
});

describe('calendarDays (future GW from the season calendar)', () => {
  const days = calendarDays(cal, 16, th, 'th');

  it('groups by Bangkok day including a 00:30 Bangkok kickoff, then an unscheduled block last', () => {
    expect(days.map((d) => d.key)).toEqual(['2026-12-19', '2026-12-20', UNSCHEDULED_KEY]);
    expect(days[0]!.fixtures.map((f) => f.id)).toEqual([1]);
    expect(days[1]!.fixtures.map((f) => f.id)).toEqual([2, 3]);
    expect(days[2]!.fixtures.map((f) => f.id)).toEqual([4]);
    expect(days[2]!.label).toBe('ยังไม่กำหนดวัน');
  });
  it('shows Bangkok kickoff time, badges and short names, no score, no owners, not expandable', () => {
    const f = days[0]!.fixtures[0]!;
    expect([f.homeShort, f.awayShort, f.homeCode, f.awayCode]).toEqual(['ARS', 'AVL', 3, 7]);
    expect(f.statusLabel).toBe('19:30');
    expect(days[1]!.fixtures[0]!.statusLabel).toBe('00:30');
    expect([f.homeScore, f.awayScore, f.owners, f.players]).toEqual([null, null, [], []]);
    expect(f.calendar).toBe(true);
    expect(hasOwners(f)).toBe(false);
    expect(statusView(f, new Date('2026-12-13T00:00:00Z'), th)).toMatchObject({ tone: 'pre', showScore: false });
  });
  it('an unscheduled fixture has no time label', () => {
    expect(days[2]!.fixtures[0]!.statusLabel).toBe('');
  });
  it('a GW with no unscheduled fixtures has no such block; an unknown GW is empty', () => {
    expect(calendarDays(cal, 17, th, 'th').map((d) => d.key)).toEqual(['2026-12-26']);
    expect(calendarDays(cal, 30, th, 'th')).toEqual([]);
  });
  it('uses the English locale formatter', () => {
    expect(calendarDays(cal, 17, tFor('en'), 'en')[0]!.label).toBe('Sat 26 Dec');
  });
});
