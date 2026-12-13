import { describe, expect, it } from 'vitest';
import { tFor } from '../i18n/I18nProvider';
import type { GwFile, GwFixture } from './gwFile';
import { extraText, pickNote, playerDetail, statLabel } from './playerDetail';
import { gwSample } from './testdata/gwSample';

const th = tFor('th');
const en = tFor('en');

/** gwSample with `exp` on some players (the sample itself is an older-style file without it). */
function withExp(): GwFile {
  const file: GwFile = structuredClone(gwSample);
  const set = (el: number, exp: NonNullable<GwFile['players'][number]['exp']>, pts: number) => {
    const p = file.players.find((x) => x.el === el)!;
    p.exp = exp;
    p.pts = pts;
  };
  // Forward A (BBB): away at AAA in 501 (ft) and at home to CCC in 505 (pre).
  set(
    9031,
    [
      {
        fx: 501,
        s: [
          ['minutes', 90, 2],
          ['goals_scored', 2, 8],
          ['bonus', 3, 3],
        ],
      },
    ],
    13,
  );
  // Forward B (DDD): 502 is ft_provisional, bonus not confirmed yet.
  set(
    9032,
    [
      {
        fx: 502,
        s: [
          ['minutes', 88, 2],
          ['goals_scored', 1, 4],
          ['provisional_bonus', 3, 3],
          ['tackles_won', 2, -1],
        ],
      },
    ],
    8,
  );
  // Defender D (EEE): no fixture this GW.
  set(9014, [], 0);
  return file;
}

describe('playerDetail with the bot breakdown (exp)', () => {
  it('lists each fixture of the team with opponent, home/away, score, minutes and lines', () => {
    const d = playerDetail(withExp(), 9031)!;
    expect(d).toMatchObject({ name: 'Forward A', teamShort: 'BBB', pos: 4, pts: 13, full: true, played: true });
    expect(d.fixtures.map((f) => [f.id, f.opponentShort, f.home])).toEqual([
      [501, 'AAA', false],
      [505, 'CCC', true],
    ]);
    const [done, pre] = d.fixtures;
    expect(done).toMatchObject({ homeScore: 1, awayScore: 2, minutes: 90, points: 13, started: true });
    expect(done!.lines.map((l) => [l.id, l.value, l.points])).toEqual([
      ['minutes', 90, 2],
      ['goals_scored', 2, 8],
      ['bonus', 3, 3],
    ]);
    expect(pre).toMatchObject({ started: false, minutes: null, lines: [], points: 0 });
  });

  it('marks provisional bonus and the lines sum to pts', () => {
    const d = playerDetail(withExp(), 9032)!;
    const fx = d.fixtures[0]!;
    expect(fx.lines.find((l) => l.id === 'bonus')).toEqual({ id: 'bonus', value: 3, points: 3, provisional: true });
    expect(fx.points).toBe(d.pts);
  });

  it('a blank GW has no fixtures and has not played', () => {
    const d = playerDetail(withExp(), 9014)!;
    expect(d.fixtures).toEqual([]);
    expect(d.played).toBe(false);
    expect(d.full).toBe(true);
  });

  it('a started fixture without an exp item reads 0 minutes and no lines', () => {
    const file = withExp();
    file.players.find((p) => p.el === 9002)!.exp = []; // Keeper Two (BBB), 0 minutes in 501
    const fx = playerDetail(file, 9002)!.fixtures[0]!;
    expect(fx).toMatchObject({ id: 501, minutes: 0, lines: [], points: 0 });
  });

  it('orders a double GW by kickoff and keeps each fixture separate', () => {
    const file = withExp();
    const extra: GwFixture = {
      id: 506,
      ko: '2026-12-11T12:00:00Z',
      home: 4,
      away: 2,
      home_score: 0,
      away_score: 0,
      status: 'ft',
      minutes: 90,
      goals: [],
      assists: [],
      bonus: [],
    };
    file.fixtures.push(extra);
    const p = file.players.find((x) => x.el === 9031)!;
    p.exp = [...p.exp!, { fx: 506, s: [['minutes', 30, 1]] }];
    const d = playerDetail(file, 9031)!;
    expect(d.fixtures.map((f) => [f.id, f.minutes, f.points])).toEqual([
      [506, 30, 1],
      [501, 90, 13],
      [505, null, 0],
    ]);
  });

  it('returns null for a player not in the file', () => {
    expect(playerDetail(withExp(), 1)).toBeNull();
  });
});

