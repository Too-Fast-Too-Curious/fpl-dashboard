import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  Armchair, Bot, ChevronLeft, ChevronRight, ChevronsRight, Coffee, Copyright, Crown, Dices, Flame, HandCoins, Laugh, Star,
  Swords, TrendingDown, TrendingUp, Trophy, X, type LucideIcon,
} from 'lucide-react';
import { useLocale, useT, type StringKey } from '../i18n/I18nProvider';
import { formatSigned } from '../i18n/format';
import { FORM_LETTER, type Zone } from '../lib/league';
import { drawTitle, titleStats, type Recap, type RecapManager, type RecapPlayer } from '../lib/recap';
import { clubFor, type Supporters } from '../lib/supporters';
import { ManagerFull, ManagerIcon } from './ManagerIcon';
import './recap.css';

const ZONE: Record<RecapManager['weeks'][number]['zone'], Zone> = { free: 'win', even: 'even', pay: 'lose' };
const SHIRT = 'M11 3 L5 6 L1 12 L5.5 15.5 L8 13 L8 29 L24 29 L24 13 L26.5 15.5 L31 12 L27 6 L21 3 Q16 7 11 3 Z';
const NEUTRAL: [string, string] = ['#6B7280', '#FFFFFF'];
const FLOP_MIN = 6;
const SPIN_STEPS = 9;
const SPIN_MS = 90;

interface Props {
  recap: Recap;
  id: number;
  supporters: Supporters;
  onClose: () => void;
}

