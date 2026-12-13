import { createElement, type CSSProperties, type SVGProps } from 'react';
import type { HairStyle, Look } from '../lib/supporters';
import { useMediaQuery } from '../lib/useMediaQuery';
import { kitFor, type Kit } from './kits';
import './player3d.css';

/*
 * Generic chibi footballers (not real people, no crests), drawn in SVG with a faux-3D look.
 * Every part has a flat base fill from a CSS variable, plus a neutral shading copy on top that
 * uses a gradient from <CartoonDefs/> (mounted once per page). The gradients carry no colour, so
 * they serve every kit, skin tone and theme. If the defs are missing, the overlays paint nothing
 * (`url(#id) none`) and the flat cartoon remains.
 * Decorative: the team and manager names are always in text next to them.
 * All colour values are constants from kits.ts or validated #RRGGBB from supporters.ts.
 */

const OUTLINE = '#0003'; // keeps white shorts and socks visible on light backgrounds
const MOUTH = '#4a0f14';
const BOOT = '#1b1f2a';

/** CSS variables for a figure. `--stripes` only when the kit has stripes. */
export function figureVars(kit: Kit, look: Look): CSSProperties {
  const v: Record<string, string> = {
    '--kit': kit.kit,
    '--sleeve': kit.sleeve,
    '--collar': kit.collar,
    '--shorts': kit.shorts,
    '--socks': kit.socks,
    '--skin': look.skin,
    '--hair': look.hair,
  };
  if (kit.stripes) v['--stripes'] = kit.stripes;
  return v as CSSProperties;
}

/** Root class of the hero figure: the cheer animation is left out under reduced motion. */
export function figureClass(reducedMotion: boolean): string {
  return reducedMotion ? 'p3 potw-fig' : 'p3 potw-fig p3-cheer';
}

type Tag = 'circle' | 'ellipse' | 'rect' | 'path';
type ShProps = SVGProps<SVGElement> & { t: Tag; f: string; g?: 'ball' | 'cloth' | 'cyl' };

/** A shape with a flat fill, then the same shape again with a neutral shading gradient. */
function Sh({ t, f, g = 'ball', ...p }: ShProps) {
  return (
    <>
      {createElement(t, { ...p, fill: f })}
      {createElement(t, { ...p, fill: `url(#p3-${g}) none`, stroke: undefined })}
    </>
  );
}

export const HAIR_PATHS: Record<HairStyle, string> = {
  short: 'M32 42Q30 15 60 14Q90 15 88 42Q85 28 74 25Q60 22 46 25Q35 28 32 42Z',
  spiky:
    'M32 42Q29 22 42 14L40 5L50 10L54 0L62 8L70 1L72 10L82 7L80 15Q91 24 88 42Q86 30 78 26L74 30L70 23L64 27L60 21L55 27L50 22L46 28L42 25Q35 29 32 42Z',
  curly:
    'M31 42Q27 33 32 27Q29 18 38 16Q40 8 49 10Q54 3 61 8Q68 3 73 10Q82 9 84 17Q92 20 89 28Q93 34 89 42Q87 31 80 28Q76 24 70 27Q65 22 60 26Q54 22 49 27Q43 24 39 29Q33 31 31 42Z',
};

/** Hair path for a style; unknown or missing styles get today's short cap. */
export function hairPath(style: HairStyle | undefined): string {
  return style && Object.hasOwn(HAIR_PATHS, style) ? HAIR_PATHS[style] : HAIR_PATHS.short;
}

const BROWS = 'M42 32.5Q47 28.5 53 31.5M67 31.5Q73 28.5 78 32.5';

