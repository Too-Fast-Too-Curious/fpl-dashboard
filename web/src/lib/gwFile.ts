import { useEffect, useState } from 'react';
import { dataUrl } from './paths';

/** Types mirror fpl/export.py `gw_file` (schema_version 1). Squads are keyed by string manager id. */

export type FixtureStatus = 'pre' | 'live' | 'ft_provisional' | 'ft';
export type Chip = 'bboost' | '3xc' | 'freehit' | 'wildcard' | 'manager';

export interface GwTeam {
  short: string;
  name: string;
  /** FPL teams[].code, used for the badge image. */
  code: number;
}

export interface GwFixture {
  id: number;
  /** ISO UTC kickoff; null when the fixture has no date (postponed). */
  ko: string | null;
  home: number;
  away: number;
  home_score: number | null;
  away_score: number | null;
  status: FixtureStatus;
  minutes: number;
  /** [element, count] pairs. */
  goals: [number, number][];
  assists: [number, number][];
  /** [element, bonus points] pairs. */
  bonus: [number, number][];
}

/** One stat line of the points breakdown: [FPL identifier, value, points]. */
export type GwExpLine = [string, number, number];

/** Points breakdown of one fixture (FPL live `explain`). `provisional_bonus` lines are included in `pts`. */
export interface GwExp {
  fx: number;
  s: GwExpLine[];
}

export interface GwPlayer {
  el: number;
  /** FPL web_name. */
  name: string;
  team: number;
  /** 1 GK, 2 DEF, 3 MID, 4 FWD. */
  pos: number;
  /** FPL elements[].code, used for the photo image. */
  code: number;
  pts: number;
  min: number;
  owners: number[];
  /** Mirrors the API is_captain flag, not the multiplier. */
  captains: number[];
  /** Managers with this player on the bench; empty for Bench Boost squads. */
  bench: number[];
  /** Points breakdown per fixture; absent in files written before it was added. */
  exp?: GwExp[];
  /** Non-zero whole-GW extra stats (bps, saves, expected goals, ...); absent in older files. */
  st?: Record<string, number>;
}

export interface GwPick {
  el: number;
  /** Squad slot 1 to 15. */
  pos: number;
  /** FPL's multiplier when the file was written (TC gives 3); `squadView` moves a stale armband. */
  mult: number;
  c: boolean;
  vc: boolean;
}

export interface GwSquad {
  picks: GwPick[];
  chip: Chip | null;
  /** Positive cost; the UI shows it as -4. */
  hit: number;
  transfers: { in: number[]; out: number[] };
  autosubs: { out: number; in: number }[];
}

export interface GwStanding {
  id: number;
  raw: number;
  hit: number;
  net: number;
  captain_points: number;
}

export interface GwLive {
  finished_fixtures: number;
  total_fixtures: number;
  /** `not final`. */
  provisional: boolean;
  standings: GwStanding[];
}

export interface GwFile {
  schema_version: 1;
  gw: number;
  updated_at: string;
  final: boolean;
  teams: Record<string, GwTeam>;
  fixtures: GwFixture[];
  players: GwPlayer[];
  squads: Record<string, GwSquad>;
  live: GwLive;
}

export type GwFileState = 'loading' | 'ready' | 'missing' | 'error';
export interface GwFileResult {
  state: GwFileState;
  file?: GwFile;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Shallow shape check: version 1 and the top-level containers the views rely on. */
export function parseGwFile(json: unknown): GwFile | null {
  if (!isObj(json) || json.schema_version !== 1) return null;
  if (typeof json.gw !== 'number' || typeof json.updated_at !== 'string') return null;
  if (!isObj(json.teams) || !isObj(json.squads) || !isObj(json.live)) return null;
  if (!Array.isArray(json.fixtures) || !Array.isArray(json.players)) return null;
  if (!Array.isArray(json.live.standings)) return null;
  return json as unknown as GwFile;
}

/** Never throws: 404 is 'missing'; other HTTP failures, network errors and malformed JSON are 'error'. */
export async function loadGwFile(
  gw: number,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
  dir = 'data/gw',
): Promise<GwFileResult> {
  try {
    const res = await fetchImpl(dataUrl(`${dir}/${gw}.json`), { signal, cache: 'no-cache' });
    if (res.status === 404) return { state: 'missing' };
    if (!res.ok) return { state: 'error' };
    // vite dev/preview serve index.html with 200 for a missing file
    const type = res.headers?.get('content-type') ?? 'application/json';
    if (!/json/i.test(type)) return { state: 'missing' };
    const file = parseGwFile(await res.json());
    return file ? { state: 'ready', file } : { state: 'error' };
  } catch {
    return { state: 'error' };
  }
}

/** `attempt` is only a retry token: bump it to refetch the same GW. */
export function useGwFile(gw: number, attempt = 0): GwFileResult {
  const [done, setDone] = useState<{ gw: number; attempt: number; result: GwFileResult } | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    loadGwFile(gw, ctrl.signal).then((result) => {
      if (!ctrl.signal.aborted) setDone({ gw, attempt, result });
    });
    return () => ctrl.abort();
  }, [gw, attempt]);
  return done && done.gw === gw && done.attempt === attempt ? done.result : { state: 'loading' };
}