/** Full-screen story of a manager's year: swipeable cards, the last one with a title drawn at random. */
export function RecapView({ recap, id, supporters, onClose }: Props) {
  const t = useT();
  const { locale } = useLocale();
  const m = recap.managers[id]!;
  const count = Object.keys(recap.managers).length;
  const track = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState(0);
  const [title, setTitle] = useState(() => Math.floor(Math.random() * m.titles.length));
  const [spinning, setSpinning] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cards = () => [...(track.current?.children ?? [])] as HTMLElement[];
  const show = (i: number) => {
    const card = cards()[i];
    const el = track.current;
    if (!card || !el) return;
    el.scrollTo?.({ left: card.offsetLeft - (el.clientWidth - card.offsetWidth) / 2, behavior: reduced() ? 'auto' : 'smooth' });
    setAt(i);
  };
  const total = m.sold ? 10 : 9;
  const step = (dir: 1 | -1) => show(Math.min(total - 1, Math.max(0, at + dir)));
  const onScroll = () => {
    const el = track.current;
    if (!el) return;
    const mid = el.scrollLeft + el.clientWidth / 2;
    const off = cards().map((c) => Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid));
    setAt(off.indexOf(Math.min(...off)));
  };

  const draw = () => {
    show(total - 1);
    if (reduced()) {
      setTitle((v) => drawTitle(m.titles.length, v));
      return;
    }
    clearTimeout(timer.current);
    setSpinning(true);
    let left = SPIN_STEPS;
    const tick = () => {
      setTitle((v) => drawTitle(m.titles.length, v));
      left -= 1;
      if (left > 0) timer.current = setTimeout(tick, SPIN_MS + (SPIN_STEPS - left) * 18);
      else setSpinning(false);
    };
    tick();
  };

  // On top of the profile sheet: make it inert and take the keys before its own handler sees them.
  const keys = useRef({ step, onClose });
  keys.current = { step, onClose };
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const sheet = document.querySelector<HTMLElement>('.sq-root');
    if (sheet) sheet.inert = true;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape') keys.current.onClose();
      else if (e.key === 'ArrowRight') keys.current.step(1);
      else if (e.key === 'ArrowLeft') keys.current.step(-1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      clearTimeout(timer.current);
      if (sheet) sheet.inert = false;
      opener?.focus();
    };
  }, []);

  const pts = t('common.pts');
  const span = `GW${recap.first_gw}–GW${recap.last_gw}`;
  const weeks = m.weeks.length;
  const balance = m.free - m.paid;
  const best = m.top[0]!;
  const bestCaptain = m.captains.find((c) => c.name === best.name)?.weeks;
  const benchWeek = m.weeks.find((w) => w.gw === m.bench_worst.gw)!;
  const victimEven = m.victim.wins * 2 <= weeks;
  const teamOf = (other: number) => recap.managers[other]?.team_name ?? '';
  const club = clubFor(supporters, id);
  const portrait = <ManagerFull id={id} supporters={supporters} />;
  const shirt = (code: string, size: number) => <Shirt code={code} colours={recap.clubs[code]} size={size} />;
  const rows = (list: RecapPlayer[], zone: (i: number) => Zone, rank: (i: number) => string, note: (i: number) => string) => (
    <ul className="rows">
      {list.map((p, i) => (
        <li key={`${p.name}${i}`} className={`row rc-row zone-${zone(i)}`}>
          <span className="rank num" aria-hidden="true">{rank(i)}</span>
          {shirt(p.club, 36)}
          <span className="who">
            <b>{p.name}</b>
            <small>{note(i)}</small>
          </span>
          <span className="rc-tile num">{p.pts}</span>
        </li>
      ))}
    </ul>
  );

  const facts: [string, string, string, number][] = [
    ...(m.secret ? [['🕵️', t('recap.secret'), t('recap.secret_sub', { name: m.secret.name }), m.secret.pts] as [string, string, string, number]] : []),
    m.own_club && m.own_club !== m.fan.club
      ? ['💋', t('recap.cheat', { own: m.own_club }), t('recap.cheat_sub', { own: m.own_club, club: m.fan.club, v: m.own_picks }), m.fan.picks]
      : ['🫶', t('recap.fan', { club: m.fan.club }), t('recap.fan_sub', { club: m.fan.club }), m.fan.picks],
    ['🟨', t('recap.cards'), t('recap.cards_sub'), m.cards],
  ];
  if (m.flop.weeks >= FLOP_MIN) facts.push(['💔', t('recap.flop'), t('recap.flop_sub', { name: m.flop.name }), m.flop.weeks]);
  else if (m.near) facts.push(['😱', t('recap.near'), t(m.near.pts ? 'recap.near_sub' : 'recap.near_tie', { gw: m.near.gw }), m.near.pts]);

  const titleId = m.titles[title]!;
  const vars = { name: titleId === 'sold' ? (m.sold?.out[0]?.name ?? '') : m.flop.name, club: m.fan.club, own: m.own_club ?? '', captain: m.captains[0]!.name, gw: m.bench_worst.gw };
  const part = (p: 'a' | 'b' | 'sub') => t(`recap.t.${titleId}.${p}` as StringKey, vars);

  const list: ReactNode[] = [
    <Card key="cover" look="full" label={t('recap.aria', { year: recap.year, team: m.team_name })}>
      <div className="rc-photo">{portrait}</div>
      <div className="rc-top">
        <Tag icon={Trophy}>COFFEE CUP</Tag>
        <p className="rc-year">
          RECAP
          <b>{recap.year}!</b>
        </p>
      </div>
      <div className="rc-btm">
        <p className={`rc-name${m.team_name.length > 14 ? ' long' : ''}`}>{m.team_name}</p>
        <p className="rc-sub">
          {m.player_name}
          {club && ` · ${club.name}`}
        </p>
        <div className="rc-strip">
          <span className="pf-pts num">
            {m.points}
            <small>{pts}</small>
          </span>
          <span className="pf-place">
            <b className="num">{t('recap.place', { rank: m.place, n: count })}</b>
            <span className="num">{span}</span>
          </span>
          <ChevronsRight size={30} aria-hidden="true" />
        </div>
      </div>
    </Card>,

    <Card key="coffee" look={balance < 0 ? 'red' : 'green'}>
      <Head tag="COFFEE" icon={Coffee} big={formatSigned(balance, locale)} unit={t('recap.cups')} art={<div className="rc-face">{portrait}</div>}
        sub={balance < 0 ? t('recap.paid_sub', { v: m.paid, n: weeks }) : t('recap.free_sub', { v: m.free, n: weeks })} />
      <Body>
        <div>
          <div className="pf-split" aria-hidden="true">
            {([['win', m.free], ['even', m.even], ['lose', m.paid]] as const).map(([z, n]) => n > 0 && <span key={z} className={`pf-${z}`} style={{ flexGrow: n }} />)}
          </div>
          <ul className="pf-key">
            {([['win', m.free], ['even', m.even], ['lose', m.paid]] as const).map(([z, n]) => (
              <li key={z}>
                <i className={`pf-${z}`} aria-hidden="true" />
                {t(`zone.${z}`)} <b className="num">{n}</b>
              </li>
            ))}
          </ul>
        </div>
        <div className="rc-dots" aria-hidden="true">
          {m.weeks.map((w) => (
            <span key={w.gw}>
              <i className={`f f-${ZONE[w.zone]}`}>{FORM_LETTER[ZONE[w.zone]]}</i>
              <small>GW{w.gw}</small>
            </span>
          ))}
        </div>
        <Note icon={Flame} tone="fire" title={t('recap.streak')}>
          {t('recap.streak_sub', { v: m.streak.weeks, firsts: m.firsts })}
        </Note>
      </Body>
    </Card>,

    <Card key="best" look="navy">
      <Head tag="BEST WEEK" icon={TrendingUp} big={m.best_points} unit={pts} sub={t('recap.best_sub', { gw: m.best_gw })} />
      <Body>
        <div className="rc-panel">
          <Title a={t('recap.weeks')} b={span} />
          <div className="rc-bars" aria-hidden="true">
            {m.weeks.map((w) => (
              <span key={w.gw}>
                <em>{w.gw === m.best_gw || w.gw === m.worst_gw ? w.net : ''}</em>
                <i className={`pf-${ZONE[w.zone]}`} style={{ height: `${(Math.max(0, w.net) / recap.max_net) * 134}px` }} />
                <small>{w.gw}</small>
              </span>
            ))}
          </div>
        </div>
        <dl className="pf-stats rc-two">
          <Stat label={t('recap.worst')} value={m.worst_points} unit={pts} note={`GW${m.worst_gw}`} />
          <Stat label={t('recap.average')} value={m.average} unit={pts} />
        </dl>
      </Body>
    </Card>,

    <Card key="player" look="green">
      <Head tag="PLAYER OF THE YEAR" icon={Star} big={<span className={`rc-player${best.name.length > 8 ? ' long' : ''}`}>{best.name}</span>}
        sub={t('recap.player_sub', { pts: best.pts }) + (bestCaptain ? ` · ${t('recap.player_captain', { v: bestCaptain })}` : '')}
        art={<div className="rc-shirt">{shirt(best.club, 150)}</div>} />
      <Body>
        <Title a={t('recap.carried')} b={t('recap.real_points')} />
        {rows(m.top, (i) => (i ? 'even' : 'win'), (i) => String(i + 1), (i) => t('recap.weeks_played', { v: m.top[i]!.weeks }))}
      </Body>
    </Card>,

    <Card key="captain" look="navy">
      <Head tag="CAPTAIN" icon={Copyright} big={m.captain_points} unit={pts} sub={t('recap.captain_sub', { rank: m.captain_place, n: count })} />
      <Body>
        <Title a={t('recap.armbands')} b={m.captains_more ? t('recap.more', { v: m.captains_more }) : span} />
        <ul className="rc-panel rc-caps">
          {m.captains.map((c) => (
            <li key={c.name}>
              {shirt(c.club, 32)}
              <span>
                <b>{c.name}</b>
                <i style={{ width: `${(c.weeks / m.captains[0]!.weeks) * 100}%` }} />
              </span>
              <strong className="num">{c.weeks}</strong>
            </li>
          ))}
        </ul>
        <dl className="pf-stats rc-two">
          <Stat label={t('recap.best')} value={m.captain_best.pts} unit={pts} note={`GW${m.captain_best.gws.join(', ')}`} />
          <Stat label={t('recap.missed')} value={m.missed} unit={pts} note={m.missed_most ? t('recap.missed_most') : ''} bad />
        </dl>
      </Body>
    </Card>,

    <Card key="bench" look="red">
      <Head tag="BENCH PAIN" icon={Armchair} big={m.bench_points} unit={pts} sub={t('recap.bench_sub')} />
      <Body>
        <Title a={t('recap.bench_worst', { gw: m.bench_worst.gw })} b={`${m.bench_worst.pts} ${pts}`} />
        {rows(m.bench_worst.players, () => 'lose', (i) => String(i + 1), () => t('recap.benched'))}
        <Note icon={TrendingDown} tone="cold" title={t('recap.bench_week')}>
          {t('recap.bench_week_sub', { net: benchWeek.net, rank: benchWeek.rank })}
        </Note>
      </Body>
    </Card>,

    <Card key="rivals" look="navy">
      <Head tag="RIVALS" icon={Swords} big={<>{m.victim.wins}<small>–{weeks - m.victim.wins}</small></>} sub={t(victimEven ? 'recap.rivals_even' : 'recap.rivals_sub')}
        art={<div className="rc-face"><ManagerFull id={m.victim.id} supporters={supporters} /></div>} />
      <Body>
        <Title a={t('recap.h2h')} b={t('recap.h2h_sub')} />
        <div className="rc-stack">
          <Versus label={t(victimEven ? 'recap.even_match' : 'recap.victim')} name={teamOf(m.victim.id)} a={m.victim.wins} b={weeks - m.victim.wins}
            icon={<ManagerIcon id={m.victim.id} supporters={supporters} size={46} />} />
          <Versus label={t('recap.rival')} name={teamOf(m.rival.id)} a={m.rival.wins} b={weeks - m.rival.wins}
            icon={<ManagerIcon id={m.rival.id} supporters={supporters} size={46} />} />
          <Versus label={t('recap.machine')} name={m.bot_draws ? t('recap.bot_draws', { v: m.bot_draws }) : t('recap.bot')} a={m.bot_wins} b={m.bot_losses}
            icon={<span className="rc-bot"><Bot size={26} aria-hidden="true" /></span>} />
        </div>
        <Note icon={Bot} tone={m.bot_diff > 0 ? 'steady' : 'sponsor'} title={t(m.bot_diff > 0 ? 'recap.bot_won' : 'recap.bot_lost')}>
          {t('recap.bot_diff', { v: Math.abs(m.bot_diff), gw: recap.bot_simulated_to })}
        </Note>
      </Body>
    </Card>,

    m.sold && (
      <Card key="sold" look="red">
        <Head tag="SOLD TOO SOON" icon={HandCoins} big={m.sold.out[0]!.pts} unit={pts} sub={t('recap.sold_sub', { name: m.sold.out[0]!.name, gw: m.sold.gw })}
          art={<div className="rc-shirt">{shirt(m.sold.out[0]!.club, 150)}</div>} />
        <Body>
          <Title a={t('recap.sold_out')} b={t('recap.that_week')} />
          {rows(m.sold.out.slice(0, 2), () => 'win', () => '↑', () => t('recap.sold_thanks'))}
          <Title a={t('recap.sold_in')} b={t('recap.that_week')} />
          {rows(m.sold.in.slice(0, 2), () => 'lose', () => '↓', () => t('recap.sold_settling'))}
          <Note icon={TrendingDown} tone="sponsor" title={t('recap.sold_loss', { v: m.sold.loss })}>
            {t('recap.sold_loss_sub')}
          </Note>
        </Body>
      </Card>
    ),

    <Card key="wtf" look="purple">
      <Head tag="WTF STATS" icon={Laugh} big={m.blanks} unit={t('recap.times')} sub={t('recap.blanks_sub')} />
      <Body>
        <Title a={t('recap.wtf')} b={t('recap.wtf_sub')} />
        <ul className="rc-stack rc-facts">
          {facts.map(([emoji, name, note, value]) => (
            <li key={emoji} className="rc-line">
              <em aria-hidden="true">{emoji}</em>
              <span>
                <b>{name}</b>
                <small>{note}</small>
              </span>
              <strong className="num">{value}</strong>
            </li>
          ))}
        </ul>
      </Body>
    </Card>,

    <Card key="title" title={titleId} look={`full rc-title${spinning ? ' spin' : ''}`}>
      <div className="rc-photo">{portrait}</div>
      <div className="rc-top">
        <Tag icon={Crown}>{t('recap.title_tag')}</Tag>
        <p className="rc-words">
          {part('a')}
          <br />
          {part('b')}
        </p>
        <p className="rc-sub">{part('sub')}</p>
      </div>
      <dl className="rc-btm rc-three">
        {titleStats(titleId, m, count).map(([value, label]) => (
          <div key={label}>
            <dd className="num">{value}</dd>
            <dt>{t(`recap.s.${label}` as StringKey, vars)}</dt>
          </div>
        ))}
      </dl>
    </Card>,
  ].filter(Boolean);

  return createPortal(
    <div className="rc-root" data-theme="light" role="dialog" aria-modal="true" aria-label={t('recap.aria', { year: recap.year, team: m.team_name })}>
      <div className="rc-bar">
        <div className="rc-steps" aria-hidden="true">
          {list.map((_, i) => <i key={i} className={i <= at ? 'on' : ''} />)}
        </div>
        <button ref={closeRef} type="button" className="rc-btn" onClick={onClose} aria-label={t('common.close')}>
          <X size={22} aria-hidden="true" />
        </button>
      </div>
      <div className="rc-track" ref={track} onScroll={onScroll}>{list}</div>
      <div className="rc-nav">
        <button type="button" className="rc-btn" onClick={() => step(-1)} disabled={at === 0} aria-label={t('recap.prev')}>
          <ChevronLeft size={24} aria-hidden="true" />
        </button>
        <button type="button" className="rc-draw" onClick={draw} disabled={spinning}>
          <Dices size={20} aria-hidden="true" /> {t('recap.draw')}
        </button>
        <button type="button" className="rc-btn" onClick={() => step(1)} disabled={at === total - 1} aria-label={t('recap.next')}>
          <ChevronRight size={24} aria-hidden="true" />
        </button>
      </div>
      <p className="sr-only" role="status">
        {!spinning && at === total - 1 ? t('recap.drawn', { title: `${part('a')} ${part('b')}` }) : ''}
      </p>
    </div>,
    document.body,
  );
}