/** Glossy eye. `lite` (small avatars): eye white, iris and one catch-light only. */
function Eye({ x, d, lite }: { x: number; d: number; lite: boolean }) {
  return (
    <>
      <ellipse cx={x} cy="41" rx="6.6" ry="7.8" fill="#fff" />
      {!lite && <ellipse cx={x} cy="41" rx="6.6" ry="7.8" fill="url(#p3-lid) none" />}
      <circle cx={x + d} cy="42" r="5.3" fill={lite ? '#3a1d0b' : 'url(#p3-iris) #3a1d0b'} />
      {!lite && <circle cx={x + d} cy="42.3" r="2.4" fill="#120a05" />}
      <circle cx={x + d - 2.2} cy="39.5" r="1.9" fill="#fff" />
      {!lite && <circle cx={x + d + 2.1} cy="44.6" r=".9" fill="#fff" opacity=".9" />}
    </>
  );
}

/**
 * Head in hero coordinates (120x150). The hero gets the open cheering mouth and every detail;
 * `lite` (list avatars, 20-42 px) keeps the shaded head and hair, flat ears, one brow stroke,
 * simple eyes and a closed smile, and drops what cannot be seen at that size.
 */
function Head({ hair, lite }: { hair: HairStyle | undefined; lite?: boolean }) {
  const h = hairPath(hair);
  const ears = (
    <>
      <Sh t="circle" cx="32" cy="46" r="6" f="var(--skin)" />
      <Sh t="circle" cx="88" cy="46" r="6" f="var(--skin)" />
    </>
  );
  return (
    <g className="p3-head">
      {lite ? <path d="M32 40a6 6 0 0 0 0 12M88 40a6 6 0 0 1 0 12" fill="var(--skin)" /> : ears}
      {!lite && (
        <>
          <ellipse cx="32.5" cy="46.5" rx="2.4" ry="3.2" opacity=".12" />
          <ellipse cx="87.5" cy="46.5" rx="2.4" ry="3.2" opacity=".12" />
        </>
      )}
      <Sh t="circle" cx="60" cy="42" r="28" f="var(--skin)" />
      {!lite && (
        <>
          <path className="p3-rim" d="M87.4 40A27.5 27.5 0 0 1 69.4 67.8" />
          <ellipse cx="40" cy="51" rx="5.5" ry="3.4" fill="url(#p3-blush) none" />
          <ellipse cx="80" cy="51" rx="5.5" ry="3.4" fill="url(#p3-blush) none" />
        </>
      )}
      <Sh t="path" d={h} f="var(--hair)" />
      {!lite && (
        <>
          <path d={hair === 'spiky' ? 'M44 17Q54 11 66 13' : 'M45 21Q55 16 67 18'} fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="2.4" strokeLinecap="round" />
          <path d={BROWS} fill="none" stroke="var(--hair)" strokeWidth="3.8" strokeLinecap="round" />
        </>
      )}
      <path d={BROWS} fill="none" stroke={lite ? 'var(--hair)' : '#0004'} strokeWidth="3.8" strokeLinecap="round" />
      <Eye x={48} d={0.9} lite={!!lite} />
      <Eye x={72} d={-0.9} lite={!!lite} />
      {!lite && (
        <>
          <ellipse cx="60" cy="49.5" rx="2.6" ry="1.8" opacity=".1" />
          <circle cx="59.2" cy="48.7" r=".8" fill="#fff" opacity=".5" />
        </>
      )}
      {!lite ? (
        <>
          <path d="M48.5 53Q60 55.5 71.5 53Q69.5 66.5 60 67Q50.5 66.5 48.5 53Z" fill={MOUTH} />
          <path d="M50.5 54Q60 56.2 69.5 54L68.6 57Q60 58.6 51.4 57Z" fill="#fff" />
          <path d="M54 63.4Q60 58.8 66 63.4Q63 66.6 60 66.7Q57 66.6 54 63.4Z" fill="#e5707b" />
        </>
      ) : (
        <path d="M50 55Q60 64 70 55" fill="none" stroke={MOUTH} strokeWidth="3.4" strokeLinecap="round" />
      )}
    </g>
  );
}

interface Props {
  code: string | null;
  look: Look;
  size?: number;
}

