import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { shortName, type CalendarCell, type CoffeeCalendar as Calendar } from '../lib/charts';
import { FORM_LETTER, type Manager } from '../lib/league';
import { clubFor, lookFor, type Supporters } from '../lib/supporters';
import { PlayerAvatar } from './PlayerAvatar';
import { ZONES, ZONE_ORDER } from './zones';

/** Rows shown before "ดูทั้งฤดูกาล". */
const RECENT = 8;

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
 * Cells show net points on the zone color; tapping one opens a details sheet that names the zone.
 */
export function CoffeeCalendar({ calendar, managers, supporters, selected, compare, onPick }: Props) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<Open | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  useAppHeaderHeight();

  const rows = all ? calendar.rows : calendar.rows.slice(0, RECENT);
  const name = (id: number) => managers.find((m) => m.id === id)?.team_name ?? '';
  const col = (id: number) => (id === selected ? ' col-me' : id === compare ? ' col-cmp' : '');

  return (
    <div className="cal-wrap">
      <p className="cal-legend" aria-label="ความหมายของสี">
        {ZONE_ORDER.map((z) => (
          <span key={z} className="cal-key">
            <span className={`f f-${z}`} aria-hidden="true">
              {FORM_LETTER[z]}
            </span>
            {ZONES[z].label}
          </span>
        ))}
        <span className="cal-key muted">ตัวเลข = net · แตะช่องดูรายละเอียด</span>
      </p>
      <table className="cal">
        <caption className="sr-only">
          ปฏิทินกาแฟ: แต้ม net ของแต่ละทีมในแต่ละ GW, GW ล่าสุดอยู่บน, สีของช่องคือโซน กินฟรี เสมอตัว หรือจ่าย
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
                  <span className="cal-name">{shortName(m.team_name)}</span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.gw} className={r.live ? 'is-live' : undefined}>
              <th scope="row" className="cal-gw num">
                {r.gw}
                {r.live && <span className="cal-live">LIVE</span>}
              </th>
              {r.cells.map((c) => (
                <td key={c.id} className={`cal-td${col(c.id)}`}>
                  <button
                    type="button"
                    className={`cal-cell zone-${c.zone}`}
                    aria-haspopup="dialog"
                    aria-label={`${name(c.id)} GW${r.gw}${r.live ? ' ยังไม่จบ' : ''}: net ${c.net}, ${ZONES[c.zone].label}`}
                    onClick={(e) => {
                      trigger.current = e.currentTarget;
                      setOpen({ gw: r.gw, live: r.live, cell: c });
                    }}
                  >
                    {c.net}
                  </button>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="cal-gw">
              รวม
            </th>
            {calendar.tally.map((t) => (
              <td key={t.id} className={`cal-tf${col(t.id)}`}>
                <span aria-hidden="true">
                  <span className="b-win">F{t.free}</span>
                  <span className="b-even">E{t.even}</span>
                  <span className="b-lose">P{t.paid}</span>
                </span>
                <span className="sr-only">
                  {name(t.id)} ทั้งฤดูกาล กินฟรี {t.free} เสมอตัว {t.even} จ่าย {t.paid}
                </span>
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
      {calendar.rows.length > RECENT && (
        <button type="button" className="link-btn cal-more" aria-expanded={all} onClick={() => setAll((a) => !a)}>
          {all ? `ดูแค่ ${RECENT} GW ล่าสุด` : `ดูทั้งฤดูกาล (${calendar.rows.length} GW)`}
        </button>
      )}
      {open && (
        <CellSheet
          open={open}
          team={name(open.cell.id)}
          supporters={supporters}
          onClose={(restore) => {
            setOpen(null);
            if (restore) trigger.current?.focus();
          }}
        />
      )}
    </div>
  );
}

function CellSheet({
  open,
  team,
  supporters,
  onClose,
}: {
  open: Open;
  team: string;
  supporters: Supporters;
  onClose: (restoreFocus: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  const { cell, gw, live } = open;

  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current(true);
    };
    // Outside tap closes without moving focus back (the tap may land on another cell).
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close.current(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  const z = ZONES[cell.zone];
  return (
    <div ref={ref} className={`sheet zone-${cell.zone}`} role="dialog" aria-modal="false" aria-labelledby="sheet-title">
      <div className="sheet-head">
        <PlayerAvatar code={clubFor(supporters, cell.id)?.code ?? null} look={lookFor(supporters, cell.id)} size={36} />
        <div className="sheet-title-wrap">
          <h3 id="sheet-title" className="sheet-title">
            {team}
          </h3>
          <p className="sheet-sub num">
            GW{gw} · อันดับ {cell.rank} ของสัปดาห์{live && <span className="cal-live">LIVE</span>}
          </p>
        </div>
        <button ref={closeRef} type="button" className="icon-btn" aria-label="ปิด" onClick={() => onClose(true)}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <dl className="sheet-grid num">
        <div>
          <dt>net</dt>
          <dd>{cell.net}</dd>
        </div>
        <div>
          <dt>raw</dt>
          <dd>{cell.raw}</dd>
        </div>
        <div>
          <dt>hit</dt>
          <dd className={cell.hit ? 'hit' : undefined}>{cell.hit ? `-${cell.hit}` : 0}</dd>
        </div>
        <div className="sheet-zone">
          <dt>โซน</dt>
          <dd>
            <span className={`f f-${cell.zone}`} aria-hidden="true">
              {FORM_LETTER[cell.zone]}
            </span>
            {z.label} <small>{z.sub}</small>
            {live && <small> (ชั่วคราว)</small>}
          </dd>
        </div>
      </dl>
    </div>
  );
}
