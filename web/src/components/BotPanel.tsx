import { useEffect, useState, type ReactNode } from 'react';
import { Bot, ChevronLeft, ChevronRight } from 'lucide-react';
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

  // Newest first: the next GW is the row before.
  const at = current && index.state === 'ready' ? index.gws.indexOf(current) : -1;
  const newer = index.state === 'ready' ? index.gws[at - 1] : undefined;
  const older = index.state === 'ready' ? index.gws[at + 1] : undefined;
  const status = !current ? '' : !current.started ? t('bot.next') : current.final ? '' : t('bot.live');

  return (
    <section className="bot-panel" aria-labelledby="bot-title">
      <div className="bot-head">
        <div>
          <h2 id="bot-title" className="bot-title">
            <Bot size={18} aria-hidden="true" /> {t('bot.title')}
          </h2>
          {current && (
            <div className="bot-gw" role="group" aria-label={t('bot.gws')}>
              <Arrow to={older} label={t('stepper.prev')} onGo={setWanted}>
                <ChevronLeft size={20} aria-hidden="true" />
              </Arrow>
              <span aria-live="polite">
                <b className="num">GW{current.gw}</b> {status && <small>{status}</small>}
              </span>
              <Arrow to={newer} label={t('stepper.next')} onGo={setWanted}>
                <ChevronRight size={20} aria-hidden="true" />
              </Arrow>
            </div>
          )}
        </div>
        {current && bot && view && (
          <p className="bot-score">
            <b className="num">{current.started ? pointsText(view.net) : num(bot.predicted)}</b>
            <span>{t(current.started ? 'bot.points' : 'bot.predicted')}</span>
          </p>
        )}
      </div>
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
          <p className="bot-facts num">
            {[
              bot.formation,
              `£${(bot.cost / 10).toFixed(1)}m`,
              current.started ? `${t('bot.predicted')} ${num(bot.predicted)}` : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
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

/** aria-disabled, not disabled: a disabled button drops keyboard focus to the page. */
function Arrow({ to, label, onGo, children }: { to?: BotGw; label: string; onGo: (gw: number) => void; children: ReactNode }) {
  return (
    <button type="button" className="icon-btn" aria-label={label} aria-disabled={!to || undefined} onClick={() => to && onGo(to.gw)}>
      {children}
    </button>
  );
}

/** One row under the week table that opens the bot page. Nothing until the bot has a team. */
export function BotLink({ reloadKey, onOpen }: { reloadKey: number; onOpen: () => void }) {
  const t = useT();
  const { locale } = useLocale();
  const index = useBotIndex(String(reloadKey));
  const g = index.state === 'ready' ? index.gws[0] : undefined;
  if (!g) return null;
  return (
    <button type="button" className="bot-link" onClick={onOpen}>
      <Bot size={20} aria-hidden="true" />
      <b>{t('bot.title')}</b>
      <span className="num">
        GW{g.gw} · {g.started ? pointsText(g.points) : `${t('bot.predicted')} ${formatNumber(g.predicted, locale)}`}
      </span>
      <ChevronRight size={18} aria-hidden="true" />
    </button>
  );
}
