import type { StringKey, TFn } from '../i18n/I18nProvider';
import { fixtureStarted } from './fixtures';
import type { FixtureStatus, GwFile, GwFixture, GwPlayer } from './gwFile';
import type { SquadRow } from './squad';

/** One line of a player's points breakdown. `points` is null when only the count is known (older GW files). */
export interface DetailLine {
  /** FPL stat identifier; provisional bonus is reported as `bonus` with `provisional: true`. */
  id: string;
  value: number;
  points: number | null;
  provisional: boolean;
}

export interface DetailFixture {
  id: number;
  /** True when the player's team is at home. */
  home: boolean;
  opponentShort: string;
  opponentName: string;
  homeShort: string;
  awayShort: string;
  status: FixtureStatus;
  started: boolean;
  ko: string | null;
  homeScore: number | null;
  awayScore: number | null;
  /** Minutes in this fixture; null when not known (not started, or an older file in a double GW). */
  minutes: number | null;
  lines: DetailLine[];
  /** Sum of the lines' points; null without a full breakdown. */
  points: number | null;
}

export interface PlayerDetail {
  el: number;
  name: string;
  /** 1 GK, 2 DEF, 3 MID, 4 FWD; 0 when unknown. */
  pos: number;
  code: number | null;
  teamShort: string | null;
  teamName: string | null;
  /** Whole-GW points (provisional bonus included), as in the file. */
  pts: number;
  /** Whole-GW minutes. */
  minutes: number;
  /** A fixture of the player's team has started. */
  played: boolean;
  /** The file carries the per-stat breakdown (`exp`); false for older GW files. */
  full: boolean;
  fixtures: DetailFixture[];
  /** Whole-GW stats that scored no points (BPS, saves below the threshold, expected goals ...). */
  extras: DetailExtra[];
}

export interface DetailExtra {
  id: string;
  value: number;
}

/** Display order of the extra stats; expected goals conceded only for goalkeepers and defenders. */
const EXTRA_ORDER = [
  'bps',
  'saves',
  'defensive_contribution',
  'expected_goals',
  'expected_assists',
  'expected_goals_conceded',
] as const;

/** Extra stats to show: non-zero numbers that are not already a scoring line of the breakdown. */
function extrasOf(pl: GwPlayer): DetailExtra[] {
  const st = pl.st ?? {};
  const scored = new Set((pl.exp ?? []).flatMap((x) => x.s.filter((l) => l[2] !== 0).map((l) => l[0])));
  return EXTRA_ORDER.filter(
    (id) =>
      typeof st[id] === 'number' &&
      Number.isFinite(st[id]) &&
      st[id] !== 0 &&
      !scored.has(id) &&
      (id !== 'expected_goals_conceded' || pl.pos === 1 || pl.pos === 2),
  ).map((id) => ({ id, value: st[id]! }));
}

/** Expected stats read with 2 decimals; counts as whole numbers. */
export function extraText(e: DetailExtra): string {
  return e.id.startsWith('expected_') ? e.value.toFixed(2) : String(e.value);
}

const sumFor = (pairs: [number, number][], el: number) => pairs.reduce((n, [e, v]) => (e === el ? n + v : n), 0);

function koTime(fx: GwFixture): number {
  const t = fx.ko ? Date.parse(fx.ko) : NaN;
  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
}

/** Lines from `exp` (bot breakdown): provisional bonus becomes a `bonus` line marked provisional. */
function expLines(s: [string, number, number][]): DetailLine[] {
  return s.map(([id, value, points]) =>
    id === 'provisional_bonus'
      ? { id: 'bonus', value, points, provisional: true }
      : { id, value, points, provisional: false },
  );
}

/** Older files: goals, assists and bonus counts from the fixture, without per-stat points. */
function fallbackLines(fx: GwFixture, el: number, minutes: number | null): DetailLine[] {
  const lines: DetailLine[] = [];
  if (minutes !== null) lines.push({ id: 'minutes', value: minutes, points: null, provisional: false });
  const goals = sumFor(fx.goals, el);
  const assists = sumFor(fx.assists, el);
  const bonus = sumFor(fx.bonus, el);
  if (goals) lines.push({ id: 'goals_scored', value: goals, points: null, provisional: false });
  if (assists) lines.push({ id: 'assists', value: assists, points: null, provisional: false });
  if (bonus) lines.push({ id: 'bonus', value: bonus, points: bonus, provisional: fx.status === 'ft_provisional' });
  return lines;
}

