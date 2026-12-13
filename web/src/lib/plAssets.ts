/**
 * Premier League image URLs (verified 2026-12-13). Images are hotlinked at view time only:
 * never downloaded, stored or committed, and never written into data files.
 */

/** Set to false to stop all requests to premierleague.com; every image then uses its fallback. */
export const PL_ASSETS = true;

export function photoUrl(code: number): string {
  return `https://resources.premierleague.com/premierleague25/photos/players/40x40/${code}.png`;
}

export function badgeUrl(teamCode: number): string {
  return `https://resources.premierleague.com/premierleague/badges/50/t${teamCode}.png`;
}
