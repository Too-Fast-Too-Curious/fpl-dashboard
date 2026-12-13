import type { ChartView } from './charts';

export type Tab = 'week' | 'fixtures' | 'season' | 'chart';

export interface UrlUpdate {
  gw?: number;
  tab?: Tab;
  view?: ChartView;
  /** Manager id of the open squad sheet; null removes the param. */
  m?: number | null;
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
  if (next.tab !== undefined) p.set('tab', next.tab);
  if (next.view !== undefined) p.set('view', next.view);
  if (next.m !== undefined) {
    if (next.m === null) p.delete('m');
    else p.set('m', String(next.m));
  }
  return p.toString();
}

/** True when `?m=` is set but is not one of the league's managers: the param should be dropped from the URL. */
export function shouldDropManager(m: number | null, managerIds: readonly number[]): boolean {
  return m !== null && !managerIds.includes(m);
}
