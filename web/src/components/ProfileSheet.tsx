import { lazy, Suspense, useId, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Coffee,
  Copyright,
  Crown,
  Flame,
  Repeat,
  Ruler,
  Snowflake,
  Sparkles,
  Trophy,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useT } from '../i18n/I18nProvider';
import { formatNumber, formatSigned } from '../i18n/format';
import { FORM_LETTER, type Zone } from '../lib/league';
import type { BadgeKind, Profile, Profiles } from '../lib/profile';
import { useRecap } from '../lib/recap';
import { clubFor, type Supporters } from '../lib/supporters';
import { useSheet } from '../lib/useSheet';
import { useSwipe } from '../lib/useSwipe';
import { ManagerFull } from './ManagerIcon';
import { ProfileShare } from './ProfileShare';
import { zoneText } from './zones';
import './profileSheet.css';
import './recap.css';

const RecapView = lazy(() => import('./RecapView').then((m) => ({ default: m.RecapView })));

interface Props {
  profiles: Profiles;
  id: number;
  /** GW opened by the squad button. */
  gw: number;
  supporters: Supporters;
  /** The recap is open from the start (`?recap=1`); `onRecapSeen` runs when the reader closes it. */
  recapOpen?: boolean;
  onRecapSeen?: () => void;
  /** Show another manager in the same sheet. */
  onChange: (id: number) => void;
  onSquad: (id: number) => void;
  onClose: () => void;
}

const BADGE_ICON: Readonly<Record<BadgeKind, LucideIcon>> = {
  record: Trophy,
  fire: Flame,
  champion: Crown,
  captain: Copyright,
  steady: Ruler,
  addict: Repeat,
  sponsor: Wallet,
  cold: Snowflake,
};

