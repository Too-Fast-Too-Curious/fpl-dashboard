# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/), and this
project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Bot: each run logs how many managers `LINE_MENTIONS` covers and the team names it misses, never a LINE
  user ID.

## [1.12.0] - 2026-12-31

### Added

- LINE Worker: `/botrecap26` replies with a carousel of the sender's own 2026 recap, ending with a title drawn
  at random. Needs the new Worker secret `LINE_MENTIONS`, the same value as the repository secret.
- `?p=<manager id>&recap=1` opens a manager's recap directly.

### Fixed

- Recap: the captain list has its padding back, so the shirts and numbers no longer touch the edge.

## [1.11.0] - 2026-12-31

### Added

- Profile: a "View Recap 2026" button opens a swipeable year recap (GW1-GW18): coffee, best week, player
  of the year, captains, bench, rivals, the bot, the worst sale and odd stats. The last card draws a title
  at random from the ones that are true for that manager.
- `data/recap/2026.json`, written once by `python3 -m fpl.recap`; later gameweeks do not change it.

## [1.10.0] - 2026-12-31

### Added

- LINE Worker: `/botcoffeetable` in the group replies with a card of the season coffee ranking: each
  manager's balance (free minus paid), free, even and paid gameweeks, and who paid the most.

## [1.9.1] - 2026-12-31

### Fixed

- Points that FPL corrects after full time (defensive contributions, bonus) now reach the dashboard on
  the next bot run, instead of only when the gameweek is final.

## [1.9.0] - 2026-12-30

### Added

- LINE final message: tags the top 3 and asks them to choose their coffee. Nobody else is tagged in it;
  the joke lines show team names only.

## [1.8.3] - 2026-12-28

### Fixed

- Squad view: when the captain did not play, the ×2 (×3 with Triple Captain) and the points show on
  the vice-captain, also in gameweeks saved before FPL moved the armband.
- LINE final message: the captain line uses the armband points (vice-captain included, multiplier
  applied), like the live message, instead of 0 for a captain who did not play.

## [1.8.2] - 2026-12-26

### Added

- LINE final card: the green top block shows the gameweek winner with a coffee, like the dashboard.

## [1.8.1] - 2026-12-26

### Added

- Bot tab: match odds under model B, as the chance of each result and the expected goals.

### Changed

- Bot tab: the dropdown says only "Model A" and "Model B".
- The bot log says how many matches have bookmaker odds, or that the download failed.

## [1.8.0] - 2026-12-26

### Added

- Bot tab: a dropdown to compare model A (the old formula) with model B (the new one). LINE sends
  the team of model B from GW18.

### Changed

- Bot team: expected points now include the 2 points for defensive contributions (tackles,
  clearances, recoveries), which the bot used to under-estimate for defenders. The dashboard shows
  them as their own reason.
- Bot team: expected points now use bookmaker odds (football-data.co.uk) for clean sheets, goals
  conceded and attack when every match of the gameweek has them, and the formula without odds
  otherwise. The dashboard shows the same reasons as before.

## [1.7.1] - 2026-12-24

### Added

- Simplified Chinese dashboard (`?lang=zh`, 中文 in the language dropdown), with dates in `zh-CN`
  (Bangkok time) and a system Chinese font fallback, so no extra font is downloaded.

## [1.7.0] - 2026-12-24

### Added

- Manager profile: tap a manager's picture to see the large portrait, season points, badges, coffee record,
  personal records and a bar for every gameweek. Swipe or use the arrows to change manager; the share
  button sends a link to it (`?p=<id>`).

## [1.6.3] - 2026-12-24

### Changed

- "Top of the week" card: the still portrait shows at once while the coffee animation downloads.
- After an update, the app keeps the saved portraits and animations that did not change instead of
  downloading them again.

## [1.6.2] - 2026-12-24

### Fixed

- "Top of the week" card: the coffee video now always plays by itself. It is an animated picture, because
  phones can block video autoplay (for example iPhone Low Power Mode).

