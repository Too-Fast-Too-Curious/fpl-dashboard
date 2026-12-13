/**
 * Season fun facts, computed from league.json only. Pure, no DOM, no React.
 *
 * Only completed GWs (1..completedGw) count; a live GW is ignored. Score, hit, captain and
 * consistency facts use only GWs where the manager has a record; zones come from rankGameweek,
 * exactly as in the season table. Ties are deterministic: earliest GW, then lower manager id.
 * A fact with no data is left out, so an empty league gives an empty list.
 */
import { completedGw, rankGameweek, ZONE_SIZE, type GwRecord, type LeagueData, type Manager, type Zone } from './league';

export interface FactWho {
  id: number;
  team_name: string;
  player_name: string;
}

export type FunFact =
  | { kind: 'top_score' | 'low_score' | 'captain_haul'; who: FactWho; value: number; gw: number }
  | { kind: 'hits'; who: FactWho; value: number }
  | { kind: 'win_streak' | 'pay_streak'; who: FactWho; value: number; from: number; to: number }
  | { kind: 'consistent'; who: FactWho; value: number; mean: number; gws: number }
  | { kind: 'closest_call'; above: FactWho; below: FactWho; value: number; gw: number };

export type FunFactKind = FunFact['kind'];

/** Shortest run that counts as a streak; matches the bot (`fpl/stats.py` STREAK_MIN). */
export const STREAK_MIN = 3;
/** Fewest recorded GWs before a manager can be the most consistent. */
export const CONSISTENT_MIN_GWS = 3;

const EPS = 1e-9;

function who(m: Pick<Manager, 'id' | 'team_name' | 'player_name'>): FactWho {
  return { id: m.id, team_name: m.team_name, player_name: m.player_name };
}

interface Entry {
  m: Manager;
  gw: number;
  rec: GwRecord;
}

/** Every recorded (manager, GW) in 1..upTo, ordered by GW then manager id (the tie order). */
function entries(managers: readonly Manager[], upTo: number): Entry[] {
  const byId = [...managers].sort((a, b) => a.id - b.id);
  const out: Entry[] = [];
  for (let gw = 1; gw <= upTo; gw++) {
    for (const m of byId) {
      const rec = m.history[String(gw)];
      if (rec) out.push({ m, gw, rec });
    }
  }
  return out;
}

/** First entry with the best value (strictly better replaces), so ties keep the earliest. */
function pick<T>(items: readonly T[], value: (x: T) => number | null, better: (a: number, b: number) => boolean) {
  let best: { item: T; value: number } | null = null;
  for (const item of items) {
    const v = value(item);
    if (v === null || !Number.isFinite(v)) continue;
    if (best === null || better(v, best.value)) best = { item, value: v };
  }
  return best;
}

const higher = (a: number, b: number) => a > b + EPS;
const lower = (a: number, b: number) => a < b - EPS;

function longestRun(zonesById: Map<number, Zone[]>, managers: readonly Manager[], zone: Zone) {
  let best: { m: Manager; len: number; from: number } | null = null;
  for (const m of [...managers].sort((a, b) => a.id - b.id)) {
    const zs = zonesById.get(m.id) ?? [];
    let run = 0;
    for (let i = 0; i < zs.length; i++) {
      run = zs[i] === zone ? run + 1 : 0;
      const from = i - run + 2; // GW numbers are 1-based
      // Longer wins; on equal length the earlier start wins, then the lower id (iteration order).
      if (run > 0 && (best === null || run > best.len || (run === best.len && from < best.from))) {
        best = { m, len: run, from };
      }
    }
  }
  return best && best.len >= STREAK_MIN ? best : null;
}

export function funFacts(data: LeagueData): FunFact[] {
  // completedGw falls back to max_gw before any final; here nothing counts until one is notified.
  const upTo = data.last_notified_gw > 0 ? Math.min(completedGw(data), data.max_gw) : 0;
  if (data.managers.length === 0 || upTo < 1) return [];
  const all = entries(data.managers, upTo);
  const facts: FunFact[] = [];

  const top = pick(all, (e) => e.rec.net, higher);
  if (top) facts.push({ kind: 'top_score', who: who(top.item.m), value: top.value, gw: top.item.gw });
  const low = pick(all, (e) => e.rec.net, lower);
  if (low) facts.push({ kind: 'low_score', who: who(low.item.m), value: low.value, gw: low.item.gw });

  const byId = [...data.managers].sort((a, b) => a.id - b.id);
  const hits = pick(
    byId.map((m) => ({ m, hit: all.filter((e) => e.m.id === m.id).reduce((s, e) => s + (e.rec.hit || 0), 0) })),
    (x) => (x.hit > 0 ? x.hit : null),
    higher,
  );
  if (hits) facts.push({ kind: 'hits', who: who(hits.item.m), value: hits.value });

  const zonesById = new Map<number, Zone[]>(data.managers.map((m) => [m.id, []]));
  const ranked = Array.from({ length: upTo }, (_, i) => rankGameweek(data.managers, i + 1));
  for (const rows of ranked) for (const r of rows) zonesById.get(r.id)?.push(r.zone);
  for (const [kind, zone] of [
    ['win_streak', 'win'],
    ['pay_streak', 'lose'],
  ] as const) {
    const run = longestRun(zonesById, data.managers, zone);
    if (run) facts.push({ kind, who: who(run.m), value: run.len, from: run.from, to: run.from + run.len - 1 });
  }

  const cap = pick(all, (e) => (typeof e.rec.captain?.points === 'number' ? e.rec.captain.points : null), higher);
  if (cap) facts.push({ kind: 'captain_haul', who: who(cap.item.m), value: cap.value, gw: cap.item.gw });

  const spreads = byId.flatMap((m) => {
    const nets = all.filter((e) => e.m.id === m.id).map((e) => e.rec.net);
    if (nets.length < CONSISTENT_MIN_GWS) return [];
    const mean = nets.reduce((s, n) => s + n, 0) / nets.length;
    const sd = Math.sqrt(nets.reduce((s, n) => s + (n - mean) ** 2, 0) / nets.length);
    return [{ m, mean, sd, gws: nets.length }];
  });
  const steady = pick(spreads, (x) => x.sd, lower);
  if (steady) {
    const { m, mean, gws } = steady.item;
    facts.push({ kind: 'consistent', who: who(m), value: steady.value, mean, gws });
  }

  // The free-coffee line sits between rank ZONE_SIZE and the next rank, which must not be a win too.
  const close = pick(
    ranked.flatMap((rows, i) => {
      const a = rows[ZONE_SIZE - 1];
      const b = rows[ZONE_SIZE];
      return a && b && a.zone === 'win' && b.zone !== 'win' ? [{ gw: i + 1, a, b }] : [];
    }),
    (x) => x.a.net - x.b.net,
    lower,
  );
  if (close) {
    const { gw, a, b } = close.item;
    facts.push({ kind: 'closest_call', above: who(a), below: who(b), value: close.value, gw });
  }

  return facts;
}
