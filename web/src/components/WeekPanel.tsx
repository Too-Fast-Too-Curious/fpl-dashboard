import { Info } from 'lucide-react';
import { useT } from '../i18n/I18nProvider';
import { topOfWeek, type RankedRow } from '../lib/league';
import { clubFor, type Supporters } from '../lib/supporters';
import { chipName, type WeekProgress } from '../lib/weekProgress';
import { ClubTag } from './ClubShirt';
import { ManagerIcon } from './ManagerIcon';
import { ProfileButton } from './ProfileButton';
import { ShareButton } from './ShareButton';
import { TopOfWeek } from './TopOfWeek';
import { zoneText, ZONE_ORDER } from './zones';

interface Props {
  gw: number;
  rows: RankedRow[];
  live: boolean;
  finishedCount: number | null;
  supporters: Supporters;
  /** Open the squad sheet for a manager. */
  onOpen: (managerId: number) => void;
  /** Open a manager's profile. */
  onProfile: (managerId: number) => void;
  /** From the GW file: players who have kicked off and the chip, per manager id; null until it loads. */
  progress?: ReadonlyMap<number, WeekProgress> | null;
  /** League name for the shareable image; without it the share button is not shown. */
  leagueName?: string;
}

export function WeekPanel({ gw, rows, live, finishedCount, supporters, onOpen, onProfile, progress, leagueName }: Props) {
  const t = useT();
  return (
    <section className="panel" aria-labelledby="week-heading">
      <TopOfWeek gw={gw} top={topOfWeek(rows)} live={live} supporters={supporters} onProfile={onProfile} />
      <div className="week-title-row">
        <h2 id="week-heading" className="panel-title">
          {t('week.title', { gw })} <span className="card-sub">{t('week.sort_note')}</span>
        </h2>
        {leagueName !== undefined && (
          <ShareButton gw={gw} rows={rows} live={live} leagueName={leagueName} supporters={supporters} />
        )}
      </div>
      {live && (
        <p className="note note-live">
          <Info size={16} aria-hidden="true" />
          <span>
            {finishedCount !== null && finishedCount > 0
              ? t('week.live_note_finished', { n: finishedCount })
              : t('week.live_note')}
          </span>
        </p>
      )}
      {ZONE_ORDER.map((zone) => {
        const zoneRows = rows.filter((r) => r.zone === zone);
        if (zoneRows.length === 0) return null;
        const { label, sub } = zoneText(zone, t);
        return (
          <div key={zone} className={`zone zone-${zone}`}>
            <h3 className="zone-header">
              {label} <small lang="en">{sub}</small>
            </h3>
            <ol className="rows" start={zoneRows[0]!.rank}>
              {zoneRows.map((r) => {
                const club = clubFor(supporters, r.id);
                const pr = progress?.get(r.id);
                return (
                  <li key={r.id} className="row">
                    <button
                      type="button"
                      className="row-btn"
                      data-sq-row={r.id}
                      aria-haspopup="dialog"
                      onClick={() => onOpen(r.id)}
                    >
                      <span className="rank num" aria-label={t('week.rank_aria', { rank: r.rank })}>
                        {r.rank}
                      </span>
                      <ManagerIcon id={r.id} supporters={supporters} />
                      <span className="who">
                        <span className="team">{r.team_name}</span>
                        <span className="meta">
                          <ClubTag club={club} />
                          <span className="meta-name">{r.player_name}</span>
                          <span className="meta-nums num">
                            {pr ? (
                              <>
                                {' · '}
                                <span
                                  className="played"
                                  title={t('week.played_title', { played: pr.played, total: pr.total })}
                                  aria-label={t('week.played_title', { played: pr.played, total: pr.total })}
                                >
                                  ({pr.played}/{pr.total})
                                </span>
                              </>
                            ) : (
                              <>
                                {' · '}
                                {t('common.raw')} {r.raw}
                              </>
                            )}
                            {r.hit > 0 && <span className="hit"> · -{r.hit}</span>}
                          </span>
                          {pr?.chipLabel && (
                            <abbr className="sq-chip row-chip" title={chipName(pr.chip, t)} aria-label={chipName(pr.chip, t)}>
                              {pr.chipLabel}
                            </abbr>
                          )}
                        </span>
                      </span>
                      <span className="pts num" aria-label={t('week.net_aria', { net: r.net })}>
                        {r.net}
                      </span>
                    </button>
                    <ProfileButton id={r.id} team={r.team_name} onProfile={onProfile} />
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