## [1.6.1] - 2026-12-24

### Added

- "Top of the week" card: the winner's portrait is now a short silent video of them drinking coffee,
  different for each manager. The still portrait shows while it loads and when the phone is set to
  reduce motion.

### Fixed

- "Top of the week" card: long names no longer run under the portrait.
- The version link in the dashboard footer and the links in this changelog use the repository's new
  address.

## [1.6.0] - 2026-12-24

### Changed

- Dashboard: each league manager has their own 3D portrait instead of the cartoon player, in the
  weekly results, season table, charts and squad sheet (where it replaces the club shirt), and a large
  one on the "Top of the week" card. Managers without a portrait keep the cartoon. Footballers keep
  their Premier League photos.
- Docs: the diagrams and README show the Cloudflare Worker, and how the bot team reaches LINE by push
  (reminder) and by pull (`/botpick`).

## [1.5.0] - 2026-12-23

### Added

- Bot tab: a team picked by an algorithm every gameweek (100.0m, no transfers, no chips) with its
  expected points, cost and real points. The bot saves it in `data/bot/`.
- The schedule gate also runs the bot in the last 90 minutes before a transfer deadline, so the bot
  team uses the latest team news. This sends no extra LINE messages.
- Banter lines can tag (@mention) the person they tease. Optional secret `LINE_MENTIONS` maps
  FPL manager ids to LINE user ids; without it, messages are unchanged.
- The deadline reminder in LINE also shows the bot team as a squad card, in the same push. The team
  is picked again just before sending. Repository variable `BOT_SQUAD_CARD=off` turns it off.
- `worker/`: the code of the Cloudflare Worker `fpl-line`, which answers `/botpick` in the LINE group
  with the same card.
- Bot tab: tap a player to see why the bot picked them, with the points each reason adds, and a "How
  does the bot choose?" section with the equations. `data/bot/{gw}.json` has a new optional part,
  `bot.why`; gameweeks saved before this have no reasons.

### Changed

- Dashboard menu on phones: icons, with the word on the open tab, so five tabs fit on one line.
- Cleaner Bot tab, with the expected points as the main number.
- The Bot tab uses the gameweek picker in the header, like every other tab, and keeps the same
  gameweek when you switch tabs. The next arrow goes on to the team for the coming gameweek.

### Fixed

- The dashboard button in LINE messages opened the old site address, which no longer works after the
  repository moved. It now opens `https://too-fast-too-curious.github.io/fpl-dashboard/`.

## [1.4.3] - 2026-12-22

### Fixed

- The week table lost automatic substitution points between the last match and FPL's confirmation
  of the gameweek, so it could differ from the final message. `data/league.json` now keeps the
  live standings until FPL confirms the gameweek, not only until every match is finished.
- A web test that sometimes failed (fixtures tab, unknown day) stopped the deploy, which left the
  site on old data after the final was sent. The test now waits for the callback.

## [1.4.2] - 2026-12-13

### Fixed

- During a live gameweek the week table showed fewer points than a manager's squad: the table
  used FPL's entry history, which lags the live player points during matches. While a gameweek is
  not final, its points in `data/league.json` now come from the same live standings as
  `data/gw/{n}.json`, and the season total moves with them.
- Scheduled runs did not start: GitHub's cron started no run for hours. Every run on `main` now
  ends with a `tick` job that dispatches the workflow again (gated like a cron run): every 5
  minutes inside a match window (`python -m fpl.gate --next-tick`), otherwise at the next :07 or
  :37. The cron stays as a backup. LINE sends are unchanged: they follow match events, not the
  number of runs.

### Changed

- The workflow uses `actions/deploy-pages@v5` (Node 24), the last action that still logged the
  Node 20 deprecation warning.

## [1.4.1] - 2026-12-13

### Changed

