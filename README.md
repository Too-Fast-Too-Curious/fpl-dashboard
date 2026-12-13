# FPL Coffee League

A dashboard and a LINE bot for a Fantasy Premier League coffee league. Weekly net points
(after transfer hits) decide who gets a free coffee, who breaks even and who pays the bill.

- Dashboard: React + Vite + TypeScript, served on GitHub Pages at
  `https://pksng.github.io/fpl-dashboard/`.
- Bot: Python standard library only. Fetches FPL data, writes `data/`, and sends capped LINE
  updates (live scoring, banter, final results).

## Layout

| Path | Purpose |
| --- | --- |
| `web/` | Dashboard source (see `web/README.md`) |
| `fpl/` | Bot: API client, live scoring, banter, decisions, LINE push, export, schedule gate |
| `data/` | Published data written by the bot and read by the dashboard (see [data/README.md](data/README.md)) |
| `locales/` | Bot message catalogs (`locales/line/th.json`) |
| `tests/` | Python unit tests (`python3 -m unittest discover -s tests`) |
| `.github/workflows/` | `update-and-deploy.yml` |

## Run the dashboard locally

```sh
cd web && npm ci && npm run dev
```

Opens at `http://localhost:5173/fpl-dashboard/`. `npm run dev` mirrors `../data` into
`web/public/data` first. Tests: `npm test`.

## Run the bot locally

```sh
FPL_LEAGUE_ID=<your league id> DRY_RUN=1 python3 -m fpl
```

`DRY_RUN=1` prints what would be sent and does not call LINE. Without `FPL_LEAGUE_ID` the bot
logs "FPL_LEAGUE_ID is not set" and exits 0. Do not push or deploy from a local machine; the
workflow does that.

## Data

`data/` holds `league.json`, `meta.json`, `supporters.json`, `season/` and `gw/{n}.json`.
The layout and rules are in [data/README.md](data/README.md). Edit `data/supporters.json` by
hand to map a manager id to a club (add the club under `clubs` first). Keep the file's JSON
format (2-space indent).

## Workflow

`.github/workflows/update-and-deploy.yml` has one job `update-build` and one job `deploy`.

- `schedule` (every 30 minutes, cron `7,37 * * * *` UTC): `python -m fpl.gate` decides if a run
  is due. It is due in these cases:
  - `bootstrap`: the committed schedule files are missing or unreadable.
  - `match-window`: from 30 minutes before the first kickoff of a day to 2 h 30 after the last.
  - `morning-after`: 08:00-09:00 Bangkok, when a fixture kicked off in the previous 24 hours.
  - `final-pending`: 15:00-18:00 Bangkok, when a finished gameweek is not yet notified.
  - `daily-refresh`: 06:00-06:30 Bangkok (calendar and postponements).
  - Otherwise `idle`: the run ends without running the bot or building.
- When due: bot tests, then `python -m fpl`, then commit `data/` if it changed, then build and
  deploy when data changed.
- `push` to `main`: build and deploy only (the bot does not run).
- `workflow_dispatch`: skips the gate, runs tests and the bot, then builds and deploys.
- A failing bot test fails the job before anything is sent.

### Repository variables

`FPL_LEAGUE_ID`, `DRY_RUN` (`1` = no LINE sends), `MONTHLY_PUSH_BUDGET` (default 200),
`BOT_LOCALE` (default `th`), `LINE_GROUP_SIZE` (default 10), `DASHBOARD_URL` (default is the
Pages URL above). The workflow passes `FPL_LEAGUE_ID`, `DRY_RUN` and `MONTHLY_PUSH_BUDGET`;
the others are read by the bot if you add them to the workflow `env`.

### Repository secrets

`LINE_CHANNEL_ACCESS_TOKEN`, `LINE_TARGET_ID`. Never commit their values.

### Rollback

Revert the merge commit on `main`. The push triggers a rebuild and redeploy of Pages.
Data commits are plain commits and can be reverted the same way.

## Premier League images

Player photos and club badges are hotlinked from premierleague.com and never stored in the
repo or in `data/`. To stop every request to premierleague.com, set `PL_ASSETS = false` in
`web/src/lib/plAssets.ts`; all images then use their fallbacks.

See [CONTRIBUTING.md](CONTRIBUTING.md), [AGENTS.md](AGENTS.md), [CHANGELOG.md](CHANGELOG.md) and
`VERSION`.
