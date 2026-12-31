import { useEffect, useState } from 'react';
import { dataUrl } from './paths';

/** The year whose recap the profile offers. The file is written once by fpl/recap.py and never changes. */
export const RECAP_YEAR = 2026;

export interface RecapPlayer {
  name: string;
  /** Club short name; its colours are in `Recap.clubs`. */
  club: string;
  pts: number;
}

export const TITLE_IDS = [
  'free', 'sponsor', 'armband', 'captain', 'bench', 'hits', 'record', 'cold', 'blanks', 'cards', 'bot', 'trader', 'sold',
  'thrifty', 'flop', 'almost', 'cheater', 'loyal', 'addict', 'boss', 'bridesmaid', 'tiebreak', 'rollercoaster', 'calm',
  'undecided', 'floating', 'prey', 'regular',
] as const;
export type TitleId = (typeof TITLE_IDS)[number];

export interface RecapManager {
  id: number;
  team_name: string;
  player_name: string;
  points: number;
  place: number;
  weeks: { gw: number; net: number; rank: number; zone: 'free' | 'even' | 'pay' }[];
  free: number;
  even: number;
  paid: number;
  firsts: number;
  streak: { weeks: number; from: number; to: number };
  average: number;
  best_points: number;
  best_gw: number;
  worst_points: number;
  worst_gw: number;
  hits: number;
  transfers: number;
  top: (RecapPlayer & { weeks: number })[];
  /** Before the multiplier, as on the profile. */
  captain_points: number;
  captain_place: number;
  captains: { name: string; club: string; weeks: number }[];
  captains_more: number;
  captains_used: number;
  paid_streak: number;
  swing: number;
  /** Managers whose favourite victim this is. */
  preyed_on: number;
  captain_best: { pts: number; gws: number[] };
  /** Points the best starter had over the captain, added up. */
  missed: number;
  missed_most: boolean;
  bench_points: number;
  bench_worst: { gw: number; pts: number; players: RecapPlayer[] };
  sold: { gw: number; loss: number; out: RecapPlayer[]; in: RecapPlayer[] } | null;
  blanks: number;
  flop: { name: string; weeks: number };
  /** The club they field most. */
  fan: { club: string; picks: number };
  /** The club they support, and how often they fielded its players. */
  own_club: string | null;
  own_picks: number;
  secret: { name: string; pts: number } | null;
  cards: number;
  near: { pts: number; gw: number } | null;
  victim: { id: number; wins: number };
  rival: { id: number; wins: number };
  bot_wins: number;
  bot_draws: number;
  bot_losses: number;
  bot_diff: number;
  titles: TitleId[];
}

export interface Recap {
  year: number;
  first_gw: number;
  last_gw: number;
  /** Bot teams up to this GW were worked out later, on past data. */
  bot_simulated_to: number;
  max_net: number;
  /** Club short name -> [background, text]. */
  clubs: Record<string, [string, string]>;
  managers: Record<string, RecapManager>;
}

export function parseRecap(json: unknown): Recap | null {
  if (typeof json !== 'object' || json === null) return null;
  const doc = json as Recap & { schema_version?: unknown };
  return doc.schema_version === 1 && typeof doc.managers === 'object' && doc.managers !== null ? doc : null;
}

/** Null when the file is missing or broken: the profile then shows no recap button. Never throws. */
export async function loadRecap(signal?: AbortSignal, fetchImpl: typeof fetch = fetch): Promise<Recap | null> {
  try {
    const res = await fetchImpl(dataUrl(`data/recap/${RECAP_YEAR}.json`), { signal });
    return res.ok ? parseRecap(await res.json()) : null;
  } catch {
    return null; // also a page instead of JSON: the vite dev server answers 200 for a missing file
  }
}

export function useRecap(): Recap | null {
  const [recap, setRecap] = useState<Recap | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    void loadRecap(ctrl.signal).then((r) => {
      if (!ctrl.signal.aborted) setRecap(r);
    });
    return () => ctrl.abort();
  }, []);
  return recap;
}

