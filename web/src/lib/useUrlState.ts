import { useCallback, useEffect, useState } from 'react';
import { CHART_VIEWS, type ChartView } from './charts';

export type Tab = 'week' | 'season' | 'chart';
const TABS: readonly Tab[] = ['week', 'season', 'chart'];

export interface UrlState {
  /** Raw gw from the URL; validated against data later (clampGw). */
  gw: string | null;
  tab: Tab;
  /** Chart sub-view; calendar when absent or unknown. */
  view: ChartView;
}

export interface UrlUpdate {
  gw?: number;
  tab?: Tab;
  view?: ChartView;
}

function read(): UrlState {
  const p = new URLSearchParams(window.location.search);
  const tab = p.get('tab');
  const view = p.get('view');
  return {
    gw: p.get('gw'),
    tab: TABS.includes(tab as Tab) ? (tab as Tab) : 'week',
    view: CHART_VIEWS.includes(view as ChartView) ? (view as ChartView) : 'calendar',
  };
}

/** `?gw=&tab=&view=` deep links. Each change pushes a history entry so the back button works. */
export function useUrlState(): [UrlState, (next: UrlUpdate) => void] {
  const [state, setState] = useState<UrlState>(read);

  useEffect(() => {
    const onPop = () => setState(read());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const update = useCallback((next: UrlUpdate) => {
    const p = new URLSearchParams(window.location.search);
    if (next.gw !== undefined) p.set('gw', String(next.gw));
    if (next.tab !== undefined) p.set('tab', next.tab);
    if (next.view !== undefined) p.set('view', next.view);
    const url = `${window.location.pathname}?${p.toString()}${window.location.hash}`;
    if (url === `${window.location.pathname}${window.location.search}${window.location.hash}`) return;
    window.history.pushState(null, '', url);
    setState(read());
  }, []);

  return [state, update];
}
