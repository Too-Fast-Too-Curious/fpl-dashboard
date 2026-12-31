import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { clampGw, completedGw, formGuide, isLiveGw, rankGameweek, seasonSummary, type LeagueData } from './lib/league';
import { funFacts } from './lib/funFacts';
import { buildProfiles } from './lib/profile';
import { useLocale, useT } from './i18n/I18nProvider';
import { formatUpdated } from './i18n/format';
import type { Supporters } from './lib/supporters';
import { useSupporters } from './lib/useSupporters';
import { useTheme, type ThemePref } from './lib/theme';
import { useLeagueData } from './lib/useLeagueData';
import { useMediaQuery } from './lib/useMediaQuery';
import { useSeasonCalendar } from './lib/fixturesSeason';
import { gwCeiling, gwStep, shouldDropManager, tabChange } from './lib/urlParams';
import { useSwipe } from './lib/useSwipe';
import { useUrlState, type Tab } from './lib/useUrlState';
import { FixturesTab } from './components/FixturesTab';
import { GwStepper } from './components/GwStepper';
import { Header } from './components/Header';
import { APP_VERSION, RELEASE_URL } from './lib/version';
import { ProfileSheet } from './components/ProfileSheet';
import { SquadSheet } from './components/SquadSheet';
import { SeasonPanel } from './components/SeasonPanel';
import { FunFacts } from './components/FunFacts';
import { ErrorState, Skeleton } from './components/States';
import { BotPanel } from './components/BotPanel';
import { useBotIndex } from './lib/botPicks';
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
  // Future GWs (after the current one) exist only on the fixtures tab, built from the season calendar, and on the
  // bot tab, which has a team for the next GW.
  const calendar = useSeasonCalendar(isDesktop || url.tab === 'fixtures');
  const seasonLast = calendar.state === 'ready' ? calendar.calendar.lastGw : calendar.state === 'error' ? null : 'loading';
  const [botAttempt, setBotAttempt] = useState(0);
  const botKey = `${updatedAt ? updatedAt.getTime() : 0}-${botAttempt}`;
  const botIndex = useBotIndex(isDesktop || url.tab === 'bot', botKey);
  const botLast = botIndex.state === 'ready' ? (botIndex.gws[0]?.gw ?? null) : botIndex.state === 'loading' ? 'loading' : null;
  const tabLast = !isDesktop && url.tab === 'bot' ? botLast : seasonLast;
  // Desktop shows every panel, so a deep link may name a future GW without tab=fixtures.
  const gw = clampGw(url.gw ?? data.max_gw, gwCeiling(data.max_gw, isDesktop ? 'fixtures' : url.tab, tabLast));
  const future = gw > data.max_gw;
  const dataGw = Math.min(gw, data.max_gw);
  // The desktop layout shows every panel, so its arrows may enter the future (which then shows only the fixtures and the bot team).
  const stepperMax = isDesktop
    ? Math.max(data.max_gw, seasonLast === null || seasonLast === 'loading' ? 0 : seasonLast)
    : gwCeiling(data.max_gw, url.tab, tabLast === 'loading' ? null : tabLast);
  const live = !future && isLiveGw(data, gw);
  const doneGw = completedGw(data);

  const weekRows = useMemo(() => rankGameweek(data.managers, dataGw), [data, dataGw]);
  const season = useMemo(() => seasonSummary(data), [data]);
  const form = useMemo(() => formGuide(data), [data]);
  const facts = useMemo(() => funFacts(data), [data]);
  const profiles = useMemo(() => buildProfiles(data), [data]);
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
    setUrl(gwStep(clampGw(n, max), gw, data.max_gw, isDesktop, url.tab));
  };
  const swipe = useSwipe((dir) => setGw(gw + dir, data.max_gw));

  const openProfile = (id: number) => setUrl({ p: id });

  const week = (
    <WeekPanel
      gw={gw}
      rows={weekRows}
      live={live}
      finishedCount={finishedCount}
      supporters={supporters}
      onOpen={(id) => setUrl({ m: id })}
      onProfile={openProfile}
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
      <SeasonPanel rows={season} completedGw={doneGw} liveGw={liveForSeason} form={form} supporters={supporters} onProfile={openProfile} />
      <FunFacts facts={facts} completedGw={doneGw} />
    </>
  );
  const chart = (
    <ChartPanel data={data} supporters={supporters} view={url.view} onView={(view) => setUrl({ view })} />
  );

  const botPanel = (
    <BotPanel gw={gw} index={botIndex} supporters={supporters} loadKey={botKey} onRetry={() => setBotAttempt((n) => n + 1)} />
  );
  const botHasGw = botIndex.state === 'ready' && botIndex.gws.some((g) => g.gw === gw);

  const managerIds = useMemo(() => data.managers.map((m) => m.id), [data]);
  useEffect(() => {
    if (shouldDropManager(url.m, managerIds)) dropManager();
  }, [url.m, managerIds, dropManager]);

  const sheetRow = url.m === null ? undefined : weekRows.find((r) => r.id === url.m);

  const showProfile = !sheetRow && url.p !== null && managerIds.includes(url.p);

  const panels: Record<Tab, ReactNode> = { week, fixtures: fixturesPanel, season: seasonPanel, chart, bot: botPanel };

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
          <GwStepper gw={gw} maxGw={stepperMax} live={live} onChange={(n) => setGw(n, stepperMax)} />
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
        <div className={botHasGw ? 'desktop-grid' : 'stack'}>
          {fixturesPanel}
          {botHasGw && botPanel}
        </div>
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
            role="tabpanel"
            id={`panel-${url.tab}`}
            aria-labelledby={`tab-${url.tab}`}
            {...(url.tab === 'week' ? swipe : {})}
          >
            {panels[url.tab]}
          </div>
        </>
      )}
      {sheetRow && <SquadSheet key={sheetRow.id} gw={dataGw} row={sheetRow} supporters={supporters} onClose={closeSheet} />}
      {showProfile && (
        <ProfileSheet
          profiles={profiles}
          id={url.p!}
          gw={dataGw}
          supporters={supporters}
          recapOpen={url.recap}
          onRecapSeen={() => setUrl({ recap: null }, true)}
          onChange={(id) => setUrl({ p: id }, true)}
          onSquad={(id) => setUrl({ p: null, m: id })}
          onClose={closeSheet}
        />
      )}
    </Shell>
  );
}
