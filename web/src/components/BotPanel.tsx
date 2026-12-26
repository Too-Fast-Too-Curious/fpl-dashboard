import { useEffect, useState } from 'react';
import { Bot } from 'lucide-react';
import { useLocale, useT } from '../i18n/I18nProvider';
import { formatNumber, formatUpdated } from '../i18n/format';
import { BOT_ID, BOT_MODELS, botInfo, botReasons, useBotFile, type BotIndexState, type BotInfo, type BotModel } from '../lib/botPicks';
import { squadView, type SquadRow } from '../lib/squad';
import { pointsText } from '../lib/squadSheet';
import type { GwFile } from '../lib/gwFile';
import type { Supporters } from '../lib/supporters';
import { LineupPitch, type CardValue } from './LineupPitch';
import { PlayerDetailDialog } from './PlayerDetail';
import './botPanel.css';

interface Props {
  /** GW of the page's stepper, shared by every tab. */
  gw: number;
  index: BotIndexState;
  supporters: Supporters;
  /** Changes when the data is loaded again. */
  loadKey: string;
  onRetry: () => void;
}

/** The team the bot's algorithm picked for a GW: expected points before kickoff, real points after. */
export function BotPanel({ gw, index, supporters, loadKey, onRetry }: Props) {
  const t = useT();
  const { locale } = useLocale();
  const [model, setModel] = useState<BotModel>('B');
  const models = index.state === 'ready' ? index.models : null;
  const current = index.state === 'ready' ? (models?.[model] ?? index.gws).find((g) => g.gw === gw) : undefined;
  const { state: fileState, file } = useBotFile(current?.gw ?? null, current?.folder ?? '', loadKey);
  const [detail, setDetail] = useState<{ row: SquadRow; bench: boolean } | null>(null);
  useEffect(() => setDetail(null), [current?.gw, model]);

  const view = file ? squadView(file, BOT_ID) : null;
  const bot = file ? botInfo(file) : null;
  const state =
    index.state !== 'ready' ? index.state : !current ? 'missing' : fileState === 'ready' && !(view && bot) ? 'error' : fileState;
  const num = (n: number) => formatNumber(n, locale);

  const expected: CardValue = (r, bench) => {
    const pts = num((bot?.xp[r.el] ?? 0) * (bench ? 1 : r.mult));
    return { text: pts, aria: t('bot.xp_aria', { pts }) };
  };

  return (
    <section className="bot-panel" aria-labelledby="bot-title">
      <div className="bot-head">
        <div>
          <h2 id="bot-title" className="panel-title">
            <Bot size={18} aria-hidden="true" /> {t('bot.title')} <span className="muted num">GW{gw}</span>
          </h2>
          {current && bot && view && (
            <p className="bot-facts num">
              {[
                bot.formation,
                `£${(bot.cost / 10).toFixed(1)}m`,
                current.started ? `${t('bot.predicted')} ${num(bot.predicted)}` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </div>
        {current && bot && view && (
          <p className="bot-score">
            <b className="num">{current.started ? pointsText(view.net) : num(bot.predicted)}</b>
            <span>{t(current.started ? 'bot.points' : 'bot.predicted')}</span>
          </p>
        )}
      </div>
      {models && (
        <div className="bot-model">
          <label htmlFor="bot-model">{t('bot.model')}</label>
          <select id="bot-model" value={model} onChange={(e) => setModel(e.target.value as BotModel)}>
            {BOT_MODELS.map((m) => (
              <option key={m} value={m}>
                {t(`bot.model_${m}`)}
              </option>
            ))}
          </select>
        </div>
      )}
      {state === 'loading' && <p className="bot-note">{t('bot.loading')}</p>}
      {state === 'missing' && <p className="bot-note">{t('bot.missing')}</p>}
      {state === 'error' && (
        <div className="bot-note" role="alert">
          <p>{t('bot.error')}</p>
          <button type="button" className="btn" onClick={onRetry}>
            {t('common.retry')}
          </button>
        </div>
      )}
      {current && file && view && bot && (
        <>
          <LineupPitch
            view={view}
            supporters={supporters}
            onPick={(row, bench) => setDetail({ row, bench })}
            cardValue={current.started ? undefined : expected}
          />
          {bot.why && <p className="bot-note">{t('bot.tap')}</p>}
          <p className="bot-note">
            {bot.simulated
              ? t('bot.simulated')
              : Date.parse(bot.deadline) > Date.now()
                ? t('bot.may_change', { time: formatUpdated(new Date(bot.deadline), locale) })
                : t('bot.locked')}
          </p>
          {bot.model === 'B' && <MatchOdds file={file} bot={bot} />}
          <HowItWorks />
          {detail && (
            <PlayerDetailDialog
              file={file}
              el={detail.row.el}
              pick={detail}
              supporters={supporters}
              lead={<Why bot={bot} row={detail.row} />}
              onClose={() => setDetail(null)}
            />
          )}
        </>
      )}
    </section>
  );
}

/** The points each reason added to the player's expected points. */
function Why({ bot, row }: { bot: BotInfo; row: SquadRow }) {
  const t = useT();
  const { locale } = useLocale();
  const reasons = botReasons(bot, row.el);
  const xp = bot.xp[row.el] ?? 0;
  const signed = (n: number) => `${n < 0 ? '−' : '+'}${formatNumber(Math.abs(n), locale)}`;
  return (
    <section className="pd-fx" aria-labelledby="bot-why">
      <h4 id="bot-why" className="pd-fx-h">
        {t('bot.why')}
      </h4>
      {reasons ? (
        <table className="pd-table">
          <thead className="sr-only">
            <tr>
              <th scope="col">{t('bot.why_reason')}</th>
              <th scope="col">{t('pd.col_pts')}</th>
            </tr>
          </thead>
          <tbody>
            {reasons.map(({ id, pts }) => (
              <tr key={id}>
                <th scope="row">{t(id === 'transfers' && pts < 0 ? 'bot.why_sold' : `bot.why_${id}`)}</th>
                <td className="num">{signed(pts)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{t('bot.why_total')}</th>
              <td className="num">{formatNumber(xp, locale)}</td>
            </tr>
          </tfoot>
        </table>
      ) : (
        <p className="pd-empty">{t('bot.why_none')}</p>
      )}
      {row.captain && <p className="pd-note">{t('bot.why_captain')}</p>}
    </section>
  );
}

/** What the bookmakers expect from each match of the GW. */
function MatchOdds({ file, bot }: { file: GwFile; bot: BotInfo }) {
  const t = useT();
  const rows = file.fixtures.flatMap((f) => {
    const odds = bot.matches?.[f.id];
    return odds ? [{ f, odds }] : [];
  });
  const name = (team: number) => file.teams[team]?.short ?? '';
  return (
    <section className="bot-odds" aria-labelledby="bot-odds">
      <h3 id="bot-odds">{t('bot.odds')}</h3>
      {rows.length === 0 ? (
        <p className="bot-note">{t('bot.odds_none')}</p>
      ) : (
        <>
          <table>
            <thead>
              <tr>
                <th scope="col">{t('bot.odds_match')}</th>
                <th scope="col">{t('bot.odds_home')}</th>
                <th scope="col">{t('bot.odds_draw')}</th>
                <th scope="col">{t('bot.odds_away')}</th>
                <th scope="col">{t('bot.odds_goals')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ f, odds }) => (
                <tr key={f.id}>
                  <th scope="row">
                    {name(f.home)} – {name(f.away)}
                  </th>
                  {odds.chances.map((c, i) => (
                    <td key={i} className={c === Math.max(...odds.chances) ? 'num bot-odds-top' : 'num'}>
                      {c}%
                    </td>
                  ))}
                  <td className="num">
                    {odds.goals.map((n) => n.toFixed(1)).join(' – ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="bot-note">{t('bot.odds_note')}</p>
        </>
      )}
    </section>
  );
}

function HowItWorks() {
  const t = useT();
  return (
    <details className="bot-how">
      <summary>{t('bot.how')}</summary>
      <p>{t('bot.how_score')}</p>
      <p className="bot-eq">{t('bot.how_score_eq')}</p>
      <p>{t('bot.how_team')}</p>
      <p className="bot-eq">{t('bot.how_team_eq')}</p>
      <p>{t('bot.how_models')}</p>
      <p>{t('bot.how_limits')}</p>
    </details>
  );
}
