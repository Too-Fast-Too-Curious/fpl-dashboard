import { describe, expect, it } from 'vitest';
import {
  coffeeCalendar,
  deOverlap,
  gapAxis,
  gapToLeader,
  gwTicks,
  shortName,
  spreadLabels,
  tablePositions,
  TAKEAWAY_MAX_EN,
  takeawayFor,
  takeaways as takeawaysWith,
  type Takeaway,
} from './charts';
import { tFor } from '../i18n/I18nProvider';
import type { GwRecord, LeagueData, Manager } from './league';

const takeaways = (d: LeagueData, me: number | null, cmp: number | null = null) => takeawaysWith(d, me, cmp, tFor('th'));

// Synthetic data only.
function mgr(id: number, history: Record<string, GwRecord>): Manager {
  return { id, team_name: `Team ${id}`, player_name: `Player ${id}`, history };
}
/** Build a history from per-GW raw points (hit 0 unless given), with running totals. */
function hist(raws: number[], hits: number[] = []): Record<string, GwRecord> {
  let total = 0;
  return Object.fromEntries(
    raws.map((raw, i) => {
      const hit = hits[i] ?? 0;
      total += raw - hit;
      return [String(i + 1), { raw, hit, net: raw - hit, total }];
    }),
  );
}
function league(managers: Manager[], max_gw: number, last_notified_gw: number): LeagueData {
  return { league_name: 'Test', max_gw, last_notified_gw, managers };
}

describe('tablePositions', () => {
  it('ranks by season total after each GW, in data.managers order', () => {
    const d = league([mgr(1, hist([10, 10, 50])), mgr(2, hist([30, 0, 0])), mgr(3, hist([20, 25, 0]))], 3, 3);
    // totals: 1 -> 10,20,70 ; 2 -> 30,30,30 ; 3 -> 20,45,45
    expect(tablePositions(d)).toEqual([
      { id: 1, values: [3, 3, 1] },
      { id: 2, values: [1, 2, 3] },
      { id: 3, values: [2, 1, 2] },
    ]);
  });
  it('breaks total ties by that GW net, then raw, then data order', () => {
    // GW2 totals all 40. Net in GW2: 1 -> 20, 2 -> 20 (raw 24, hit 4), 3 -> 30, 4 -> 20 (raw 20).
    const d = league(
      [mgr(1, hist([20, 20])), mgr(2, hist([20, 24], [0, 4])), mgr(3, hist([10, 30])), mgr(4, hist([20, 20]))],
      2,
      2,
    );
    const p = tablePositions(d).map((s) => s.values[1]);
    expect(p).toEqual([3, 2, 1, 4]);
  });
  it('carries the last total over a missing GW', () => {
    const d = league([mgr(1, { '1': { raw: 50, hit: 0, net: 50, total: 50 } }), mgr(2, hist([10, 10]))], 2, 2);
    expect(tablePositions(d)[0]!.values).toEqual([1, 1]);
  });
});

describe('gapToLeader', () => {
  it('leader sits on 0, others are negative', () => {
    const d = league([mgr(1, hist([10, 50])), mgr(2, hist([30, 0]))], 2, 2);
    expect(gapToLeader(d)).toEqual([
      { id: 1, values: [-20, 0] },
      { id: 2, values: [0, -30] },
    ]);
  });
});

describe('coffeeCalendar', () => {
  // 7 managers: ranks 1-3 win, 4 even, 5-7 lose. GW3 is live.
  const ms = [1, 2, 3, 4, 5, 6, 7].map((id) => mgr(id, hist([100 - id, 100 + id, 50])));
  const cal = coffeeCalendar(league(ms, 3, 2));

  it('lists GWs newest first and flags the live GW', () => {
    expect(cal.rows.map((r) => [r.gw, r.live])).toEqual([
      [3, true],
      [2, false],
      [1, false],
    ]);
  });
  it('uses the weekly ranking for zone and keeps net/raw/hit', () => {
    const gw1 = cal.rows[2]!;
    expect(gw1.cells.map((c) => c.zone)).toEqual(['win', 'win', 'win', 'even', 'lose', 'lose', 'lose']);
    expect(gw1.cells[0]).toEqual({ id: 1, net: 99, raw: 99, hit: 0, zone: 'win', rank: 1 });
    expect(cal.rows[1]!.cells[6]).toMatchObject({ zone: 'win', rank: 1 });
  });
  it('tally counts completed GWs only', () => {
    expect(cal.tally[0]).toEqual({ id: 1, free: 1, even: 0, paid: 1 });
    expect(cal.tally[3]).toEqual({ id: 4, free: 0, even: 2, paid: 0 });
    expect(cal.tally.reduce((n, t) => n + t.free + t.even + t.paid, 0)).toBe(7 * 2);
  });
});

