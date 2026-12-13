import type { SquadRow, SquadView } from '../lib/squad';
import { armband, autosubMark, pointsText, shownPoints } from '../lib/squadSheet';
import { lookFor, type Supporters } from '../lib/supporters';
import { PlayerAvatar } from './PlayerAvatar';
import { PlImage } from './PlImage';
import './squadSheet.css';

function Card({ r, bench, supporters }: { r: SquadRow; bench: boolean; supporters: Supporters }) {
  const band = armband(r);
  const mark = autosubMark(r.autosub);
  const pts = pointsText(shownPoints(r, bench));
  const label = [
    r.name,
    `${pts} แต้ม`,
    band.badge === 'C' ? 'กัปตัน' : band.badge === 'V' ? 'รองกัปตัน' : '',
    band.mult ?? '',
    mark?.label ?? '',
  ]
    .filter(Boolean)
    .join(' ');
  const cls = ['lp-card'];
  if (r.autosub === 'out') cls.push('lp-out');
  if (bench && r.autosub !== 'in') cls.push('lp-dim');
  return (
    <li className={cls.join(' ')} aria-label={label}>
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
    </li>
  );
}

/** Pitch layout: XI rows GK/DEF/MID/FWD, bench row under it. Bench Boost: all 15 on the pitch, no bench row. */
export function LineupPitch({ view, supporters }: { view: SquadView; supporters: Supporters }) {
  const bb = view.bench.length === 0;
  return (
    <div className="lp">
      <div className="lp-pitch">
        {bb && <p className="lp-bb">Bench Boost</p>}
        {view.xi.map(
          (g) =>
            g.rows.length > 0 && (
              <ul key={g.pos} className="lp-line" aria-label={g.label}>
                {g.rows.map((r) => (
                  <Card key={r.el} r={r} bench={false} supporters={supporters} />
                ))}
              </ul>
            ),
        )}
      </div>
      {!bb && (
        <div className="lp-benchwrap">
          <h3 className="lp-benchh">ตัวสำรอง</h3>
          <ul className="lp-line lp-benchrow" aria-label="Bench">
            {view.bench.map((r) => (
              <Card key={r.el} r={r} bench supporters={supporters} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
