/**
 * Manager profiles: season totals, records and badges, computed from league.json only. Pure, no DOM, no React.
 *
 * Only completed GWs count, as in funFacts. Scores use the GWs a manager has a record for; ranks and zones come
 * from rankGameweek, exactly as in the season table.
 */
import { completedGw, rankGameweek, topOfWeek, type LeagueData, type Zone } from './league';
import { CONSISTENT_MIN_GWS, STREAK_MIN } from './funFacts';

export type BadgeKind = 'record' | 'fire' | 'champion' | 'captain' | 'steady' | 'addict' | 'sponsor' | 'cold';

export interface Badge {
  kind: BadgeKind;
  value: number;
  /** Set for single-GW records. */
  gw?: number;
}

export interface ProfileWeek {
  gw: number;
  net: number;
  rank: number;
  zone: Zone;
}

export interface Profile {
  id: number;
  team_name: string;
  player_name: string;
  points: number;
  /** Place by total points; equal totals share a place. */
  pointsRank: number;
  average: number;
  free: number;
  even: number;
  paid: number;
  /** GWs finished first, ties included. */
  firsts: number;
  best: { value: number; gw: number } | null;
  worst: { value: number; gw: number } | null;
  /** Longest run of free-coffee GWs. */
  streak: { value: number; from: number; to: number } | null;
  hits: number;
  /** Sum of the captain's GW points before the multiplier. */
  captainPoints: number;
  weeks: ProfileWeek[];
  badges: Badge[];
}

export interface Profiles {
  /** Last GW counted; 0 when none is final yet. */
  upTo: number;
  /** Best GW score in the league: the shared chart scale, so profiles can be compared. */
  maxNet: number;
  /** Ordered by total points, then manager id. */
  list: Profile[];
}

/** Badges need a few GWs to mean anything, and one shared by many managers says nothing. */
export const BADGE_MIN_GWS = 3;
export const BADGE_MAX_HOLDERS = 3;

const EPS = 1e-9;

function longestFree(weeks: readonly ProfileWeek[]): Profile['streak'] {
  let best: Profile['streak'] = null;
  let run = 0;
  for (const w of weeks) {
    run = w.zone === 'win' ? run + 1 : 0;
    if (run > (best?.value ?? 0)) best = { value: run, from: w.gw - run + 1, to: w.gw };
  }
  return best;
}

export function buildProfiles(data: LeagueData): Profiles {
  const upTo = data.last_notified_gw > 0 ? Math.min(completedGw(data), data.max_gw) : 0;
  const weeksById = new Map<number, ProfileWeek[]>(data.managers.map((m) => [m.id, []]));
  const firsts = new Map<number, number>();
  for (let gw = 1; gw <= upTo; gw++) {
    const rows = rankGameweek(data.managers, gw);
    for (const r of rows) weeksById.get(r.id)?.push({ gw, net: r.net, rank: r.rank, zone: r.zone });
    for (const r of topOfWeek(rows)) firsts.set(r.id, (firsts.get(r.id) ?? 0) + 1);
  }

  const spread = new Map<number, number>();
  const list = data.managers.map((m): Profile => {
    const recs = Array.from({ length: upTo }, (_, i) => ({ gw: i + 1, rec: m.history[String(i + 1)] })).flatMap((x) =>
      x.rec ? [{ gw: x.gw, rec: x.rec }] : [],
    );
    const weeks = weeksById.get(m.id) ?? [];
    const average = recs.length ? recs.reduce((s, x) => s + x.rec.net, 0) / recs.length : 0;
    if (recs.length >= CONSISTENT_MIN_GWS) {
      spread.set(m.id, Math.sqrt(recs.reduce((s, x) => s + (x.rec.net - average) ** 2, 0) / recs.length));
    }
    let best: Profile['best'] = null;
    let worst: Profile['worst'] = null;
    for (const { gw, rec } of recs) {
      if (best === null || rec.net > best.value) best = { value: rec.net, gw };
      if (worst === null || rec.net < worst.value) worst = { value: rec.net, gw };
    }
    const count = (z: Zone) => weeks.filter((w) => w.zone === z).length;
    return {
      id: m.id,
      team_name: m.team_name,
      player_name: m.player_name,
      points: recs[recs.length - 1]?.rec.total ?? 0,
      pointsRank: 0,
      average,
      free: count('win'),
      even: count('even'),
      paid: count('lose'),
      firsts: firsts.get(m.id) ?? 0,
      best,
      worst,
      streak: longestFree(weeks),
      hits: recs.reduce((s, x) => s + (x.rec.hit || 0), 0),
      captainPoints: recs.reduce((s, x) => s + (x.rec.captain?.points ?? 0), 0),
      weeks,
      badges: [],
    };
  });
  list.sort((a, b) => b.points - a.points || a.id - b.id);
  for (const p of list) p.pointsRank = 1 + list.filter((q) => q.points > p.points).length;

  /** Give the badge to everyone with the best value (highest, or lowest when `low`). */
  const award = (kind: BadgeKind, value: (p: Profile) => { value: number; gw?: number } | null, low = false) => {
    const all = list.flatMap((p) => {
      const v = value(p);
      return v ? [{ p, v }] : [];
    });
    const top = low ? Math.min(...all.map((x) => x.v.value)) : Math.max(...all.map((x) => x.v.value));
    const holders = all.filter((x) => Math.abs(x.v.value - top) < EPS);
    if (holders.length > BADGE_MAX_HOLDERS) return;
    for (const { p, v } of holders) p.badges.push({ kind, ...v });
  };
  const positive = (n: number) => (n > 0 ? { value: n } : null);
  if (upTo >= BADGE_MIN_GWS) {
    award('record', (p) => p.best);
    award('fire', (p) => (p.streak && p.streak.value >= STREAK_MIN ? { value: p.streak.value } : null));
    award('champion', (p) => positive(p.firsts));
    award('captain', (p) => positive(p.captainPoints));
    award('steady', (p) => (spread.has(p.id) ? { value: spread.get(p.id)! } : null), true);
    award('addict', (p) => positive(p.hits));
    award('sponsor', (p) => positive(p.paid));
    award('cold', (p) => p.worst, true);
  }

  return { upTo, maxNet: Math.max(1, ...list.map((p) => p.best?.value ?? 0)), list };
}
