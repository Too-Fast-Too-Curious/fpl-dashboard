import { describe, expect, it } from 'vitest';
import { funFacts, type FunFact, type FunFactKind } from './funFacts';
import type { GwRecord, LeagueData, Manager } from './league';

// Synthetic data only.
function mgr(id: number, history: Manager['history']): Manager {
  return { id, team_name: `Team ${id}`, player_name: `Player ${id}`, history };
}
const rec = (net: number, extra: Partial<GwRecord> = {}): GwRecord => ({
  raw: net + (extra.hit ?? 0),
  hit: 0,
  net,
  total: 0,
  ...extra,
});
/** History from a list of nets, GW 1..n. */
const nets = (...values: number[]) => Object.fromEntries(values.map((v, i) => [String(i + 1), rec(v)]));

function league(managers: Manager[], max_gw: number, last_notified_gw = max_gw): LeagueData {
  return { league_name: 'Test League', max_gw, last_notified_gw, managers };
}

function fact<K extends FunFactKind>(facts: FunFact[], kind: K): Extract<FunFact, { kind: K }> | undefined {
  return facts.find((f) => f.kind === kind) as Extract<FunFact, { kind: K }> | undefined;
}

describe('funFacts on empty data', () => {
  it('gives nothing for a league with no managers', () => {
    expect(funFacts(league([], 5))).toEqual([]);
  });

  it('gives nothing before GW1 is complete', () => {
    expect(funFacts(league([mgr(1, {})], 0, 0))).toEqual([]);
  });

  it('ignores a live GW1 before any final is notified', () => {
    expect(funFacts(league([mgr(1, nets(80)), mgr(2, nets(20))], 1, 0))).toEqual([]);
  });

  it('skips score facts for managers with no records at all', () => {
    const facts = funFacts(league([mgr(1, {}), mgr(2, {})], 2));
    expect(fact(facts, 'top_score')).toBeUndefined();
    expect(fact(facts, 'low_score')).toBeUndefined();
    expect(fact(facts, 'hits')).toBeUndefined();
    expect(fact(facts, 'captain_haul')).toBeUndefined();
    expect(fact(facts, 'consistent')).toBeUndefined();
  });
});

describe('highest and lowest GW score', () => {
  it('finds the best and worst net with GW', () => {
    const facts = funFacts(league([mgr(1, nets(50, 90, 40)), mgr(2, nets(60, 30, 70))], 3));
    expect(fact(facts, 'top_score')).toMatchObject({ who: { id: 1 }, value: 90, gw: 2 });
    expect(fact(facts, 'low_score')).toMatchObject({ who: { id: 2 }, value: 30, gw: 2 });
  });

  it('breaks ties by earliest GW, then lower manager id', () => {
    const facts = funFacts(league([mgr(7, nets(10, 80)), mgr(3, nets(20, 80, 10)), mgr(5, nets(80, 10))], 3));
    expect(fact(facts, 'top_score')).toMatchObject({ who: { id: 5 }, gw: 1 });
    expect(fact(facts, 'low_score')).toMatchObject({ who: { id: 7 }, gw: 1 });
    const sameGw = funFacts(league([mgr(9, nets(70)), mgr(4, nets(70))], 1));
    expect(fact(sameGw, 'top_score')).toMatchObject({ who: { id: 4 }, value: 70 });
  });

  it('uses net (after hits), not raw', () => {
    const m1 = mgr(1, { '1': rec(60, { hit: 12 }) }); // raw 72
    const m2 = mgr(2, { '1': rec(65) });
    expect(fact(funFacts(league([m1, m2], 1)), 'top_score')).toMatchObject({ who: { id: 2 }, value: 65 });
  });

  it('ignores a missing GW record instead of counting it as zero', () => {
    const facts = funFacts(league([mgr(1, { '1': rec(40), '3': rec(45) }), mgr(2, nets(50, 55, 60))], 3));
    expect(fact(facts, 'low_score')).toMatchObject({ who: { id: 1 }, value: 40, gw: 1 });
  });
});

