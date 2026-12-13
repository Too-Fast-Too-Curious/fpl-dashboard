/**
 * Pure, framework-agnostic league logic. Mirrors the business rules in the
 * bot's rules (fpl/stats.py: ranking, zones, season summary). No DOM, no React.
 */

export interface GwRecord {
  raw: number;
  hit: number;
  net: number;
  total: number;
  /** Tie-break triple [captain pts, vice-captain pts, goals]; absent in old history (counts as zeros). */
  tb?: readonly [number, number, number];
  /** Captain element id and base GW points (no multiplier); written only when known. */
  captain?: { el: number; points: number };
}

export interface Manager {
  id: number;
  team_name: string;
  player_name: string;
  history: Record<string, GwRecord>;
}

export interface LeagueData {
  league_name: string;
  max_gw: number;
  last_notified_gw: number;
  last_live_gw?: number;
  last_live_finished_count?: number;
  managers: Manager[];
}

export type Zone = 'win' | 'even' | 'lose';

export interface RankedRow extends GwRecord {
  id: number;
  team_name: string;
  player_name: string;
  rank: number;
  zone: Zone;
}

export interface SeasonRow {
  id: number;
  team_name: string;
  player_name: string;
  free: number;
  even: number;
  paid: number;
  balance: number;
  rank: number;
}

export const EMPTY_RECORD: Readonly<GwRecord> = Object.freeze({ raw: 0, hit: 0, net: 0, total: 0 });

/** Number of places at the top (free coffee) and bottom (pays). */
export const ZONE_SIZE = 3;

/** Record for a GW, or zeros when the manager has no record (zeros, like the bot). */
export function getRecord(manager: Manager, gw: number): GwRecord {
  return manager.history[String(gw)] ?? EMPTY_RECORD;
}

/** Rank 1-3 win, rank > N-3 lose, else even. */
export function zoneForRank(rank: number, totalPlayers: number): Zone {
  if (rank <= ZONE_SIZE) return 'win';
  if (rank > totalPlayers - ZONE_SIZE) return 'lose';
  return 'even';
}

type GwSortKey = Pick<GwRecord, 'net' | 'raw' | 'tb'> & { id: number };

/**
 * Single source of the GW order, same as the bot (fpl/stats.py, tests/rank_cases.py):
 * net desc, captain pts desc, vice pts desc, goals desc, raw desc (smaller hit), manager id asc.
 * Missing `tb` counts as [0, 0, 0]. Negative when `a` ranks ahead of `b`.
 */
export function compareGw(a: GwSortKey, b: GwSortKey): number {
  const [ac, av, ag] = a.tb ?? [0, 0, 0];
  const [bc, bv, bg] = b.tb ?? [0, 0, 0];
  return b.net - a.net || bc - ac || bv - av || bg - ag || b.raw - a.raw || a.id - b.id;
}

/** Weekly ranking in compareGw order. */
export function rankGameweek(managers: readonly Manager[], gw: number): RankedRow[] {
  const total = managers.length;
  return managers
    .map((m) => ({ id: m.id, team_name: m.team_name, player_name: m.player_name, ...getRecord(m, gw) }))
    .sort(compareGw)
    .map((row, idx) => ({ ...row, rank: idx + 1, zone: zoneForRank(idx + 1, total) }));
}

/**
 * Top of the week: the rank-1 row plus any row still fully tied with it (same net, tb and raw, the
 * value keys compareGw sorts by; only the manager id differs). Empty input gives an empty list.
 */
export function topOfWeek(rows: readonly RankedRow[]): RankedRow[] {
  const first = rows[0];
  if (!first) return [];
  const key = (r: RankedRow) => [r.net, ...(r.tb ?? [0, 0, 0]), r.raw].join(',');
  return rows.filter((r) => key(r) === key(first));
}

/** Last GW counted in the season summary. */
export function completedGw(data: Pick<LeagueData, 'last_notified_gw' | 'max_gw'>): number {
  return data.last_notified_gw && data.last_notified_gw > 0
    ? Math.min(data.last_notified_gw, data.max_gw)
    : data.max_gw;
}

