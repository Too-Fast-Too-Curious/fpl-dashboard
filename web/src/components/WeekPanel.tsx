import { Info } from 'lucide-react';
import { topOfWeek, type RankedRow } from '../lib/league';
import { clubFor, lookFor, type Supporters } from '../lib/supporters';
import { ClubTag } from './ClubShirt';
import { PlayerAvatar } from './PlayerAvatar';
import { TopOfWeek } from './TopOfWeek';
import { ZONES, ZONE_ORDER } from './zones';

interface Props {
  gw: number;
  rows: RankedRow[];
  live: boolean;
  finishedCount: number | null;
  supporters: Supporters;
  /** Open the squad sheet for a manager. */
  onOpen: (managerId: number) => void;
}

export function WeekPanel({ gw, rows, live, finishedCount, supporters, onOpen }: Props) {
  return (
    <section className="panel" aria-labelledby="week-heading">
      <TopOfWeek gw={gw} top={topOfWeek(rows)} live={live} supporters={supporters} />
      <h2 id="week-heading" className="panel-title">
        ผล GW {gw} <span className="card-sub">เรียงตามแต้ม net</span>
      </h2>
      {live && (
        <p className="note note-live">
          <Info size={16} aria-hidden="true" />
          <span>
            คะแนนชั่วคราว GW นี้ยังแข่งไม่จบ
            {finishedCount !== null && finishedCount > 0 && ` (จบแล้ว ${finishedCount} นัด)`} ผลอาจเปลี่ยนได้
          </span>
        </p>
      )}
      {ZONE_ORDER.map((zone) => {
        const zoneRows = rows.filter((r) => r.zone === zone);
        if (zoneRows.length === 0) return null;
        const { label, sub } = ZONES[zone];
        return (
          <div key={zone} className={`zone zone-${zone}`}>
            <h3 className="zone-header">
              {label} <small lang="en">{sub}</small>
            </h3>
            <ol className="rows" start={zoneRows[0]!.rank}>
              {zoneRows.map((r) => {
                const club = clubFor(supporters, r.id);
                return (
                  <li key={r.id} className="row">
                    <button
                      type="button"
                      className="row-btn"
                      data-sq-row={r.id}
                      aria-haspopup="dialog"
                      onClick={() => onOpen(r.id)}
                    >
                      <span className="rank num" aria-label={`อันดับ ${r.rank}`}>
                        {r.rank}
                      </span>
                      <PlayerAvatar code={club?.code ?? null} look={lookFor(supporters, r.id)} />
                      <span className="who">
                        <span className="team">{r.team_name}</span>
                        <span className="meta">
                          <ClubTag club={club} />
                          <span className="meta-name">{r.player_name}</span>
                          <span className="meta-nums num">
                            {' · '}raw {r.raw}
                            {r.hit > 0 && <span className="hit"> · -{r.hit}</span>}
                          </span>
                        </span>
                      </span>
                      <span className="pts num" aria-label={`net ${r.net} แต้ม`}>
                        {r.net}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        );
      })}
    </section>
  );
}
