import type { GwRecord, LeagueData } from '../league';

/** Synthetic league.json: three managers (the gwSample ids), GW 1..15, GW 15 still live. */
function history(seed: number): Record<string, GwRecord> {
  const out: Record<string, GwRecord> = {};
  let total = 0;
  for (let gw = 1; gw <= 15; gw++) {
    const raw = 40 + ((seed * 7 + gw * 3) % 30);
    total += raw;
    out[String(gw)] = { raw, hit: 0, net: raw, total };
  }
  return out;
}

export const leagueSample: LeagueData = {
  league_name: 'Synthetic Coffee League',
  max_gw: 15,
  last_notified_gw: 14,
  managers: [
    { id: 1001, team_name: 'Team Alpha', player_name: 'Manager A', history: history(1) },
    { id: 1002, team_name: 'Team Bravo', player_name: 'Manager B', history: history(2) },
    { id: 1003, team_name: 'Team Charlie', player_name: 'Manager C', history: history(3) },
  ],
};