function Card({ look, label, title, children }: { look: string; label?: string; title?: string; children: ReactNode }) {
  return <article className={`rc-card rc-${look}`} aria-label={label} data-title={title}>{children}</article>;
}

function Tag({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <p className="potw-tag">
      {children}
      <Icon size={14} aria-hidden="true" />
    </p>
  );
}

function Head({ tag, icon, big, unit, sub, art }: { tag: string; icon: LucideIcon; big: ReactNode; unit?: string; sub: string; art?: ReactNode }) {
  return (
    <header className="rc-head">
      {art}
      <Tag icon={icon}>{tag}</Tag>
      <p className="rc-big num">
        {big}
        {unit && <small>{unit}</small>}
      </p>
      <p className="rc-sub">{sub}</p>
    </header>
  );
}

const Body = ({ children }: { children: ReactNode }) => <div className="rc-body">{children}</div>;

function Title({ a, b }: { a: string; b: string }) {
  return (
    <h3 className="rc-h">
      {a} <small className="num">{b}</small>
    </h3>
  );
}

function Stat({ label, value, unit, note, bad }: { label: string; value: number; unit: string; note?: string; bad?: boolean }) {
  return (
    <div className={bad ? 'rc-bad' : undefined}>
      <dt>{label}</dt>
      <dd className="num">
        {value}
        <small>{unit}</small>
        {note && <span>{note}</span>}
      </dd>
    </div>
  );
}

