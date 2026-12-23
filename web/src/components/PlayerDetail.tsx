import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { formatDayLabel } from '../i18n/format';
import { useLocale, useT, type TFn } from '../i18n/I18nProvider';
import { bangkokTime } from '../lib/fixtures';
import type { GwFile } from '../lib/gwFile';
import {
  extraText,
  pickNote,
  playerDetail,
  statLabel,
  type DetailFixture,
  type PickNote,
  type PlayerDetail as PlayerDetailModel,
} from '../lib/playerDetail';
import type { SquadRow } from '../lib/squad';
import { lookFor, type Supporters } from '../lib/supporters';
import { pointsText } from '../lib/squadSheet';
import { PlImage } from './PlImage';
import { PlayerAvatar } from './PlayerAvatar';
import { NOT_PLAYED, PlayerPoints } from './PlayerPoints';

const FOCUSABLE = 'a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex="-1"])';
const POS = ['', 'GK', 'DEF', 'MID', 'FWD'];

interface Props {
  file: GwFile;
  el: number;
  /** The manager's pick of this player, when opened from a squad. */
  pick?: { row: SquadRow; bench: boolean };
  supporters: Supporters;
  /** Shown at the start of the body, e.g. why the bot picked the player. */
  lead?: ReactNode;
  /** Shown at the end of the body, e.g. the owners of the player when opened from the fixtures tab. */
  footer?: ReactNode;
  onClose: () => void;
}

/**
 * Player detail dialog, stacked over the squad sheet. The sheet goes inert while it is open; Escape and Tab are
 * handled here first (capture phase) so they never reach the sheet's own handlers. Focus returns to the opener.
 * Not in the URL: the browser back button closes the whole sheet, as before.
 */
