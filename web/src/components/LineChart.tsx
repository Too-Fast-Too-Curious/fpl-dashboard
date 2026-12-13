import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { useT } from '../i18n/I18nProvider';
import { gapAxis, gwTicks, shortName, spreadLabels, type TeamSeries } from '../lib/charts';
import { ZONE_SIZE, type Manager } from '../lib/league';
import { clubFor, lookFor, type Supporters } from '../lib/supporters';
import { PlayerAvatar } from './PlayerAvatar';

/** Line hit width (touch target) and end-label pitch on phones. */
const TAP = 44;
/** End-label pitch from 1024px, where a pointer replaces a finger. */
const PITCH_WIDE = 28;
const WIDE = 1024;
const NARROW = 480;
const PT = 22;
const PB = 26;
const LABEL_W = 108;
const CONNECTOR = 10;
const MIN_H = 340;

interface Props {
  kind: 'position' | 'gap';
  series: TeamSeries[];
  maxGw: number;
  liveGw: number | null;
  managers: Manager[];
  supporters: Supporters;
  selected: number | null;
  compare: number | null;
  onPick: (id: number) => void;
}

function useWidth<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    setW(Math.round(el.getBoundingClientRect().width));
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Viewport (not chart) width classes: phones use finger-sized labels, desktops a tighter pitch. */
function useViewportAtLeast(px: number) {
  const q = `(min-width: ${px}px)`;
  const [on, setOn] = useState(() => typeof matchMedia === 'function' && matchMedia(q).matches);
  useEffect(() => {
    const mq = matchMedia(q);
    const f = () => setOn(mq.matches);
    f();
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, [q]);
  return on;
}

/**
 * Line chart for table position (bump) or gap to leader. Grey lines, my team in the strong color,
 * the compare team in amber. Every line has a wide invisible hit path; end labels are buttons.
 */
export function LineChart({ kind, series, maxGw, liveGw, managers, supporters, selected, compare, onPick }: Props) {
  const t = useT();
  const fmtGap = (v: number) => (v === 0 ? t('chart.lead') : `${v}`);
  const [boxRef, width] = useWidth<HTMLDivElement>(340);
  const uid = useId();
  const n = series.length;
  const wide = useViewportAtLeast(WIDE);
  const pitch = wide ? PITCH_WIDE : TAP;
  const H = Math.max(MIN_H, PT + PB + (n - 1) * pitch);
  const narrow = useViewportAtLeast(NARROW) === false;
  // On a phone the end label already shows the rank, so the position axis numbers are dropped.
  const axisNums = !(kind === 'position' && narrow);
  const PL = kind === 'position' ? (axisNums ? 22 : 8) : 38;
  const plotR = Math.max(PL + 40, width - LABEL_W - CONNECTOR);
  const x = (gw: number) => (maxGw <= 1 ? (PL + plotR) / 2 : PL + ((gw - 1) * (plotR - PL)) / (maxGw - 1));

  const minV = Math.min(0, ...series.flatMap((s) => s.values));
  const axis = gapAxis(minV);
  const y =
    kind === 'position'
      ? (p: number) => PT + ((p - 1) * (H - PT - PB)) / Math.max(1, n - 1)
      : (v: number) => PT + (-v / -axis.lo) * (H - PT - PB);

  const name = (id: number) => managers.find((m) => m.id === id)?.team_name ?? '';
  const role = (id: number) => (id === selected ? 'me' : id === compare ? 'cmp' : 'other');
  // Draw order: grey first, then compare, then mine on top.
  const rank = { other: 0, cmp: 1, me: 2 } as const;
  const ordered = [...series].sort((a, b) => rank[role(a.id)] - rank[role(b.id)]);
  const last = (s: TeamSeries) => s.values[s.values.length - 1] ?? 0;
  const labelY = spreadLabels(
    series.map((s) => y(last(s))),
    pitch,
    H,
  );
  const points = (s: TeamSeries) => s.values.map((v, i) => `${x(i + 1).toFixed(1)},${y(v).toFixed(1)}`).join(' ');

  const valueText = (v: number) =>
    kind === 'position' ? t('chart.value_position', { v }) : v === 0 ? t('chart.value_leader') : t('chart.value_gap', { v: -v });
  const title = t(kind === 'position' ? 'chart.title_position' : 'chart.title_gap');
  const desc =
    t('chart.desc', { n, max: maxGw, live: liveGw ? ` (${t('common.gw_unfinished', { gw: liveGw })})` : '' }) +
    [...series]
      .sort((a, b) => (kind === 'position' ? last(a) - last(b) : last(b) - last(a)))
      .map((s) => `${name(s.id)} ${valueText(last(s))}`)
      .join(', ');

  const yTicks =
    kind === 'position'
      ? Array.from({ length: n }, (_, i) => i + 1)
      : Array.from({ length: Math.round(-axis.lo / axis.step) + 1 }, (_, i) => -i * axis.step);
  const band = n > 1 ? (H - PT - PB) / (n - 1) : 0;
  const loseFrom = Math.max(ZONE_SIZE + 1, n - ZONE_SIZE + 1);

  return (
    <figure className="lc">
      <div className="lc-box" ref={boxRef} style={{ height: H }}>
        <svg width={width} height={H} role="img" aria-labelledby={`${uid}t ${uid}d`} className={`lc-svg lc-${kind}`}>
          <title id={`${uid}t`}>{title}</title>
          <desc id={`${uid}d`}>{desc}</desc>
          {kind === 'position' && n > ZONE_SIZE && (
            <>
              <rect className="band band-win" x={PL} width={plotR - PL} y={PT - band / 2} height={band * ZONE_SIZE} />
              {loseFrom <= n && (
                <rect
                  className="band band-lose"
                  x={PL}
                  width={plotR - PL}
                  y={y(loseFrom) - band / 2}
                  height={band * (n - loseFrom + 1)}
                />
              )}
            </>
          )}
          {yTicks.map((v) => (
            <g key={v}>
              {kind === 'gap' && <line className="grid" x1={PL} x2={plotR} y1={y(v)} y2={y(v)} />}
              {(kind === 'gap' || axisNums) && (
                <text className="ax" x={PL - 6} y={y(v) + 4} textAnchor="end">
                  {v}
                </text>
              )}
            </g>
          ))}
          {gwTicks(maxGw).map((g) => (
            <text key={g} className="ax" x={x(g)} y={H - 6} textAnchor="middle">
              {g === 1 ? 'GW1' : g}
            </text>
          ))}
          {liveGw !== null && liveGw > 1 && (
            <line className="live-mark" x1={x(liveGw)} x2={x(liveGw)} y1={PT - 10} y2={H - PB + 4} />
          )}
          {/* Grey lines first; compare, then mine, each with its dots, so they sit on top. */}
          {ordered.map((s) => {
            const r = role(s.id);
            return (
              <g key={s.id}>
                <polyline className={`ln ln-${r}`} points={points(s)} />
                {r !== 'other' &&
                  s.values.map((v, i) => (
                    <circle
                      key={i}
                      className={`dot dot-${r}${liveGw === i + 1 ? ' dot-live' : ''}`}
                      cx={x(i + 1)}
                      cy={y(v)}
                      r={3.5}
                    />
                  ))}
              </g>
            );
          })}
          {series.map((s, i) => (
            <path
              key={s.id}
              className="connector"
              d={`M${plotR + 2},${y(last(s))} L${plotR + CONNECTOR},${labelY[i]}`}
            />
          ))}
          {ordered.map((s) => (
            <polyline key={s.id} className="hit" points={points(s)} strokeWidth={TAP} onClick={() => onPick(s.id)} />
          ))}
        </svg>
        <div className="lc-labels" style={{ left: plotR + CONNECTOR, '--lc-pitch': `${pitch}px` } as CSSProperties}>
          {series.map((s, i) => {
            const v = last(s);
            const r = role(s.id);
            return (
              <button
                key={s.id}
                type="button"
                className={`lc-label lab-${r}`}
                style={{ top: labelY[i]! - pitch / 2 }}
                aria-pressed={r !== 'other'}
                aria-label={`${name(s.id)} ${valueText(v)}${r === 'me' ? ` (${t('chart.label_selected')})` : r === 'cmp' ? ` (${t('chart.label_compared')})` : ''}`}
                onClick={() => onPick(s.id)}
              >
                <PlayerAvatar code={clubFor(supporters, s.id)?.code ?? null} look={lookFor(supporters, s.id)} size={20} />
                <span className="lc-name">{shortName(name(s.id))}</span>
                <span className="lc-val num">{kind === 'position' ? v : fmtGap(v)}</span>
              </button>
            );
          })}
        </div>
      </div>
      {/* A table ignores width: 1px, so the visually hidden wrapper is a div. */}
      <div className="sr-only">
      <table>
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">{t('chart.table_team')}</th>
            {Array.from({ length: maxGw }, (_, i) => (
              <th key={i} scope="col">
                GW{i + 1}
                {liveGw === i + 1 ? ` (${t('common.unfinished')})` : ''}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {series.map((s) => (
            <tr key={s.id}>
              <th scope="row">{name(s.id)}</th>
              {s.values.map((v, i) => (
                <td key={i}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </figure>
  );
}