describe('live GW is excluded', () => {
  it('ignores records after the last notified GW', () => {
    const data = league(
      [
        mgr(1, { ...nets(50, 50), '3': { ...rec(150, { hit: 40 }), captain: { el: 9, points: 30 } } }),
        mgr(2, { ...nets(60, 40), '3': rec(-5) }),
      ],
      3,
      2,
    );
    const facts = funFacts(data);
    expect(fact(facts, 'top_score')).toMatchObject({ value: 60, gw: 1 });
    expect(fact(facts, 'low_score')).toMatchObject({ value: 40, gw: 2 });
    expect(fact(facts, 'hits')).toBeUndefined();
    expect(fact(facts, 'captain_haul')).toBeUndefined();
  });
});

describe('transfer addict', () => {
  it('sums hits over the season, ties to the lower id', () => {
    const hist = (h1: number, h2: number) => ({ '1': rec(50, { hit: h1 }), '2': rec(50, { hit: h2 }) });
    const facts = funFacts(league([mgr(8, hist(4, 8)), mgr(2, hist(8, 4)), mgr(5, hist(0, 4))], 2));
    expect(fact(facts, 'hits')).toMatchObject({ who: { id: 2 }, value: 12 });
  });

  it('is left out when nobody took a hit', () => {
    expect(fact(funFacts(league([mgr(1, nets(50)), mgr(2, nets(60))], 1)), 'hits')).toBeUndefined();
  });
});

describe('streaks', () => {
  // 6 managers: ranks 1-3 win, 4-6 pay (no even zone).
  const six = (perGw: number[][]) =>
    [1, 2, 3, 4, 5, 6].map((id) => mgr(id, Object.fromEntries(perGw.map((row, gw) => [String(gw + 1), rec(row[id - 1]!)]))));

  it('finds the longest win and pay runs with their GW range', () => {
    const data = league(
      six([
        [90, 80, 70, 10, 20, 30], // win 1,2,3
        [90, 80, 10, 70, 20, 30], // win 1,2,4
        [90, 10, 80, 70, 20, 30], // win 1,3,4
        [10, 90, 80, 70, 20, 30], // win 2,3,4
      ]),
      4,
    );
    const facts = funFacts(data);
    expect(fact(facts, 'win_streak')).toMatchObject({ who: { id: 1 }, value: 3, from: 1, to: 3 });
    expect(fact(facts, 'pay_streak')).toMatchObject({ who: { id: 5 }, value: 4, from: 1, to: 4 });
  });

  it('breaks equal runs by earliest start, then lower id', () => {
    const data = league(
      six([
        [10, 20, 30, 90, 80, 70], // win 4,5,6
        [10, 20, 30, 90, 80, 70],
        [10, 20, 30, 90, 80, 70],
        [90, 80, 70, 10, 20, 30], // win 1,2,3
        [90, 80, 70, 10, 20, 30],
        [90, 80, 70, 10, 20, 30],
      ]),
      6,
    );
    const facts = funFacts(data);
    expect(fact(facts, 'win_streak')).toMatchObject({ who: { id: 4 }, value: 3, from: 1, to: 3 });
    expect(fact(facts, 'pay_streak')).toMatchObject({ who: { id: 1 }, value: 3, from: 1, to: 3 });
  });

  it('needs at least three GWs in a row, like the bot', () => {
    const facts = funFacts(league(six([[90, 80, 70, 10, 20, 30], [90, 80, 70, 10, 20, 30]]), 2));
    expect(fact(facts, 'win_streak')).toBeUndefined();
    expect(fact(facts, 'pay_streak')).toBeUndefined();
  });

  it('uses the full ranking rules (tie-break triple) for zones', () => {
    // Ids 3 and 4 tie on net every GW; 4 wins on captain points, so 4 is in the win zone.
    const hist = (id: number) => {
      const net = [90, 80, 70, 70, 20, 30][id - 1]!;
      const tb: [number, number, number] = id === 4 ? [10, 0, 0] : [0, 0, 0];
      return { '1': rec(net, { tb }), '2': rec(net, { tb }), '3': rec(net, { tb }) };
    };
    const data = league([1, 2, 3, 4, 5, 6].map((id) => mgr(id, hist(id))), 3);
    const facts = funFacts(data);
    expect(fact(facts, 'win_streak')).toMatchObject({ who: { id: 1 }, value: 3 });
    expect(fact(facts, 'closest_call')).toMatchObject({ above: { id: 4 }, below: { id: 3 }, value: 0, gw: 1 });
  });
});

