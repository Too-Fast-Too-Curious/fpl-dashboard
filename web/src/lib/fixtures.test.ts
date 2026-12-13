import { describe, expect, it } from 'vitest';
import { tFor } from '../i18n/I18nProvider';
import { fixtureDays, fixtureStarted, teamsStarted } from './fixtures';
import { statusView } from './fixtureUi';
import { gwSample } from './testdata/gwSample';

const owners = new Map([
  [1001, { short: 'Aom' }],
  [1002, { short: 'Bee' }],
  [1003, { short: 'Cat' }],
]);

describe('fixtureDays', () => {
  const days = fixtureDays(gwSample, owners, tFor('th'), 'th');

  it('excludes the postponed fixture (no kickoff) from the day blocks', () => {
    const ids = days.flatMap((d) => d.fixtures.map((f) => f.id));
    expect(ids).not.toContain(504);
    expect(ids).toEqual([501, 502, 503, 505]);
  });

  it('groups by Bangkok day, not UTC day, across midnight UTC', () => {
    // 501 is 2026-12-12T16:30Z (23:30 BKK), 502 is 17:30Z (00:30 BKK next day)
    expect(days.map((d) => d.key)).toEqual(['2026-12-12', '2026-12-13', '2026-12-15']);
    expect(days[0]!.fixtures.map((f) => f.id)).toEqual([501]);
    expect(days[1]!.fixtures.map((f) => f.id)).toEqual([502, 503]);
    expect(days[2]!.fixtures.map((f) => f.id)).toEqual([505]);
    expect(days.every((d) => d.label.length > 0)).toBe(true);
  });

  it('builds status labels', () => {
    const byId = new Map(days.flatMap((d) => d.fixtures).map((f) => [f.id, f]));
    expect(byId.get(501)!.statusLabel).toBe('FT');
    expect(byId.get(502)!.statusLabel).toBe('FT');
    expect(byId.get(503)!.statusLabel).toBe('LIVE ณ 20:15');
    expect(byId.get(505)!.statusLabel).toBe('02:00');
  });

  it('uses team shorts, codes and scores', () => {
    const f = days[0]!.fixtures[0]!;
    expect([f.homeShort, f.awayShort, f.homeCode, f.awayCode]).toEqual(['AAA', 'BBB', 9101, 9102]);
    expect([f.homeScore, f.awayScore]).toEqual([1, 2]);
  });

  it('sorts owner chips with captains first, then starters, then bench', () => {
    // 501 = AAA v BBB. 1001 captains 9031 and 1003 captains 9021 (both BBB); 1002 only has starters.
    const f = days[0]!.fixtures[0]!;
    expect(f.owners).toEqual([
      { id: 1001, short: 'Aom', captain: true, bench: false },
      { id: 1003, short: 'Cat', captain: true, bench: false },
      { id: 1002, short: 'Bee', captain: false, bench: false },
    ]);
  });

  it('flags an owner as bench when all of their players in the fixture sit on the bench', () => {
    // 503 = FFF v GGG: FFF has 9015 and 9024, both on the 1001/1002 benches; 1003 is on Bench Boost.
    const f = days[1]!.fixtures.find((x) => x.id === 503)!;
    expect(f.owners).toEqual([
      { id: 1003, short: 'Cat', captain: false, bench: false },
      { id: 1001, short: 'Aom', captain: false, bench: true },
      { id: 1002, short: 'Bee', captain: false, bench: true },
    ]);
  });

  it('expands owned players with points and events, highest points first', () => {
    const f = days[0]!.fixtures[0]!;
    const fa = f.players.find((p) => p.el === 9031)!;
    expect(fa).toMatchObject({ name: 'Forward A', gwPts: 13, goals: 2, assists: 0, bonus: 3 });
    expect(f.players.map((p) => p.gwPts)).toEqual([...f.players.map((p) => p.gwPts)].sort((a, b) => b - a));
  });

  it('skips owners that are not in the lookup', () => {
    const only = fixtureDays(gwSample, new Map([[1002, { short: 'Bee' }]]), tFor('th'), 'th');
    expect(only.flatMap((d) => d.fixtures).every((f) => f.owners.every((o) => o.id === 1002))).toBe(true);
  });

  it('double gameweek: a player in two fixtures repeats the GW total but keeps per-fixture events', () => {
    // BBB plays 501 (v AAA) and 505 (v CCC). 9031 (BBB) scores twice in 501 only.
    const all = days.flatMap((d) => d.fixtures);
    const a = all.find((f) => f.id === 501)!.players.find((p) => p.el === 9031)!;
    const b = all.find((f) => f.id === 505)!.players.find((p) => p.el === 9031)!;
    expect(a.gwPts).toBe(13);
    expect(b.gwPts).toBe(13);
    expect([a.goals, a.bonus]).toEqual([2, 3]);
    expect([b.goals, b.assists, b.bonus]).toEqual([0, 0, 0]);
    expect(b.owners.map((o) => o.id)).toEqual(a.owners.map((o) => o.id));
  });
});

describe('played: has any fixture of the player\'s team started', () => {
  it('a fixture has started when it is live or finished, the rule statusView uses to show a score', () => {
    expect(['pre', 'live', 'ft_provisional', 'ft'].map((s) => fixtureStarted(s as 'pre'))).toEqual([false, true, true, true]);
    const now = new Date('2030-01-01T00:00:00Z');
    for (const fx of gwSample.fixtures) {
      const v = statusView({ status: fx.status, ko: fx.ko ?? '', statusLabel: '' }, now, tFor('th'));
      expect(v.showScore).toBe(fixtureStarted(fx.status));
    }
  });

  it('collects the teams with a started fixture; a blank-GW team is not among them', () => {
    // 501 AAA-BBB ft, 502 CCC-DDD ft_provisional, 503 FFF-GGG live; 504/505 not started; EEE (5) has no fixture.
    expect([...teamsStarted(gwSample.fixtures)].sort()).toEqual([1, 2, 3, 4, 6, 7]);
  });

  it('marks players of a not-started fixture as not played, and a finished 0-minute player as played', () => {
    const notStarted = {
      ...gwSample,
      fixtures: gwSample.fixtures.map((f) => (f.id === 502 ? { ...f, status: 'pre' as const, home_score: null, away_score: null } : f)),
    };
    const rows = fixtureDays(notStarted, owners, tFor('th'), 'th').flatMap((d) => d.fixtures);
    // CCC (3) plays only 502 and 505, both not started now; DDD (4) plays only 502.
    expect(rows.find((f) => f.id === 502)!.players.every((p) => !p.played)).toBe(true);
    // Keeper Two (BBB) had 0 minutes in the finished 501: played, 0 points.
    const k2 = rows.find((f) => f.id === 501)!.players.find((p) => p.el === 9002)!;
    expect(k2).toMatchObject({ played: true, gwPts: 0 });
  });
});
