import { describe, expect, it } from 'vitest';
import {
  chartSeries,
  clampGw,
  compareGw,
  completedGw,
  FORM_LETTER,
  formGuide,
  getRecord,
  isLiveGw,
  parseLeagueData,
  rankGameweek,
  seasonSummary,
  topOfWeek,
  zoneForRank,
  type LeagueData,
  type Manager,
} from './league';

// Synthetic data only.
function mgr(id: number, history: Manager['history']): Manager {
  return { id, team_name: `Team ${id}`, player_name: `Player ${id}`, history };
}
const rec = (raw: number, hit = 0, total = 0) => ({ raw, hit, net: raw - hit, total });

function league(managers: Manager[], max_gw: number, last_notified_gw: number): LeagueData {
  return { league_name: 'Test League', max_gw, last_notified_gw, managers };
}

describe('zoneForRank', () => {
  it('top 3 win, bottom 3 lose, middle even (8 players)', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((r) => zoneForRank(r, 8))).toEqual([
      'win', 'win', 'win', 'even', 'even', 'lose', 'lose', 'lose',
    ]);
  });
  it('win takes precedence when the league is small (5 players)', () => {
    expect([1, 2, 3, 4, 5].map((r) => zoneForRank(r, 5))).toEqual(['win', 'win', 'win', 'lose', 'lose']);
  });
});

describe('rankGameweek', () => {
  it('sorts by net desc', () => {
    const ms = [mgr(1, { '1': rec(50) }), mgr(2, { '1': rec(70) }), mgr(3, { '1': rec(60) })];
    expect(rankGameweek(ms, 1).map((r) => r.id)).toEqual([2, 3, 1]);
  });
  it('breaks net ties by raw desc (the one who took a hit with more raw wins)', () => {
    const ms = [mgr(1, { '1': rec(60, 0) }), mgr(2, { '1': rec(64, 4) })];
    const ranked = rankGameweek(ms, 1);
    expect(ranked.map((r) => r.id)).toEqual([2, 1]);
    expect(ranked[0]).toMatchObject({ net: 60, raw: 64, hit: 4, rank: 1 });
  });
  it('keeps input order on a full tie (manager id asc, like the bot, fpl/stats.py)', () => {
    const ms = [mgr(1, { '1': rec(60) }), mgr(2, { '1': rec(60) })];
    expect(rankGameweek(ms, 1).map((r) => r.id)).toEqual([1, 2]);
    expect(rankGameweek([...ms].reverse(), 1).map((r) => r.id)).toEqual([1, 2]);
  });
  it('assigns rank and zone', () => {
    const ms = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => mgr(i, { '1': rec(100 - i) }));
    const ranked = rankGameweek(ms, 1);
    expect(ranked.map((r) => `${r.rank}${r.zone[0]}`)).toEqual(['1w', '2w', '3w', '4e', '5e', '6l', '7l', '8l']);
  });
  it('treats a missing GW record as zeros', () => {
    const ms = [mgr(1, {}), mgr(2, { '1': rec(10) })];
    const ranked = rankGameweek(ms, 1);
    expect(ranked[1]).toMatchObject({ id: 1, raw: 0, hit: 0, net: 0, total: 0 });
    expect(getRecord(ms[0]!, 1)).toEqual({ raw: 0, hit: 0, net: 0, total: 0 });
  });
});

describe('completedGw and isLiveGw', () => {
  it('uses min(last_notified_gw, max_gw) when notified', () => {
    expect(completedGw({ last_notified_gw: 14, max_gw: 15 })).toBe(14);
    expect(completedGw({ last_notified_gw: 20, max_gw: 15 })).toBe(15);
  });
  it('falls back to max_gw when nothing notified yet', () => {
    expect(completedGw({ last_notified_gw: 0, max_gw: 3 })).toBe(3);
  });
  it('flags gw > last_notified_gw as live', () => {
    expect(isLiveGw({ last_notified_gw: 14 }, 15)).toBe(true);
    expect(isLiveGw({ last_notified_gw: 14 }, 14)).toBe(false);
    expect(isLiveGw({ last_notified_gw: 14 }, 1)).toBe(false);
  });
});

