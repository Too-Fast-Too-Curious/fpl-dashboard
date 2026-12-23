import { useEffect, useMemo, useRef, type ReactNode, type TouchEvent } from 'react';
import { clampGw, completedGw, formGuide, isLiveGw, rankGameweek, seasonSummary, type LeagueData } from './lib/league';
import { funFacts } from './lib/funFacts';
import { useLocale, useT } from './i18n/I18nProvider';
import { formatUpdated } from './i18n/format';
import type { Supporters } from './lib/supporters';
import { useSupporters } from './lib/useSupporters';
import { useTheme, type ThemePref } from './lib/theme';
import { useLeagueData } from './lib/useLeagueData';
import { useMediaQuery } from './lib/useMediaQuery';
import { useSeasonCalendar } from './lib/fixturesSeason';
import { gwCeiling, gwStep, shouldDropManager, tabChange } from './lib/urlParams';
import { useUrlState, type Tab } from './lib/useUrlState';
import { FixturesTab } from './components/FixturesTab';
import { GwStepper } from './components/GwStepper';
import { Header } from './components/Header';
import { APP_VERSION, RELEASE_URL } from './lib/version';
import { SquadSheet } from './components/SquadSheet';
import { SeasonPanel } from './components/SeasonPanel';
import { FunFacts } from './components/FunFacts';
import { ErrorState, Skeleton } from './components/States';
import { BotLink, BotPanel } from './components/BotPanel';
import { ChartPanel } from './components/ChartPanel';
import { Tabs } from './components/Tabs';
import { WeekPanel } from './components/WeekPanel';
import { useGwFile } from './lib/gwFile';
import { weekProgress } from './lib/weekProgress';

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
      reloadFailed={state.reloadFailed}
      offline={state.offline}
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
      <footer className="wrap app-footer">
        <a href={RELEASE_URL}>v{APP_VERSION}</a>
      </footer>
    </>
  );
}

interface DashboardProps {
  data: LeagueData;
  updatedAt: Date | null;
  /** The last reload failed: keep the dashboard, show a small notice. */
  reloadFailed: boolean;
  /** The data is the saved offline copy: say so, with its time when known. */
  offline: boolean;
  onReload: () => void;
  supporters: Supporters;
  themePref: ThemePref;
  onTheme: (p: ThemePref) => void;
}

