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
export function statusView(row: Pick<FixtureRow, 'status' | 'ko' | 'statusLabel'>, now: Date): StatusView {
  switch (row.status) {
    case 'ft':
      return { tone: 'done', label: 'FT', note: null, showScore: true };
    case 'ft_provisional':
      return { tone: 'done', label: 'FT', note: 'โบนัสยังไม่ยืนยัน', showScore: true };
    case 'live':
      return { tone: 'live', label: row.statusLabel, note: null, showScore: true };
    default: {
      const ko = new Date(row.ko).getTime();
      if (!Number.isNaN(ko) && ko <= now.getTime()) {
        return { tone: 'wait', label: 'กำลังแข่ง · รออัปเดต', note: null, showScore: false };
      }
      return { tone: 'pre', label: row.statusLabel, note: null, showScore: false };
    }
  }
}

export const NO_OWNERS_TEXT = 'ไม่มีใครในลีกมีนักเตะ';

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
export function statParts(p: Pick<FixturePlayerRow, 'goals' | 'assists' | 'bonus'>): StatPart[] {
  const parts: StatPart[] = [
    { key: 'goals', label: 'ประตู', value: p.goals },
    { key: 'assists', label: 'แอสซิสต์', value: p.assists },
    { key: 'bonus', label: 'โบนัส', value: p.bonus },
  ];
  return parts.filter((x) => x.value > 0);
}

/** Accessible one-line summary of a score row. */
export function rowAriaLabel(row: FixtureRow, view: StatusView): string {
  const score = view.showScore && row.homeScore !== null && row.awayScore !== null ? `${row.homeScore} ต่อ ${row.awayScore}` : 'ยังไม่มีสกอร์';
  return `${row.homeShort} ${score} ${row.awayShort}, ${view.label}`;
}
