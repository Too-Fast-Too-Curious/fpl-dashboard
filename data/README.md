# data/

Everything the bot publishes and the site reads lives here. Nothing is written at the repo root.

```
data/
  README.md
  league.json        # league summary: managers, per-GW history, max_gw, last_* markers
  meta.json          # bot state, schema_version, updated_at
  supporters.json    # manager -> club
  season/teams.json
  season/fixtures.json
  gw/{n}.json        # one file per gameweek
  bot/{n}.json       # the bot team per gameweek, and index.json
  recap/2026.json    # year recap per manager, frozen
```

- `league.json`: league name, `max_gw`, `last_*` markers and each manager's per-GW `raw`/`hit`/`net`/`total` (plus optional fields, written only when known: `captain` = `{"el": <element id>, "points": <base GW points>}` and `tb` = `[captain pts, vice-captain pts, goals]`, the GW tie-break triple, base points without multiplier and goals by players who counted). Ranking order for a GW: net, then `tb` in that order (higher first; missing `tb` counts as `[0,0,0]`), then raw (smaller hit), then manager id. Until FPL confirms a GW (`finished` and `data_checked`, the same condition as the final message), its `raw`/`hit`/`net` come from the live standings in `gw/{n}.json` (FPL's own history lags during matches and gets the automatic substitutions only later) and `total` moves by the same difference; once confirmed, FPL history is used as is. Written by `fpl/export.py` (`write_league`); read by the web app. Formerly the root `data.json`.
- `meta.json`: `schema_version`, `updated_at`, bot state (push quota, last notified/live GW, `bot.last_deadline_gw` = last GW whose transfer-deadline reminder was sent; missing reads as 0) and per-file change stamps. Written and read by the bot (`fpl/decide.py` `load_state`); the web app may read `updated_at`.
- `supporters.json`: manager id to club, plus optional looks for the cartoon player. Maintained by hand; read by the web app
  only (`web/src/lib/supporters.ts`; the bot's `fpl/stats.py` `club_table` takes an already-built mapping and never reads
  this file). Each manager is either `"<id>": "LIV"` or an object
  `{"club": "LIV", "skin": "#E0AC69", "hair": "#2B1B10", "hair_style": "spiky"}`. All fields but `club` are optional:
  `skin` and `hair` are `#RRGGBB` colours (absent or invalid: picked from the manager id), `hair_style` is `spiky`,
  `curly` or `short` (absent or invalid: `short`). Unknown fields are ignored. Kit colours, including optional shirt
  `stripes`, live in `web/src/components/kits.ts`, not in this file.
- `season/teams.json`: Premier League team ids, short names and codes. Written by the bot; read by the web app.
- `season/fixtures.json`: season fixture list with kickoff times and difficulty, plus `deadlines`: FPL transfer deadline per GW as `{"<gw>": "<ISO UTC time>"}` (only GWs FPL gives a deadline for). Written by the bot (refreshed on the morning run); read by the web app (fixtures) and the schedule gate (kickoffs and deadlines).
- `bot/{n}.json`: the team picked by the algorithm (`docs/bot-team.md`), in the shape of `gw/{n}.json` with one squad under manager id `0`, plus `bot`: `picked_at`, `deadline`, `formation`, `cost` (tenths of a million), `predicted`, `xp`, `why` (points each reason adds to `xp`; not in older files) and `costs` by element id, and `simulated: true` for gameweeks run on past data. Picks change only before the deadline; frozen once `final: true`. `bot/index.json` lists the gameweeks, newest first. Written by `fpl/botpicks.py`; read by the web app and the LINE Worker (`worker/`).
- `recap/2026.json`: each manager's 2026 (GW1-GW18): results, top players, captains, bench, head-to-heads,
  the bot, and the `titles` they can draw (every one is true for them, rarest first). Computed only from the
  other files here by `python3 -m fpl.recap` (`fpl/recap.py`). The bot does not run it: the file is frozen.
  Captain points are before the multiplier; all other squad points are as scored. Read by the web app
  (`web/src/lib/recap.ts`), which hides the recap button when the file is missing.
- `gw/{n}.json`: one gameweek: fixtures, live rows, squads, transfers. Written by the bot; frozen once `final: true`; read by the web app.
  Each `players[]` row may carry `exp`, the points breakdown per fixture from the FPL live `explain`:
  `[{"fx": <fixture id>, "s": [[identifier, value, points], ...]}]`, e.g.
  `{"fx": 145, "s": [["minutes", 90, 2], ["goals_scored", 1, 5], ["provisional_bonus", 2, 2]]}`.
  `minutes` is always kept; other stats only when they scored points. While bonus is not
  confirmed, the provisional bonus that `pts` already includes appears as a `provisional_bonus`
  line, so the lines sum to `pts`. `exp` is `[]` for a blank gameweek or before kickoff. The field
  is optional and additive (`schema_version` stays 1). Each row may also carry `st`, the non-zero
  whole-GW stats that are shown whether they scored or not (`bps`, `saves`,
  `defensive_contribution`, `expected_goals`, `expected_assists`, `expected_goals_conceded`;
  expected stats as numbers to 2 decimals), e.g. `{"bps": 14, "saves": 3}`; `{}` when the player
  did not play. The bot adds a missing `exp` and `st` to final files (`export.add_breakdowns`, up to
  14 GWs a run; a run does not exit early while one is missing) and changes nothing else in
  them; a player whose breakdown does not add up to `pts` keeps no `exp` and is not retried. Readers must still fall back to `fixtures`
  (goals, assists, bonus) and `min` when `exp` is absent.

Rules:

- Squads are keyed by manager id only.
- The folder never contains image URLs, footballer birth dates or news.
