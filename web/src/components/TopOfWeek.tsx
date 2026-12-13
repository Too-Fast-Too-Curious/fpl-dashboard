import { Coffee } from 'lucide-react';
import { useT } from '../i18n/I18nProvider';
import type { RankedRow } from '../lib/league';
import { clubFor, lookFor, type Supporters } from '../lib/supporters';
import { PlayerFull } from './PlayerAvatar';

interface Props {
  gw: number;
  /** Output of topOfWeek(): rank 1 plus anyone fully tied with it. */
  top: RankedRow[];
  live: boolean;
  supporters: Supporters;
}

/** "Top of the week" card: rank-1 manager of the selected GW with a celebrating cartoon. */
export function TopOfWeek({ gw, top, live, supporters }: Props) {
  const t = useT();
  const first = top[0];
  if (!first) return null;
  const firstClub = clubFor(supporters, first.id);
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
      {/* key: the cheer replays when the GW changes */}
      <PlayerFull key={gw} code={firstClub?.code ?? null} look={lookFor(supporters, first.id)} />
    </section>
  );
}
