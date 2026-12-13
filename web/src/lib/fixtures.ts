import { formatDayLabel } from '../i18n/format';
import type { TFn } from '../i18n/I18nProvider';
import type { Locale } from '../i18n/translate';
import type { FixtureStatus, GwFile, GwFixture, GwPlayer } from './gwFile';

const TZ = 'Asia/Bangkok';

/** Key of the last block of a future GW: fixtures with no kickoff yet. */
export const UNSCHEDULED_KEY = 'tbd';

export interface OwnerChip {
  id: number;
  short: string;
  /** Captains at least one of their players in this fixture (filled chip). */
  captain: boolean;
  /** Every one of their players in this fixture is on the bench (outlined chip). */
  bench: boolean;
}

export interface FixturePlayerRow {
  el: number;
  name: string;
  pos: number;
  code: number;
  teamCode: number | null;
  /** Player's whole-GW total, not per fixture (repeats on both fixtures in a double GW). */
  gwPts: number;
  /** False until a fixture of the player's team in this GW has started: show "-", not 0. */
  played: boolean;
  goals: number;
  assists: number;
  bonus: number;
  owners: OwnerChip[];
}

export interface FixtureRow {
  id: number;
  status: FixtureStatus;
  /** Kickoff, ISO 8601 as in the file. */
  ko: string;
  /** "FT", "LIVE at HH:MM" (file update time) or the Bangkok kickoff time. */
  statusLabel: string;
  homeShort: string;
  awayShort: string;
  homeCode: number | null;
  awayCode: number | null;
  homeScore: number | null;
  awayScore: number | null;
  owners: OwnerChip[];
  players: FixturePlayerRow[];
  /** Built from the season calendar (future GW): no score, no owners, not expandable. */
  calendar?: true;
}

export interface FixtureDay {
  /** Bangkok date, YYYY-MM-DD, or UNSCHEDULED_KEY. */
  key: string;
  /** Weekday and date in the active locale (Bangkok time). */
  label: string;
  fixtures: FixtureRow[];
}

function parts(d: Date, opts: Intl.DateTimeFormatOptions): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat('en-GB', { timeZone: TZ, ...opts }).formatToParts(d)) out[p.type] = p.value;
  return out;
}

/** Bangkok calendar date of an instant, YYYY-MM-DD. */
export function bangkokDayKey(d: Date): string {
  const p = parts(d, { year: 'numeric', month: '2-digit', day: '2-digit' });
  return `${p.year}-${p.month}-${p.day}`;
}

/** Bangkok wall-clock time of an instant, HH:MM (24 h). */
export function bangkokTime(d: Date): string {
  const p = parts(d, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${p.hour}:${p.minute}`;
}

function statusLabel(fx: GwFixture, ko: Date, updatedAt: string, t: TFn): string {
  switch (fx.status) {
    case 'ft':
    case 'ft_provisional':
      return t('fx.status_ft');
    case 'live': {
      const u = new Date(updatedAt);
      return Number.isNaN(u.getTime()) ? t('fx.status_live') : t('fx.status_live_at', { time: bangkokTime(u) });
    }
    default:
      return bangkokTime(ko);
  }
}

/** Live or finished in the data. The same rule decides when statusView shows a score. */
export function fixtureStarted(status: FixtureStatus): boolean {
  return status !== 'pre';
}

/** Teams with at least one started fixture in the GW. A team with no fixture (blank GW) is never in it. */
export function teamsStarted(fixtures: readonly Pick<GwFixture, 'home' | 'away' | 'status'>[]): Set<number> {
  const out = new Set<number>();
  for (const fx of fixtures) {
    if (!fixtureStarted(fx.status)) continue;
    out.add(fx.home);
    out.add(fx.away);
  }
  return out;
}

const sumFor = (pairs: [number, number][], el: number) => pairs.reduce((n, [e, v]) => (e === el ? n + v : n), 0);

function chipsFor(players: GwPlayer[], owners: Map<number, { short: string }>): OwnerChip[] {
  const per = new Map<number, { total: number; bench: number; captain: boolean }>();
  for (const p of players) {
    for (const id of p.owners) {
      const e = per.get(id) ?? { total: 0, bench: 0, captain: false };
      e.total += 1;
      if (p.bench.includes(id)) e.bench += 1;
      if (p.captains.includes(id)) e.captain = true;
      per.set(id, e);
    }
  }
  const chips: OwnerChip[] = [];
  for (const [id, e] of per) {
    const o = owners.get(id);
    if (o) chips.push({ id, short: o.short, captain: e.captain, bench: e.bench === e.total });
  }
  const rank = (c: OwnerChip) => (c.captain ? 0 : c.bench ? 2 : 1);
  return chips.sort((a, b) => rank(a) - rank(b) || a.short.localeCompare(b.short) || a.id - b.id);
}

/** Fixture day blocks in Bangkok time. Fixtures without a kickoff (postponed) are left out. */
export function fixtureDays(file: GwFile, ownersById: Map<number, { short: string }>, t: TFn, locale: Locale): FixtureDay[] {
  const dated = file.fixtures
    .filter((fx): fx is GwFixture & { ko: string } => fx.ko !== null && !Number.isNaN(new Date(fx.ko).getTime()))
    .sort((a, b) => new Date(a.ko).getTime() - new Date(b.ko).getTime() || a.id - b.id);

  const started = teamsStarted(file.fixtures);
  const days = new Map<string, FixtureDay>();
  for (const fx of dated) {
    const ko = new Date(fx.ko);
    const key = bangkokDayKey(ko);
    const day = days.get(key) ?? { key, label: formatDayLabel(ko, locale), fixtures: [] };
    days.set(key, day);

    const inFixture = file.players.filter((p) => (p.team === fx.home || p.team === fx.away) && p.owners.length > 0);
    day.fixtures.push({
      id: fx.id,
      status: fx.status,
      ko: fx.ko,
      statusLabel: statusLabel(fx, ko, file.updated_at, t),
      homeShort: file.teams[String(fx.home)]?.short ?? `#${fx.home}`,
      awayShort: file.teams[String(fx.away)]?.short ?? `#${fx.away}`,
      homeCode: file.teams[String(fx.home)]?.code ?? null,
      awayCode: file.teams[String(fx.away)]?.code ?? null,
      homeScore: fx.home_score,
      awayScore: fx.away_score,
      owners: chipsFor(inFixture, ownersById),
      players: inFixture
        .map((p) => ({
          el: p.el,
          name: p.name,
          pos: p.pos,
          code: p.code,
          teamCode: file.teams[String(p.team)]?.code ?? null,
          gwPts: p.pts,
          played: started.has(p.team),
          goals: sumFor(fx.goals, p.el),
          assists: sumFor(fx.assists, p.el),
          bonus: sumFor(fx.bonus, p.el),
          owners: chipsFor([p], ownersById),
        }))
        .sort((a, b) => b.gwPts - a.gwPts || a.el - b.el),
    });
  }
  return [...days.values()];
}
