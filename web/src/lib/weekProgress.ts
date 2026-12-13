import type { TFn } from '../i18n/I18nProvider';
import { teamsStarted } from './fixtures';
import type { Chip, GwFile } from './gwFile';

export const CHIP_LABELS: Readonly<Record<Chip, string>> = Object.freeze({
  bboost: 'BB',
  '3xc': 'TC',
  freehit: 'FH',
  wildcard: 'WC',
  manager: 'AM',
});

/** One manager's progress in a GW: how many of the players who count have had their match kick off. */
export interface WeekProgress {
  /** Players who count (XI, or all 15 on Bench Boost) whose team has a started fixture. */
  played: number;
  /** 11, or 15 on Bench Boost. */
  total: number;
  chip: Chip | null;
  /** BB, TC, FH, WC or AM; null without a chip. */
  chipLabel: string | null;
}

/**
 * Progress per manager id from a GW file. Counts the squad as picked (slots 1 to 11, or 1 to 15 on
 * Bench Boost), so it reads as "how far through the GW is this team"; a player with no fixture
 * (blank GW) never counts as played.
 */
export function weekProgress(file: GwFile): Map<number, WeekProgress> {
  const started = teamsStarted(file.fixtures);
  const teamOf = new Map(file.players.map((p) => [p.el, p.team]));
  const out = new Map<number, WeekProgress>();
  for (const [id, squad] of Object.entries(file.squads)) {
    const total = squad.chip === 'bboost' ? 15 : 11;
    const counted = squad.picks.filter((p) => p.pos <= total);
    const played = counted.filter((p) => {
      const team = teamOf.get(p.el);
      return team !== undefined && started.has(team);
    }).length;
    out.set(Number(id), {
      played,
      total,
      chip: squad.chip,
      chipLabel: squad.chip ? (CHIP_LABELS[squad.chip] ?? null) : null,
    });
  }
  return out;
}

/** Full chip name for titles and screen readers. */
export function chipName(chip: Chip | null, t: TFn): string {
  switch (chip) {
    case 'bboost':
      return t('chip.bboost');
    case '3xc':
      return t('chip.3xc');
    case 'freehit':
      return t('chip.freehit');
    case 'wildcard':
      return t('chip.wildcard');
    case 'manager':
      return t('chip.manager');
    default:
      return '';
  }
}
