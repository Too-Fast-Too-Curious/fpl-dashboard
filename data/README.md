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
```

- `league.json`: league name, `max_gw`, `last_*` markers and each manager's per-GW `raw`/`hit`/`net`/`total` (plus optional fields, written only when known: `captain` = `{"el": <element id>, "points": <base GW points>}` and `tb` = `[captain pts, vice-captain pts, goals]`, the GW tie-break triple, base points without multiplier and goals by players who counted). Ranking order for a GW: net, then `tb` in that order (higher first; missing `tb` counts as `[0,0,0]`), then raw (smaller hit), then manager id. Written by `fpl/export.py` (`write_league`); read by the web app. Formerly the root `data.json`.
- `meta.json`: `schema_version`, `updated_at`, bot state (push quota, last notified/live GW) and per-file change stamps. Written and read by the bot (`fpl/decide.py` `load_state`); the web app may read `updated_at`.
- `supporters.json`: manager id to club, plus optional looks for the cartoon player. Maintained by hand; read by the web app
  only (`web/src/lib/supporters.ts`; the bot's `fpl/stats.py` `club_table` takes an already-built mapping and never reads
  this file). Each manager is either `"<id>": "LIV"` or an object
  `{"club": "LIV", "skin": "#E0AC69", "hair": "#2B1B10", "hair_style": "spiky"}`. All fields but `club` are optional:
  `skin` and `hair` are `#RRGGBB` colours (absent or invalid: picked from the manager id), `hair_style` is `spiky`,
  `curly` or `short` (absent or invalid: `short`). Unknown fields are ignored. Kit colours, including optional shirt
  `stripes`, live in `web/src/components/kits.ts`, not in this file.
- `season/teams.json`: Premier League team ids, short names and codes. Written by the bot; read by the web app.
- `season/fixtures.json`: season fixture list with kickoff times and difficulty. Written by the bot (refreshed on the morning run); read by the web app.
- `gw/{n}.json`: one gameweek: fixtures, live rows, squads, transfers. Written by the bot; frozen once `final: true`; read by the web app.

Rules:

- Squads are keyed by manager id only.
- The folder never contains image URLs, footballer birth dates or news.
