import { useT, type StringKey, type TFn } from '../i18n/I18nProvider';
import type { SquadRow, SquadView } from '../lib/squad';
import { armband, autosubMark, pointsText, shownPoints } from '../lib/squadSheet';
import { lookFor, type Supporters } from '../lib/supporters';
import { PlayerAvatar } from './PlayerAvatar';
import { PlImage } from './PlImage';
import { NOT_PLAYED } from './PlayerPoints';
import './squadSheet.css';

export type OnPick = (r: SquadRow, bench: boolean) => void;
/** Text for a card in place of the points (for example expected points before kickoff). */
export type CardValue = (r: SquadRow, bench: boolean) => { text: string; aria: string };

function Card({
  r,
  bench,
  supporters,
  t,
  onPick,
  cardValue,
}: {
  r: SquadRow;
  bench: boolean;
  supporters: Supporters;
  t: TFn;
  onPick?: OnPick;
  cardValue?: CardValue;
}) {
  const band = armband(r);
  const mark = autosubMark(r.autosub, t);
  const value = cardValue?.(r, bench);
  const pts = value ? value.text : r.played ? pointsText(shownPoints(r, bench)) : NOT_PLAYED;
  const label = [
    r.name,
    value ? value.aria : r.played ? t('sq.pts_aria', { pts }) : t('common.not_played'),
    band.badge === 'C' ? t('sq.captain') : band.badge === 'V' ? t('sq.vice') : '',
    band.mult ?? '',
    mark?.label ?? '',
  ]
    .filter(Boolean)
    .join(' ');
  const cls = ['lp-card'];
  if (r.autosub === 'out') cls.push('lp-out');
  if (bench && r.autosub !== 'in') cls.push('lp-dim');
  return (
    <li className={cls.join(' ')}>
      <button type="button" className="lp-btn" aria-label={label} data-pd-el={r.el} onClick={() => onPick?.(r, bench)}>
        <span className="lp-ph">
          <PlImage
            kind="photo"
            code={r.code}
            width={36}
            height={36}
            className="lp-photo"
            fallback={<PlayerAvatar code={null} look={lookFor(supporters, r.el)} size={36} />}
          />
          {band.badge && (
            <span className={`lp-badge lp-badge-${band.badge}`} aria-hidden="true">
              {band.badge}
            </span>
          )}
          {mark && (
            <span className={`lp-mark lp-mark-${r.autosub}`} aria-hidden="true">
              {mark.glyph}
            </span>
          )}
        </span>
        <span className="lp-name" title={r.name} aria-hidden="true">
          {r.name}
        </span>
        <span className="lp-pts num" aria-hidden="true">
          {pts}
          {band.mult && <small>{band.mult}</small>}
        </span>
      </button>
    </li>
  );
}

const POS_KEYS: StringKey[] = ['pos.gk', 'pos.def', 'pos.mid', 'pos.fwd'];

/** Pitch layout: XI rows GK/DEF/MID/FWD, bench row under it. Bench Boost: all 15 on the pitch, no bench row. */
export function LineupPitch({
  view,
  supporters,
  onPick,
  cardValue,
}: {
  view: SquadView;
  supporters: Supporters;
  onPick?: OnPick;
  cardValue?: CardValue;
}) {
  const t = useT();
  const bb = view.bench.length === 0;
  return (
    <div className="lp">
      <div className="lp-pitch">
        {bb && <p className="lp-bb">{t('chip.bboost')}</p>}
        {view.xi.map(
          (g) =>
            g.rows.length > 0 && (
              <ul key={g.pos} className="lp-line" data-pos={g.pos} aria-label={t(POS_KEYS[g.pos - 1]!)}>
                {g.rows.map((r) => (
                  <Card key={r.el} r={r} bench={false} supporters={supporters} t={t} onPick={onPick} cardValue={cardValue} />
                ))}
              </ul>
            ),
        )}
      </div>
      {!bb && (
        <div className="lp-benchwrap">
          <h3 className="lp-benchh">{t('sq.bench')}</h3>
          <ul className="lp-line lp-benchrow" aria-label={t('sq.bench')}>
            {view.bench.map((r) => (
              <Card key={r.el} r={r} bench supporters={supporters} t={t} onPick={onPick} cardValue={cardValue} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
