import { useEffect, useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useLocale, useT } from '../i18n/I18nProvider';
import { bangkokDayKey, fixtureDays, type FixtureDay, type FixturePlayerRow, type FixtureRow, type OwnerChip } from '../lib/fixtures';
import { dayOptions, filterDays, resolveDay } from '../lib/fixturesDay';
import { calendarDays, type SeasonCalendarState } from '../lib/fixturesSeason';
import { hasOwners, ownerInitials, rowAriaLabel, statParts, statusView } from '../lib/fixtureUi';
import { useGwFile, type GwFileState } from '../lib/gwFile';
import type { Manager } from '../lib/league';
import type { Supporters } from '../lib/supporters';
import { PlayerDetailDialog } from './PlayerDetail';
import { PlImage } from './PlImage';
import { PlayerPoints } from './PlayerPoints';
import './fixtures.css';

interface Props {
  gw: number;
  /** A GW after the current one: built from the season calendar, no GW file. */
  future: boolean;
  season: SeasonCalendarState;
  managers: readonly Pick<Manager, 'id' | 'team_name'>[];
  /** Open the squad sheet of a manager for this GW. */
  onOpen: (managerId: number) => void;
  /** For the player detail dialog (avatar fallback). */
  supporters: Supporters;
  /** Raw `?day=` from the URL; null when no day was chosen. */
  day: string | null;
  /** The user picked a day in the dropdown. */
  onDay: (day: string) => void;
  /** The URL day is unknown for this GW: remove it. */
  onDropDay: () => void;
  /** Injectable clock for tests and screenshots. */
  now?: Date;
}

const POS = ['', 'GK', 'DEF', 'MID', 'FWD'];

function Badge({ code, short }: { code: number | null; short: string }) {
  return (
    <PlImage
      kind="badge"
      code={code}
      width={24}
      height={24}
      className="fx-badge"
      fallback={
        <span className="fx-badge fx-badge-fb" aria-hidden="true">
          {short.slice(0, 1)}
        </span>
      }
    />
  );
}

type Names = ReadonlyMap<number, string>;

function Chips({ chips, names, onOpen }: { chips: OwnerChip[]; names: Names; onOpen: (id: number) => void }) {
  const t = useT();
  return (
    <ul className="fx-chips">
      {chips.map((c) => (
        <li key={c.id}>
          <button
            type="button"
            className={`fx-chip${c.captain ? ' is-cap' : ''}${c.bench ? ' is-bench' : ''}`}
            aria-haspopup="dialog"
            title={names.get(c.id) ?? c.short}
            aria-label={t(c.captain ? 'fx.chip_aria_captain' : c.bench ? 'fx.chip_aria_bench' : 'fx.chip_aria', {
              name: names.get(c.id) ?? c.short,
            })}
            onClick={() => onOpen(c.id)}
          >
            {c.short}
          </button>
        </li>
      ))}
    </ul>
  );
}

type OnPlayer = (el: number) => void;

function PlayerLine({ p, names, onOpen, onPlayer }: { p: FixturePlayerRow; names: Names; onOpen: (id: number) => void; onPlayer?: OnPlayer }) {
  const t = useT();
  const stats = statParts(p, t);
  return (
    <li className="fx-player">
      <PlImage
        kind="photo"
        code={p.code}
        width={40}
        height={40}
        className="fx-photo"
        fallback={
          <span className="fx-photo fx-photo-fb" aria-hidden="true">
            {POS[p.pos] ?? ''}
          </span>
        }
      />
      <div className="fx-player-main">
        <div className="fx-player-top">
          {onPlayer ? (
            // The button's ::after covers the row, so the photo and stats open the detail too; the chips stay on top.
            <button
              type="button"
              className="fx-player-name fx-player-open"
              data-pd-el={p.el}
              aria-haspopup="dialog"
              aria-label={t('fx.player_open', { name: p.name })}
              onClick={() => onPlayer(p.el)}
            >
              {p.name}
            </button>
          ) : (
            <span className="fx-player-name">{p.name}</span>
          )}
          <span className="fx-pts num" title={t('fx.gw_total_title')}>
            {t('fx.gw_total')}{' '}
            <strong>
              <PlayerPoints text={p.gwPts} played={p.played} />
            </strong>
          </span>
        </div>
        <div className="fx-stats">
          {!p.played ? (
            <span className="fx-muted">{t('fx.not_kicked_off')}</span>
          ) : stats.length === 0 ? (
            <span className="fx-muted">{t('fx.no_stats')}</span>
          ) : (
            stats.map((s) => (
              <span key={s.key} className="fx-stat">
                {s.label} <strong className="num">{s.value}</strong>
              </span>
            ))
          )}
        </div>
        <Chips chips={p.owners} names={names} onOpen={onOpen} />
      </div>
    </li>
  );
}

