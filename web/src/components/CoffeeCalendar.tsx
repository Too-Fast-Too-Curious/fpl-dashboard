import { Fragment, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useT } from '../i18n/I18nProvider';
import { shortName, type CalendarCell, type CoffeeCalendar as Calendar } from '../lib/charts';
import { FORM_LETTER, type Manager } from '../lib/league';
import { clubFor, lookFor, type Supporters } from '../lib/supporters';
import { PlayerAvatar } from './PlayerAvatar';
import { zoneText, ZONE_ORDER } from './zones';

/** Rows shown before "show full season". */
const RECENT = 8;
const DETAIL_ID = 'cal-detail';

interface Props {
  calendar: Calendar;
  managers: Manager[];
  supporters: Supporters;
  selected: number | null;
  compare: number | null;
  onPick: (id: number) => void;
}

interface Open {
  gw: number;
  live: boolean;
  cell: CalendarCell;
}

/** Keep the sticky table header below the sticky app header. */
function useAppHeaderHeight() {
  useEffect(() => {
    const el = document.querySelector<HTMLElement>('.app-header');
    if (!el) return;
    const set = () => document.documentElement.style.setProperty('--app-header-h', `${el.offsetHeight}px`);
    const ro = new ResizeObserver(set);
    ro.observe(el);
    set();
    return () => ro.disconnect();
  }, []);
}

/**
 * Coffee calendar: a real <table> styled as a grid. Rows = GWs (newest first), columns = teams.
 * Cells show net points on the zone color; tapping one opens an inline details row under that GW row.
 */