describe('playerDetail fallback for older GW files (no exp)', () => {
  it('derives minutes, goals, assists and bonus from fixtures, without per-stat points', () => {
    const d = playerDetail(gwSample, 9031)!;
    expect(d.full).toBe(false);
    const fx = d.fixtures[0]!;
    expect(fx.minutes).toBe(90);
    expect(fx.points).toBeNull();
    expect(fx.lines).toEqual([
      { id: 'minutes', value: 90, points: null, provisional: false },
      { id: 'goals_scored', value: 2, points: null, provisional: false },
      { id: 'bonus', value: 3, points: 3, provisional: false },
    ]);
    expect(d.fixtures[1]).toMatchObject({ id: 505, started: false, lines: [], minutes: null });
  });

  it('marks fallback bonus of an ft_provisional fixture as provisional', () => {
    const fx = playerDetail(gwSample, 9032)!.fixtures[0]!;
    expect(fx.lines.find((l) => l.id === 'bonus')?.provisional).toBe(true);
  });

  it('does not guess per-fixture minutes in a double GW', () => {
    const file: GwFile = structuredClone(gwSample);
    file.fixtures.push({
      id: 506,
      ko: '2026-12-11T12:00:00Z',
      home: 4,
      away: 2,
      home_score: 0,
      away_score: 0,
      status: 'ft',
      minutes: 90,
      goals: [],
      assists: [],
      bonus: [],
    });
    const d = playerDetail(file, 9031)!;
    expect(d.fixtures.filter((f) => f.started).map((f) => f.minutes)).toEqual([null, null]);
    expect(d.minutes).toBe(90);
  });
});

describe('statLabel', () => {
  it('localizes known identifiers', () => {
    expect(statLabel('goals_scored', en)).toBe('Goals');
    expect(statLabel('clean_sheets', th)).toBe('คลีนชีต');
    expect(statLabel('defensive_contribution', en)).toBe('Defensive contribution');
  });

  it('reads an unknown identifier as words', () => {
    expect(statLabel('tackles_won', en)).toBe('Tackles won');
    expect(statLabel('mng_underdog_win', th)).toBe('Mng underdog win');
  });
});

describe('pickNote', () => {
  const row = { pts: 8, mult: 1, points: 8, autosub: null } as const;
  it('XI player counts pts x 1', () => {
    expect(pickNote(row, false)).toEqual({ role: 'counted', mult: 1, counted: 8 });
  });
  it('captain and triple captain count pts x mult', () => {
    expect(pickNote({ ...row, mult: 2, points: 16 }, false)).toEqual({ role: 'captain', mult: 2, counted: 16 });
    expect(pickNote({ ...row, mult: 3, points: 24 }, false)).toEqual({ role: 'captain', mult: 3, counted: 24 });
  });
  it('bench is not counted; an auto-sub in counts pts; an auto-sub out counts 0', () => {
    expect(pickNote({ ...row, mult: 0, points: 0 }, true)).toEqual({ role: 'bench', mult: 0, counted: 0 });
    expect(pickNote({ ...row, mult: 0, points: 8, autosub: 'in' }, true)).toEqual({
      role: 'sub_in',
      mult: 1,
      counted: 8,
    });
    expect(pickNote({ ...row, pts: 0, points: 0, autosub: 'out' }, false)).toEqual({
      role: 'sub_out',
      mult: 0,
      counted: 0,
    });
  });
});

describe('extra stats (no points)', () => {
  function withStats(el: number, st: Record<string, number>, exp?: NonNullable<GwFile['players'][number]['exp']>): GwFile {
    const file = withExp();
    const p = file.players.find((x) => x.el === el)!;
    p.st = st;
    if (exp) p.exp = exp;
    return file;
  }

  it('lists non-zero stats in a fixed order and drops ones that already scored', () => {
    const file = withStats(
      9031,
      { expected_goals: 1.234, bps: 41, saves: 0, defensive_contribution: 12, expected_goals_conceded: 0.8 },
      [{ fx: 501, s: [['minutes', 90, 2], ['defensive_contribution', 12, 2]] }],
    );
    const d = playerDetail(file, 9031)!;
    // saves is 0, defensive_contribution scored, xGC is only for GK/DEF (9031 is a forward).
    expect(d.extras).toEqual([
      { id: 'bps', value: 41 },
      { id: 'expected_goals', value: 1.234 },
    ]);
    expect(d.extras.map(extraText)).toEqual(['41', '1.23']);
  });

  it('keeps expected goals conceded for defenders and negative BPS', () => {
    const d = playerDetail(withStats(9014, { bps: -3, expected_goals_conceded: 1.5 }), 9014)!;
    expect(d.extras).toEqual([
      { id: 'bps', value: -3 },
      { id: 'expected_goals_conceded', value: 1.5 },
    ]);
  });

  it('is empty for older files without st', () => {
    expect(playerDetail(withExp(), 9031)!.extras).toEqual([]);
  });

  it('has a localized label for each extra stat', () => {
    for (const id of ['bps', 'expected_goals', 'expected_assists', 'expected_goals_conceded', 'saves']) {
      expect(statLabel(id, th)).not.toBe(statLabel(id, en));
    }
  });
});