describe('seasonSummary', () => {
  // 6 players, GW1..3; GW3 is live and must be excluded.
  const ms = [
    mgr(1, { '1': rec(90), '2': rec(90), '3': rec(10) }),
    mgr(2, { '1': rec(80), '2': rec(10), '3': rec(10) }),
    mgr(3, { '1': rec(70), '2': rec(80) }), // missing GW3
    mgr(4, { '1': rec(30), '2': rec(70), '3': rec(99) }),
    mgr(5, { '1': rec(20), '2': rec(20) }),
    mgr(6, { '1': rec(10), '2': rec(30) }),
  ];
  const data = league(ms, 3, 2);

  it('counts free/even/paid over completed GWs only and computes balance', () => {
    const byId = Object.fromEntries(seasonSummary(data).map((s) => [s.id, s]));
    // 6 players: rank 1-3 win, rank 4-6 lose, so nobody is even.
    expect(byId[1]).toMatchObject({ free: 2, even: 0, paid: 0, balance: 2 });
    expect(byId[2]).toMatchObject({ free: 1, paid: 1, balance: 0 });
    expect(byId[3]).toMatchObject({ free: 2, paid: 0, balance: 2 }); // missing GW3 ignored (live)
    expect(byId[4]).toMatchObject({ free: 1, paid: 1, balance: 0 });
    expect(byId[5]).toMatchObject({ free: 0, paid: 2, balance: -2 });
    const totals = Object.values(byId).reduce((n, s) => n + s.free + s.even + s.paid, 0);
    expect(totals).toBe(6 * 2);
  });

  it('sorts by balance desc, free desc, paid asc', () => {
    expect(seasonSummary(data).map((s) => s.id)).toEqual([1, 3, 2, 4, 5, 6]);
  });

  it('includes every GW up to max_gw when last_notified_gw is 0', () => {
    const all = seasonSummary(league(ms, 3, 0));
    expect(all.reduce((n, s) => n + s.free, 0)).toBe(9);
  });

  it('breaks balance ties by free desc', () => {
    // 7 players: rank 1-3 win, rank 4 even, rank 5-7 lose.
    // orders[gw] = ids from 1st to 7th.
    const orders = [
      [1, 2, 3, 4, 5, 6, 7],
      [1, 3, 5, 2, 4, 6, 7],
      [3, 5, 6, 2, 4, 7, 1],
    ];
    const ms = [1, 2, 3, 4, 5, 6, 7].map((id) =>
      mgr(id, Object.fromEntries(orders.map((o, g) => [String(g + 1), rec(100 - o.indexOf(id))]))),
    );
    const s = seasonSummary(league(ms, 3, 3));
    const byId = Object.fromEntries(s.map((r) => [r.id, r]));
    // id1: free 2, paid 1 -> +1 ; id2: free 1, even 2 -> +1
    expect(byId[1]).toMatchObject({ free: 2, even: 0, paid: 1, balance: 1 });
    expect(byId[2]).toMatchObject({ free: 1, even: 2, paid: 0, balance: 1 });
    expect(s.findIndex((r) => r.id === 1)).toBeLessThan(s.findIndex((r) => r.id === 2));
    expect(s.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});

describe('helpers', () => {
  it('chartSeries returns null for missing GWs', () => {
    expect(chartSeries(mgr(1, { '1': rec(5, 0, 5), '3': rec(7, 0, 12) }), 3, 'total')).toEqual([5, null, 12]);
  });
  it('clampGw handles untrusted URL values', () => {
    expect(clampGw('14', 15)).toBe(14);
    expect(clampGw('99', 15)).toBe(15);
    expect(clampGw('-2', 15)).toBe(1);
    expect(clampGw('abc', 15)).toBe(15);
    expect(clampGw(null, 15)).toBe(15);
  });
  it('parseLeagueData rejects bad shapes and coerces names to strings', () => {
    expect(() => parseLeagueData(null)).toThrow();
    expect(() => parseLeagueData({ managers: 'x' })).toThrow();
    const d = parseLeagueData({ max_gw: 1, managers: [{ id: 1, team_name: '<b>x</b>', player_name: 2, history: {} }] });
    expect(d.managers[0]!.player_name).toBe('2');
    expect(d.last_notified_gw).toBe(0);
  });
});

describe('formGuide', () => {
  // 6 players: rank 1-3 win, 4-6 lose. Player i finishes rank i in odd GWs, rank 7-i in even GWs.
  const ms = [1, 2, 3, 4, 5, 6].map((id) =>
    mgr(id, Object.fromEntries(Array.from({ length: 8 }, (_, g) => [String(g + 1), rec(g % 2 === 0 ? 100 - id : 100 + id)]))),
  );
  const letters = (f: { zone: 'win' | 'even' | 'lose' }[] | undefined) => (f ?? []).map((e) => FORM_LETTER[e.zone]).join('');

  it('returns the last 5 completed GWs, oldest first, latest last', () => {
    const f = formGuide(league(ms, 8, 8));
    expect(f.get(1)!.map((e) => e.gw)).toEqual([4, 5, 6, 7, 8]);
    expect(letters(f.get(1))).toBe('PFPFP');
    expect(letters(f.get(6))).toBe('FPFPF');
  });

  it('excludes the live GW (after last_notified_gw)', () => {
    const f = formGuide(league(ms, 8, 7));
    expect(f.get(1)!.map((e) => e.gw)).toEqual([3, 4, 5, 6, 7]);
    expect(letters(f.get(1))).toBe('FPFPF');
  });

  it('returns fewer entries early in the season and honours count', () => {
    expect(formGuide(league(ms, 2, 2)).get(3)!.map((e) => e.gw)).toEqual([1, 2]);
    expect(formGuide(league(ms, 8, 8), 3).get(3)!.map((e) => e.gw)).toEqual([6, 7, 8]);
    expect(formGuide(league(ms, 8, 8), 0).get(3)).toEqual([]);
  });

  it('includes the even zone and treats missing records as zeros', () => {
    // 7 players: rank 4 is even. Player 7 has no GW1 record, so scores 0 and pays.
    const seven = [1, 2, 3, 4, 5, 6, 7].map((id) => mgr(id, id === 7 ? {} : { '1': rec(100 - id) }));
    const f = formGuide(league(seven, 1, 1));
    expect(letters(f.get(4))).toBe('E');
    expect(letters(f.get(7))).toBe('P');
  });
});

describe('topOfWeek', () => {
  it('returns the single winner', () => {
    const ms = [mgr(1, { '1': rec(50) }), mgr(2, { '1': rec(70) }), mgr(3, { '1': rec(60) })];
    expect(topOfWeek(rankGameweek(ms, 1)).map((r) => r.id)).toEqual([2]);
  });
  it('uses raw as the tie-break, like the ranking', () => {
    const ms = [mgr(1, { '1': rec(60, 0) }), mgr(2, { '1': rec(64, 4) })];
    expect(topOfWeek(rankGameweek(ms, 1)).map((r) => r.id)).toEqual([2]);
  });
  it('returns every manager still tied on net and raw, in rank order', () => {
    const ms = [mgr(1, { '1': rec(40) }), mgr(2, { '1': rec(60) }), mgr(3, { '1': rec(60) })];
    expect(topOfWeek(rankGameweek(ms, 1)).map((r) => r.id)).toEqual([2, 3]);
  });
  it('handles an empty league', () => {
    expect(topOfWeek([])).toEqual([]);
  });
});

// Parity with the bot: these cases mirror tests/rank_cases.py (same inputs, same expected order).
// Row = [id, raw, hit, tb]; tb = [captain, vice, goals] or null (old history without tb).
type Tb = [number, number, number] | null;
const RANK_CASES: [string, [number, number, number, Tb][], number[]][] = [
  ['net decides first', [[1, 50, 0, [0, 0, 0]], [2, 49, 0, [20, 9, 9]]], [1, 2]],
  ['captain', [[1, 50, 0, [2, 9, 9]], [2, 50, 0, [12, 0, 0]]], [2, 1]],
  ['vice', [[1, 50, 0, [6, 2, 9]], [2, 50, 0, [6, 8, 0]]], [2, 1]],
  ['goals', [[1, 50, 0, [6, 2, 1]], [2, 50, 0, [6, 2, 3]]], [2, 1]],
  ['raw then id', [[3, 50, 0, [6, 2, 1]], [2, 54, 4, [6, 2, 1]], [1, 50, 0, [6, 2, 1]]], [2, 1, 3]],
  ['missing tb is zeros', [[1, 50, 0, null], [2, 50, 0, [0, 0, 0]], [3, 50, 0, [1, 0, 0]]], [3, 1, 2]],
];

describe('tie-break parity with the bot (tests/rank_cases.py)', () => {
  for (const [name, rows, order] of RANK_CASES) {
    it(name, () => {
      const ms = rows.map(([id, raw, hit, tb]) => mgr(id, { '1': tb ? { ...rec(raw, hit), tb } : rec(raw, hit) }));
      expect(rankGameweek(ms, 1).map((r) => r.id)).toEqual(order);
      expect(rankGameweek([...ms].reverse(), 1).map((r) => r.id)).toEqual(order);
    });
  }
});

describe('compareGw', () => {
  const r = (net: number, raw: number, tb?: [number, number, number]) => ({ id: 0, net, raw, ...(tb ? { tb } : {}) });
  it('is negative when a ranks ahead of b', () => {
    expect(compareGw({ ...r(60, 60, [5, 0, 0]), id: 1 }, { ...r(60, 60, [4, 9, 9]), id: 2 })).toBeLessThan(0);
    expect(compareGw({ ...r(60, 60), id: 2 }, { ...r(60, 60), id: 1 })).toBeGreaterThan(0);
  });
  it('is zero only for the same id and values', () => {
    expect(compareGw(r(60, 60), r(60, 60))).toBe(0);
  });
});
