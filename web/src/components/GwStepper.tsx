import { ChevronLeft, ChevronRight } from 'lucide-react';

interface Props {
  gw: number;
  maxGw: number;
  live: boolean;
  onChange: (gw: number) => void;
}

export function GwStepper({ gw, maxGw, live, onChange }: Props) {
  return (
    <div className="stepper" role="group" aria-label="เลือก Gameweek">
      <button
        type="button"
        className="icon-btn"
        onClick={() => onChange(gw - 1)}
        disabled={gw <= 1}
        aria-label="Gameweek ก่อนหน้า"
      >
        <ChevronLeft size={22} aria-hidden="true" />
      </button>
      <div className="stepper-label" aria-live="polite">
        <span className="gw-label num">
          GW<b>{gw}</b>
        </span>
        {live && <LivePill />}
      </div>
      <button
        type="button"
        className="icon-btn"
        onClick={() => onChange(gw + 1)}
        disabled={gw >= maxGw}
        aria-label="Gameweek ถัดไป"
      >
        <ChevronRight size={22} aria-hidden="true" />
      </button>
    </div>
  );
}

export function LivePill() {
  return (
    <span className="live-pill">
      <span className="live-dot" aria-hidden="true" />
      LIVE
    </span>
  );
}
