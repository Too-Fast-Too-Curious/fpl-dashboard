import { teamsStarted } from './fixtures';
import type { Chip, GwFile, GwPick, GwPlayer } from './gwFile';
import { CHIP_LABELS } from './weekProgress';

export type PosLabel = 'GK' | 'DEF' | 'MID' | 'FWD';
const POS_LABELS: PosLabel[] = ['GK', 'DEF', 'MID', 'FWD'];

export interface SquadRow {
  el: number;
  name: string;
  /** Position type 1 to 4 (GK, DEF, MID, FWD); 0 when the player is not in the file. */
  pos: number;
  /** Squad slot 1 to 15. */
  slot: number;
  /** FPL element code (photo) and team code (badge); null when the player is not in the file. */
  code: number | null;
  teamCode: number | null;
  teamShort: string | null;
  /** Raw GW points of the player. */
  pts: number;
  /** False until a fixture of the player's team in this GW has started: show "-", not 0. */
  played: boolean;
  /** Effective multiplier (TC gives 3); moves to the vice-captain when the captain did not play. */
  mult: number;
  /** pts x mult; for an auto-sub 'in' row (mult 0) it is pts, matching how raw is computed. */
  points: number;
  /** Mirrors the API is_captain / is_vice_captain flags. */
  captain: boolean;
  vice: boolean;
  /**
   * 'out': starter replaced by an auto-sub (stays in the XI rows); 'in': bench player who came on
   * (stays in `bench`, and `points` equals `pts` even though the file's mult is 0).
   */
  autosub: 'in' | 'out' | null;
}

export interface PosGroup {
  pos: number;
  label: PosLabel;
  rows: SquadRow[];
}

export interface TransferRow {
  el: number;
  name: string;
  pos: number;
  code: number | null;
  teamCode: number | null;
  /** GW points of the player. */
  pts: number;
  played: boolean;
}

export interface SquadView {
  managerId: number;
  gw: number;
  chip: Chip | null;
  /** BB, TC, FH, WC or AM; null without a chip. */
  chipLabel: string | null;
  xi: PosGroup[];
  /** In bench order (slot 12 to 15); empty on Bench Boost, where all 15 sit in `xi`. */
  bench: SquadRow[];
  captain: SquadRow | null;
  vice: SquadRow | null;
  transfersIn: TransferRow[];
  transfersOut: TransferRow[];
  /** Positive cost, 0 when none. */
  hit: number;
  /** U+2212 followed by the cost, e.g. "−4"; null when there is no hit. */
  hitLabel: string | null;
  raw: number;
  net: number;
  final: boolean;
}

/**
 * Multiplier per element. A file saved before FPL processed the GW still has the armband on a captain
 * who did not play, so apply the rule of `fpl/live.py`: once the captain's fixtures are over with 0
 * minutes, the captain loses the multiplier and a vice-captain who played takes it.
 */
function effectiveMults(file: GwFile, picks: GwPick[], byEl: Map<number, GwPlayer>): Map<number, number> {
  const mults = new Map(picks.map((p) => [p.el, p.mult]));
  const captain = picks.find((p) => p.c);
  const pl = captain && byEl.get(captain.el);
  if (!captain || !pl || captain.mult <= 1 || pl.min > 0) return mults;
  const done = file.fixtures
    .filter((fx) => fx.home === pl.team || fx.away === pl.team)
    .every((fx) => fx.status === 'ft' || fx.status === 'ft_provisional');
  if (!done) return mults;
  mults.set(captain.el, 1);
  const vice = picks.find((p) => p.vc);
  if (vice && vice.mult > 0 && (byEl.get(vice.el)?.min ?? 0) > 0) mults.set(vice.el, captain.mult);
  return mults;
}

export function squadView(file: GwFile, managerId: number): SquadView | null {
  const squad = file.squads[String(managerId)];
  if (!squad) return null;
  const byEl = new Map<number, GwPlayer>(file.players.map((p) => [p.el, p]));
  const autosubs = squad.autosubs ?? [];
  const subOut = new Set(autosubs.map((a) => a.out));
  const subIn = new Set(autosubs.map((a) => a.in));
  const mults = effectiveMults(file, squad.picks, byEl);
  const bboost = squad.chip === 'bboost';
  const started = teamsStarted(file.fixtures);
  const played = (pl: GwPlayer | undefined) => pl !== undefined && started.has(pl.team);

  const row = (pick: (typeof squad.picks)[number]): SquadRow => {
    const pl = byEl.get(pick.el);
    const team = pl ? file.teams[String(pl.team)] : undefined;
    const pts = pl?.pts ?? 0;
    const mult = mults.get(pick.el) ?? pick.mult;
    return {
      el: pick.el,
      name: pl?.name ?? `#${pick.el}`,
      pos: pl?.pos ?? 0,
      slot: pick.pos,
      code: pl?.code ?? null,
      teamCode: team?.code ?? null,
      teamShort: team?.short ?? null,
      pts,
      played: played(pl),
      mult,
      points: subIn.has(pick.el) && mult === 0 ? pts : pts * mult,
      captain: pick.c,
      vice: pick.vc,
      autosub: subOut.has(pick.el) ? 'out' : subIn.has(pick.el) ? 'in' : null,
    };
  };

  const rows = [...squad.picks].sort((a, b) => a.pos - b.pos).map(row);
  const starters = bboost ? rows : rows.filter((r) => r.slot <= 11);
  const bench = bboost ? [] : rows.filter((r) => r.slot > 11);
  const xi: PosGroup[] = POS_LABELS.map((label, i) => ({
    pos: i + 1,
    label,
    rows: starters.filter((r) => r.pos === i + 1),
  }));

  const tRow = (el: number): TransferRow => {
    const pl = byEl.get(el);
    const team = pl ? file.teams[String(pl.team)] : undefined;
    return { el, name: pl?.name ?? `#${el}`, pos: pl?.pos ?? 0, code: pl?.code ?? null, teamCode: team?.code ?? null, pts: pl?.pts ?? 0, played: played(pl) };
  };

  const standing = file.live.standings.find((s) => s.id === managerId);
  const computedRaw =
    starters.reduce((n, r) => n + r.points, 0) +
    bench.filter((r) => r.autosub === 'in').reduce((n, r) => n + r.pts, 0);

  return {
    managerId,
    gw: file.gw,
    chip: squad.chip,
    chipLabel: squad.chip ? (CHIP_LABELS[squad.chip] ?? null) : null,
    xi,
    bench,
    captain: rows.find((r) => r.captain) ?? null,
    vice: rows.find((r) => r.vice) ?? null,
    transfersIn: (squad.transfers?.in ?? []).map(tRow),
    transfersOut: (squad.transfers?.out ?? []).map(tRow),
    hit: squad.hit,
    hitLabel: squad.hit > 0 ? `−${squad.hit}` : null,
    raw: standing?.raw ?? computedRaw,
    net: standing?.net ?? computedRaw - squad.hit,
    final: file.final,
  };
}