/** The three numbers under a title: value, and label key without the `recap.s.` prefix. */
export function titleStats(id: TitleId, m: RecapManager, managers: number): [string | number, string][] {
  const most: [string, string] = ['#1', 'most'];
  const least: [string, string] = ['#1', 'least'];
  switch (id) {
    case 'free':
      return [[m.free, 'free'], most, [m.firsts, 'firsts']];
    case 'sponsor':
      return [[m.paid, 'paid'], most, [m.free, 'free']];
    case 'armband':
      return [[m.missed, 'missed'], most, [`${m.captain_place}/${managers}`, 'captain_place']];
    case 'captain':
      return [[m.captain_points, 'captain_points'], most, [m.captain_best.pts, 'captain_best']];
    case 'bench':
      return [[m.bench_points, 'bench'], most, [m.bench_worst.pts, 'in_gw']];
    case 'hits':
      return [[m.hits, 'hits'], most, [m.transfers, 'transfers']];
    case 'record':
      return [[m.best_points, 'high'], most, [m.worst_points, 'low']];
    case 'cold':
      return [[m.worst_points, 'low'], least, [m.best_points, 'high']];
    case 'blanks':
      return [[m.blanks, 'blanks'], most, [m.free, 'free']];
    case 'cards':
      return [[m.cards, 'cards'], most, [m.blanks, 'blanks']];
    case 'bot':
      return [[m.bot_wins, 'bot_wins'], least, [m.bot_losses, 'bot_losses']];
    case 'trader':
      return [[m.transfers, 'transfers'], most, [m.hits, 'hits']];
    case 'sold':
      return [[m.sold?.out[0]?.pts ?? 0, 'after_sale'], [`GW${m.sold?.gw ?? ''}`, 'when'], [-(m.sold?.loss ?? 0), 'loss']];
    case 'thrifty':
      return [[0, 'hits'], [m.transfers, 'transfers'], [m.free, 'free']];
    case 'flop':
      return [[m.flop.weeks, 'blanks'], [m.free, 'free'], [m.paid, 'paid']];
    case 'almost':
    case 'tiebreak':
      return [[m.near?.pts ?? 0, 'short'], [`GW${m.near?.gw ?? ''}`, 'when'], [m.paid, 'paid']];
    case 'cheater':
      return [[m.own_picks, 'own_picks'], [m.fan.picks, 'club_picks'], [m.free, 'free']];
    case 'loyal':
      return [[m.own_picks, 'own_picks'], [m.top.filter((p) => p.club === m.own_club).length, 'top5'], [m.free, 'free']];
    case 'addict':
      return [[m.captains[0]!.weeks, 'weeks_captain'], [m.captains_used, 'captains_used'], [m.captain_points, 'captain_points']];
    case 'boss':
      return [[`${managers - 1}/${managers - 1}`, 'beaten'], [m.firsts, 'firsts'], [m.free, 'free']];
    case 'bridesmaid':
      return [[0, 'firsts'], [m.free, 'free'], [m.best_points, 'high']];
    case 'rollercoaster':
      return [[m.swing, 'swing'], [m.best_points, 'high'], [m.worst_points, 'low']];
    case 'calm':
      return [[m.swing, 'swing'], least, [m.average, 'average']];
    case 'undecided':
      return [[m.captains_used, 'captains_used'], most, [m.captain_points, 'captain_points']];
    case 'floating':
      return [[m.even, 'even'], [m.free, 'free'], [m.paid, 'paid']];
    case 'prey':
      return [[m.preyed_on, 'preyed_on'], most, [m.paid, 'paid']];
    case 'regular':
      return [[m.paid_streak, 'paid_streak'], most, [m.paid, 'paid']];
  }
}

/** Another title than the shown one (the same when there is only one). */
export function drawTitle(count: number, current: number, random: () => number = Math.random): number {
  if (count < 2) return 0;
  return (current + 1 + Math.floor(random() * (count - 1))) % count;
}
