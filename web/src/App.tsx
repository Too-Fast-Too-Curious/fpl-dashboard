import { useEffect, useMemo, useRef, type ReactNode, type TouchEvent } from 'react';
import { clampGw, completedGw, formGuide, isLiveGw, rankGameweek, seasonSummary, type LeagueData } from './lib/league';
import { useT } from './i18n/I18nProvider';
import type { Supporters } from './lib/supporters';
import { useSupporters } from './lib/useSupporters';
import { useTheme, type ThemePref } from './lib/theme';
import { useLeagueData } from './lib/useLeagueData';
import { useMediaQuery } from './lib/useMediaQuery';
import { shouldDropManager } from './lib/urlParams';
import { useUrlState, type Tab } from './lib/useUrlState';
import { FixturesTab } from './components/FixturesTab';
import { GwStepper } from './components/GwStepper';
import { Header } from './components/Header';
import { SquadSheet } from './components/SquadSheet';
import { SeasonPanel } from './components/SeasonPanel';
import { ErrorState, Skeleton } from './components/States';
import { ChartPanel } from './components/ChartPanel';
import { Tabs } from './components/Tabs';
import { WeekPanel } from './components/WeekPanel';

export default function App() {
  const t = useT();
  const { state, reload } = useLeagueData();
  const supporters = useSupporters();
  const { pref, setPref } = useTheme();
  const title = state.status === 'ready' ? state.data.league_name : t('app.default_title');

  useEffect(() => {
    document.title = t('app.doc_title', { title });
  }, [title, t]);

  if (state.status === 'loading') {
    return (
      <Shell header={<Header title={title} updatedAt={null} onReload={reload} themePref={pref} onTheme={setPref} />}>
        <Skeleton />
      </Shell>
    );
  }
  if (state.status === 'error') {
    return (
      <Shell header={<Header title={title} updatedAt={null} onReload={reload} themePref={pref} onTheme={setPref} />}>
        <ErrorState onRetry={reload} />
      </Shell>
    );
  }
  return (
    <Dashboard
      data={state.data}
      updatedAt={state.updatedAt}
      onReload={reload}
      supporters={supporters}
      themePref={pref}
      onTheme={setPref}
    />
  );
}

function Shell({ header, children }: { header: ReactNode; children: ReactNode }) {
  return (
    <>
      <header className="app-header">
        <div className="wrap">{header}</div>
      </header>
      <main className="wrap main">{children}</main>
    </>
  );
}

interface DashboardProps {
  data: LeagueData;
  updatedAt: Date | null;
  onReload: () => void;
  supporters: Supporters;
  themePref: ThemePref;
  onTheme: (p: ThemePref) => void;
}

function Dashboard({ data, updatedAt, onReload, supporters, themePref, onTheme }: DashboardProps) {
  const [url, setUrl, closeSheet, dropManager] = useUrlState();
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const gw = clampGw(url.gw ?? data.max_gw, data.max_gw);
  const live = isLiveGw(data, gw);
  const doneGw = completedGw(data);

  const weekRows = useMemo(() => rankGameweek(data.managers, gw), [data, gw]);
  const season = useMemo(() => seasonSummary(data), [data]);
  const form = useMemo(() => formGuide(data), [data]);
  const liveForSeason = data.max_gw > doneGw ? doneGw + 1 : null;
  const finishedCount =
    live && data.last_live_gw === gw && typeof data.last_live_finished_count === 'number'
      ? data.last_live_finished_count
      : null;

  const setGw = (n: number) => setUrl({ gw: clampGw(n, data.max_gw) });
  const swipe = useSwipe((dir) => setGw(gw + dir));

  const week = (
    <WeekPanel
      gw={gw}
      rows={weekRows}
      live={live}
      finishedCount={finishedCount}
      supporters={supporters}
      onOpen={(id) => setUrl({ m: id })}
    />
  );
  const fixturesPanel = <FixturesTab gw={gw} managers={data.managers} onOpen={(id) => setUrl({ m: id })} />;
  const seasonPanel = (
    <SeasonPanel rows={season} completedGw={doneGw} liveGw={liveForSeason} form={form} supporters={supporters} />
  );
  const chart = (
    <ChartPanel data={data} supporters={supporters} view={url.view} onView={(view) => setUrl({ view })} />
  );

  const managerIds = useMemo(() => data.managers.map((m) => m.id), [data]);
  useEffect(() => {
    if (shouldDropManager(url.m, managerIds)) dropManager();
  }, [url.m, managerIds, dropManager]);

  const sheetRow = url.m === null ? undefined : weekRows.find((r) => r.id === url.m);

  const panels: Record<Tab, ReactNode> = { week, fixtures: fixturesPanel, season: seasonPanel, chart };

  return (
    <Shell
      header={
        <>
          <Header
            title={data.league_name}
            updatedAt={updatedAt}
            onReload={onReload}
            themePref={themePref}
            onTheme={onTheme}
          />
          <GwStepper gw={gw} maxGw={data.max_gw} live={live} onChange={setGw} />
        </>
      }
    >
      {isDesktop ? (
        <div className="desktop-grid">
          <div {...swipe}>{week}</div>
          <div className="stack">
            {seasonPanel}
            {chart}
            {fixturesPanel}
          </div>
        </div>
      ) : (
        <>
          <Tabs value={url.tab} onChange={(tab) => setUrl({ tab })} />
          <div
            role="tabpanel"
            id={`panel-${url.tab}`}
            aria-labelledby={`tab-${url.tab}`}
            {...(url.tab === 'week' ? swipe : {})}
          >
            {panels[url.tab]}
          </div>
        </>
      )}
      {sheetRow && <SquadSheet key={sheetRow.id} gw={gw} row={sheetRow} supporters={supporters} onClose={closeSheet} />}
    </Shell>
  );
}

/** Horizontal swipe: left = next GW, right = previous GW. Ignores mostly-vertical gestures. */
function useSwipe(onSwipe: (dir: 1 | -1) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (e: TouchEvent) => {
      const t = e.touches[0];
      start.current = t ? { x: t.clientX, y: t.clientY } : null;
    },
    onTouchEnd: (e: TouchEvent) => {
      const s = start.current;
      const t = e.changedTouches[0];
      start.current = null;
      if (!s || !t) return;
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) onSwipe(dx < 0 ? 1 : -1);
    },
  };
}
