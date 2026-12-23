import { describe, expect, it } from 'vitest';
import type { GwRecord, LeagueData } from './league';
import { buildProfiles } from './profile';

/** Net points per GW; the total is the running sum. */
function manager(id: number, nets: number[], extra: Partial<GwRecord>[] = []) {
  let total = 0;
  const history: Record<string, GwRecord> = {};
  nets.forEach((net, i) => {
    total += net;
    history[String(i + 1)] = { raw: net, hit: 0, net, total, ...extra[i] };
  });
  return { id, team_name: `Team ${id}`, player_name: `Manager ${id}`, history };
}
const league = (managers: LeagueData['managers'], done: number, max = done): LeagueData => ({
  league_name: 'Test',
  max_gw: max,
  last_notified_gw: done,
  managers,
});

// Eight managers: 101 always first, 108 always last.
const eight = Array.from({ length: 8 }, (_, i) => manager(101 + i, [80 - i, 70 - i, 60 - i, 99 - i]));

describe('buildProfiles', () => {
  it('sums a manager over the completed gameweeks only', () => {
    const { list, upTo, maxNet } = buildProfiles(league(eight, 3, 4));
    const p = list[0]!;
    expect(upTo).toBe(3);
    expect(maxNet).toBe(80);
    expect(p).toMatchObject({ id: 101, points: 210, pointsRank: 1, average: 70, free: 3, even: 0, paid: 0, firsts: 3 });
    expect(p.best).toEqual({ value: 80, gw: 1 });
    expect(p.worst).toEqual({ value: 60, gw: 3 });
    expect(p.streak).toEqual({ value: 3, from: 1, to: 3 });
    expect(p.weeks).toHaveLength(3);
    expect(list[7]).toMatchObject({ id: 108, free: 0, paid: 3, streak: null, firsts: 0 });
  });

  it('gives badges to the holder, to everyone tied, and to nobody when too many share', () => {
    const { list } = buildProfiles(league(eight, 3));
    const kinds = (id: number) => list.find((p) => p.id === id)!.badges.map((b) => b.kind);
    expect(kinds(101)).toEqual(['record', 'fire', 'champion']); // a free run of 3 is shared by 101, 102 and 103
    expect(kinds(103)).toEqual(['fire']);
    expect(kinds(108)).toEqual(['sponsor', 'cold']);
    // Everyone's scores vary equally, and nobody took a hit or has captain points.
    expect(list.flatMap((p) => p.badges.map((b) => b.kind))).not.toContain('steady');
    expect(list.flatMap((p) => p.badges.map((b) => b.kind))).not.toContain('addict');
  });

  it('counts hits and captain points', () => {
    const m = manager(101, [50, 50, 50], [{ hit: 4, captain: { el: 1, points: 9 } }, { hit: 8 }, { captain: { el: 1, points: 2 } }]);
    const p = buildProfiles(league([m, ...eight.slice(1)], 3)).list.find((x) => x.id === 101)!;
    expect(p.hits).toBe(12);
    expect(p.captainPoints).toBe(11);
    expect(p.badges).toContainEqual({ kind: 'addict', value: 12 });
    expect(p.badges).toContainEqual({ kind: 'captain', value: 11 });
  });

  it('shares a place on equal points and averages only recorded gameweeks', () => {
    const late = manager(103, [40]);
    late.history = { '3': { raw: 40, hit: 0, net: 40, total: 40 } };
    const { list } = buildProfiles(league([manager(101, [10, 10, 20]), manager(102, [20, 10, 10]), late], 3));
    expect(list.map((p) => p.pointsRank)).toEqual([1, 1, 1]);
    expect(list.find((p) => p.id === 103)!.average).toBe(40);
  });

  it('has no numbers or badges before the first final gameweek, nor badges in the first two', () => {
    const none = buildProfiles(league(eight, 0, 1));
    expect(none.upTo).toBe(0);
    expect(none.list[0]).toMatchObject({ points: 0, best: null, weeks: [], badges: [] });
    expect(buildProfiles(league(eight, 2)).list.flatMap((p) => p.badges)).toEqual([]);
    expect(buildProfiles(league([], 3)).list).toEqual([]);
  });
});