/** Bust avatar for list rows: static, closed smile. */
export function PlayerAvatar({ code, look, size = 42 }: Props) {
  const kit = kitFor(code);
  const body = 'M5 48Q7 34 18 31L30 31Q41 34 43 48Z';
  return (
    <svg
      className="p3 avatar"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      style={figureVars(kit, look)}
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="24" cy="24" r="24" fill="var(--ring)" opacity=".12" />
      <path d={body} fill="var(--kit)" />
      {kit.stripes && (
        <path className="p3-stripes" d="M19 33v15M24 33v15M29 33v15" stroke="var(--stripes)" strokeWidth="2.6" />
      )}
      <path d="M5 48Q6 38 11 34L14 39L10 48ZM43 48Q42 38 37 34L34 39L38 48Z" fill="var(--sleeve)" />
      <path d={body} fill="url(#p3-cloth) none" />
      <ellipse cx="24" cy="32" rx="8" ry="3" fill="url(#p3-ao) none" />
      <path d="M19 31Q24 36 29 31" fill="none" stroke="var(--collar)" strokeWidth="2.4" strokeLinecap="round" />
      <g transform="translate(-3 .6) scale(.45)">
        <Head hair={look.hairStyle} lite />
      </g>
    </svg>
  );
}

function Arm({ x, rot, side }: { x: number; rot: number; side: 'l' | 'r' }) {
  return (
    <g className={`p3-arm-${side}`} transform={`translate(${x} 81) rotate(${rot})`}>
      <Sh t="rect" x="-4.3" y="9" width="8.6" height="17" rx="4.3" f="var(--skin)" g="cyl" />
      <Sh t="rect" x="-6.2" y="-3" width="12.4" height="14" rx="6" f="var(--sleeve)" g="cyl" />
      <rect x="-6.2" y="8.4" width="12.4" height="2.8" rx="1.4" fill="var(--collar)" />
      <g transform={`translate(0 28.5) rotate(${-rot})`}>
        <Sh t="circle" r="6.4" f="var(--skin)" />
      </g>
    </g>
  );
}

function Leg({ x, boot }: { x: number; boot: string }) {
  return (
    <>
      <Sh t="rect" x={x} y="110" width="10" height="12" rx="5" f="var(--skin)" g="cyl" />
      <Sh t="rect" x={x - 1} y="117" width="12" height="16" rx="5" f="var(--socks)" g="cyl" stroke={OUTLINE} strokeWidth=".8" />
      <rect x={x - 1} y="118.5" width="12" height="3" fill="var(--collar)" />
      <Sh t="path" d={boot} f={BOOT} />
      <path d={boot} fill="none" stroke="#fff" strokeOpacity=".08" />
    </>
  );
}

const TORSO = 'M42 78Q60 68 78 78Q82 91 78 104Q60 109 42 104Q38 91 42 78Z';
const SHORTS = 'M42 99Q60 95 78 99L81 115Q71 118 62.5 115L60 109L57.5 115Q49 118 39 115Z';

