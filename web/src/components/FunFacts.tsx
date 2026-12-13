import { Activity, ArrowLeftRight, Coffee, Crown, Scale, Sparkles, TrendingDown, TrendingUp, Wallet, type LucideIcon } from 'lucide-react';
import { useLocale, useT, type TFn } from '../i18n/I18nProvider';
import { formatNumber } from '../i18n/format';
import type { Locale } from '../i18n/translate';
import { ZONE_SIZE } from '../lib/league';
import type { FunFact, FunFactKind } from '../lib/funFacts';

interface Props {
  facts: FunFact[];
  completedGw: number;
}

const ICON: Readonly<Record<FunFactKind, LucideIcon>> = {
  top_score: TrendingUp,
  low_score: TrendingDown,
  hits: ArrowLeftRight,
  win_streak: Coffee,
  pay_streak: Wallet,
  captain_haul: Crown,
  consistent: Activity,
  closest_call: Scale,
};

/** Zone tint for the icon: good news green, bad news red, the rest neutral. */
const TONE: Readonly<Record<FunFactKind, 'win' | 'lose' | 'even'>> = {
  top_score: 'win',
  low_score: 'lose',
  hits: 'lose',
  win_streak: 'win',
  pay_streak: 'lose',
  captain_haul: 'win',
  consistent: 'even',
  closest_call: 'even',
};

const oneDecimal = (n: number, locale: Locale) => formatNumber(Math.round(n * 10) / 10, locale);

interface View {
  team: string;
  meta: string;
  value: string;
  unit: string;
}

function view(f: FunFact, t: TFn, locale: Locale): View {
  const pts = t('common.pts');
  const num = (n: number) => formatNumber(n, locale);
  switch (f.kind) {
    case 'top_score':
    case 'low_score':
      return { team: f.who.team_name, meta: t('fun.meta_gw', { name: f.who.player_name, gw: f.gw }), value: num(f.value), unit: pts };
    case 'captain_haul':
      return { team: f.who.team_name, meta: t('fun.meta_captain', { name: f.who.player_name, gw: f.gw }), value: num(f.value), unit: pts };
    case 'hits':
      return { team: f.who.team_name, meta: t('fun.meta_hits', { name: f.who.player_name }), value: num(-f.value), unit: pts };
    case 'win_streak':
    case 'pay_streak':
      return {
        team: f.who.team_name,
        meta: t('fun.meta_streak', { name: f.who.player_name, from: f.from, to: f.to }),
        value: num(f.value),
        unit: 'GW',
      };
    case 'consistent':
      return {
        team: f.who.team_name,
        meta: t('fun.meta_consistent', { name: f.who.player_name, mean: oneDecimal(f.mean, locale), n: f.gws }),
        value: `±${oneDecimal(f.value, locale)}`,
        unit: pts,
      };
    case 'closest_call':
      return {
        team: f.above.team_name,
        meta: t(f.value === 0 ? 'fun.meta_closest_tb' : 'fun.meta_closest', {
          rank: ZONE_SIZE,
          below: f.below.team_name,
          gw: f.gw,
        }),
        value: num(f.value),
        unit: pts,
      };
  }
}

/** Season fun facts card; renders nothing when there is no fact to show. */
export function FunFacts({ facts, completedGw }: Props) {
  const t = useT();
  const { locale } = useLocale();
  if (facts.length === 0) return null;
  return (
    <section className="card fun" aria-labelledby="fun-heading">
      <h2 id="fun-heading" className="panel-title fun-title">
        <Sparkles size={16} aria-hidden="true" />
        {t('fun.title')} <span className="card-sub num">GW1–GW{completedGw}</span>
      </h2>
      <ul className="fun-list" aria-label={t('fun.list_aria', { gw: completedGw })}>
        {facts.map((f) => {
          const Icon = ICON[f.kind];
          const v = view(f, t, locale);
          return (
            <li key={f.kind} className={`fact zone-${TONE[f.kind]}`}>
              <span className="fact-ic" aria-hidden="true">
                <Icon size={18} />
              </span>
              <span className="fact-body">
                <span className="fact-label">{t(`fun.${f.kind}`)}</span>
                <span className="fact-team">{v.team}</span>
                <span className="fact-meta">{v.meta}</span>
              </span>
              <span className="fact-val num">
                {v.value}
                <small>{v.unit}</small>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
