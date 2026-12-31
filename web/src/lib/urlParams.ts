import type { ChartView } from './charts';

export type Tab = 'week' | 'fixtures' | 'season' | 'chart' | 'bot';

export interface UrlUpdate {
  gw?: number;
  /** null removes the param (the week tab). */
  tab?: Tab | null;
  view?: ChartView;
  /** Manager id of the open squad sheet; null removes the param. */
  m?: number | null;
  /** Manager id of the open profile; null removes the param. */
  p?: number | null;
  /** null removes `?recap=1`, which opens the recap of the profile in `p` (the button of the LINE card). */
  recap?: null;
  /** Fixtures date filter (`YYYY-MM-DD`, `tbd` or `all`); null removes the param. */
  day?: string | null;
}

/** FPL seasons have 38 gameweeks; the permissive ceiling while the season calendar loads. */
export const FPL_MAX_GW = 38;

/** Day filter from `?day=`: `all`, `tbd` or `YYYY-MM-DD`, else null (shape only; the GW's days are checked later). */
export function parseDayParam(v: string | null): string | null {
  return v !== null && /^(all|tbd|\d{4}-\d{2}-\d{2})$/.test(v) ? v : null;
}

const hasFuture = (tab: Tab) => tab === 'fixtures' || tab === 'bot';

/**
 * Highest GW the URL may name. Past the current GW only the fixtures and bot tabs are valid, up to `last`: the
 * last GW of the season calendar or of the bot's teams (`null` = unavailable, `'loading'` = not known yet).
 */
export function gwCeiling(currentMax: number, tab: Tab, last: number | null | 'loading'): number {
  if (!hasFuture(tab) || last === null) return currentMax;
  return Math.max(currentMax, last === 'loading' ? FPL_MAX_GW : last);
}

/** URL update for a tab switch: the GW is shared, but a future GW clamps to the current one on tabs without it. */
export function tabChange(tab: Tab, gw: number, currentMax: number): UrlUpdate {
  if (gw <= currentMax) return { tab };
  return { tab, gw: hasFuture(tab) ? gw : currentMax };
}

/**
 * URL update for a GW step from `from` to `next`. A future GW exists only on the fixtures and bot tabs. On desktop the tab
 * param only marks the future layout, so stepping back from the future removes it again.
 */
export function gwStep(next: number, from: number, currentMax: number, isDesktop: boolean, tab: Tab = 'week'): UrlUpdate {
  if (next > currentMax) return { gw: next, tab: !isDesktop && tab === 'bot' ? 'bot' : 'fixtures', day: null };
  if (isDesktop && from > currentMax) return { gw: next, tab: null, day: null };
  return { gw: next, day: null };
}

/** Manager id from `?m=`: digits only, positive safe integer, else null. */
export function parseManagerParam(v: string | null): number | null {
  if (v === null || !/^[0-9]+$/.test(v)) return null;
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** Apply an update to a query string, keeping every other param. Returns the query without "?". */
export function applyUrlUpdate(search: string, next: UrlUpdate): string {
  const p = new URLSearchParams(search);
  if (next.gw !== undefined) p.set('gw', String(next.gw));
  if (next.tab !== undefined) {
    if (next.tab === null) p.delete('tab');
    else p.set('tab', next.tab);
  }
  if (next.view !== undefined) p.set('view', next.view);
  if (next.m !== undefined) {
    if (next.m === null) p.delete('m');
    else p.set('m', String(next.m));
  }
  if (next.p !== undefined) {
    if (next.p === null) p.delete('p');
    else p.set('p', String(next.p));
  }
  if (next.recap === null) p.delete('recap');
  if (next.day !== undefined) {
    if (next.day === null) p.delete('day');
    else p.set('day', next.day);
  }
  return p.toString();
}

/** True when `?m=` is set but is not one of the league's managers: the param should be dropped from the URL. */
export function shouldDropManager(m: number | null, managerIds: readonly number[]): boolean {
  return m !== null && !managerIds.includes(m);
}
