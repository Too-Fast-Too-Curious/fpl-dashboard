import { Coffee } from 'lucide-react';
import { useT } from '../i18n/I18nProvider';
import type { RankedRow } from '../lib/league';
import { clubFor, type Supporters } from '../lib/supporters';
import { ManagerFull } from './ManagerIcon';
import { ProfileButton } from './ProfileButton';

interface Props {
  gw: number;
  /** Output of topOfWeek(): rank 1 plus anyone fully tied with it. */
  top: RankedRow[];
  live: boolean;
  supporters: Supporters;
  /** Open a manager's profile. */
  onProfile: (managerId: number) => void;
}

/** "Top of the week" card: rank-1 manager of the selected GW with a large moving portrait. */
export function TopOfWeek({ gw, top, live, supporters, onProfile }: Props) {
  const t = useT();
  const first = top[0];
  if (!first) return null;
  return (
    <section className="potw" aria-labelledby="potw-heading">
      <h2 id="potw-heading" className="potw-tag">
        <span lang="en">{t('potw.title', { gw })}</span>
        <Coffee size={14} strokeWidth={2.5} aria-hidden="true" />
        {live && <span className="potw-prov">({t('common.provisional')})</span>}
      </h2>
      <ul className="potw-list">
        {top.map((r) => {
          const club = clubFor(supporters, r.id);
          return (
            <li key={r.id}>
              <span className="potw-team">{r.team_name}</span>
              <span className="potw-sub">
                <span className="potw-name">{r.player_name}</span>
                {club && <span className="potw-club"> · {club.name}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="potw-pts num">
        {first.net}
        <small>{t('common.pts')}</small>
        {top.length > 1 && <span className="potw-tie">{t('potw.tie', { n: top.length })}</span>}
      </p>
      {/* key: a cartoon without a portrait replays its cheer when the GW changes */}
      <ManagerFull key={gw} id={first.id} supporters={supporters} />
      <ProfileButton id={first.id} team={first.team_name} onProfile={onProfile} />
    </section>
  );
}
