import { useEffect, useState } from 'react';
import { Bot } from 'lucide-react';
import { useLocale, useT } from '../i18n/I18nProvider';
import { formatNumber, formatUpdated } from '../i18n/format';
import { BOT_ID, botInfo, pickBotGw, useBotFile, useBotIndex, type BotGw } from '../lib/botPicks';
import { squadView, type SquadRow } from '../lib/squad';
import { pointsText } from '../lib/squadSheet';
import type { Supporters } from '../lib/supporters';
import { LineupPitch, type CardValue } from './LineupPitch';
import { PlayerDetailDialog } from './PlayerDetail';
import './botPanel.css';

interface Props {
  /** GW of the page's stepper: the panel follows it when the bot has a team for it. */
  gw: number;
  supporters: Supporters;
  /** Changes when the league data is reloaded. */
  reloadKey: number;
}

/** The team the bot's algorithm picked for a GW: expected points before kickoff, real points after. */
export function BotPanel({ gw, supporters, reloadKey }: Props) {
  const t = useT();
  const { locale } = useLocale();
  const [attempt, setAttempt] = useState(0);
  const key = `${reloadKey}-${attempt}`;
  const index = useBotIndex(key);
  // null = the newest team. The stepper only takes over once it is moved.
  const [wanted, setWanted] = useState<number | null>(null);
  const [lastGw, setLastGw] = useState(gw);
  if (gw !== lastGw) {
    setLastGw(gw);
    setWanted(gw);
  }
  const current = index.state === 'ready' ? pickBotGw(index.gws, wanted) : null;
  const { state: fileState, file } = useBotFile(current?.gw ?? null, key);
  const [detail, setDetail] = useState<{ row: SquadRow; bench: boolean } | null>(null);
  useEffect(() => setDetail(null), [current?.gw]);

  const view = file ? squadView(file, BOT_ID) : null;
  const bot = file ? botInfo(file) : null;
  const state = index.state !== 'ready' ? index.state : fileState === 'ready' && !(view && bot) ? 'error' : fileState;
  const num = (n: number) => formatNumber(n, locale);

  const expected: CardValue = (r, bench) => {
    const pts = num((bot?.xp[r.el] ?? 0) * (bench ? 1 : r.mult));
    return { text: pts, aria: t('bot.xp_aria', { pts }) };
  };

  return (
    <section className="panel card bot-panel" aria-labelledby="bot-title">
      <h2 id="bot-title" className="panel-title bot-title">
        <Bot size={20} aria-hidden="true" /> {t('bot.title')}
      </h2>
      <p className="card-sub">{t('bot.sub')}</p>
      {index.state === 'ready' && current && (
        <div className="bot-gws" role="group" aria-label={t('bot.gws')}>
          {index.gws.map((g) => (
            <button key={g.gw} type="button" aria-pressed={g.gw === current.gw} onClick={() => setWanted(g.gw)}>
              <b>GW{g.gw}</b>
              <span className="num">{badge(g, t('bot.next'), t('bot.live'))}</span>
            </button>
          ))}
        </div>
      )}
      {state === 'loading' && <p className="bot-note">{t('bot.loading')}</p>}
      {state === 'missing' && <p className="bot-note">{t('bot.missing')}</p>}
      {state === 'error' && (
        <div className="bot-note" role="alert">
          <p>{t('bot.error')}</p>
          <button type="button" className="btn" onClick={() => setAttempt((n) => n + 1)}>
            {t('common.retry')}
          </button>
        </div>
      )}
      {current && file && view && bot && (
        <>
          <dl className="bot-stats">
            {current.started && (
              <div className="bot-main">
                <dt>{t('bot.points')}</dt>
                <dd className="num">{pointsText(view.net)}</dd>
              </div>
            )}
            <div className={current.started ? '' : 'bot-main'}>
              <dt>{t('bot.predicted')}</dt>
              <dd className="num">{num(bot.predicted)}</dd>
            </div>
            <div>
              <dt>{t('bot.cost')}</dt>
              <dd className="num">£{(bot.cost / 10).toFixed(1)}m</dd>
            </div>
            <div>
              <dt>{t('bot.formation')}</dt>
              <dd className="num">{bot.formation}</dd>
            </div>
          </dl>
          <LineupPitch
            view={view}
            supporters={supporters}
            onPick={(row, bench) => setDetail({ row, bench })}
            cardValue={current.started ? undefined : expected}
          />
          <p className="bot-note">
            {bot.simulated
              ? t('bot.simulated')
              : Date.parse(bot.deadline) > Date.now()
                ? t('bot.may_change', { time: formatUpdated(new Date(bot.deadline), locale) })
                : t('bot.locked')}
          </p>
          {detail && (
            <PlayerDetailDialog
              file={file}
              el={detail.row.el}
              pick={detail}
              supporters={supporters}
              onClose={() => setDetail(null)}
            />
          )}
        </>
      )}
    </section>
  );
}

function badge(g: BotGw, next: string, live: string): string {
  if (!g.started) return next;
  return g.final ? pointsText(g.points) : `${pointsText(g.points)} ${live}`;
}
