/**
 * Pure data for the chart tab (coffee calendar, table position, gap to leader, takeaways).
 * No DOM, no React. Built on the ranking rules in league.ts.
 */
import type { StringKey, TFn } from '../i18n/I18nProvider';
import { compareGw, completedGw, getRecord, isLiveGw, rankGameweek, type LeagueData, type Manager, type Zone } from './league';

export type ChartView = 'calendar' | 'position' | 'gap';
export const CHART_VIEWS: readonly ChartView[] = ['calendar', 'position', 'gap'];

/** One value per GW: values[i] belongs to GW i + 1 (GW 1..max_gw). */
export interface TeamSeries {
  id: number;
  values: number[];
}

/**
 * Season total after each GW. A missing record keeps the previous total (0 before the first
 * record), so a gap in history does not drop a team to the bottom of the table.
 */
function totalsByGw(m: Manager, maxGw: number): number[] {
  const out: number[] = [];
  let last = 0;
  for (let gw = 1; gw <= maxGw; gw++) {
    const r = m.history[String(gw)];
    if (r && typeof r.total === 'number') last = r.total;
    out.push(last);
  }
  return out;
}

/**
 * League position (1 = top) by season total after each GW, GW 1..max_gw (the live GW included).
 * Order: total desc, then that GW's order (compareGw, the weekly rule in rankGameweek). Result is in data.managers order.
 */
export function tablePositions(data: LeagueData): TeamSeries[] {
  const totals = data.managers.map((m) => totalsByGw(m, data.max_gw));
  const out = data.managers.map((m) => ({ id: m.id, values: [] as number[] }));
  for (let g = 0; g < data.max_gw; g++) {
    const order = data.managers
      .map((m, idx) => {
        const r = getRecord(m, g + 1);
        return { idx, id: m.id, total: totals[idx]![g]!, net: r.net, raw: r.raw, tb: r.tb };
      })
      .sort((a, b) => b.total - a.total || compareGw(a, b));
    order.forEach((row, pos) => out[row.idx]!.values.push(pos + 1));
  }
  return out;
}

/** Season total minus the leader's total after each GW (leader = 0, everyone else < 0). */
export function gapToLeader(data: LeagueData): TeamSeries[] {
  const totals = data.managers.map((m) => totalsByGw(m, data.max_gw));
  return data.managers.map((m, idx) => ({
    id: m.id,
    values: totals[idx]!.map((t, g) => t - Math.max(...totals.map((s) => s[g]!))),
  }));
}

export interface CalendarCell {
  id: number;
  net: number;
  raw: number;
  hit: number;
  zone: Zone;
  /** Weekly rank from rankGameweek. */
  rank: number;
}

export interface CalendarRow {
  gw: number;
  /** After last_notified_gw: provisional. */
  live: boolean;
  /** In data.managers order. */
  cells: CalendarCell[];
}

export interface CalendarTally {
  id: number;
  free: number;
  even: number;
  paid: number;
}

export interface CoffeeCalendar {
  /** Newest GW first. */
  rows: CalendarRow[];
  /** F/E/P counts over completed GWs only (same rule as seasonSummary), data.managers order. */
  tally: CalendarTally[];
}

/** Per GW and manager: net, raw, hit and the zone from the weekly ranking in league.ts. */
export function coffeeCalendar(data: LeagueData): CoffeeCalendar {
  const done = completedGw(data);
  const tally = new Map<number, CalendarTally>(data.managers.map((m) => [m.id, { id: m.id, free: 0, even: 0, paid: 0 }]));
  const rows: CalendarRow[] = [];
  for (let gw = data.max_gw; gw >= 1; gw--) {
    const ranked = new Map(rankGameweek(data.managers, gw).map((r) => [r.id, r]));
    const cells = data.managers.map((m) => {
      const r = ranked.get(m.id)!;
      if (gw <= done) {
        const t = tally.get(m.id)!;
        if (r.zone === 'win') t.free += 1;
        else if (r.zone === 'lose') t.paid += 1;
        else t.even += 1;
      }
      return { id: m.id, net: r.net, raw: r.raw, hit: r.hit, zone: r.zone, rank: r.rank };
    });
    rows.push({ gw, live: isLiveGw(data, gw), cells });
  }
  return { rows, tally: data.managers.map((m) => tally.get(m.id)!) };
}

