import { CLUB_CODE, type Club } from '../lib/supporters';

/*
 * Generic drawn jerseys in club colours with a 3-letter code. Deliberately NOT official crests or
 * kits (trademarks; the site is public). Unknown codes get a neutral grey shirt with the code.
 * The code is only rendered as React text and only when it matches /^[A-Z]{3}$/.
 */

const BODY = 'M11 3 L5 6 L1 12 L5.5 15.5 L8 13 L8 29 L24 29 L24 13 L26.5 15.5 L31 12 L27 6 L21 3 Q16 7 11 3 Z';
const COLLAR = 'M11 3 Q16 7 21 3 L19.5 2.6 Q16 5.4 12.5 2.6 Z';

interface Design {
  body: string;
  text: string;
  extra?: { d: string; fill: string }[];
  collar: { d: string; fill: string };
}

const DESIGNS: Record<string, Design> = {
  // Liverpool: all red, white collar
  LIV: { body: '#C8102E', text: '#FFFFFF', collar: { d: COLLAR, fill: '#FFFFFF' } },
  // Manchester United: red body, black collar and cuffs, white hem
  MUN: {
    body: '#DA291C',
    text: '#FFFFFF',
    collar: { d: 'M11 3 Q16 7.5 21 3 L19.5 2.4 Q16 5.6 12.5 2.4 Z', fill: '#111111' },
    extra: [
      { d: 'M1 12 L5.5 15.5 L6.6 14.4 L2.2 10.9 Z M31 12 L26.5 15.5 L25.4 14.4 L29.8 10.9 Z', fill: '#111111' },
      { d: 'M8 27.6 L24 27.6 L24 29 L8 29 Z', fill: '#FFFFFF' },
    ],
  },
  // Arsenal: red body, white sleeves
  ARS: {
    body: '#EF0107',
    text: '#FFFFFF',
    collar: { d: COLLAR, fill: '#FFFFFF' },
    extra: [
      {
        d: 'M11 3 L5 6 L1 12 L5.5 15.5 L8 13 L8.6 6.2 Z M21 3 L27 6 L31 12 L26.5 15.5 L24 13 L23.4 6.2 Z',
        fill: '#FFFFFF',
      },
    ],
  },
};

const NEUTRAL: Design = { body: '#6B7280', text: '#FFFFFF', collar: { d: COLLAR, fill: '#D1D5DB' } };

export function ClubShirt({ club, size = 30 }: { club: Club | null; size?: number }) {
  if (!club || !CLUB_CODE.test(club.code)) return null;
  const d = DESIGNS[club.code] ?? NEUTRAL;
  return (
    <svg className="shirt" width={size} height={size} viewBox="0 0 32 32" role="img" aria-label={club.name}>
      <title>{club.name}</title>
      <path d={BODY} fill={d.body} />
      {d.extra?.map((e, i) => <path key={i} d={e.d} fill={e.fill} />)}
      <path d={d.collar.d} fill={d.collar.fill} />
      <text x="16" y="22" textAnchor="middle" className="shirt-code" fill={d.text}>
        {club.code}
      </text>
    </svg>
  );
}

/** Small club tag before the manager name. Decorative: the shirt carries the accessible name. */
export function ClubTag({ club }: { club: Club | null }) {
  if (!club || !CLUB_CODE.test(club.code)) return null;
  const known = Object.hasOwn(DESIGNS, club.code) ? club.code : 'other';
  return (
    <span className={`club club-${known}`} aria-hidden="true">
      {club.code}
    </span>
  );
}