/** Full-body cheering player for the TOP OF GW card. Cheers 3 times, then rests. */
export function PlayerFull({ code, look }: Omit<Props, 'size'>) {
  const kit = kitFor(code);
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  return (
    <svg className={figureClass(reduced)} viewBox="0 0 120 150" style={figureVars(kit, look)} aria-hidden="true" focusable="false">
      <ellipse className="p3-shadow" cx="60" cy="141" rx="30" ry="4.5" fill="url(#p3-ao) #0002" />
      <g className="p3-body">
        <Leg x={48} boot="M44 134Q44 130 50 130L58 130Q60 130 60 134L60 138Q60 140 57 140L42 140Q38 140 39 137Q40 134 44 134Z" />
        <Leg x={62} boot="M76 134Q76 130 70 130L62 130Q60 130 60 134L60 138Q60 140 63 140L78 140Q82 140 81 137Q80 134 76 134Z" />
        <Sh t="path" d={SHORTS} f="var(--shorts)" g="cloth" stroke={OUTLINE} strokeWidth=".8" />
        <path d="M40 113Q49 116 57.5 113.5M62.5 113.5Q71 116 80 113" fill="none" stroke="var(--collar)" strokeWidth="1.6" opacity=".9" />
        <Arm x={45} rot={132} side="l" />
        <Arm x={75} rot={-132} side="r" />
        <rect x="53" y="62" width="14" height="14" rx="5" fill="var(--skin)" />
        <rect x="53" y="62" width="14" height="14" rx="5" opacity=".22" />
        <path d={TORSO} fill="var(--kit)" />
        {kit.stripes && (
          <path className="p3-stripes" d="M47 79v24M54 76v30M61 75v31M68 76v30M75 79v24" stroke="var(--stripes)" strokeWidth="3.4" />
        )}
        <path d={TORSO} fill="url(#p3-cloth) none" />
        <path className="p3-rim" d="M79 86Q80.5 95 78 103" />
        <ellipse cx="60" cy="72" rx="15" ry="5" fill="url(#p3-ao) none" />
        <path d="M51 73.5Q60 82 69 73.5" fill="none" stroke="var(--collar)" strokeWidth="3.2" strokeLinecap="round" />
        <Head hair={look.hairStyle} />
      </g>
      <g>
        <circle cx="103" cy="133" r="8" fill="#fff" stroke="#1118" strokeWidth=".8" />
        <path
          d="M103 130l3 2.2-1.1 3.5h-3.8l-1.1-3.5ZM95.4 131l2.8 1 .3 3.4-2.4 1.5Q94.6 134 95.4 131ZM110.6 131l-2.8 1-.3 3.4 2.4 1.5Q111.4 134 110.6 131ZM100.5 140.5l1-2.4h3l1 2.4Q103 141.3 100.5 140.5ZM100 125.4l1 1.6h4l1-1.6Q103 124.4 100 125.4Z"
          fill="#1f2433"
        />
        <circle cx="103" cy="133" r="8" fill="url(#p3-ball) none" />
      </g>
    </svg>
  );
}

/** Shared, colour-free shading gradients. Mount once per page; never display:none. */
export function CartoonDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="p3-ball" cx=".4" cy=".32" r=".78" fx=".3" fy=".22">
          <stop stopColor="#fff" stopOpacity=".5" />
          <stop offset=".32" stopColor="#fff" stopOpacity="0" />
          <stop offset=".72" stopOpacity=".06" />
          <stop offset="1" stopOpacity=".36" />
        </radialGradient>
        <radialGradient id="p3-cloth" cx=".42" cy=".3" r=".85" fx=".32" fy=".2">
          <stop stopColor="#fff" stopOpacity=".32" />
          <stop offset=".38" stopColor="#fff" stopOpacity="0" />
          <stop offset=".8" stopOpacity=".1" />
          <stop offset="1" stopOpacity=".3" />
        </radialGradient>
        <linearGradient id="p3-cyl">
          <stop stopOpacity=".26" />
          <stop offset=".3" stopColor="#fff" stopOpacity=".26" />
          <stop offset=".55" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopOpacity=".32" />
        </linearGradient>
        <radialGradient id="p3-ao">
          <stop stopOpacity=".32" />
          <stop offset="1" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="p3-blush">
          <stop stopColor="#ff5d7a" stopOpacity=".4" />
          <stop offset="1" stopColor="#ff5d7a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="p3-iris" cx=".5" cy=".62" r=".6">
          <stop stopColor="#b8743a" />
          <stop offset=".55" stopColor="#6b3b17" />
          <stop offset="1" stopColor="#2a1408" />
        </radialGradient>
        <linearGradient id="p3-lid" x2="0" y2="1">
          <stop stopColor="#3b2a1f" stopOpacity=".35" />
          <stop offset=".45" stopColor="#3b2a1f" stopOpacity="0" />
        </linearGradient>
      </defs>
    </svg>
  );
}