export type TakeawayKind = 'gap' | 'streak' | 'move';
export interface Takeaway {
  kind: TakeawayKind;
  text: string;
}

/** Shortest streak worth a sentence. */
export const STREAK_MIN = 3;
/** Longest team name in a takeaway sentence (keeps it to two lines on a phone). */
export const TAKEAWAY_NAME = 12;
/** Longest takeaway sentence, in UTF-16 units (a Thai mark counts too, so this is conservative). */
export const TAKEAWAY_MAX = 60;
/** English sentences are longer (spaces between words, no combining marks). */
export const TAKEAWAY_MAX_EN = 80;
/** Window for the position-change sentence. */
export const MOVE_WINDOW = 5;

/**
 * Short sentences (in the language of `t`) about `myId` (or, with no team chosen, about the current leader):
 * - gap: lead or deficit vs `compareId`, else vs the leader (or runner-up when leading);
 * - streak: current free or pay streak of STREAK_MIN+ completed GWs (live GW excluded);
 * - move: table position now vs MOVE_WINDOW GWs earlier.
 * gap and move use the latest GW (the live one included, marked in the text).
 * Returns [] when there is no data.
 */
export function takeaways(
  data: LeagueData,
  myId: number | null,
  compareId: number | null,
  t: TFn,
  maxLen: number = TAKEAWAY_MAX,
): Takeaway[] {
  // Team names are cut to TAKEAWAY_NAME characters; if a sentence is still too long (two names plus
  // the live note), cut harder until every sentence fits.
  let out: Takeaway[] = [];
  for (const cap of [TAKEAWAY_NAME, 8, 5]) {
    out = buildTakeaways(data, myId, compareId, cap, t);
    if (out.every((x) => x.text.length <= maxLen)) break;
  }
  return out;
}

function buildTakeaways(data: LeagueData, myId: number | null, compareId: number | null, cap: number, t: TFn): Takeaway[] {
  const ms = data.managers;
  const latest = data.max_gw;
  if (ms.length === 0 || latest < 1) return [];
  const name = (id: number) => shortName(ms.find((m) => m.id === id)?.team_name ?? '', cap);
  const pos = tablePositions(data);
  const posOf = (id: number, gw: number) => pos.find((s) => s.id === id)?.values[gw - 1] ?? 0;
  const total = (id: number) => {
    const m = ms.find((x) => x.id === id);
    return m ? totalsByGw(m, latest)[latest - 1]! : 0;
  };
  const byPos = [...ms].sort((a, b) => posOf(a.id, latest) - posOf(b.id, latest));
  const leader = byPos[0]!;
  const me = myId !== null && ms.some((m) => m.id === myId) ? myId : null;
  const subject = me ?? leader.id;
  // Each sentence has a "you" and a "team" form (verb agreement, spacing), picked by the suffix.
  const who = me !== null ? 'you' : 'team';
  const subjectName = name(subject);
  const key = (kind: string) => `takeaway.${kind}.${who}` as StringKey;
  const liveNote = isLiveGw(data, latest) ? ` (${t('common.gw_unfinished', { gw: latest })})` : '';
  const out: Takeaway[] = [];

  // Gap
  const other =
    compareId !== null && compareId !== subject && ms.some((m) => m.id === compareId)
      ? { id: compareId, label: name(compareId), vsLeader: false }
      : subject === leader.id
        ? byPos[1] && { id: byPos[1].id, label: name(byPos[1].id), vsLeader: false }
        : { id: leader.id, label: name(leader.id), vsLeader: true };
  if (other) {
    const d = total(subject) - total(other.id);
    const say = (kind: string, n: number) =>
      t(key(kind), { name: subjectName, other: other.label, d: n });
    let text: string;
    if (d === 0) text = say('gap_tie', 0);
    else if (d > 0) text = subject === leader.id && other.id === byPos[1]?.id ? say('gap_lead_second', d) : say('gap_lead', d);
    else text = other.vsLeader ? say('gap_behind_leader', -d) : say('gap_behind', -d);
    out.push({ kind: 'gap', text: text + liveNote });
  }

  // Streak (completed GWs only)
  const done = completedGw(data);
  let streakZone: Zone | null = null;
  let streak = 0;
  for (let gw = done; gw >= 1; gw--) {
    const z = rankGameweek(ms, gw).find((r) => r.id === subject)?.zone;
    if (!z || z === 'even' || (streakZone !== null && z !== streakZone)) break;
    streakZone = z;
    streak += 1;
  }
  if (streak >= STREAK_MIN && streakZone) {
    out.push({
      kind: 'streak',
      text: t(key(streakZone === 'win' ? 'streak_free' : 'streak_pay'), {
        name: subjectName,
        n: streak,
      }),
    });
  }

  // Move over the last MOVE_WINDOW GWs
  if (latest > 1) {
    const from = Math.max(1, latest - MOVE_WINDOW);
    const span = latest - from;
    const a = posOf(subject, from);
    const b = posOf(subject, latest);
    const kind = b < a ? 'move_up' : b > a ? 'move_down' : 'move_same';
    const text = t(key(kind), { name: subjectName, from: a, to: b, span });
    out.push({ kind: 'move', text: text + liveNote });
  }
  return out;
}