/** A manager's page: large portrait, season totals, badges, coffee record, records and every week. */
export function ProfileSheet({ profiles, id, gw, supporters, recapOpen: startOpen = false, onRecapSeen, onChange, onSquad, onClose }: Props) {
  const t = useT();
  const { locale } = useLocale();
  const titleId = useId();
  const { sheetRef, closeRef, grab } = useSheet(onClose, `[data-pf-row="${id}"]`);
  const { list, upTo } = profiles;
  const index = list.findIndex((p) => p.id === id);
  const go = (dir: 1 | -1) => onChange(list[(index + dir + list.length) % list.length]!.id);
  const swipe = useSwipe(go);
  const recap = useRecap();
  const [recapOpen, setRecapOpen] = useState(startOpen);
  const closeRecap = () => {
    setRecapOpen(false);
    if (startOpen) onRecapSeen?.();
  };
  const p = list[index];
  if (!p) return null;
  const club = clubFor(supporters, p.id);
  const num = (n: number) => formatNumber(Math.round(n * 10) / 10, locale);
  const pts = t('common.pts');

  const stats: { label: string; value: string; unit?: string; note?: string }[] = [
    { label: t('profile.average'), value: num(p.average), unit: pts },
    { label: t('profile.firsts'), value: num(p.firsts) },
    { label: t('profile.best'), value: p.best ? num(p.best.value) : '-', unit: pts, note: p.best ? `GW${p.best.gw}` : '' },
    { label: t('profile.worst'), value: p.worst ? num(p.worst.value) : '-', unit: pts, note: p.worst ? `GW${p.worst.gw}` : '' },
    {
      label: t('profile.streak'),
      value: num(p.streak?.value ?? 0),
      unit: 'GW',
      note: p.streak && p.streak.value > 1 ? `GW${p.streak.from}–GW${p.streak.to}` : '',
    },
    { label: t('profile.captain'), value: num(p.captainPoints), unit: pts },
    { label: t('profile.hits'), value: num(p.hits > 0 ? -p.hits : 0), unit: pts },
  ];

  return createPortal(
    <div className="sq-root">
      <div className="sq-backdrop" onClick={onClose} aria-hidden="true" />
      <div ref={sheetRef} className="sq-sheet pf-sheet" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="sq-grab" {...grab} aria-hidden="true">
          <span />
        </div>
        <button ref={closeRef} type="button" className="sq-close pf-round pf-close" onClick={onClose} aria-label={t('common.close')}>
          <X size={22} aria-hidden="true" />
        </button>
        <div key={p.id} className="sq-body pf-body" {...swipe}>
          <header className="pf-hero">
            <ManagerFull id={p.id} supporters={supporters} />
            <div className="pf-name">
              <h2 id={titleId}>{p.team_name}</h2>
              <p>
                {p.player_name}
                {club && ` · ${club.name}`}
              </p>
            </div>
          </header>
          {upTo === 0 ? (
            <p className="sq-note">{t('profile.empty')}</p>
          ) : (
            <>
              <div className="pf-total">
                <span className="pf-pts num">
                  {num(p.points)}
                  <small>{pts}</small>
                </span>
                <span className="pf-place">
                  <b className="num">{t('profile.place', { rank: p.pointsRank, n: list.length })}</b>
                  <span className="num">GW1–GW{upTo}</span>
                </span>
              </div>
              {recap?.managers[p.id] && (
                <button type="button" className="rc-open" onClick={() => setRecapOpen(true)}>
                  <Sparkles size={26} aria-hidden="true" />
                  <span>
                    <b>{t('recap.open', { year: recap.year })}</b>
                    <small>{t('recap.open_sub')}</small>
                  </span>
                  <ChevronRight size={24} aria-hidden="true" />
                </button>
              )}
              {p.badges.length > 0 && (
                <ul className="pf-badges" aria-label={t('profile.badges')}>
                  {p.badges.map((b) => {
                    const Icon = BADGE_ICON[b.kind];
                    return (
                      <li key={b.kind} className={`pf-badge pf-b-${b.kind}`}>
                        <Icon size={20} aria-hidden="true" />
                        <span>
                          <b>{t(`profile.b.${b.kind}`)}</b>
                          <small>{t(`profile.d.${b.kind}`, { v: num(b.value), gw: b.gw ?? '' })}</small>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              <CoffeeRecord p={p} />
              <dl className="pf-stats">
                {stats.map((s) => (
                  <div key={s.label}>
                    <dt>{s.label}</dt>
                    <dd className="num">
                      {s.value}
                      {s.unit && <small>{s.unit}</small>}
                      {s.note && <span>{s.note}</span>}
                    </dd>
                  </div>
                ))}
              </dl>
              <WeekBars p={p} max={profiles.maxNet} />
            </>
          )}
        </div>
        <footer className="pf-foot">
          <button type="button" className="pf-round" onClick={() => go(-1)} aria-label={t('profile.prev')}>
            <ChevronLeft size={24} aria-hidden="true" />
          </button>
          <button type="button" className="btn" onClick={() => onSquad(p.id)}>
            {t('profile.squad', { gw })}
          </button>
          <ProfileShare key={p.id} id={p.id} team={p.team_name} />
          <button type="button" className="pf-round" onClick={() => go(1)} aria-label={t('profile.next')}>
            <ChevronRight size={24} aria-hidden="true" />
          </button>
        </footer>
      </div>
      {recapOpen && recap?.managers[p.id] && (
        <Suspense fallback={null}>
          <RecapView recap={recap} id={p.id} supporters={supporters} onClose={closeRecap} />
        </Suspense>
      )}
    </div>,
    document.body,
  );
}

function CoffeeRecord({ p }: { p: Profile }) {
  const t = useT();
  const { locale } = useLocale();
  const parts: [Zone, number][] = [
    ['win', p.free],
    ['even', p.even],
    ['lose', p.paid],
  ];
  return (
    <section className="pf-sec">
      <h3>
        <span>
          <Coffee size={16} aria-hidden="true" /> {t('profile.coffee')}
        </span>
        <b className="num">
          {formatSigned(p.free - p.paid, locale)} {t('season.cups')}
        </b>
      </h3>
      <div className="pf-split" aria-hidden="true">
        {parts.map(([z, n]) => n > 0 && <span key={z} className={`pf-${z}`} style={{ flexGrow: n }} />)}
      </div>
      <ul className="pf-key">
        {parts.map(([z, n]) => (
          <li key={z}>
            <i className={`pf-${z}`} aria-hidden="true" />
            {zoneText(z, t).label} <b className="num">{n}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One bar per GW on the league's shared scale. One tab stop; arrow keys move between bars. */
function WeekBars({ p, max }: { p: Profile; max: number }) {
  const t = useT();
  const [picked, setPicked] = useState(p.weeks.length - 1);
  const week = p.weeks[picked];
  const text = (w: Profile['weeks'][number]) =>
    t('profile.week_detail', { gw: w.gw, net: w.net, rank: w.rank, zone: zoneText(w.zone, t).label });
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    const next = picked + dir;
    if (dir === 0 || next < 0 || next >= p.weeks.length) return;
    e.preventDefault();
    setPicked(next);
    (e.currentTarget.children[next] as HTMLElement | undefined)?.focus();
  };
  return (
    <section className="pf-sec">
      <h3>
        <span>{t('profile.weeks')}</span>
        <small>{t('profile.weeks_hint')}</small>
      </h3>
      <p className="pf-detail num">{week && text(week)}</p>
      <div className={`pf-bars${p.weeks.length > 20 ? ' pf-dense' : ''}`} role="group" aria-label={t('profile.weeks')} onKeyDown={onKey}>
        {p.weeks.map((w, i) => (
          <button
            key={w.gw}
            type="button"
            title={text(w)}
            aria-label={text(w)}
            aria-pressed={i === picked}
            tabIndex={i === picked ? 0 : -1}
            onClick={() => setPicked(i)}
            onPointerEnter={(e) => e.pointerType === 'mouse' && setPicked(i)}
          >
            <span className="pf-bar" aria-hidden="true">
              <i className={`pf-${w.zone}`} style={{ '--h': `${Math.max(2, (w.net / max) * 100)}%` } as CSSProperties} />
            </span>
            <span className="pf-letter" aria-hidden="true">
              {FORM_LETTER[w.zone]}
            </span>
          </button>
        ))}
      </div>
      <p className="pf-axis num" aria-hidden="true">
        <span>GW{p.weeks[0]?.gw}</span>
        <span>GW{p.weeks[p.weeks.length - 1]?.gw}</span>
      </p>
    </section>
  );
}
