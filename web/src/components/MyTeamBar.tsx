import { X } from 'lucide-react';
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
  /** The picker was opened from "เปลี่ยน" (close = cancel, not dismiss). */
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
  const name = (id: number) => p.managers.find((m) => m.id === id)?.team_name ?? '';

  if (p.prompt) {
    return (
      <div className="myteam-prompt" role="group" aria-labelledby="myteam-q">
        <div className="myteam-head">
          <p id="myteam-q" className="myteam-q">
            ทีมไหนคือคุณ?
          </p>
          <button type="button" className="icon-btn" aria-label={p.canCancel ? 'ยกเลิก' : 'ปิด ไม่เลือกทีม'} onClick={p.onClose}>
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
        <p className="myteam-note">ไฮไลต์ทีมคุณในทุกกราฟ จำไว้ในเครื่องนี้เท่านั้น</p>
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
            <span className="sr-only">ทีมคุณ: </span>
            {name(p.myId)}
          </span>
        </span>
      ) : (
        <span className="myteam-who muted">ยังไม่ได้เลือกทีมคุณ</span>
      )}
      <button
        type="button"
        className="link-btn"
        aria-label={p.myId !== null ? 'เปลี่ยนทีมของคุณ' : 'เลือกทีมของคุณ'}
        onClick={p.onChange}
      >
        {p.myId !== null ? 'เปลี่ยน' : 'เลือกทีม'}
      </button>
      {p.compare !== null ? (
        <span className="myteam-who">
          <span className="swatch swatch-cmp" aria-hidden="true" />
          <span className="myteam-name">
            <span className="muted">เทียบกับ </span>
            <span title={name(p.compare)}>{shortName(name(p.compare), 10)}</span>
          </span>
          <button type="button" className="link-btn" aria-label="ล้างทีมที่เทียบ" onClick={p.onClearCompare}>
            ล้าง
          </button>
        </span>
      ) : (
        <span className="myteam-hint">{p.myId !== null ? 'แตะทีมอื่นเพื่อเทียบ' : 'แตะทีมเพื่อไฮไลต์'}</span>
      )}
    </div>
  );
}
