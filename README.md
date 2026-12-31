# FPL Coffee League

A dashboard and a LINE bot for a Fantasy Premier League coffee league. Weekly net points
(after transfer hits) decide who gets a free coffee, who breaks even and who pays the bill.

- Dashboard: React + Vite + TypeScript, served on GitHub Pages at
  `https://too-fast-too-curious.github.io/fpl-dashboard/`.
- Bot team: every gameweek an algorithm picks a new £100.0m team, shown in the dashboard's Bot tab
  with predicted and real points and the reasons for each pick (see
  [docs/bot-team.md](docs/bot-team.md)).
- Bot: Python standard library only. Fetches FPL data, writes `data/`, and sends capped LINE
  updates (live scoring, banter, final results).
- LINE Worker: a Cloudflare Worker that answers `/botpick` in the group with the bot team and
  `/botcoffeetable` with the season coffee ranking.

## Architecture

![Architecture: a GitHub Actions run, started again by its own tick job, gates on match times, runs the bot against the FPL API, pushes LINE messages, commits data/, then builds the dashboard and deploys it to GitHub Pages; a Cloudflare Worker receives the LINE webhook, pulls the bot team from GitHub Pages and replies in the group](docs/architecture.png)

Source: [docs/architecture.html](docs/architecture.html).

### Push and pull

The bot team reaches the LINE group in two ways. Both show the same card and read the same data.

| | Push | Pull |
| --- | --- | --- |
| Starts when | The schedule says a reminder is due | Someone types `/botpick` in the group |
| Runs on | GitHub Actions (`python -m fpl`) | Cloudflare Worker `fpl-line` (`worker/`) |
| Team comes from | Picked again just before sending | The last published `data/bot/` on GitHub Pages |
| Sent with | LINE push message | LINE reply message |
| Limits | Quiet hours, one reminder per gameweek, `MONTHLY_PUSH_BUDGET` | None of these; it answers at any time |

What happens after `/botpick`:

1. LINE sends the message to the Worker (webhook).
2. The Worker checks LINE's signature and rejects anything else with HTTP 401.
3. It reads `data/bot/index.json` from GitHub Pages, finds the next gameweek whose deadline is still
   ahead, and reads that team.
4. It replies with the card, or with a short text when there is no team or the site cannot be read.

The Worker never calls GitHub Actions or the FPL API, and the bot never calls the Worker. If one
stops, the other still works; the Worker then shows the last published team.

## Schedule

![Schedule: a tick job starts the next run every 5 minutes in a match window and otherwise at :07 and :37, the bot runs only inside the gate windows, and its LINE messages go out only between 08:00 and 23:00 Bangkok time, while /botpick replies come at any time](docs/schedule.png)

All times are Asia/Bangkok. Source: [docs/schedule.html](docs/schedule.html).

1. **Cron** starts the workflow at minute :07 and :37 of every hour.
2. **Gate** (`python -m fpl.gate`, offline, a few seconds) lets the run continue only inside a window:

   | Window | When |
   | --- | --- |
   | Match window | 30 min before the day's first kickoff to 2 h 30 after the last |
   | Deadline reminder | 4 h to 1 h before a gameweek's transfer deadline, outside quiet hours; 20:00–22:30 the evening before when that leaves fewer than 2 cron slots; closed once sent |
   | Bot team | The last 90 minutes before a transfer deadline, for the latest team news |
   | Morning after | 08:00–09:00, if a match kicked off in the last 24 h |
   | Final pending | 15:00–23:00, once a gameweek's last match is over and its final is not sent |
   | Daily refresh | 06:00–08:00, calendar and postponements |

   The gate never calls the internet: it reads the committed calendar `data/season/fixtures.json`.
   Every bot run (the daily refresh included) re-downloads the FPL fixtures and commits the calendar
   when kickoff times change, so moved or postponed matches shift their window. Any gate error runs
   the bot anyway.
3. **Bot** refreshes `data/` and the dashboard on every run, but sends to LINE only when:
   - it is not quiet hours (23:00–08:00);
   - a final is due (finished and confirmed by FPL; at most 2 per run, sent first), or
   - a transfer-deadline reminder is due (one per gameweek, inside the deadline reminder window,
     never after the deadline; sent after finals and before a live), or
   - a live update is due (at most one a day, more matches finished than last time, none in play);
   - the month is under 80% of `MONTHLY_PUSH_BUDGET`.

   State is saved only after LINE accepts a message, so nothing is sent twice.

   The deadline reminder also carries the bot team for that gameweek as a squad card, in the same
   push. The bot picks the team again just before sending. If there is no team or LINE rejects the
   card, the reminder goes out as text only.

A normal week: one live update on the morning after each match day (08:07), one final per
gameweek, usually 15:07–16:07 the day after the last match, and one deadline reminder before the
next gameweek. The final ends with the next gameweek's deadline when it is known and still ahead.
For the usual 01:30 deadline the reminder goes out at 21:37 the evening before ("คืนนี้ 01:30 น.");
a deadline between about 02:08 and 09:37 falls back to 20:07 the evening before, and a daytime
deadline is reminded 4 h before (for example 14:37 for 18:30).