/** Everything the detail panel shows for one player in one GW file, or null when the player is not in it. */
export function playerDetail(file: GwFile, el: number): PlayerDetail | null {
  const pl: GwPlayer | undefined = file.players.find((p) => p.el === el);
  if (!pl) return null;
  const team = file.teams[String(pl.team)];
  const own = file.fixtures
    .filter((fx) => fx.home === pl.team || fx.away === pl.team)
    .sort((a, b) => koTime(a) - koTime(b) || a.id - b.id);
  const full = Array.isArray(pl.exp);
  const byFx = new Map((pl.exp ?? []).map((x) => [x.fx, x]));
  const startedCount = own.filter((fx) => fixtureStarted(fx.status)).length;

  const fixtures = own.map((fx): DetailFixture => {
    const home = fx.home === pl.team;
    const opp = file.teams[String(home ? fx.away : fx.home)];
    const started = fixtureStarted(fx.status);
    let lines: DetailLine[];
    let minutes: number | null;
    let points: number | null;
    if (full) {
      lines = expLines(byFx.get(fx.id)?.s ?? []);
      const m = lines.find((l) => l.id === 'minutes');
      minutes = m ? m.value : started ? 0 : null;
      points = lines.reduce((n, l) => n + (l.points ?? 0), 0);
    } else {
      // Older file: per-fixture minutes are only known when a single fixture has started.
      minutes = started && startedCount === 1 ? pl.min : null;
      lines = started ? fallbackLines(fx, el, minutes) : [];
      points = null;
    }
    return {
      id: fx.id,
      home,
      opponentShort: opp?.short ?? '?',
      opponentName: opp?.name ?? '?',
      homeShort: file.teams[String(fx.home)]?.short ?? '?',
      awayShort: file.teams[String(fx.away)]?.short ?? '?',
      status: fx.status,
      started,
      ko: fx.ko,
      homeScore: fx.home_score,
      awayScore: fx.away_score,
      minutes,
      lines,
      points,
    };
  });

  return {
    el,
    name: pl.name,
    pos: pl.pos,
    code: pl.code,
    teamShort: team?.short ?? null,
    teamName: team?.name ?? null,
    pts: pl.pts,
    minutes: pl.min,
    played: startedCount > 0,
    full,
    fixtures,
    extras: extrasOf(pl),
  };
}

const STAT_KEYS: Record<string, StringKey> = {
  minutes: 'stat.minutes',
  goals_scored: 'stat.goals_scored',
  assists: 'stat.assists',
  clean_sheets: 'stat.clean_sheets',
  goals_conceded: 'stat.goals_conceded',
  own_goals: 'stat.own_goals',
  penalties_saved: 'stat.penalties_saved',
  penalties_missed: 'stat.penalties_missed',
  yellow_cards: 'stat.yellow_cards',
  red_cards: 'stat.red_cards',
  saves: 'stat.saves',
  bonus: 'stat.bonus',
  defensive_contribution: 'stat.defensive_contribution',
  bps: 'stat.bps',
  expected_goals: 'stat.expected_goals',
  expected_assists: 'stat.expected_assists',
  expected_goals_conceded: 'stat.expected_goals_conceded',
};

/** Localized label of an FPL stat identifier; an unknown one reads as words ("tackles_won" -> "Tackles won"). */
export function statLabel(id: string, t: TFn): string {
  const key = STAT_KEYS[id];
  if (key) return t(key);
  const words = id.replace(/[_-]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : id;
}

export type PickRole = 'counted' | 'captain' | 'bench' | 'sub_in' | 'sub_out';

/** How a pick counted for the manager: role, multiplier and the points that went into the team total. */
export interface PickNote {
  role: PickRole;
  mult: number;
  counted: number;
}

/** Mirrors the squad sheet model: XI rows count pts x mult, an auto-sub in counts pts, bench and auto-sub out count 0. */
export function pickNote(r: Pick<SquadRow, 'pts' | 'mult' | 'points' | 'autosub'>, onBench: boolean): PickNote {
  if (r.autosub === 'out') return { role: 'sub_out', mult: 0, counted: 0 };
  if (r.autosub === 'in') return { role: 'sub_in', mult: 1, counted: r.pts };
  if (onBench) return { role: 'bench', mult: 0, counted: 0 };
  if (r.mult > 1) return { role: 'captain', mult: r.mult, counted: r.points };
  return { role: 'counted', mult: r.mult, counted: r.points };
}