/** A GW is live / provisional when it is after the last notified GW. */
export function isLiveGw(data: Pick<LeagueData, 'last_notified_gw'>, gw: number): boolean {
  return gw > (data.last_notified_gw ?? 0);
}

/** Season coffee summary over GW 1..completedGw, sorted balance desc, free desc, paid asc. */
export function seasonSummary(data: LeagueData): SeasonRow[] {
  const upTo = completedGw(data);
  const stats = new Map<number, Omit<SeasonRow, 'balance' | 'rank'>>();
  for (const m of data.managers) {
    stats.set(m.id, { id: m.id, team_name: m.team_name, player_name: m.player_name, free: 0, even: 0, paid: 0 });
  }
  for (let gw = 1; gw <= upTo; gw++) {
    for (const row of rankGameweek(data.managers, gw)) {
      const s = stats.get(row.id);
      if (!s) continue;
      if (row.zone === 'win') s.free += 1;
      else if (row.zone === 'lose') s.paid += 1;
      else s.even += 1;
    }
  }
  return [...stats.values()]
    .map((s) => ({ ...s, balance: s.free - s.paid }))
    .sort((a, b) => b.balance - a.balance || b.free - a.free || a.paid - b.paid)
    .map((s, idx) => ({ ...s, rank: idx + 1 }));
}

/** One entry of the form guide: a completed GW and the zone the manager finished in. */
export interface FormEntry {
  gw: number;
  zone: Zone;
}

/** Letters used in the form guide: F = free (win), E = even, P = paid (lose). */
export const FORM_LETTER: Readonly<Record<Zone, 'F' | 'E' | 'P'>> = Object.freeze({ win: 'F', even: 'E', lose: 'P' });

/**
 * Form guide: each manager's zone in the last `count` completed GWs (live GW excluded),
 * oldest first, so the last entry is the latest GW. Fewer entries when fewer GWs are done.
 */
export function formGuide(data: LeagueData, count = 5): Map<number, FormEntry[]> {
  const upTo = completedGw(data);
  const from = Math.max(1, upTo - Math.max(0, Math.trunc(count)) + 1);
  const out = new Map<number, FormEntry[]>(data.managers.map((m) => [m.id, []]));
  for (let gw = from; gw <= upTo; gw++) {
    for (const row of rankGameweek(data.managers, gw)) out.get(row.id)?.push({ gw, zone: row.zone });
  }
  return out;
}

/** Chart series: value per GW 1..max_gw, null where the manager has no record . */
export function chartSeries(manager: Manager, maxGw: number, mode: 'net' | 'total'): (number | null)[] {
  return Array.from({ length: maxGw }, (_, i) => manager.history[String(i + 1)]?.[mode] ?? null);
}

/** Clamp an untrusted GW value (e.g. from the URL) into 1..max_gw, falling back to max_gw. */
export function clampGw(value: unknown, maxGw: number): number {
  const n = typeof value === 'string' ? Number.parseInt(value, 10) : typeof value === 'number' ? value : NaN;
  if (!Number.isFinite(n)) return maxGw;
  return Math.min(Math.max(Math.trunc(n), 1), Math.max(maxGw, 1));
}

/** Minimal runtime shape check so a broken league.json shows the error state instead of crashing. */
export function parseLeagueData(json: unknown): LeagueData {
  if (!json || typeof json !== 'object') throw new Error('data/league.json is not an object');
  const d = json as Partial<LeagueData>;
  if (!Array.isArray(d.managers) || typeof d.max_gw !== 'number') {
    throw new Error('data/league.json is missing managers or max_gw');
  }
  return {
    league_name: typeof d.league_name === 'string' ? d.league_name : 'FPL League',
    max_gw: d.max_gw,
    last_notified_gw: typeof d.last_notified_gw === 'number' ? d.last_notified_gw : 0,
    last_live_gw: d.last_live_gw,
    last_live_finished_count: d.last_live_finished_count,
    managers: d.managers.map((m) => ({
      id: Number(m.id),
      team_name: String(m.team_name ?? ''),
      player_name: String(m.player_name ?? ''),
      history: m.history && typeof m.history === 'object' ? m.history : {},
    })),
  };
}
