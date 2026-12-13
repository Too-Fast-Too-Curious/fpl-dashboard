import { Info } from 'lucide-react';
import { formatSigned } from '../lib/format';
import { FORM_LETTER, type FormEntry, type SeasonRow, type Zone } from '../lib/league';
import { clubFor, lookFor, type Supporters } from '../lib/supporters';
import { PlayerAvatar } from './PlayerAvatar';
import { ZONES } from './zones';

interface Props {
  rows: SeasonRow[];
  completedGw: number;
  liveGw: number | null;
  form: ReadonlyMap<number, FormEntry[]>;
  supporters: Supporters;
}

function balanceZone(b: number): Zone {
  return b > 0 ? 'win' : b < 0 ? 'lose' : 'even';
}

function FormGuide({ entries }: { entries: FormEntry[] }) {
  if (entries.length === 0) return null;
  const text = entries.map((e) => `GW${e.gw} ${ZONES[e.zone].label}`).join(', ');
  return (
    <span className="form" role="img" aria-label={`ฟอร์ม ${entries.length} GW ล่าสุด: ${text}`}>
      {entries.map((e, i) => (
        <span
          key={e.gw}
          className={`f f-${e.zone}${i === entries.length - 1 ? ' last' : ''}`}
          title={`GW${e.gw} ${ZONES[e.zone].label}`}
        >
          {FORM_LETTER[e.zone]}
        </span>
      ))}
    </span>
  );
}

export function SeasonPanel({ rows, completedGw, liveGw, form, supporters }: Props) {
  return (
    <section className="panel" aria-labelledby="season-heading">
      <h2 id="season-heading" className="panel-title">
        ค่ากาแฟทั้งฤดูกาล <span className="card-sub num">GW1–GW{completedGw}</span>
      </h2>
      {liveGw !== null && (
        <p className="note">
          <Info size={16} aria-hidden="true" />
          <span>ยังไม่นับ GW{liveGw} เพราะยังแข่งไม่จบ</span>
        </p>
      )}
      <p className="form-legend">
        ฟอร์ม 5 GW ล่าสุด: <b>F</b> กินฟรี · <b>E</b> เสมอตัว · <b>P</b> จ่าย · วงกรอบ = ล่าสุด
      </p>
      <ol className="rows">
        {rows.map((s) => {
          const z = balanceZone(s.balance);
          return (
            <li key={s.id} className={`row srow zone-${z}`}>
              <span className="rank num" aria-label={`อันดับ ${s.rank}`}>
                {s.rank}
              </span>
              <PlayerAvatar code={clubFor(supporters, s.id)?.code ?? null} look={lookFor(supporters, s.id)} />
              <span className="who">
                <span className="team">{s.team_name}</span>
                <FormGuide entries={form.get(s.id) ?? []} />
              </span>
              <span className="cups-col">
                <span className={`cups num b-${z}`}>
                  {formatSigned(s.balance)}
                  <small>แก้ว</small>
                </span>
                <span className="tally num" aria-hidden="true">
                  F{s.free} E{s.even} P{s.paid}
                </span>
                <span className="sr-only">
                  ทั้งฤดูกาล กินฟรี {s.free} เสมอตัว {s.even} จ่าย {s.paid}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