export function CoffeeCalendar({ calendar, managers, supporters, selected, compare, onPick }: Props) {
  const t = useT();
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<Open | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  useAppHeaderHeight();

  const rows = all ? calendar.rows : calendar.rows.slice(0, RECENT);
  const name = (id: number) => managers.find((m) => m.id === id)?.team_name ?? '';
  const col = (id: number) => (id === selected ? ' col-me' : id === compare ? ' col-cmp' : '');

  return (
    <div className="cal-wrap">
      <p className="cal-legend" aria-label={t('cal.legend_aria')}>
        {ZONE_ORDER.map((z) => (
          <span key={z} className="cal-key">
            <span className={`f f-${z}`} aria-hidden="true">
              {FORM_LETTER[z]}
            </span>
            {zoneText(z, t).label}
          </span>
        ))}
        <span className="cal-key muted">{t('cal.legend_hint')}</span>
      </p>
      <table className="cal">
        <caption className="sr-only">
          {t('cal.caption')}
        </caption>
        <thead>
          <tr>
            <th scope="col" className="cal-gw">
              GW
            </th>
            {managers.map((m) => (
              <th key={m.id} scope="col" className={`cal-th${col(m.id)}`}>
                <button
                  type="button"
                  className="cal-head"
                  aria-pressed={m.id === selected || m.id === compare}
                  aria-label={m.team_name}
                  title={m.team_name}
                  onClick={() => onPick(m.id)}
                >
                  <PlayerAvatar code={clubFor(supporters, m.id)?.code ?? null} look={lookFor(supporters, m.id)} size={28} />
                  <span className="cal-name cal-head-label cal-name-s" aria-hidden="true">
                    {shortName(m.team_name, 4)}
                  </span>
                  <span className="cal-name cal-head-label cal-name-l" aria-hidden="true">
                    {shortName(m.team_name, 6)}
                  </span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <Fragment key={r.gw}>
              <tr className={r.live ? 'is-live' : undefined}>
                <th scope="row" className="cal-gw num">
                  {r.gw}
                  {r.live && <span className="cal-live">{t('common.live')}</span>}
                </th>
                {r.cells.map((c) => {
                  const isOpen = open?.gw === r.gw && open.cell.id === c.id;
                  return (
                    <td key={c.id} className={`cal-td${col(c.id)}`}>
                      <button
                        type="button"
                        className={`cal-cell zone-${c.zone}`}
                        aria-expanded={isOpen}
                        aria-controls={isOpen ? DETAIL_ID : undefined}
                        aria-label={t(r.live ? 'cal.cell_aria_live' : 'cal.cell_aria', {
                          team: name(c.id),
                          gw: r.gw,
                          net: c.net,
                          zone: zoneText(c.zone, t).label,
                        })}
                        onClick={(e) => {
                          trigger.current = e.currentTarget;
                          setOpen(isOpen ? null : { gw: r.gw, live: r.live, cell: c });
                        }}
                      >
                        {c.net}
                      </button>
                    </td>
                  );
                })}
              </tr>
              {open?.gw === r.gw && (
                <tr className="cal-detail">
                  <td colSpan={managers.length + 1}>
                    <CellDetails
                      open={open}
                      team={name(open.cell.id)}
                      supporters={supporters}
                      onClose={() => {
                        setOpen(null);
                        trigger.current?.focus();
                      }}
                    />
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="cal-gw">
              {t('cal.total')}
            </th>
            {calendar.tally.map((tl) => (
              <td key={tl.id} className={`cal-tf${col(tl.id)}`}>
                <span aria-hidden="true">
                  <span className="b-win">F{tl.free}</span>
                  <span className="b-even">E{tl.even}</span>
                  <span className="b-lose">P{tl.paid}</span>
                </span>
                <span className="sr-only">
                  {t('cal.total_sr', { team: name(tl.id), free: tl.free, even: tl.even, paid: tl.paid })}
                </span>
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
      {calendar.rows.length > RECENT && (
        <button type="button" className="link-btn cal-more" aria-expanded={all} onClick={() => setAll((a) => !a)}>
          {all ? t('cal.show_recent', { n: RECENT }) : t('cal.show_all', { n: calendar.rows.length })}
        </button>
      )}
    </div>
  );
}

function CellDetails({
  open,
  team,
  supporters,
  onClose,
}: {
  open: Open;
  team: string;
  supporters: Supporters;
  onClose: () => void;
}) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  const { cell, gw, live } = open;

  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  // Focus moves into the row when it opens or changes cell; Escape closes it and returns focus
  // to the cell (the parent does that).
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const z = zoneText(cell.zone, t);
  return (
    <div
      ref={ref}
      id={DETAIL_ID}
      tabIndex={-1}
      className={`sheet zone-${cell.zone}`}
      role="region"
      aria-labelledby="sheet-title"
    >
      <div className="sheet-head">
        <PlayerAvatar code={clubFor(supporters, cell.id)?.code ?? null} look={lookFor(supporters, cell.id)} size={36} />
        <div className="sheet-title-wrap">
          <h3 id="sheet-title" className="sheet-title">
            {team}
          </h3>
          <p className="sheet-sub num">
            {t('cal.detail_sub', { gw, rank: cell.rank })}{live && <span className="cal-live">{t('common.live')}</span>}
          </p>
        </div>
        <button type="button" className="icon-btn" aria-label={t('common.close')} onClick={() => onClose()}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <dl className="sheet-grid num">
        <div>
          <dt>{t('common.net')}</dt>
          <dd>{cell.net}</dd>
        </div>
        <div>
          <dt>{t('common.raw')}</dt>
          <dd>{cell.raw}</dd>
        </div>
        <div>
          <dt>{t('common.hit')}</dt>
          <dd className={cell.hit ? 'hit' : undefined}>{cell.hit ? `-${cell.hit}` : 0}</dd>
        </div>
        <div className="sheet-zone">
          <dt>{t('cal.zone')}</dt>
          <dd>
            <span className={`f f-${cell.zone}`} aria-hidden="true">
              {FORM_LETTER[cell.zone]}
            </span>
            {z.label} <small>{z.sub}</small>
            {live && <small> ({t('common.provisional')})</small>}
          </dd>
        </div>
      </dl>
    </div>
  );
}