- The workflow uses `actions/configure-pages@v6` and `actions/upload-pages-artifact@v5`, which run
  on Node 24; the older versions ran on the deprecated Node 20 and logged a warning on every run.

## [1.4.0] - 2026-12-13

### Added

- The dashboard can be installed to the phone's home screen (web manifest, icons and a service
  worker) and opens offline with the last loaded data, with a notice that says the data is a
  saved copy and from when. Premier League images are never cached.
- A "Share image" button in the week table makes a picture of the gameweek result (marked
  provisional while the gameweek is live) and opens the share sheet, or downloads the picture
  where sharing files is not supported.

### Changed

- Dashboard links in LINE messages end with `openExternalBrowser=1`, so LINE opens them in the
  phone's browser, where the dashboard can be installed and can share images.

## [1.3.0] - 2026-12-13

### Added

- Tap a player in the fixtures tab to open the same player detail as the squad sheet (points
  breakdown and other stats), with the teams that own the player; tapping one opens that squad.

### Changed

- The week table shows how many of each team's players have kicked off, e.g. "(4/11)" (15 on
  Bench Boost), and the chip used (FH, BB, TC, WC) instead of raw points.

### Fixed

- Finished gameweeks get the points breakdown without waiting for a match: a run no longer
  exits early while a final GW file lacks it, and up to 14 GWs are done per run.

## [1.2.0] - 2026-12-13

### Added

- The player detail shows other stats that scored no points: BPS, saves, defensive contribution,
  xG, xA and, for goalkeepers and defenders, xGC (whole GW). The bot writes them as an optional
  `st` field per player in `data/gw/{n}.json` and adds it to finished gameweeks with the points
  breakdown.

## [1.1.1] - 2026-12-13

### Changed

- Finished gameweeks get the full points breakdown too: the bot adds the missing `exp` to final
  GW files (only that field, at most 5 GWs a run, only when the lines add up to the player's
  points), so tapping a player in GW1–14 shows minutes, goals, assists, clean sheets, defensive
  contribution, saves, cards and bonus that sum to the total.

## [1.1.0] - 2026-12-13

### Added

- A LINE reminder before each gameweek's transfer deadline, e.g. "⏰ GW16 ปิดเปลี่ยนตัววันนี้
  18:00 น. (อีก ~4 ชม.)" with the dashboard link: once per gameweek, 4 h to 1 h before the
  deadline outside quiet hours, or 20:00–22:30 the evening before for early-morning deadlines;
  never after the deadline, sent after finals and before a live, within the push budget. The
  schedule gate opens runs in that window, and manual dispatch accepts `send=deadline`.
- The gameweek final ends with the next gameweek's transfer deadline (Bangkok time) when it is
  known and still ahead, in the text, the card and its alt text.
- `data/season/fixtures.json` gains `deadlines` (per-GW FPL deadline) and `data/meta.json` gains
  `bot.last_deadline_gw`.
- Japanese dashboard (`?lang=ja`), with dates in `ja-JP` (Bangkok time) and a system Japanese
  font fallback, so no extra font is downloaded.
- Season fun facts card on the season tab: highest and lowest GW score, most hit points, longest
  free-coffee and paying runs (3 GWs or more, as in the bot), best captain haul, most consistent
  manager and the closest call at the free-coffee line. Computed in the browser from completed
  GWs only.
- Tap a player in the squad sheet (lineup or list) to see their gameweek: each match with the
  opponent, home or away, score, kickoff status and minutes, the points breakdown per stat, the
  total, and how the pick counted for that team (armband multiplier, bench, auto-sub).
- The bot writes an optional `exp` points breakdown per player in `data/gw/{n}.json`
  (provisional bonus included, so it sums to `pts`). Gameweeks frozen before this show minutes,
  goals, assists and bonus only, with a note.

### Changed

- A crashed schedule gate now shows a warning on the run instead of passing silently.
- The TH/EN buttons in the header are now a language dropdown (ไทย, English, 日本語).

