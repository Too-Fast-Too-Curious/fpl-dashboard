import { Info } from 'lucide-react';
import { useLocale, useT, type TFn } from '../i18n/I18nProvider';
import { formatSigned } from '../i18n/format';
import { FORM_LETTER, type FormEntry, type SeasonRow, type Zone } from '../lib/league';
import type { Supporters } from '../lib/supporters';
import { ManagerIcon } from './ManagerIcon';
import { ProfileButton } from './ProfileButton';
import { zoneText } from './zones';

interface Props {
  rows: SeasonRow[];
  completedGw: number;
  liveGw: number | null;
  form: ReadonlyMap<number, FormEntry[]>;
  supporters: Supporters;
  /** Open a manager's profile. */
  onProfile: (managerId: number) => void;
}

function balanceZone(b: number): Zone {
  return b > 0 ? 'win' : b < 0 ? 'lose' : 'even';
}

function FormGuide({ entries, t }: { entries: FormEntry[]; t: TFn }) {
  if (entries.length === 0) return null;
  const text = entries.map((e) => `GW${e.gw} ${zoneText(e.zone, t).label}`).join(', ');
  return (
    <span className="form" role="img" aria-label={t('season.form_aria', { n: entries.length, text })}>
      {entries.map((e, i) => (
        <span
          key={e.gw}
          className={`f f-${e.zone}${i === entries.length - 1 ? ' last' : ''}`}
          title={`GW${e.gw} ${zoneText(e.zone, t).label}`}
        >
          {FORM_LETTER[e.zone]}
        </span>
      ))}
    </span>
  );
}

export function SeasonPanel({ rows, completedGw, liveGw, form, supporters, onProfile }: Props) {
  const t = useT();
  const { locale } = useLocale();
  return (
    <section className="panel" aria-labelledby="season-heading">
      <h2 id="season-heading" className="panel-title">
        {t('season.title')} <span className="card-sub num">GW1–GW{completedGw}</span>
      </h2>
      {liveGw !== null && (
        <p className="note">
          <Info size={16} aria-hidden="true" />
          <span>{t('season.not_counted', { gw: liveGw })}</span>
        </p>
      )}
      <p className="form-legend">
        {t('season.form_legend')} <b>F</b> {t('zone.win')} · <b>E</b> {t('zone.even')} · <b>P</b> {t('zone.lose')} ·{' '}
        {t('season.form_latest')}
      </p>
      <ol className="rows">
        {rows.map((s) => {
          const z = balanceZone(s.balance);
          return (
            <li key={s.id} className={`row srow zone-${z}`}>
              <span className="rank num" aria-label={t('week.rank_aria', { rank: s.rank })}>
                {s.rank}
              </span>
              <ManagerIcon id={s.id} supporters={supporters} />
              <span className="who">
                <span className="team">{s.team_name}</span>
                <FormGuide entries={form.get(s.id) ?? []} t={t} />
              </span>
              <span className="cups-col">
                <span className={`cups num b-${z}`}>
                  {formatSigned(s.balance, locale)}
                  <small>{t('season.cups')}</small>
                </span>
                <span className="tally num" aria-hidden="true">
                  F{s.free} E{s.even} P{s.paid}
                </span>
                <span className="sr-only">
                  {t('season.summary_sr', { free: s.free, even: s.even, paid: s.paid })}
                </span>
              </span>
              <ProfileButton id={s.id} team={s.team_name} onProfile={onProfile} />
            </li>
          );
        })}
      </ol>
    </section>
  );
}
