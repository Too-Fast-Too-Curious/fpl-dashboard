import { X } from 'lucide-react';
import { useT } from '../i18n/I18nProvider';
import { shortName } from '../lib/charts';
import type { Manager } from '../lib/league';
import { clubFor, lookFor, type Supporters } from '../lib/supporters';
import { PlayerAvatar } from './PlayerAvatar';

interface Props {
  managers: Manager[];
  supporters: Supporters;
  /** Show the "which team is yours?" picker. */
  prompt: boolean;
  myId: number | null;
  compare: number | null;
  /** The picker was opened from the change button (close = cancel, not dismiss). */
  canCancel: boolean;
  onChoose: (id: number) => void;
  onClose: () => void;
  onChange: () => void;
  onClearCompare: () => void;
}

function Avatar({ id, supporters, size }: { id: number; supporters: Supporters; size: number }) {
  return <PlayerAvatar code={clubFor(supporters, id)?.code ?? null} look={lookFor(supporters, id)} size={size} />;
}

export function MyTeamBar(p: Props) {
  const t = useT();
  const name = (id: number) => p.managers.find((m) => m.id === id)?.team_name ?? '';

  if (p.prompt) {
    return (
      <div className="myteam-prompt" role="group" aria-labelledby="myteam-q">
        <div className="myteam-head">
          <p id="myteam-q" className="myteam-q">
            {t('myteam.question')}
          </p>
          <button type="button" className="icon-btn" aria-label={p.canCancel ? t('myteam.cancel') : t('myteam.dismiss')} onClick={p.onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="myteam-grid">
          {p.managers.map((m) => (
            <button
              key={m.id}
              type="button"
              className="myteam-opt"
              aria-pressed={p.myId === m.id}
              aria-label={m.team_name}
              title={m.team_name}
              onClick={() => p.onChoose(m.id)}
            >
              <Avatar id={m.id} supporters={p.supporters} size={28} />
              <span className="myteam-opt-name">{shortName(m.team_name)}</span>
            </button>
          ))}
        </div>
        <p className="myteam-note">{t('myteam.note')}</p>
      </div>
    );
  }

  return (
    <div className="myteam-bar">
      {p.myId !== null ? (
        <span className="myteam-who">
          <span className="swatch swatch-me" aria-hidden="true" />
          <Avatar id={p.myId} supporters={p.supporters} size={24} />
          <span className="myteam-name">
            <span className="sr-only">{t('myteam.yours_sr')} </span>
            {name(p.myId)}
          </span>
        </span>
      ) : (
        <span className="myteam-who muted">{t('myteam.none')}</span>
      )}
      <button
        type="button"
        className="link-btn"
        aria-label={p.myId !== null ? t('myteam.change_aria') : t('myteam.choose_aria')}
        onClick={p.onChange}
      >
        {p.myId !== null ? t('myteam.change') : t('myteam.choose')}
      </button>
      {p.compare !== null ? (
        <span className="myteam-who">
          <span className="swatch swatch-cmp" aria-hidden="true" />
          <span className="myteam-name">
            <span className="muted">{t('myteam.compare_with')} </span>
            <span title={name(p.compare)}>{shortName(name(p.compare), 10)}</span>
          </span>
          <button type="button" className="link-btn" aria-label={t('myteam.clear_compare_aria')} onClick={p.onClearCompare}>
            {t('myteam.clear')}
          </button>
        </span>
      ) : (
        <span className="myteam-hint">{p.myId !== null ? t('myteam.hint_compare') : t('myteam.hint_highlight')}</span>
      )}
    </div>
  );
}