describe('takeaways', () => {
  // 7 managers, 6 GWs, all completed. Team 1 wins every GW from GW2 on (5-GW streak) and climbs
  // from 7th after GW1 to 2nd. Team 7 is last every GW from GW2 (pay streak).
  const raws: Record<number, number[]> = {
    1: [0, 90, 90, 90, 90, 90],
    2: [70, 80, 80, 80, 80, 80],
    3: [60, 70, 70, 70, 70, 70],
    4: [50, 60, 60, 60, 60, 60],
    5: [40, 50, 50, 50, 50, 50],
    6: [30, 40, 40, 40, 40, 40],
    7: [80, 10, 10, 10, 10, 10],
  };
  const ms = Object.entries(raws).map(([id, r]) => mgr(Number(id), hist(r)));
  const d = league(ms, 6, 6);
  const kinds = (t: Takeaway[]) => Object.fromEntries(t.map((x) => [x.kind, x.text]));

  it('leader: lead over runner-up, free streak, climb', () => {
    const t = kinds(takeaways(d, 1));
    // totals after GW6: 1 -> 450, 2 -> 470, so team 1 is 2nd.
    expect(t.gap).toBe('คุณตามจ่าฝูง Team 2 อยู่ 20 แต้ม');
    expect(t.streak).toBe('คุณกินฟรีติดกัน 5 GW แล้ว');
    expect(t.move).toBe('คุณขึ้นจากอันดับ 7 เป็น 2 ใน 5 GW ล่าสุด');
  });
  it('pay streak and drop', () => {
    const t = kinds(takeaways(d, 7));
    expect(t.streak).toBe('คุณจ่ายค่ากาแฟติดกัน 5 GW แล้ว');
    expect(t.move).toBe('คุณร่วงจากอันดับ 1 เป็น 7 ใน 5 GW ล่าสุด');
  });
  it('compare team: lead or behind', () => {
    expect(kinds(takeaways(d, 2, 3)).gap).toBe('คุณนำ Team 3 อยู่ 60 แต้ม');
    expect(kinds(takeaways(d, 3, 2)).gap).toBe('คุณตามหลัง Team 2 อยู่ 60 แต้ม');
  });
  it('leader vs runner-up', () => {
    const t = kinds(takeaways(d, 2));
    expect(t.gap).toBe('คุณนำจ่าฝูง ห่างอันดับ 2 (Team 1) 20 แต้ม');
    expect(t.streak).toBe('คุณกินฟรีติดกัน 6 GW แล้ว');
  });
  it('no streak sentence for a run under 3 or an even zone', () => {
    // team 4 is 4th (even) every GW
    expect(kinds(takeaways(d, 4)).streak).toBeUndefined();
  });
  it('without a chosen team speaks about the leader by name', () => {
    expect(kinds(takeaways(d, null)).gap).toBe('Team 2 นำจ่าฝูง ห่างอันดับ 2 (Team 1) 20 แต้ม');
  });
  it('marks a live GW and excludes it from streaks', () => {
    const t = kinds(takeaways(league(ms, 6, 5), 1));
    expect(t.gap).toContain('(GW6 ยังไม่จบ)');
    expect(t.streak).toBe('คุณกินฟรีติดกัน 4 GW แล้ว');
  });
  it('takeawayFor picks the preferred kind per view', () => {
    const list = takeaways(d, 1);
    expect(takeawayFor(list, 'calendar')?.kind).toBe('streak');
    expect(takeawayFor(list, 'position')?.kind).toBe('move');
    expect(takeawayFor(list, 'gap')?.kind).toBe('gap');
    expect(takeawayFor([], 'gap')).toBeNull();
  });
});

