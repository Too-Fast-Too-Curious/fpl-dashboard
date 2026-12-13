import type { GwFile, GwPick, GwPlayer, GwSquad } from '../gwFile';

/*
 * Synthetic GW file following the schema_version 1 contract. All names, ids and teams are invented.
 * Managers: 1001 (Triple Captain, -4 hit, 2 transfers, an auto-sub), 1002 (plain), 1003 (Bench Boost).
 * Fixtures: 5, one of them postponed (no kickoff).
 */

// el -> [name, team, pos(1..4), code, pts, minutes]
const POOL: Record<number, [string, number, number, number, number, number]> = {
  9001: ['Keeper One', 1, 1, 700001, 6, 90],
  9002: ['Keeper Two', 2, 1, 700002, 0, 0],
  9011: ['Defender A', 1, 2, 700011, 2, 90],
  9012: ['Defender B', 3, 2, 700012, 0, 0],
  9013: ['Defender C', 4, 2, 700013, 6, 90],
  9014: ['Defender D', 5, 2, 700014, 1, 90],
  9015: ['Defender E', 6, 2, 700015, 5, 90],
  9021: ['Midfielder A', 2, 3, 700021, 9, 90],
  9022: ['Midfielder B', 3, 3, 700022, 3, 75],
  9023: ['Midfielder C', 5, 3, 700023, 4, 80],
  9024: ['Midfielder D', 6, 3, 700024, 2, 60],
  9025: ['Midfielder E', 4, 3, 700025, 1, 20],
  9031: ['Forward A', 2, 4, 700031, 13, 90],
  9032: ['Forward B', 4, 4, 700032, 8, 88],
  9033: ['Forward C', 5, 4, 700033, 2, 70],
  9041: ['Sold Mid', 6, 3, 700041, 7, 90],
  9042: ['Sold Def', 1, 2, 700042, 1, 90],
};

const BASE = [9001, 9011, 9012, 9013, 9014, 9021, 9022, 9023, 9031, 9032, 9033, 9002, 9015, 9024, 9025];

function picks(captain: number, vice: number, captainMult: number, bboost = false): GwPick[] {
  return BASE.map((el, i) => ({
    el,
    pos: i + 1,
    mult: el === captain ? captainMult : i < 11 || bboost ? 1 : 0,
    c: el === captain,
    vc: el === vice,
  }));
}

const squads: Record<string, GwSquad> = {
  '1001': {
    picks: picks(9031, 9032, 3),
    chip: '3xc',
    hit: 4,
    transfers: { in: [9031, 9023], out: [9041, 9042] },
    autosubs: [{ out: 9012, in: 9015 }],
  },
  '1002': {
    picks: picks(9032, 9031, 2),
    chip: null,
    hit: 0,
    transfers: { in: [], out: [] },
    autosubs: [],
  },
  '1003': {
    picks: picks(9021, 9031, 2, true),
    chip: 'bboost',
    hit: 0,
    transfers: { in: [], out: [] },
    autosubs: [],
  },
};

function players(): GwPlayer[] {
  return Object.entries(POOL).map(([id, [name, team, pos, code, pts, min]]) => {
    const el = Number(id);
    const owners: number[] = [];
    const captains: number[] = [];
    const bench: number[] = [];
    for (const [mid, sq] of Object.entries(squads)) {
      const pick = sq.picks.find((p) => p.el === el);
      if (!pick) continue;
      owners.push(Number(mid));
      if (pick.c) captains.push(Number(mid));
      if (pick.pos > 11 && sq.chip !== 'bboost') bench.push(Number(mid));
    }
    return { el, name, team, pos, code, pts, min, owners, captains, bench };
  });
}

export const gwSample: GwFile = {
  schema_version: 1,
  gw: 15,
  updated_at: '2026-12-13T20:15:00+07:00',
  final: false,
  teams: {
    '1': { short: 'AAA', name: 'Alpha FC', code: 9101 },
    '2': { short: 'BBB', name: 'Bravo United', code: 9102 },
    '3': { short: 'CCC', name: 'Charlie Town', code: 9103 },
    '4': { short: 'DDD', name: 'Delta City', code: 9104 },
    '5': { short: 'EEE', name: 'Echo Rovers', code: 9105 },
    '6': { short: 'FFF', name: 'Foxtrot Athletic', code: 9106 },
    '7': { short: 'GGG', name: 'Golf Wanderers', code: 9107 },
  },
  fixtures: [
    // 23:30 Bangkok on 2026-12-12, 16:30Z
    { id: 501, ko: '2026-12-12T16:30:00Z', home: 1, away: 2, home_score: 1, away_score: 2,
      status: 'ft', minutes: 90, goals: [[9031, 2], [9011, 1]], assists: [[9021, 1]], bonus: [[9031, 3], [9021, 2]] },
    // 00:30 Bangkok on 2026-12-13, 17:30Z: same UTC day as above, next Bangkok day
    { id: 502, ko: '2026-12-12T17:30:00Z', home: 3, away: 4, home_score: 0, away_score: 1,
      status: 'ft_provisional', minutes: 90, goals: [[9032, 1]], assists: [], bonus: [[9032, 3]] },
    { id: 503, ko: '2026-12-13T12:00:00Z', home: 6, away: 7, home_score: 1, away_score: 0,
      status: 'live', minutes: 63, goals: [[9024, 1]], assists: [], bonus: [] },
    // postponed: no kickoff
    { id: 504, ko: null, home: 1, away: 7, home_score: null, away_score: null,
      status: 'pre', minutes: 0, goals: [], assists: [], bonus: [] },
    // 02:00 Bangkok on 2026-12-15
    { id: 505, ko: '2026-12-14T19:00:00Z', home: 2, away: 3, home_score: null, away_score: null,
      status: 'pre', minutes: 0, goals: [], assists: [], bonus: [] },
  ],
  players: players(),
  squads,
  live: {
    finished_fixtures: 2,
    total_fixtures: 5,
    provisional: true,
    standings: [
      { id: 1001, raw: 58, hit: 4, net: 54, captain_points: 39 },
      { id: 1002, raw: 49, hit: 0, net: 49, captain_points: 16 },
      { id: 1003, raw: 52, hit: 0, net: 52, captain_points: 18 },
    ],
  },
};