function Dashboard({ data, updatedAt, reloadFailed, offline, onReload, supporters, themePref, onTheme }: DashboardProps) {
  const t = useT();
  const { locale } = useLocale();
  const [url, setUrl, closeSheet, dropManager, dropDay] = useUrlState();
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  // Future GWs (after the current one) exist only on the fixtures tab, built from the season calendar.
  const calendar = useSeasonCalendar(isDesktop || url.tab === 'fixtures');
  const seasonLast = calendar.state === 'ready' ? calendar.calendar.lastGw : calendar.state === 'error' ? null : 'loading';
  // Desktop shows every panel, so a deep link may name a future GW without tab=fixtures.
  const gw = clampGw(url.gw ?? data.max_gw, gwCeiling(data.max_gw, isDesktop ? 'fixtures' : url.tab, seasonLast));
  const future = gw > data.max_gw;
  const dataGw = Math.min(gw, data.max_gw);
  // The desktop layout shows every panel, so its arrows may enter the future (which then shows fixtures only).
  const stepperMax = isDesktop
    ? Math.max(data.max_gw, seasonLast === null || seasonLast === 'loading' ? 0 : seasonLast)
    : gwCeiling(data.max_gw, url.tab, seasonLast === 'loading' ? null : seasonLast);
  const live = !future && isLiveGw(data, gw);
  const doneGw = completedGw(data);

  const weekRows = useMemo(() => rankGameweek(data.managers, dataGw), [data, dataGw]);
  const season = useMemo(() => seasonSummary(data), [data]);
  const form = useMemo(() => formGuide(data), [data]);
  const facts = useMemo(() => funFacts(data), [data]);
  const liveForSeason = data.max_gw > doneGw ? doneGw + 1 : null;
  // The week table shows how many players have kicked off and the chip from the GW file;
  // refetched whenever the league data is reloaded.
  const weekFile = useGwFile(dataGw, updatedAt ? updatedAt.getTime() : 0);
  const progress = useMemo(() => (weekFile.state === 'ready' && weekFile.file ? weekProgress(weekFile.file) : null), [weekFile]);
  const finishedCount =
    live && data.last_live_gw === gw && typeof data.last_live_finished_count === 'number'
      ? data.last_live_finished_count
      : null;

  const setGw = (n: number, max: number) => {
    setUrl(gwStep(clampGw(n, max), gw, data.max_gw, isDesktop));
  };
  const swipe = useSwipe((dir) => setGw(gw + dir, data.max_gw));

  const week = (
    <WeekPanel
      gw={gw}
      rows={weekRows}
      live={live}
      finishedCount={finishedCount}
      supporters={supporters}
      onOpen={(id) => setUrl({ m: id })}
      progress={progress}
      leagueName={data.league_name}
    />
  );
  const fixturesPanel = (
    <FixturesTab
      gw={gw}
      future={future}
      season={calendar}
      managers={data.managers}
      onOpen={(id) => setUrl({ m: id })}
      supporters={supporters}
      day={url.day}
      onDay={(day) => setUrl({ day })}
      onDropDay={dropDay}
    />
  );
  const seasonPanel = (
    <>
      <SeasonPanel rows={season} completedGw={doneGw} liveGw={liveForSeason} form={form} supporters={supporters} />
      <FunFacts facts={facts} completedGw={doneGw} />
    </>
  );
  const chart = (
    <ChartPanel data={data} supporters={supporters} view={url.view} onView={(view) => setUrl({ view })} />
  );

  const reloadKey = updatedAt ? updatedAt.getTime() : 0;
  const botPanel = <BotPanel gw={gw} supporters={supporters} reloadKey={reloadKey} />;
  const chartRef = useRef<HTMLDivElement>(null);

  const managerIds = useMemo(() => data.managers.map((m) => m.id), [data]);
  useEffect(() => {
    if (shouldDropManager(url.m, managerIds)) dropManager();
  }, [url.m, managerIds, dropManager]);

  const sheetRow = url.m === null ? undefined : weekRows.find((r) => r.id === url.m);

  const seasonTab = (
    <>
      <SeasonPanel rows={season} completedGw={doneGw} liveGw={liveForSeason} form={form} supporters={supporters} />
      <div ref={chartRef} className="season-charts">
        {chart}
      </div>
      <FunFacts facts={facts} completedGw={doneGw} />
    </>
  );
  const weekTab = (
    <>
      {week}
      <BotLink reloadKey={reloadKey} onOpen={() => setUrl({ tab: 'bot' })} />
    </>
  );
  const panels: Record<Tab, ReactNode> = {
    week: weekTab,
    fixtures: fixturesPanel,
    season: seasonTab,
    chart: seasonTab,
    bot: botPanel,
  };
  const shownTab = url.tab === 'chart' ? 'season' : url.tab;
  // Old links (?tab=chart) open the season tab at the charts.
  useEffect(() => {
    if (url.tab === 'chart') chartRef.current?.scrollIntoView?.();
  }, [url.tab]);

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
          {/* The bot tab has its own arrows: the bot is one GW ahead of the league. */}
          {(isDesktop || url.tab !== 'bot') && (
            <GwStepper gw={gw} maxGw={stepperMax} live={live} onChange={(n) => setGw(n, stepperMax)} />
          )}
        </>
      }
    >
      <p className="reload-note" role="status">
        {offline
          ? updatedAt
            ? t('offline.notice_at', { time: formatUpdated(updatedAt, locale) })
            : t('offline.notice')
          : reloadFailed
            ? t('states.reload_failed')
            : ''}
      </p>
      {isDesktop && future ? (
        <div className="stack">{fixturesPanel}</div>
      ) : isDesktop ? (
        <div className="desktop-grid">
          <div {...swipe}>{week}</div>
          <div className="stack">
            {seasonPanel}
            {chart}
            {botPanel}
            {fixturesPanel}
          </div>
        </div>
      ) : (
        <>
          <Tabs value={url.tab} onChange={(tab) => setUrl(tabChange(tab, gw, data.max_gw))} />
          <div
            {...(shownTab === 'bot'
              ? {}
              : { role: 'tabpanel', id: `panel-${shownTab}`, 'aria-labelledby': `tab-${shownTab}` })}
            {...(url.tab === 'week' ? swipe : {})}
          >
            {panels[url.tab]}
          </div>
        </>
      )}
      {sheetRow && <SquadSheet key={sheetRow.id} gw={dataGw} row={sheetRow} supporters={supporters} onClose={closeSheet} />}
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