describe('captain haul', () => {
  it('takes the highest base captain points, ties earliest GW then lower id', () => {
    const cap = (points: number) => ({ captain: { el: 100, points } });
    const data = league(
      [
        mgr(6, { '1': rec(50, cap(8)), '2': rec(50, cap(15)) }),
        mgr(2, { '1': rec(50, cap(4)), '2': rec(50, cap(15)) }),
        mgr(3, { '1': rec(50), '2': rec(50, cap(2)) }),
      ],
      2,
    );
    expect(fact(funFacts(data), 'captain_haul')).toMatchObject({ who: { id: 2 }, value: 15, gw: 2 });
  });

  it('is left out when no record has captain data', () => {
    expect(fact(funFacts(league([mgr(1, nets(50, 60))], 2)), 'captain_haul')).toBeUndefined();
  });
});

describe('Mr Consistent', () => {
  it('has the smallest standard deviation of net, with mean and GW count', () => {
    const facts = funFacts(league([mgr(1, nets(50, 60, 70)), mgr(2, nets(55, 60, 65)), mgr(3, nets(10, 90, 50))], 3));
    const f = fact(facts, 'consistent');
    expect(f).toMatchObject({ who: { id: 2 }, mean: 60, gws: 3 });
    expect(f?.value).toBeCloseTo(Math.sqrt(50 / 3), 9);
  });

  it('needs three recorded GWs and ties to the lower id', () => {
    const facts = funFacts(league([mgr(9, nets(60, 60)), mgr(5, nets(40, 50, 60)), mgr(4, nets(70, 80, 90))], 3));
    expect(fact(facts, 'consistent')).toMatchObject({ who: { id: 4 } });
    expect(fact(funFacts(league([mgr(1, nets(60, 60))], 2)), 'consistent')).toBeUndefined();
  });
});

describe('closest call', () => {
  it('finds the smallest gap across the free-coffee line, earliest GW on ties', () => {
    const data = league(
      [mgr(1, nets(90, 90, 90)), mgr(2, nets(80, 80, 80)), mgr(3, nets(70, 60, 60)), mgr(4, nets(60, 58, 58)), mgr(5, nets(10, 10, 10))],
      3,
    );
    expect(fact(funFacts(data), 'closest_call')).toMatchObject({ above: { id: 3 }, below: { id: 4 }, value: 2, gw: 2 });
  });

  it('is left out with three managers or fewer (no line to cross)', () => {
    const data = league([mgr(1, nets(90)), mgr(2, nets(80)), mgr(3, nets(70))], 1);
    expect(fact(funFacts(data), 'closest_call')).toBeUndefined();
  });
});

describe('fact order', () => {
  it('lists facts in a fixed order', () => {
    const cap = { captain: { el: 1, points: 12 } };
    const ids = [1, 2, 3, 4, 5, 6];
    const data = league(
      ids.map((id) =>
        mgr(id, {
          '1': rec(100 - id * 10, { hit: id === 6 ? 4 : 0, ...cap }),
          '2': rec(100 - id * 11),
          '3': rec(100 - id * 12),
        }),
      ),
      3,
    );
    expect(funFacts(data).map((f) => f.kind)).toEqual([
      'top_score',
      'low_score',
      'hits',
      'win_streak',
      'pay_streak',
      'captain_haul',
      'consistent',
      'closest_call',
    ]);
  });
});