function FixtureItem({
  row,
  now,
  names,
  onOpen,
  onPlayer,
}: {
  row: FixtureRow;
  now: Date;
  names: Names;
  onOpen: (id: number) => void;
  onPlayer?: OnPlayer;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const view = statusView(row, now, t);
  const owned = hasOwners(row);
  const panelId = `fx-${row.id}`;
  const score = view.showScore && row.homeScore !== null && row.awayScore !== null;
  const teams = (
    <>
      <span className="fx-team fx-home">
        <span className="fx-short">{row.homeShort}</span>
        <Badge code={row.homeCode} short={row.homeShort} />
      </span>
      <span className="fx-score num">{score ? `${row.homeScore} – ${row.awayScore}` : t('fx.vs')}</span>
      <span className="fx-team fx-away">
        <Badge code={row.awayCode} short={row.awayShort} />
        <span className="fx-short">{row.awayShort}</span>
      </span>
      {view.label && (
        <span className="fx-status">
          <span className="fx-status-label num">{view.label}</span>
          {view.note && <small>{view.note}</small>}
        </span>
      )}
    </>
  );
  // Calendar rows and rows nobody owns have nothing to expand: not a toggle.
  if (row.calendar || !owned) {
    return (
      <li className={`fx-row tone-${view.tone}`}>
        <div className="fx-main fx-static">{teams}</div>
        {!row.calendar && <p className="fx-empty">{t('fx.no_owners')}</p>}
      </li>
    );
  }
  return (
    <li className={`fx-row tone-${view.tone}`}>
      <button
        type="button"
        className="fx-main"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={rowAriaLabel(row, view, t)}
        onClick={() => setOpen((v) => !v)}
      >
        {teams}
        <ChevronDown size={16} aria-hidden="true" className="fx-caret" />
      </button>
      <Chips chips={row.owners} names={names} onOpen={onOpen} />
      {open && (
        <div id={panelId} className="fx-detail">
          <ul className="fx-players">
            {row.players.map((p) => (
              <PlayerLine key={p.el} p={p} names={names} onOpen={onOpen} onPlayer={onPlayer} />
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

type ViewState = GwFileState | 'season_loading' | 'season_error';

interface ViewProps {
  gw: number;
  future: boolean;
  state: ViewState;
  days: FixtureDay[] | null;
  managers: Props['managers'];
  onOpen: Props['onOpen'];
  day: string | null;
  onDay: Props['onDay'];
  onDropDay: Props['onDropDay'];
  now?: Date;
  onPlayer?: OnPlayer;
}

function FixturesView({ gw, future, state, days, managers, onOpen, day, onDay, onDropDay, now, onPlayer }: ViewProps) {
  const t = useT();
  const [tick, setTick] = useState(() => new Date());
  useEffect(() => {
    if (now) return;
    const id = window.setInterval(() => setTick(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, [now]);
  const clock = now ?? tick;
  const today = bangkokDayKey(clock);
  const names = useMemo(() => new Map(managers.map((m) => [m.id, m.team_name])), [managers]);
  const choice = useMemo(() => (days && days.length > 0 ? resolveDay(day, days, today, future) : null), [days, day, today, future]);
  useEffect(() => {
    if (choice?.drop) onDropDay();
  }, [choice?.drop, onDropDay]);
  const shown = days && choice ? filterDays(days, choice.selected) : [];

  return (
    <section className="panel fx" aria-labelledby="fx-heading">
      <h2 id="fx-heading" className="panel-title">
        {t('fx.title', { gw })} <span className="card-sub">{t(future ? 'fx.hint_future' : 'fx.hint')}</span>
      </h2>
      {(state === 'loading' || state === 'season_loading') && (
        <p className="fx-note">{t(state === 'loading' ? 'fx.loading' : 'fx.season_loading')}</p>
      )}
      {state === 'missing' && <p className="fx-note">{t('fx.missing')}</p>}
      {(state === 'error' || state === 'season_error') && (
        <p className="fx-note">{t(state === 'error' ? 'fx.error' : 'fx.season_error')}</p>
      )}
      {days && days.length === 0 && <p className="fx-note">{t('fx.empty')}</p>}
      {days && choice && (
        <div className="fx-picker">
          <label htmlFor="fx-day" className="fx-picker-label">
            {t('fx.day_label')}
          </label>
          <select id="fx-day" className="fx-select" value={choice.selected} onChange={(e) => onDay(e.target.value)}>
            {dayOptions(days, t).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      )}
      {shown.map((d) => (
        <div key={d.key} className="fx-day">
          <h3 className="fx-day-head">{d.label}</h3>
          <ul className="fx-list">
            {d.fixtures.map((f) => (
              <FixtureItem key={f.id} row={f} now={clock} names={names} onOpen={onOpen} onPlayer={onPlayer} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function PlayedFixtures(props: Props) {
  const t = useT();
  const { locale } = useLocale();
  const { managers } = props;
  const file = useGwFile(props.gw);
  const days = useMemo(() => {
    if (file.state !== 'ready' || !file.file) return null;
    const initials = ownerInitials(managers);
    const owners = new Map(managers.map((m) => [m.id, { short: initials.get(m.id) ?? '?' }]));
    return fixtureDays(file.file, owners, t, locale);
  }, [file, managers, t, locale]);
  const [detail, setDetail] = useState<number | null>(null);
  const names = useMemo(() => new Map(managers.map((m) => [m.id, m.team_name])), [managers]);
  // The owners of the open player, from any fixture row that lists them.
  const owners = useMemo(() => {
    if (detail === null || !days) return [];
    for (const d of days) for (const f of d.fixtures) for (const p of f.players) if (p.el === detail) return p.owners;
    return [];
  }, [days, detail]);
  return (
    <>
      <FixturesView {...props} state={file.state} days={days} onPlayer={setDetail} />
      {detail !== null && file.file && (
        <PlayerDetailDialog
          file={file.file}
          el={detail}
          supporters={props.supporters}
          onClose={() => setDetail(null)}
          footer={
            owners.length > 0 && (
              <section className="pd-owners" aria-labelledby="pd-owners-h">
                <h4 id="pd-owners-h" className="pd-fx-h">
                  {t('pd.owners')}
                </h4>
                <Chips
                  chips={owners}
                  names={names}
                  onOpen={(id) => {
                    setDetail(null);
                    props.onOpen(id);
                  }}
                />
              </section>
            )
          }
        />
      )}
    </>
  );
}

function CalendarFixtures(props: Props) {
  const t = useT();
  const { locale } = useLocale();
  const { season, gw } = props;
  const days = useMemo(
    () => (season.state === 'ready' ? calendarDays(season.calendar, gw, t, locale) : null),
    [season, gw, t, locale],
  );
  const state: ViewState = season.state === 'ready' ? 'ready' : season.state === 'error' ? 'season_error' : 'season_loading';
  return <FixturesView {...props} state={state} days={days} />;
}

export function FixturesTab(props: Props) {
  return props.future ? <CalendarFixtures {...props} /> : <PlayedFixtures {...props} />;
}
