import { describe, expect, it } from 'vitest';
import { fixtureDays } from './fixtures';
import { hasOwners, NO_OWNERS_TEXT, statParts, statusView } from './fixtureUi';
import { gwSample } from './testdata/gwSample';

const owners = new Map([
  [1001, { short: 'Aom' }],
  [1002, { short: 'Bee' }],
  [1003, { short: 'Cat' }],
]);
const rows = fixtureDays(gwSample, owners).flatMap((d) => d.fixtures);
const byId = (id: number) => rows.find((r) => r.id === id)!;
const NOW = new Date('2026-12-13T13:00:00Z');

describe('statusView', () => {
  it('ft shows score with no note', () => {
    expect(statusView(byId(501), NOW)).toEqual({ tone: 'done', label: 'FT', note: null, showScore: true });
  });
  it('ft_provisional flags unconfirmed bonus', () => {
    const v = statusView(byId(502), NOW);
    expect(v.note).toBe('โบนัสยังไม่ยืนยัน');
    expect(v.showScore).toBe(true);
  });
  it('live keeps the LIVE ณ label and the score', () => {
    expect(statusView(byId(503), NOW)).toMatchObject({ tone: 'live', label: 'LIVE ณ 20:15', showScore: true });
  });
  it('future kickoff shows the time and no score', () => {
    const v = statusView(byId(505), new Date('2026-12-13T13:00:00Z'));
    expect(v).toMatchObject({ tone: 'pre', label: '02:00', showScore: false });
  });
  it('pre with kickoff in the past says in play, waiting, with no score', () => {
    const v = statusView(byId(505), new Date(new Date(byId(505).ko).getTime() + 60_000));
    expect(v).toEqual({ tone: 'wait', label: 'กำลังแข่ง · รออัปเดต', note: null, showScore: false });
  });
});

describe('row expansion data', () => {
  it('statParts keeps only non-zero figures in goals, assists, bonus order', () => {
    expect(statParts({ goals: 1, assists: 0, bonus: 3 }).map((p) => [p.key, p.value])).toEqual([
      ['goals', 1],
      ['bonus', 3],
    ]);
    expect(statParts({ goals: 0, assists: 0, bonus: 0 })).toEqual([]);
  });
  it('hasOwners is true for a fixture with owned players, with players sorted by GW pts', () => {
    const f = byId(501);
    expect(hasOwners(f)).toBe(true);
    const pts = f.players.map((p) => p.gwPts);
    expect([...pts].sort((a, b) => b - a)).toEqual(pts);
  });
  it('shows the empty state when nobody in the league owns a player', () => {
    const none = { players: [], owners: [] };
    expect(hasOwners(none)).toBe(false);
    expect(NO_OWNERS_TEXT).toBe('ไม่มีใครในลีกมีนักเตะ');
  });
  it('a fixture whose players have no known owners is also empty', () => {
    const f = fixtureDays(gwSample, new Map()).flatMap((d) => d.fixtures)[0]!;
    expect(hasOwners(f)).toBe(false);
  });
});
