import { describe, expect, it } from 'vitest';
import { parseGwFile } from './gwFile';
import { squadView } from './squad';
import { gwSample } from './testdata/gwSample';

describe('squadView', () => {
  it('returns null for an unknown manager', () => {
    expect(squadView(gwSample, 424242)).toBeNull();
  });

  it('treats a squad without transfers or autosubs as having none', () => {
    const { transfers: _t, autosubs: _a, ...bare } = gwSample.squads['1002']!;
    const file = { ...gwSample, squads: { ...gwSample.squads, '1002': bare } } as unknown as typeof gwSample;
    const v = squadView(parseGwFile(file)!, 1002)!;
    expect(v.transfersIn).toEqual([]);
    expect(v.transfersOut).toEqual([]);
    expect(v.bench.every((r) => r.autosub === null)).toBe(true);
  });

  it('applies the Triple Captain multiplier x3 to the captain', () => {
    const v = squadView(gwSample, 1001)!;
    expect(v.chip).toBe('3xc');
    expect(v.chipLabel).toBe('TC');
    expect(v.captain?.name).toBe('Forward A');
    expect(v.captain?.mult).toBe(3);
    expect(v.captain?.points).toBe(39);
    expect(v.vice?.name).toBe('Forward B');
    expect(v.vice?.mult).toBe(1);
  });

  it('groups the starting XI by position in slot order', () => {
    const v = squadView(gwSample, 1001)!;
    expect(v.xi.map((g) => g.pos)).toEqual([1, 2, 3, 4]);
    expect(v.xi.map((g) => g.label)).toEqual(['GK', 'DEF', 'MID', 'FWD']);
    expect(v.xi.map((g) => g.rows.length)).toEqual([1, 4, 3, 3]);
    expect(v.xi[1]!.rows.map((r) => r.el)).toEqual([9011, 9012, 9013, 9014]);
  });

  it('marks auto-subs on both the player out and the player in', () => {
    const v = squadView(gwSample, 1001)!;
    const out = v.xi[1]!.rows.find((r) => r.el === 9012)!;
    expect(out.autosub).toBe('out');
    expect(v.bench.find((r) => r.el === 9015)!.autosub).toBe('in');
    expect(v.bench.find((r) => r.el === 9002)!.autosub).toBeNull();
  });

  it('counts an auto-sub in row at its points even though the file mult is 0', () => {
    const v = squadView(gwSample, 1001)!;
    const sub = v.bench.find((r) => r.el === 9015)!;
    expect([sub.mult, sub.pts, sub.points]).toEqual([0, 5, 5]);
    expect(v.bench.find((r) => r.el === 9002)!.points).toBe(0);
  });

  it('gives a null chip label for an unknown chip', () => {
    const file = { ...gwSample, squads: { ...gwSample.squads, '1002': { ...gwSample.squads['1002']!, chip: 'mystery' as never } } };
    expect(squadView(file, 1002)!.chipLabel).toBeNull();
  });

  it('lists the bench in bench order', () => {
    const v = squadView(gwSample, 1001)!;
    expect(v.bench.map((r) => r.el)).toEqual([9002, 9015, 9024, 9025]);
    expect(v.bench.map((r) => r.slot)).toEqual([12, 13, 14, 15]);
  });

  it('puts all 15 in the XI for Bench Boost and leaves the bench empty', () => {
    const v = squadView(gwSample, 1003)!;
    expect(v.chipLabel).toBe('BB');
    expect(v.bench).toEqual([]);
    expect(v.xi.reduce((n, g) => n + g.rows.length, 0)).toBe(15);
    expect(v.captain?.mult).toBe(2);
  });

  it('carries GW points on transfers in and out', () => {
    const v = squadView(gwSample, 1001)!;
    expect(v.transfersIn.map((r) => [r.name, r.pts])).toEqual([['Forward A', 13], ['Midfielder C', 4]]);
    expect(v.transfersOut.map((r) => [r.name, r.pts])).toEqual([['Sold Mid', 7], ['Sold Def', 1]]);
  });

  it('shows the hit as -4 (U+2212) and nothing when there is no hit', () => {
    expect(squadView(gwSample, 1001)!.hit).toBe(4);
    expect(squadView(gwSample, 1001)!.hitLabel).toBe('−4');
    expect(squadView(gwSample, 1002)!.hitLabel).toBeNull();
  });

  it('reports raw and net from the live standings', () => {
    const v = squadView(gwSample, 1001)!;
    expect([v.raw, v.net]).toEqual([58, 54]);
  });

  it('computes raw and net from the picks when standings lack the manager', () => {
    const file = { ...gwSample, live: { ...gwSample.live, standings: [] } };
    const v = squadView(file, 1001)!;
    // XI points x mult = 80, plus the auto-sub in (Defender E, 5)
    expect(v.raw).toBe(85);
    expect(v.net).toBe(81);
  });
});

describe('squadView played flags', () => {
  const v = squadView(gwSample, 1002)!;
  const all = [...v.xi.flatMap((g) => g.rows), ...v.bench];
  const byEl = (el: number) => all.find((r) => r.el === el)!;

  it('a player whose team has no fixture in the GW (blank GW) has not played', () => {
    expect(byEl(9014)).toMatchObject({ teamShort: 'EEE', played: false });
  });

  it('a player with 0 minutes in a finished match has played and keeps 0', () => {
    expect(byEl(9002)).toMatchObject({ played: true, pts: 0 });
    expect(byEl(9012)).toMatchObject({ played: true, pts: 0 });
  });

  it('a player whose only fixture has not started has not played', () => {
    const file = { ...gwSample, fixtures: gwSample.fixtures.map((f) => (f.id === 502 ? { ...f, status: 'pre' as const } : f)) };
    const w = squadView(file, 1002)!;
    // DDD (4) plays only 502.
    expect(w.xi.flatMap((g) => g.rows).find((r) => r.el === 9013)!.played).toBe(false);
  });

  it('flags transfers too, and keeps totals numeric', () => {
    const t = squadView(gwSample, 1001)!;
    expect(t.transfersIn.map((r) => [r.name, r.played])).toEqual([['Forward A', true], ['Midfielder C', false]]);
    expect(typeof t.net).toBe('number');
  });
});
