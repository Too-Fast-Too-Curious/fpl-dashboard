import type { CSSProperties } from 'react';
import type { Look } from '../lib/supporters';
import { kitFor } from './kits';

/*
 * Generic cartoon footballers (not real people, no crests). Shapes are hand-drawn SVG;
 * colors come in as CSS variables.
 * Decorative: the team and manager names are always in text next to them.
 * All color values are constants from kits.ts or validated #RRGGBB from supporters.ts.
 */

const FACE = '#1F2937';
const BLUSH = '#F472B6';
const OUTLINE = '#00000033'; // keeps white shorts and socks visible on light backgrounds

function vars(code: string | null, look: Look): CSSProperties {
  const k = kitFor(code);
  return {
    '--kit': k.kit,
    '--sleeve': k.sleeve,
    '--collar': k.collar,
    '--shorts': k.shorts,
    '--socks': k.socks,
    '--skin': look.skin,
    '--hair': look.hair,
  } as CSSProperties;
}

interface Props {
  code: string | null;
  look: Look;
  size?: number;
}

/** Bust avatar for list rows. */
export function PlayerAvatar({ code, look, size = 42 }: Props) {
  return (
    <svg
      className="avatar"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      style={vars(code, look)}
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="24" cy="24" r="24" fill="var(--ring)" opacity=".12" />
      <path d="M5 48 Q7 34 18 31 L30 31 Q41 34 43 48 Z" fill="var(--kit)" />
      <path d="M5 48 Q6 38 11 34 L14 39 L10 48 Z M43 48 Q42 38 37 34 L34 39 L38 48 Z" fill="var(--sleeve)" />
      <rect x="20.5" y="25" width="7" height="8" rx="2" fill="var(--skin)" />
      <path d="M19 31 Q24 36 29 31" fill="none" stroke="var(--collar)" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="24" cy="17" r="10.5" fill="var(--skin)" />
      <path d="M13.5 16 Q13.5 5.5 24 5.5 Q34.5 5.5 34.5 16 Q31 10.5 24 11.5 Q17 10.5 13.5 16 Z" fill="var(--hair)" />
      <circle cx="20" cy="18" r="1.4" fill={FACE} />
      <circle cx="28" cy="18" r="1.4" fill={FACE} />
      <circle cx="17.5" cy="21.5" r="1.6" fill={BLUSH} opacity=".35" />
      <circle cx="30.5" cy="21.5" r="1.6" fill={BLUSH} opacity=".35" />
      <path d="M20.5 22 Q24 25.5 27.5 22" fill="none" stroke={FACE} strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

/** Full-body celebrating player for the top-of-the-week card. */
export function PlayerFull({ code, look }: Omit<Props, 'size'>) {
  return (
    <svg className="potw-fig" viewBox="0 0 100 140" style={vars(code, look)} aria-hidden="true" focusable="false">
      <g className="potw-arms">
        <path d="M37 60 L24 40" stroke="var(--sleeve)" strokeWidth="10" strokeLinecap="round" />
        <path d="M24 40 L18 26" stroke="var(--skin)" strokeWidth="8" strokeLinecap="round" />
        <circle cx="17" cy="23" r="5.5" fill="var(--skin)" />
        <path d="M63 60 L76 40" stroke="var(--sleeve)" strokeWidth="10" strokeLinecap="round" />
        <path d="M76 40 L82 26" stroke="var(--skin)" strokeWidth="8" strokeLinecap="round" />
        <circle cx="83" cy="23" r="5.5" fill="var(--skin)" />
      </g>
      <rect x="45" y="43" width="10" height="10" rx="3" fill="var(--skin)" />
      <path d="M33 56 Q50 50 67 56 L66 90 L34 90 Z" fill="var(--kit)" />
      <path d="M43 53 Q50 59 57 53" fill="none" stroke="var(--collar)" strokeWidth="3" strokeLinecap="round" />
      <path
        d="M34 88 L66 88 L68 104 L53 104 L50 96 L47 104 L32 104 Z"
        fill="var(--shorts)"
        stroke={OUTLINE}
        strokeWidth="1"
      />
      <rect x="36.5" y="103" width="8" height="9" fill="var(--skin)" />
      <rect x="55.5" y="103" width="8" height="9" fill="var(--skin)" />
      <rect x="36" y="111" width="9" height="16" rx="2" fill="var(--socks)" stroke={OUTLINE} strokeWidth="1" />
      <rect x="55" y="111" width="9" height="16" rx="2" fill="var(--socks)" stroke={OUTLINE} strokeWidth="1" />
      <ellipse cx="39" cy="129" rx="7.5" ry="4" fill="#111827" />
      <ellipse cx="61" cy="129" rx="7.5" ry="4" fill="#111827" />
      <circle cx="50" cy="30" r="15" fill="var(--skin)" />
      <path d="M35 28 Q35 13 50 13 Q65 13 65 28 Q60 20 50 21 Q40 20 35 28 Z" fill="var(--hair)" />
      <path d="M43 30 Q45 28 47 30 M53 30 Q55 28 57 30" fill="none" stroke={FACE} strokeWidth="1.8" strokeLinecap="round" />
      <ellipse cx="50" cy="37" rx="4.5" ry="3.6" fill="#7F1D1D" />
      <circle cx="40.5" cy="34" r="2.2" fill={BLUSH} opacity=".35" />
      <circle cx="59.5" cy="34" r="2.2" fill={BLUSH} opacity=".35" />
      <circle cx="86" cy="127" r="8" fill="#FFFFFF" stroke="#111827" strokeWidth="1.4" />
      <path d="M86 122.5 L90 125.5 L88.5 130 L83.5 130 L82 125.5 Z" fill="#111827" />
    </svg>
  );
}
