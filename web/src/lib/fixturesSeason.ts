import { useEffect, useState } from 'react';
import { formatDayLabel } from '../i18n/format';
import type { TFn } from '../i18n/I18nProvider';
import type { Locale } from '../i18n/translate';
import { bangkokDayKey, bangkokTime, UNSCHEDULED_KEY, type FixtureDay, type FixtureRow } from './fixtures';
import { dataUrl } from './paths';

/** Mirrors data/season/fixtures.json and teams.json (schema_version 1). */
export interface SeasonFixture {
  id: number;
  gw: number;
  /** ISO UTC kickoff; null while the fixture has no date. */
  ko: string | null;
  home: number;
  away: number;
}
export interface SeasonTeam {
  id: number;
  short: string;
  name: string;
  code: number;
}
export interface SeasonCalendar {
  fixtures: SeasonFixture[];
  teams: Map<number, SeasonTeam>;
  /** Highest GW with a fixture. */
  lastGw: number;
}
export type SeasonCalendarState =
  | { state: 'idle' | 'loading' | 'error' }
  | { state: 'ready'; calendar: SeasonCalendar };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

/** Shape check; malformed rows are skipped. Null when either file is unusable or no fixture remains. */
export function parseSeasonCalendar(fixturesJson: unknown, teamsJson: unknown): SeasonCalendar | null {
  if (!isObj(fixturesJson) || fixturesJson.schema_version !== 1 || !Array.isArray(fixturesJson.fixtures)) return null;
  if (!isObj(teamsJson) || !Array.isArray(teamsJson.teams)) return null;
  const fixtures: SeasonFixture[] = [];
  for (const f of fixturesJson.fixtures as unknown[]) {
    if (!isObj(f) || !isInt(f.id) || !isInt(f.gw) || !isInt(f.home) || !isInt(f.away)) continue;
    fixtures.push({ id: f.id, gw: f.gw, ko: typeof f.ko === 'string' ? f.ko : null, home: f.home, away: f.away });
  }
  if (fixtures.length === 0) return null;
  const teams = new Map<number, SeasonTeam>();
  for (const t of teamsJson.teams as unknown[]) {
    if (isObj(t) && isInt(t.id) && typeof t.short === 'string' && typeof t.name === 'string' && isInt(t.code)) {
      teams.set(t.id, { id: t.id, short: t.short, name: t.name, code: t.code });
    }
  }
  return { fixtures, teams, lastGw: Math.max(...fixtures.map((f) => f.gw)) };
}

/** Never throws; null when a file is missing or unusable. */
export async function loadSeasonCalendar(signal?: AbortSignal, fetchImpl: typeof fetch = fetch): Promise<SeasonCalendar | null> {
  try {
    const get = async (name: string): Promise<unknown> => {
      const res = await fetchImpl(dataUrl(`data/season/${name}.json`), { signal });
      if (!res.ok || !/json/i.test(res.headers?.get('content-type') ?? 'application/json')) throw new Error(name);
      return res.json();
    };
    const [f, t] = await Promise.all([get('fixtures'), get('teams')]);
    return parseSeasonCalendar(f, t);
  } catch {
    return null;
  }
}

/** Loads the calendar once `enabled` turns true. */
export function useSeasonCalendar(enabled: boolean): SeasonCalendarState {
  const [state, setState] = useState<SeasonCalendarState>({ state: 'idle' });
  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    setState((s) => (s.state === 'ready' ? s : { state: 'loading' }));
    loadSeasonCalendar(ctrl.signal).then((calendar) => {
      if (!ctrl.signal.aborted) setState(calendar ? { state: 'ready', calendar } : { state: 'error' });
    });
    return () => ctrl.abort();
  }, [enabled]);
  return state;
}

/** Day blocks for a GW from the calendar (Bangkok time). Fixtures without a kickoff go in a last block. */
export function calendarDays(cal: SeasonCalendar, gw: number, t: TFn, locale: Locale): FixtureDay[] {
  const row = (f: SeasonFixture, statusLabel: string): FixtureRow => {
    const home = cal.teams.get(f.home);
    const away = cal.teams.get(f.away);
    return {
      id: f.id,
      status: 'pre',
      ko: f.ko ?? '',
      statusLabel,
      homeShort: home?.short ?? `#${f.home}`,
      awayShort: away?.short ?? `#${f.away}`,
      homeCode: home?.code ?? null,
      awayCode: away?.code ?? null,
      homeScore: null,
      awayScore: null,
      owners: [],
      players: [],
      calendar: true,
    };
  };
  const inGw = cal.fixtures.filter((f) => f.gw === gw);
  const time = (f: SeasonFixture) => (f.ko === null ? NaN : new Date(f.ko).getTime());
  const dated = inGw.filter((f) => !Number.isNaN(time(f))).sort((a, b) => time(a) - time(b) || a.id - b.id);
  const undated = inGw.filter((f) => Number.isNaN(time(f))).sort((a, b) => a.id - b.id);

  const days = new Map<string, FixtureDay>();
  for (const f of dated) {
    const ko = new Date(f.ko!);
    const key = bangkokDayKey(ko);
    const day = days.get(key) ?? { key, label: formatDayLabel(ko, locale), fixtures: [] };
    days.set(key, day);
    day.fixtures.push(row(f, bangkokTime(ko)));
  }
  const out = [...days.values()];
  if (undated.length > 0) {
    out.push({ key: UNSCHEDULED_KEY, label: t('fx.day_tbd'), fixtures: undated.map((f) => row(f, '')) });
  }
  return out;
}