The reminder window is the 3 hours from 4 h to 1 h before the deadline, minus quiet hours. If what
is left holds fewer than two cron slots (:07/:37), so one missed run could lose it, the window is
20:00–22:30 on the evening before the deadline's date instead. `bot.last_deadline_gw` in
`data/meta.json` records the last reminded gameweek; only a deadline still ahead can be reminded,
so a fresh or older state never sends reminders for past gameweeks. Manual dispatch with
`send=deadline` sends the reminder for the next deadline now (still never after it).

## Layout

| Path | Purpose |
| --- | --- |
| `web/` | Dashboard source (see `web/README.md`) |
| `fpl/` | Bot: API client, live scoring, banter, decisions, LINE push, export, schedule gate, bot team |
| `data/` | Published data written by the bot and read by the dashboard (see [data/README.md](data/README.md)) |
| `worker/` | Cloudflare Worker for the LINE webhook: `/botpick`, `/botcoffeetable` and the ID collector |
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

`data/` holds `league.json`, `meta.json`, `supporters.json`, `season/`, `gw/{n}.json` and `bot/`.
The layout and rules are in [data/README.md](data/README.md). Edit `data/supporters.json` by
hand to map a manager id to a club (add the club under `clubs` first). Keep the file's JSON
format (2-space indent).

## Workflow

`.github/workflows/update-and-deploy.yml` has four jobs: `gate`, `update-build`, `deploy` and `tick`.

- `tick`: GitHub's cron often starts late or not at all, so every run on `main` ends with a `tick`
  job that waits and then dispatches the workflow with `tick=true`. The wait comes from
  `python -m fpl.gate --next-tick`: 5 minutes inside a match window, otherwise the next :07 or :37
  (UTC, at least 3 minutes ahead). That run is gated like a cron run and queues the next tick, so
  the rhythm keeps going on its own. More runs do not mean more LINE messages: sends follow
  match events and the bot's saved state (at most one live message per Bangkok day, one final and
  one deadline reminder per gameweek), not the number of runs. Only one tick waits at a time (a newer one cancels an
  older one), so a push, a manual run or a late cron run never doubles the chain; any of them
  restarts it if it breaks. Because of the wait, each run shows as in progress until the next
  tick (5 minutes during a match, up to about 35 minutes otherwise).
- `schedule` (every 30 minutes, cron `7,37 * * * *` UTC, kept as a backup) and `tick` runs: the
  `gate` job runs `python -m fpl.gate`
  to decide if a run is due. It runs outside the concurrency group, so a tick that is not due never
  replaces a pending run. It is due in these cases:
  - `bootstrap`: a schedule file is missing or unusable (`data/season/fixtures.json`), or
    `data/meta.json` is unreadable or lacks `last_notified_gw`.
  - `match-window`: from 30 minutes before the first kickoff of a day to 2 h 30 after the last.
  - `morning-after`: 08:00-09:00 Bangkok, when a fixture kicked off in the previous 24 hours.
  - `final-pending`: 15:00-23:00 Bangkok, when a finished gameweek is not yet notified.
  - `deadline-reminder`: inside the reminder window of a gameweek after `bot.last_deadline_gw`,
    from the `deadlines` map in `data/season/fixtures.json`.
  - `bot-team`: the last 90 minutes before a transfer deadline.
  - `daily-refresh`: 06:00-08:00 Bangkok (calendar and postponements).
  - Otherwise `idle`: nothing else runs.
  - If the gate itself errors it fails open (due).
- When due, `update-build` runs bot tests, then `python -m fpl`, commits `data/` if it changed
  (pull --rebase and push, 3 tries), then always builds and deploys.
- `push` to `main`: build and deploy only (the bot does not run).
- `workflow_dispatch` started by hand (`tick` off): no gate; runs tests and the bot, then builds and deploys. On a branch other
  than `main` it only tests and builds: the bot does not run and nothing is pushed.
- Jobs check out the current tip of the branch, so a queued run reads the newest `data/meta.json`.
- A failing bot test fails the job before anything is sent.

### Repository variables

`FPL_LEAGUE_ID`, `DRY_RUN` (`1` = no LINE sends), `MONTHLY_PUSH_BUDGET` (default 200),
`BOT_LINE_FORMAT` (`card` or `text`), `BOT_SQUAD_CARD` (`off` = no bot team in the deadline
reminder). The workflow passes these five. Each update is one push
with a text message plus a compact card (`card`, the default). Unset, empty or unknown values
mean `card`. Rollback without a code change: set `BOT_LINE_FORMAT` to `text` (text only, as
before). A card rejected by LINE with HTTP 400 is retried once as text.

The final card shows the winner's portrait from `web/public/line/<manager id>.jpg`: a 420x420 JPEG
of one frame of `web/src/assets/managers/<manager id>-coffee.webp` with the cup up (LINE cannot
show WebP), whose left 30% fades into the block colour `#0C6334`. A manager without that file gets the card without a picture.

