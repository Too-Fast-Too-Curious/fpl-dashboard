import { useEffect, useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useLocale, useT } from '../i18n/I18nProvider';
import { fixtureDays, type FixturePlayerRow, type FixtureRow, type OwnerChip } from '../lib/fixtures';
import { hasOwners, ownerInitials, rowAriaLabel, statParts, statusView } from '../lib/fixtureUi';
import { useGwFile } from '../lib/gwFile';
import type { Manager } from '../lib/league';
import { PlImage } from './PlImage';
import './fixtures.css';

interface Props {
  gw: number;
  managers: readonly Pick<Manager, 'id' | 'team_name'>[];
  /** Open the squad sheet of a manager for this GW. */
  onOpen: (managerId: number) => void;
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

function PlayerLine({ p, names, onOpen }: { p: FixturePlayerRow; names: Names; onOpen: (id: number) => void }) {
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
          <span className="fx-player-name">{p.name}</span>
          <span className="fx-pts num" title={t('fx.gw_total_title')}>
            {t('fx.gw_total')} <strong>{p.gwPts}</strong>
          </span>
        </div>
        <div className="fx-stats">
          {stats.length === 0 ? (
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

function FixtureItem({ row, now, names, onOpen }: { row: FixtureRow; now: Date; names: Names; onOpen: (id: number) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const view = statusView(row, now, t);
  const owned = hasOwners(row);
  const panelId = `fx-${row.id}`;
  const score = view.showScore && row.homeScore !== null && row.awayScore !== null;
  return (
    <li className={`fx-row tone-${view.tone}`}>
      <button
        type="button"
        className="fx-main"
        aria-expanded={open}
        aria-controls={open && owned ? panelId : undefined}
        aria-label={rowAriaLabel(row, view, t)}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="fx-team fx-home">
          <span className="fx-short">{row.homeShort}</span>
          <Badge code={row.homeCode} short={row.homeShort} />
        </span>
        <span className="fx-score num">{score ? `${row.homeScore} – ${row.awayScore}` : t('fx.vs')}</span>
        <span className="fx-team fx-away">
          <Badge code={row.awayCode} short={row.awayShort} />
          <span className="fx-short">{row.awayShort}</span>
        </span>
        <span className="fx-status">
          <span className="fx-status-label num">{view.label}</span>
          {view.note && <small>{view.note}</small>}
        </span>
        <ChevronDown size={16} aria-hidden="true" className="fx-caret" />
      </button>
      {owned ? <Chips chips={row.owners} names={names} onOpen={onOpen} /> : <p className="fx-empty">{t('fx.no_owners')}</p>}
      {open && owned && (
        <div id={panelId} className="fx-detail">
          <ul className="fx-players">
            {row.players.map((p) => (
              <PlayerLine key={p.el} p={p} names={names} onOpen={onOpen} />
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

export function FixturesTab({ gw, managers, onOpen, now }: Props) {
  const t = useT();
  const { locale } = useLocale();
  const file = useGwFile(gw);
  const [tick, setTick] = useState(() => new Date());
  useEffect(() => {
    if (now) return;
    const t = window.setInterval(() => setTick(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, [now]);
  const clock = now ?? tick;
  const names = useMemo(() => new Map(managers.map((m) => [m.id, m.team_name])), [managers]);
  const days = useMemo(() => {
    if (file.state !== 'ready' || !file.file) return null;
    const initials = ownerInitials(managers);
    const owners = new Map(managers.map((m) => [m.id, { short: initials.get(m.id) ?? '?' }]));
    return fixtureDays(file.file, owners, t, locale);
  }, [file, managers, t, locale]);

  return (
    <section className="panel fx" aria-labelledby="fx-heading">
      <h2 id="fx-heading" className="panel-title">
        {t('fx.title', { gw })} <span className="card-sub">{t('fx.hint')}</span>
      </h2>
      {file.state === 'loading' && <p className="fx-note">{t('fx.loading')}</p>}
      {file.state === 'missing' && <p className="fx-note">{t('fx.missing')}</p>}
      {file.state === 'error' && <p className="fx-note">{t('fx.error')}</p>}
      {days && days.length === 0 && <p className="fx-note">{t('fx.empty')}</p>}
      {days?.map((d) => (
        <div key={d.key} className="fx-day">
          <h3 className="fx-day-head">{d.label}</h3>
          <ul className="fx-list">
            {d.fixtures.map((f) => (
              <FixtureItem key={f.id} row={f} now={clock} names={names} onOpen={onOpen} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