/** Pick the sentence for a view: its preferred kind first, then any other. */
export function takeawayFor(list: readonly Takeaway[], view: ChartView): Takeaway | null {
  const pref: Record<ChartView, TakeawayKind[]> = {
    calendar: ['streak', 'gap', 'move'],
    position: ['move', 'gap', 'streak'],
    gap: ['gap', 'move', 'streak'],
  };
  for (const k of pref[view]) {
    const t = list.find((x) => x.kind === k);
    if (t) return t;
  }
  return null;
}

/**
 * Spread label centers so neighbours are at least `gap` apart, staying inside [lo, hi] when
 * there is room. Keeps the input order of values (result[i] belongs to targets[i]).
 */
export function deOverlap(targets: readonly number[], gap: number, lo: number, hi: number): number[] {
  const order = targets.map((t, i) => ({ t, i })).sort((a, b) => a.t - b.t || a.i - b.i);
  const ys = order.map((o) => o.t);
  for (let k = 0; k < ys.length; k++) ys[k] = Math.max(ys[k]!, lo, k > 0 ? ys[k - 1]! + gap : -Infinity);
  for (let k = ys.length - 1; k >= 0; k--) ys[k] = Math.min(ys[k]!, hi, k < ys.length - 1 ? ys[k + 1]! - gap : Infinity);
  const out = new Array<number>(targets.length);
  order.forEach((o, k) => (out[o.i] = ys[k]!));
  return out;
}

/**
 * End-label centers for a chart `height` tall: at least `pitch` apart and fully inside the chart
 * (a label is `pitch` tall, so centers stay within [pitch / 2, height - pitch / 2]).
 */
export function spreadLabels(ys: readonly number[], pitch: number, height: number): number[] {
  return deOverlap(ys, pitch, pitch / 2, height - pitch / 2);
}

/** Gridline step and lower bound for the gap axis (values <= 0), about 4 gridlines. */
export function gapAxis(minValue: number): { step: number; lo: number } {
  const span = Math.max(1, -Math.min(0, minValue));
  const step = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((s) => span / s <= 4) ?? 1000;
  return { step, lo: -Math.ceil(span / step) * step };
}

/** X-axis ticks: GW1, then every 5th GW, up to maxGw. */
export function gwTicks(maxGw: number): number[] {
  const out = maxGw >= 1 ? [1] : [];
  for (let g = 5; g <= maxGw; g += 5) out.push(g);
  return out;
}

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('th', { granularity: 'grapheme' }) : null;

/** At most `max` characters (grapheme clusters, so Thai marks stay attached), with an ellipsis. */
export function shortName(name: string, max = 6): string {
  const chars = segmenter ? Array.from(segmenter.segment(name.trim()), (s) => s.segment) : Array.from(name.trim());
  return chars.length <= max ? chars.join('') : `${chars.slice(0, max - 1).join('')}…`;
}