### Repository secrets

`LINE_CHANNEL_ACCESS_TOKEN`, `LINE_TARGET_ID`. Never commit their values.

Optional: `LINE_MENTIONS` tags (@mentions) people: in a live message, the person a banter
line teases; in the final message, only the top 3, who are asked to choose a coffee. It is JSON mapping FPL
manager ids to LINE user ids, for example `{"1234567": "U<32 hex characters>"}`. People who are not
in it are shown by team name only. The ids must come from the same LINE provider as the bot. They
are personal data: keep them in the secret only. If LINE rejects the tags with HTTP 400, the
message is sent again without them. To turn tagging off, delete the secret.

### LINE Worker (`/botpick`, `/botcoffeetable`, `/botrecap26` and ID collector)

A small Cloudflare Worker, `fpl-line`, receives the LINE webhook. Its code is in `worker/`
(`cd worker && npm test`; Node 24, no dependencies).

- `/botpick` in the group: replies with the bot team for the next deadline, read from the published
  `data/bot/`. It is the card of the deadline reminder; `fpl/squadcard.py` and
  `worker/src/index.js` must give the same card (`tests/golden/squad-card.json`).
- `/botcoffeetable` in the group: replies with each manager's season coffee balance (free minus paid)
  and the free, even and paid counts, from the published `data/league.json`. Finished gameweeks only,
  in the same order as the dashboard's Season tab.
- `/botrecap26` in the group: a card with the manager's portrait, a title drawn at random and a button that
  opens their 2026 recap on the site, from the published `data/recap/2026.json`. Alone it is the sender's own;
  `/botrecap26 @someone` or `/botrecap26 <team name>` is someone else's, and the card says who asked. To know
  people it needs the optional Worker secret `LINE_MENTIONS`, the same JSON as the repository secret; without
  it only team names work. An asker who is not in it is shown by their LINE display name.
- ID collector: to tag people in the LINE group, the bot needs each manager's LINE user ID. The bot
  does not read them from Cloudflare: copy them by hand into the `LINE_MENTIONS` secret, matched to
  FPL manager ids.

The workflow does not deploy the Worker. To deploy, replace the code of `fpl-line` in the Cloudflare
dashboard with `worker/src/index.js`. To roll back, pick the previous version under Deployments.
Optional Worker secret `LINE_GROUP_ID`: ignore every other group.

- In Cloudflare, set the Worker secrets `LINE_CHANNEL_SECRET` and `LINE_CHANNEL_ACCESS_TOKEN`
  (type Secret). Never commit them.
- In the LINE Developers Console, set the Worker URL as the webhook URL and turn on "Use webhook".
  Only the three commands and the ID collector need the webhook; the bot's own messages do not.
- When someone posts in the group, Workers Logs shows their display name and user ID, never the
  message text. User IDs are personal data: tell the group first, and never put the IDs in
  `data/`, commits or workflow logs (this repository is public).
- Keep the collected IDs in the private Cloudflare KV namespace `fpl-line-users`. Do not delete
  them or the Worker: tagging and later features need them.

### Advanced environment (local runs; not wired in the workflow)

`BOT_LOCALE` (default `th`), `LINE_GROUP_SIZE` (default 10), `DASHBOARD_URL` (default is the Pages
URL). Do not set them as empty repository variables: an empty `BOT_LOCALE` breaks the locale load.

### Go-live

1. Set the repository variable `DRY_RUN=1`.
2. Push to `main`, then run the workflow by hand on `main` (a push run does not run the bot) and
   watch it: Pages deploys and the log shows the planned messages.
3. Delete `DRY_RUN`.

### Send a message by hand

Actions → "Update data, build web and deploy Pages" → Run workflow on `main`, then pick `send`:
`auto` follows the schedule, `live` sends a live update for the current gameweek now, `final`
re-sends the latest finished gameweek's final. A manual send skips quiet hours and the daily cap,
keeps the quota ceiling and counts as a normal send. From a terminal:
`gh workflow run update-and-deploy.yml --ref main -f send=live`.

### Rollback

Never revert `data/` or `data/meta.json`: `meta.json` holds the bot send state, and an older copy
re-sends messages the group already has. First try a repository variable: `BOT_LINE_FORMAT=text`
(text only) or `DRY_RUN=1` (no sends). To roll back code, revert only the code paths (`fpl/`,
`web/`, `.github/`, `locales/`), never `data/`.

## Premier League images

Player photos and club badges are hotlinked from premierleague.com and never stored in the
repo or in `data/`. To stop every request to premierleague.com, set `PL_ASSETS = false` in
`web/src/lib/plAssets.ts`; all images then use their fallbacks.

See [CONTRIBUTING.md](CONTRIBUTING.md), [AGENTS.md](AGENTS.md), [CHANGELOG.md](CHANGELOG.md) and
`VERSION`.