describe('layout helpers', () => {
  it('deOverlap spreads close labels and keeps input order', () => {
    expect(deOverlap([10, 12, 100], 10, 0, 200)).toEqual([10, 20, 100]);
    expect(deOverlap([195, 190], 10, 0, 200)).toEqual([200, 190]);
    // pushed up from the bottom bound
    expect(deOverlap([100, 100, 100], 44, 0, 120)).toEqual([32, 76, 120]);
  });
  it('gapAxis picks a round step', () => {
    expect(gapAxis(-155)).toEqual({ step: 50, lo: -200 });
    expect(gapAxis(-30)).toEqual({ step: 10, lo: -30 });
    expect(gapAxis(0)).toEqual({ step: 5, lo: -5 });
  });
  it('gwTicks every 5 GWs plus GW1', () => {
    expect(gwTicks(15)).toEqual([1, 5, 10, 15]);
    expect(gwTicks(3)).toEqual([1]);
  });
  it('shortName caps at 6 characters with an ellipsis, Thai marks kept', () => {
    expect(shortName('Alpha')).toBe('Alpha');
    expect(shortName('LongTeamName')).toBe('LongT…');
    expect(shortName('ทีมกาแฟเย็น')).toBe('ทีมกาแ…');
    expect(shortName('น้ำ')).toBe('น้ำ');
  });
  it('shortName with a cap of 4', () => {
    expect(shortName('Alpha', 4)).toBe('Alp…');
    expect(shortName('Abcd', 4)).toBe('Abcd');
    expect(shortName('ทีมกาแฟเย็น', 4)).toBe('ทีมก…');
    expect([...shortName('LongTeamName', 4)]).toHaveLength(4);
  });
  it('spreadLabels keeps the pitch for 8 crowded labels inside the chart bounds', () => {
    for (const [pitch, height] of [
      [44, 22 + 26 + 7 * 44],
      [28, 22 + 26 + 7 * 28],
    ] as const) {
      const ys = spreadLabels([100, 102, 104, 106, 108, 110, 112, 114].map((v) => v * 0.35 + 20), pitch, height);
      expect(ys).toHaveLength(8);
      const sorted = [...ys].sort((a, b) => a - b);
      for (let i = 1; i < sorted.length; i++) expect(sorted[i]! - sorted[i - 1]!).toBeGreaterThanOrEqual(pitch - 1e-9);
      expect(sorted[0]!).toBeGreaterThanOrEqual(pitch / 2 - 1e-9);
      expect(sorted[7]!).toBeLessThanOrEqual(height - pitch / 2 + 1e-9);
    }
  });
});

describe('takeaway length', () => {
  it('every generated takeaway is at most 60 characters for 8 long-named teams', () => {
    const raws = [90, 80, 70, 60, 50, 40, 30, 20];
    const ms = raws.map((r, i) => ({
      ...mgr(i + 1, hist(Array.from({ length: 8 }, (_, g) => (g < 2 ? 100 - r : r)))),
      team_name: `Extraordinarily Long Synthetic Team Name Number ${i + 1}`,
    }));
    for (const d of [league(ms, 8, 8), league(ms, 8, 7)]) {
      for (const [me, cmp] of [[null, null], [1, 8], [8, 1], [4, null], [2, 3]] as const) {
        const list = takeaways(d, me, cmp);
        expect(list.length).toBeGreaterThan(0);
        for (const t of list) expect(t.text.length, t.text).toBeLessThanOrEqual(60);
      }
    }
  });
});

describe('parseMyTeam', () => {
  it('accepts ids and the dismissed marker, ignores anything else', async () => {
    const { parseMyTeam } = await import('./useMyTeam');
    expect(parseMyTeam('123')).toEqual({ kind: 'team', id: 123 });
    expect(parseMyTeam('dismissed')).toEqual({ kind: 'dismissed' });
    expect(parseMyTeam(null)).toEqual({ kind: 'unset' });
    expect(parseMyTeam('<x>')).toEqual({ kind: 'unset' });
    expect(parseMyTeam('0')).toEqual({ kind: 'unset' });
  });
});

describe('takeaways in English', () => {
  const raws: Record<number, number[]> = {
    1: [0, 90, 90, 90, 90, 90],
    2: [70, 80, 80, 80, 80, 80],
    3: [60, 70, 70, 70, 70, 70],
    4: [50, 60, 60, 60, 60, 60],
    5: [40, 50, 50, 50, 50, 50],
    6: [30, 40, 40, 40, 40, 40],
    7: [80, 10, 10, 10, 10, 10],
  };
  const ms = Object.entries(raws).map(([id, r]) => mgr(Number(id), hist(r)));
  const d = league(ms, 6, 6);
  const en = tFor('en');
  const by = (list: Takeaway[]) => Object.fromEntries(list.map((x) => [x.kind, x.text]));

  it('uses the "you" form with a chosen team and the team name without one', () => {
    const mine = by(takeawaysWith(d, 1, null, en, TAKEAWAY_MAX_EN));
    expect(mine.gap).toBe('You are 20 pts behind leader Team 2');
    expect(mine.streak).toBe('You have had free coffee 5 GW in a row');
    expect(mine.move).toBe('You rose from #7 to #2 in the last 5 GW');
    expect(by(takeawaysWith(d, null, null, en, TAKEAWAY_MAX_EN)).gap).toBe('Team 2 tops the table, 20 pts clear of 2nd (Team 1)');
  });

  it('marks a live GW and stays within the English length cap', () => {
    const live = by(takeawaysWith(league(ms, 6, 5), 1, null, en, TAKEAWAY_MAX_EN));
    expect(live.gap).toContain('(GW6 in progress)');
    for (const me of [null, 1, 2, 7]) {
      for (const x of takeawaysWith(league(ms, 6, 5), me, 3, en, TAKEAWAY_MAX_EN)) expect(x.text.length, x.text).toBeLessThanOrEqual(TAKEAWAY_MAX_EN);
    }
  });
});