function Note({ icon: Icon, tone, title, children }: { icon: LucideIcon; tone: string; title: string; children: ReactNode }) {
  return (
    <div className={`pf-badge pf-b-${tone}`}>
      <Icon size={20} aria-hidden="true" />
      <span>
        <b>{title}</b>
        <small>{children}</small>
      </span>
    </div>
  );
}

function Versus({ icon, label, name, a, b }: { icon: ReactNode; label: string; name: string; a: number; b: number }) {
  return (
    <div className="rc-line rc-vs">
      {icon}
      <span>
        <small>{label}</small>
        <b>{name}</b>
        <u aria-hidden="true">
          <i style={{ flexGrow: a }} />
          <i style={{ flexGrow: b }} />
        </u>
      </span>
      <strong className="num">
        {a}
        <small>–{b}</small>
      </strong>
    </div>
  );
}

/** Plain shirt in a club colour, not an official kit. */
function Shirt({ code, colours, size }: { code: string; colours?: [string, string]; size: number }) {
  const [body, text] = colours ?? NEUTRAL;
  return (
    <svg className="shirt" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d={SHIRT} fill={body} stroke="#00000033" strokeWidth=".6" />
      <text x="16" y="22" textAnchor="middle" className="shirt-code" fill={text}>
        {code}
      </text>
    </svg>
  );
}
