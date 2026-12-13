import type { TFn } from '../i18n/I18nProvider';
import type { SquadRow, SquadView } from './squad';

/** Armband badge from the API flags; the multiplier text always comes from `mult` (flags do not move). */
export function armband(r: SquadRow): { badge: 'C' | 'V' | null; mult: string | null } {
  const badge = r.captain ? 'C' : r.vice ? 'V' : null;
  return { badge, mult: badge && r.mult > 1 ? `×${r.mult}` : null };
}

export function autosubMark(a: SquadRow['autosub'], t: TFn): { glyph: string; label: string } | null {
  if (a === 'in') return { glyph: '↑', label: t('sq.autosub_in') };
  if (a === 'out') return { glyph: '↓', label: t('sq.autosub_out') };
  return null;
}

/** Points with U+2212 for negatives. */
export function pointsText(n: number): string {
  return n < 0 ? `−${Math.abs(n)}` : String(n);
}

/** The bench block is hidden on Bench Boost (all 15 are in the XI). */
export function hasBench(v: SquadView): boolean {
  return v.bench.length > 0;
}

/** XI rows show `points` (counted). Bench rows show what the player scored; an auto-sub in has points = pts. */
export function shownPoints(r: SquadRow, onBench: boolean): number {
  return onBench ? r.pts : r.points;
}

/**
 * Header numbers. When the GW file is ready, use its view (net, hit, raw = net + hit) so the header cannot
 * contradict the transfers block; otherwise (loading, missing, error) use the league row.
 */
export function headerScore(
  row: { net: number; raw: number; hit: number },
  view: Pick<SquadView, 'net' | 'hit'> | null,
): { net: number; raw: number; hit: number } {
  if (!view) return { net: row.net, raw: row.raw, hit: row.hit };
  return { net: view.net, raw: view.net + view.hit, hit: view.hit };
}