export function PlayerDetailDialog({ file, el, pick, supporters, lead, footer, onClose }: Props) {
  const t = useT();
  const titleId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  });
  const d = playerDetail(file, el);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    // Opened from a squad sheet: only the sheet goes inert; from the page (fixtures tab): the app root.
    const sheet = document.querySelector<HTMLElement>('.sq-root') ?? document.getElementById('root');
    if (sheet) sheet.inert = true;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      e.stopPropagation();
      const items = [...(boxRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      if (!boxRef.current?.contains(active)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      if (sheet) sheet.inert = false;
      // A mouse click does not focus a button in Safari/Firefox on macOS: fall back to the player's button.
      const back =
        opener && opener !== document.body && opener.isConnected
          ? opener
          : (document.querySelector<HTMLElement>(`.sq-root [data-pd-el="${el}"]`) ??
            document.querySelector<HTMLElement>(`[data-pd-el="${el}"]`));
      back?.focus();
    };
  }, [el]);

  const note = pick ? pickNote(pick.row, pick.bench) : null;

  return createPortal(
    <div className="pd-root">
      <div className="pd-backdrop" onClick={onClose} aria-hidden="true" data-testid="pd-backdrop" />
      <div ref={boxRef} className="pd-box" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="pd-head">
          <PlImage
            kind="photo"
            code={d?.code ?? null}
            width={44}
            height={44}
            className="pd-photo"
            fallback={<PlayerAvatar code={null} look={lookFor(supporters, el)} size={44} />}
          />
          <div className="pd-who">
            <h3 id={titleId} className="pd-title">
              {d?.name ?? `#${el}`}
            </h3>
            <p className="pd-sub" title={d?.teamName ?? undefined}>
              <span lang="en">{d?.teamShort ?? ''}</span>
              {d && d.pos > 0 && (
                <>
                  {' · '}
                  <span lang="en">{POS[d.pos]}</span>
                </>
              )}
            </p>
          </div>
          {/* Visual summary only: the body repeats the total for screen readers. */}
          <div className="pd-total num" aria-hidden="true">
            <b>{d?.played ? pointsText(d.pts) : NOT_PLAYED}</b>
            <span>{t('common.pts')}</span>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="sq-close pd-close"
            onClick={onClose}
            aria-label={t('common.close')}
          >
            <X size={22} aria-hidden="true" />
          </button>
        </header>
        <div className="pd-body">
          {d && (
            <>
              {lead}
              {d.fixtures.length === 0 && <p className="pd-note">{t('pd.no_fixture')}</p>}
              {d.fixtures.map((fx) => (
                <FixtureBlock key={fx.id} fx={fx} showSum={d.full && d.fixtures.length > 1} t={t} />
              ))}
              {d.extras.length > 0 && <ExtraStats d={d} t={t} />}
              <p className="pd-row">
                <span>{t('pd.minutes_total')}</span>
                <span className="num">{d.played ? d.minutes : <PlayerPoints text="" played={false} />}</span>
              </p>
              <p className="pd-row pd-sum">
                <span>{t('pd.total')}</span>
                <span className="num">
                  <PlayerPoints text={pointsText(d.pts)} played={d.played} />
                </span>
              </p>
              {note && <PickLine note={note} pts={pick!.row.pts} played={d.played} t={t} />}
              {!d.full && <p className="pd-note pd-partial">{t('pd.partial_note')}</p>}
              {footer}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function statusText(fx: DetailFixture, t: TFn, locale: Parameters<typeof formatDayLabel>[1]): string {
  switch (fx.status) {
    case 'ft':
      return t('fx.status_ft');
    case 'ft_provisional':
      return `${t('fx.status_ft')} · ${t('fx.status_bonus_pending')}`;
    case 'live':
      return t('fx.status_live');
    default: {
      const ko = fx.ko ? new Date(fx.ko) : null;
      if (!ko || Number.isNaN(ko.getTime())) return t('fx.not_kicked_off');
      return `${t('fx.not_kicked_off')} · ${t('pd.ko', { time: `${formatDayLabel(ko, locale)} ${bangkokTime(ko)}` })}`;
    }
  }
}

function FixtureBlock({ fx, showSum, t }: { fx: DetailFixture; showSum: boolean; t: TFn }) {
  const { locale } = useLocale();
  const headId = useId();
  const score =
    fx.started && fx.homeScore !== null && fx.awayScore !== null
      ? `${fx.homeShort} ${fx.homeScore}–${fx.awayScore} ${fx.awayShort}`
      : null;
  return (
    <section className="pd-fx" aria-labelledby={headId}>
      <h4 id={headId} className="pd-fx-h">
        <span>
          {t('pd.vs', { team: fx.opponentShort })}{' '}
          <abbr className="pd-ha" title={t(fx.home ? 'pd.home_full' : 'pd.away_full')}>
            ({t(fx.home ? 'pd.home' : 'pd.away')})
          </abbr>
        </span>
        <span className="pd-min num">{fx.minutes !== null ? t('pd.minutes', { min: fx.minutes }) : NOT_PLAYED}</span>
      </h4>
      <p className="pd-fx-st">
        {score && (
          <span className="pd-score num" lang="en">
            {score}
          </span>
        )}
        <span>{statusText(fx, t, locale)}</span>
      </p>
      {fx.started && fx.lines.length === 0 && <p className="pd-empty">{t('pd.no_lines')}</p>}
      {fx.lines.length > 0 && (
        <table className="pd-table">
          <thead className="sr-only">
            <tr>
              <th scope="col">{t('pd.col_stat')}</th>
              <th scope="col">{t('pd.col_value')}</th>
              <th scope="col">{t('pd.col_pts')}</th>
            </tr>
          </thead>
          <tbody>
            {fx.lines.map((l, i) => (
              <tr key={`${l.id}-${i}`}>
                <th scope="row">
                  {statLabel(l.id, t)}
                  {l.provisional && <span className="pd-prov"> ({t('common.provisional')})</span>}
                </th>
                <td className="num">{l.value}</td>
                <td className="num">{l.points === null ? '' : pointsText(l.points)}</td>
              </tr>
            ))}
          </tbody>
          {showSum && fx.points !== null && (
            <tfoot>
              <tr>
                <th scope="row">{t('pd.fx_total')}</th>
                <td />
                <td className="num">{pointsText(fx.points)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      )}
    </section>
  );
}

function ExtraStats({ d, t }: { d: PlayerDetailModel; t: TFn }) {
  const headId = useId();
  return (
    <section className="pd-fx pd-extra" aria-labelledby={headId}>
      <h4 id={headId} className="pd-fx-h">
        <span>{t('pd.extra_heading')}</span>
        {d.fixtures.length > 1 && <span className="pd-min">{t('pd.extra_dgw')}</span>}
      </h4>
      <table className="pd-table">
        <thead className="sr-only">
          <tr>
            <th scope="col">{t('pd.col_stat')}</th>
            <th scope="col">{t('pd.col_value')}</th>
          </tr>
        </thead>
        <tbody>
          {d.extras.map((e) => (
            <tr key={e.id}>
              <th scope="row">{statLabel(e.id, t)}</th>
              <td className="num">{extraText(e)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function PickLine({ note, pts, played, t }: { note: PickNote; pts: number; played: boolean; t: TFn }) {
  let text: string;
  switch (note.role) {
    case 'captain':
      text = t('pd.pick_captain', { mult: note.mult, pts: pointsText(pts), total: pointsText(note.counted) });
      break;
    case 'bench':
      text = t('pd.pick_bench');
      break;
    case 'sub_in':
      text = t('pd.pick_sub_in');
      break;
    case 'sub_out':
      text = t('pd.pick_sub_out');
      break;
    default:
      text = t('pd.pick_counted');
  }
  return (
    <section className="pd-pick" aria-label={t('pd.pick_heading')}>
      <span>{text}</span>
      <span className="num">
        <PlayerPoints text={pointsText(note.counted)} played={played} />
      </span>
    </section>
  );
}
