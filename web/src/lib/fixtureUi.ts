import type { TFn } from '../i18n/I18nProvider';
import type { FixturePlayerRow, FixtureRow } from './fixtures';

export type StatusTone = 'done' | 'live' | 'wait' | 'pre';

export interface StatusView {
  tone: StatusTone;
  /** Main label shown in the status slot. */
  label: string;
  /** Small second line, e.g. bonus not confirmed. */
  note: string | null;
  /** False when no score may be shown (not started, or kicked off after the last update). */
  showScore: boolean;
}

/**
 * Status per fixture-feature README section 9. A `pre` fixture whose kickoff has passed
 * means it kicked off after the last data run: say so, and never show a 0-0 score.
 */
export function statusView(row: Pick<FixtureRow, 'status' | 'ko' | 'statusLabel'>, now: Date, t: TFn): StatusView {
  switch (row.status) {
    case 'ft':
      return { tone: 'done', label: t('fx.status_ft'), note: null, showScore: true };
    case 'ft_provisional':
      return { tone: 'done', label: t('fx.status_ft'), note: t('fx.status_bonus_pending'), showScore: true };
    case 'live':
      return { tone: 'live', label: row.statusLabel, note: null, showScore: true };
    default: {
      const ko = new Date(row.ko).getTime();
      if (!Number.isNaN(ko) && ko <= now.getTime()) {
        return { tone: 'wait', label: t('fx.status_waiting'), note: null, showScore: false };
      }
      return { tone: 'pre', label: row.statusLabel, note: null, showScore: false };
    }
  }
}

/** True when at least one league manager owns a player in the fixture. */
export function hasOwners(row: Pick<FixtureRow, 'players' | 'owners'>): boolean {
  return row.players.length > 0 && row.owners.length > 0;
}

export interface StatPart {
  key: 'goals' | 'assists' | 'bonus';
  label: string;
  value: number;
}

/** Non-zero goal, assist and bonus figures for one player in one fixture. */
export function statParts(p: Pick<FixturePlayerRow, 'goals' | 'assists' | 'bonus'>, t: TFn): StatPart[] {
  const parts: StatPart[] = [
    { key: 'goals', label: t('fx.stat_goals'), value: p.goals },
    { key: 'assists', label: t('fx.stat_assists'), value: p.assists },
    { key: 'bonus', label: t('fx.stat_bonus'), value: p.bonus },
  ];
  return parts.filter((x) => x.value > 0);
}

/** Accessible one-line summary of a score row. */
export function rowAriaLabel(row: FixtureRow, view: StatusView, t: TFn): string {
  const score =
    view.showScore && row.homeScore !== null && row.awayScore !== null
      ? t('fx.score_aria', { home: row.homeScore, away: row.awayScore })
      : t('fx.score_none');
  return `${row.homeShort} ${score} ${row.awayShort}, ${view.label}`;
}

const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('th', { granularity: 'grapheme' }) : null;

/** Grapheme clusters, so Thai combining marks stay attached to their base. */
function graphemes(s: string): string[] {
  return segmenter ? Array.from(segmenter.segment(s), (x) => x.segment) : Array.from(s);
}

const upper = (g: string) => g.toLocaleUpperCase('en-US');

/** Thai leading vowels are written before the consonant they follow in speech: skip one as an initial. */
const LEADING_VOWEL = /^[\u0E40-\u0E44]/; // sara e, ae, o, ai maimuan, ai maimalai

/** Graphemes of a word, without a leading Thai vowel unless that is the whole word. */
function letters(word: string): string[] {
  const g = graphemes(word);
  return g.length > 1 && LEADING_VOWEL.test(g[0]!) ? g.slice(1) : g;
}

/** Initials at extension level `level` (0 = default). */
function initialsAt(name: string, level: number): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) {
    const g = letters(words[0]!);
    return upper(g[0]!) + g.slice(1, 2 + level).join('');
  }
  const firsts = words.slice(0, 3).map((w) => upper(letters(w)[0]!));
  return firsts.join('') + letters(words[0]!).slice(1, 1 + level).join('');
}

/**
 * Short owner labels from team names: first letter of up to 3 words (uppercase), or the first 2 letters of a
 * single word. Names that collide are extended letter by letter until unique; ties resolve by manager id,
 * so the result does not depend on input order.
 */
export function ownerInitials(managers: readonly { id: number; team_name: string }[]): Map<number, string> {
  const sorted = [...managers].sort((a, b) => a.id - b.id);
  const level = new Map<number, number>(sorted.map((m) => [m.id, 0]));
  const label = (m: { id: number; team_name: string }) => initialsAt(m.team_name, level.get(m.id)!);
  for (let guard = 0; guard < 40; guard++) {
    const groups = new Map<string, typeof sorted>();
    for (const m of sorted) groups.set(label(m), [...(groups.get(label(m)) ?? []), m]);
    const clashes = [...groups.values()].filter((g) => g.length > 1);
    if (clashes.length === 0) break;
    for (const g of clashes) for (const m of g) level.set(m.id, level.get(m.id)! + 1);
  }
  const out = new Map<number, string>();
  const seen = new Set<string>();
  for (const m of sorted) {
    let l = label(m);
    if (seen.has(l)) l = `${l}${m.id}`; // names identical after all extensions: the id keeps them apart
    seen.add(l);
    out.set(m.id, l);
  }
  return out;
}