## [1.0.1] - 2026-12-13

### Changed

- Players whose match has not kicked off show "-" and "ยังไม่เตะ" instead of 0 points, in the
  fixtures tab and the squad sheet.

### Fixed

- A run that starts just before 23:00 no longer sends a LINE message after quiet hours begin.
- The schedule gate fails open even when it crashes before it starts; overlapping Pages deploys
  queue instead of failing; only `main` can deploy.
- Crash paths for a manager with no history and for a cut-off LINE response.
- A failed reload keeps the dashboard data on screen with a short notice.
- URL state: stepping back from a future gameweek drops `tab=fixtures`, a desktop link to a future
  gameweek works, and closing a squad sheet drops the list or lineup choice.
- The gameweek arrows keep keyboard focus at the first and last gameweek.
- Fixtures with no owners are no longer toggles; postponed fixtures use the right colour.
- Owner initials skip a leading Thai vowel; Thai page title by default.

## [1.0.0] - 2026-12-13

### Added

- React + Vite + TypeScript dashboard in `web/`, with a squad sheet (transfers, hit, chip,
  autosubs) and a fixtures tab.
- Live scoring with auto-subs, vice-captain and provisional bonus.
- Thai banter engine with a locale catalog (`locales/line/th.json`) and LINE pushes capped by a
  monthly quota guard.
- LINE card messages: each update is a text plus a compact dashboard-style card; set the
  repository variable `BOT_LINE_FORMAT=text` to roll back.
- GW tie-break by captain points, vice-captain points, then goals, shared with the web app.
- Published data split under `data/` (`league.json`, `meta.json`, `supporters.json`,
  `season/`, `gw/{n}.json`).
- FPL-calendar schedule gate (`python -m fpl.gate`): match windows, a morning-after run, a daily
  refresh and an afternoon final.
- One workflow, `update-and-deploy.yml`, that updates data, builds the web app and deploys Pages.
- Manual send from the workflow: Run workflow with `send` set to `auto`, `live` or `final`.
- Fixtures date picker (today by default) and future gameweeks from the season calendar.
- Thai and English dashboard (`?lang=en`), with Thai as the default.
- Faux-3D player cartoon with a cheer animation.
- Version in the dashboard footer, linked to its GitHub release.
- README, CONTRIBUTING, AGENTS, VERSION and CHANGELOG, with architecture and schedule diagrams.

### Changed

- The bot runs as `python -m fpl` (logic in `fpl/run.py`).
- Pages now serves the built app from `web/dist` with `data/` copied alongside.

### Removed

- Root `index.html` (legacy page).
- `fetch_fpl.py` (replaced by `python -m fpl`).
- Root `data.json` (replaced by `data/league.json`).
- `update.yml` and `pages.yml` workflows.

[Unreleased]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.12.0...HEAD
[1.12.0]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.11.0...v1.12.0
[1.11.0]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.10.0...v1.11.0
[1.10.0]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.9.1...v1.10.0
[1.9.1]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.9.0...v1.9.1
[1.9.0]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.8.3...v1.9.0
[1.8.3]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.8.2...v1.8.3
[1.8.2]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.8.1...v1.8.2
[1.8.1]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.8.0...v1.8.1
[1.8.0]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.7.1...v1.8.0
[1.7.1]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.7.0...v1.7.1
[1.7.0]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.6.3...v1.7.0
[1.6.3]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.6.2...v1.6.3
[1.6.2]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.6.1...v1.6.2
[1.6.1]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.6.0...v1.6.1
[1.6.0]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.4.3...v1.5.0
[1.4.3]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.4.2...v1.4.3
[1.4.2]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.4.1...v1.4.2
[1.4.1]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.4.0...v1.4.1
[1.4.0]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.1.1...v1.2.0
[1.1.1]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.0.1...v1.1.0
[1.0.1]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/Too-Fast-Too-Curious/fpl-dashboard/releases/tag/v1.0.0
