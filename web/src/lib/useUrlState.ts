import { useCallback, useEffect, useRef, useState } from 'react';
import { CHART_VIEWS, type ChartView } from './charts';
import { applySheetView } from './sheetView';
import { applyUrlUpdate, parseManagerParam, type Tab, type UrlUpdate } from './urlParams';

export type { Tab, UrlUpdate };
const TABS: readonly Tab[] = ['week', 'fixtures', 'season', 'chart', 'bot'];

export interface UrlState {
  /** Raw gw from the URL; validated against data later (clampGw). */
  gw: string | null;
  tab: Tab;
  /** Chart sub-view; calendar when absent or unknown. */
  view: ChartView;
  /** Manager id of the open squad sheet (`?m=`), or null. */
  m: number | null;
  /** Manager id of the open profile (`?p=`), or null. */
  p: number | null;
  /** `?recap=1`: open the recap of the profile at once. */
  recap: boolean;
  /** Raw `?day=` (fixtures date filter); validated against the GW's match days in the fixtures tab. */
  day: string | null;
}

function read(): UrlState {
  const p = new URLSearchParams(window.location.search);
  const tab = p.get('tab');
  const view = p.get('view');
  return {
    gw: p.get('gw'),
    tab: TABS.includes(tab as Tab) ? (tab as Tab) : 'week',
    view: CHART_VIEWS.includes(view as ChartView) ? (view as ChartView) : 'calendar',
    m: parseManagerParam(p.get('m')),
    p: parseManagerParam(p.get('p')),
    recap: p.get('recap') === '1',
    day: p.get('day'),
  };
}

/** `?gw=&tab=&view=&m=&p=&recap=&day=` deep links. Each change pushes a history entry so the back button works, unless `replace`. */
export function useUrlState(): [UrlState, (next: UrlUpdate, replace?: boolean) => void, () => void, () => void, () => void] {
  const [state, setState] = useState<UrlState>(read);
  // history.back() is async: until popstate lands, a second close must not step back again.
  const closing = useRef(false);

  useEffect(() => {
    const onPop = () => {
      closing.current = false;
      setState(read());
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const update = useCallback((next: UrlUpdate, replace = false) => {
    const url = `${window.location.pathname}?${applyUrlUpdate(window.location.search, next)}${window.location.hash}`;
    if (url === `${window.location.pathname}${window.location.search}${window.location.hash}`) return;
    if (replace) {
      window.history.replaceState(window.history.state, '', url);
      setState(read());
      return;
    }
    // Opening the squad sheet or a profile is marked in history state so closing it can go back instead of stacking entries.
    const opensSheet = typeof next.m === 'number' || typeof next.p === 'number';
    window.history.pushState(opensSheet ? { sheet: true } : null, '', url);
    setState(read());
  }, []);

  /** Remove an invalid `?m=` in place (replaceState, no history entry). */
  const dropManager = useCallback(() => {
    const url = `${window.location.pathname}?${applyUrlUpdate(window.location.search, { m: null })}${window.location.hash}`;
    window.history.replaceState(window.history.state, '', url);
    setState(read());
  }, []);

  /** Remove an unknown `?day=` in place (replaceState, no history entry). */
  const dropDay = useCallback(() => {
    const url = `${window.location.pathname}?${applyUrlUpdate(window.location.search, { day: null })}${window.location.hash}`;
    window.history.replaceState(window.history.state, '', url);
    setState(read());
  }, []);

  /** Close the sheet: step back if this page opened it, otherwise drop `m`, `p` and the sheet view `sv` in place. */
  const closeSheet = useCallback(() => {
    if ((window.history.state as { sheet?: boolean } | null)?.sheet) {
      if (!closing.current) window.history.back();
      closing.current = true;
      return;
    }
    const query = applySheetView(applyUrlUpdate(window.location.search, { m: null, p: null, recap: null }), 'lineup');
    const url = `${window.location.pathname}?${query}${window.location.hash}`;
    window.history.replaceState(null, '', url);
    setState(read());
  }, []);

  return [state, update, closeSheet, dropManager, dropDay];
}
