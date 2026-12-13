import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useT } from '../i18n/I18nProvider';

interface Props {
  gw: number;
  maxGw: number;
  live: boolean;
  onChange: (gw: number) => void;
}

export function GwStepper({ gw, maxGw, live, onChange }: Props) {
  const t = useT();
  // aria-disabled, not disabled: a disabled button drops keyboard focus to the page at GW1 or the last GW.
  const atFirst = gw <= 1;
  const atLast = gw >= maxGw;
  return (
    <div className="stepper" role="group" aria-label={t('stepper.group')}>
      <button
        type="button"
        className="icon-btn"
        onClick={() => !atFirst && onChange(gw - 1)}
        aria-disabled={atFirst || undefined}
        aria-label={t('stepper.prev')}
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
        onClick={() => !atLast && onChange(gw + 1)}
        aria-disabled={atLast || undefined}
        aria-label={t('stepper.next')}
      >
        <ChevronRight size={22} aria-hidden="true" />
      </button>
    </div>
  );
}

export function LivePill() {
  const t = useT();
  return (
    <span className="live-pill">
      <span className="live-dot" aria-hidden="true" />
      {t('common.live')}
    </span>
  );
}
